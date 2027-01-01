package db

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// LatestSchemaVersion is the current SQLite PRAGMA user_version expected by this application build.
// Increment this constant whenever adding a new Migration to schemaMigrations.
const LatestSchemaVersion = 2

const maxAutoBackups = 10

// Migration represents a single ordered, forward-only schema evolution step.
type Migration struct {
	Version                int
	Name                   string
	RequiresForeignKeysOff bool
	Up                     func(tx *sql.Tx) error
}

// MigrationRecord describes a migration entry recorded in schema_migrations.
type MigrationRecord struct {
	Version   int    `json:"version"`
	Name      string `json:"name"`
	AppliedAt string `json:"applied_at"`
}

// schemaMigrations lists incremental schema upgrades from baseline v1 onward.
// Never mutate or reorder already-released migrations; append new versions instead.
var schemaMigrations = []Migration{
	{
		Version:                2,
		Name:                   "harden_constraints_and_audit_trail",
		RequiresForeignKeysOff: true,
		Up:                     migrateV1ToV2,
	},
}

// baselineStatements define the v1 schema and supporting indexes.
var baselineStatements = []string{
	`CREATE TABLE IF NOT EXISTS accounts (
		account_id TEXT PRIMARY KEY,
		user_name TEXT NOT NULL,
		broker TEXT NOT NULL DEFAULT 'Zerodha',
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);`,

	`CREATE TABLE IF NOT EXISTS transactions (
		trade_id TEXT PRIMARY KEY,
		account_id TEXT NOT NULL,
		symbol TEXT NOT NULL,
		transaction_type TEXT NOT NULL CHECK(transaction_type IN ('BUY', 'SELL')),
		quantity INTEGER NOT NULL CHECK(quantity > 0),
		price REAL NOT NULL CHECK(price >= 0),
		trade_date TIMESTAMP NOT NULL,
		notes TEXT,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
	);`,

	`CREATE INDEX IF NOT EXISTS idx_trades_account_symbol_date ON transactions(account_id, symbol, trade_date);`,
	`CREATE INDEX IF NOT EXISTS idx_trades_symbol_date ON transactions(symbol, trade_date);`,
	`CREATE INDEX IF NOT EXISTS idx_trades_account ON transactions(account_id);`,

	`CREATE TABLE IF NOT EXISTS symbols (
		symbol TEXT PRIMARY KEY,
		last_used TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);`,
	`CREATE INDEX IF NOT EXISTS idx_symbols_name ON symbols(symbol);`,

	`CREATE TABLE IF NOT EXISTS symbol_mappings (
		source_symbol TEXT PRIMARY KEY,
		target_symbol TEXT NOT NULL,
		notes TEXT,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);`,
	`CREATE INDEX IF NOT EXISTS idx_symbol_mappings_target ON symbol_mappings(target_symbol);`,

	`CREATE TABLE IF NOT EXISTS pnl_adjustments (
		adjustment_id TEXT PRIMARY KEY,
		account_id TEXT NOT NULL,
		symbol TEXT,
		adjustment_date TIMESTAMP NOT NULL,
		category TEXT NOT NULL CHECK(category IN (
			'CARRIED_FORWARD_PROFIT',
			'CARRIED_FORWARD_LOSS',
			'BROKERAGE_CHARGES',
			'DP_CHARGES',
			'DIVIDEND_INCOME',
			'OTHER_ADJUSTMENT'
		)),
		direction TEXT NOT NULL CHECK(direction IN ('PROFIT', 'LOSS')),
		amount REAL NOT NULL CHECK(amount > 0),
		notes TEXT,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
	);`,
	`CREATE INDEX IF NOT EXISTS idx_adjustments_account_date ON pnl_adjustments(account_id, adjustment_date);`,
	`CREATE INDEX IF NOT EXISTS idx_adjustments_symbol_date ON pnl_adjustments(symbol, adjustment_date);`,

	`CREATE TABLE IF NOT EXISTS dividends (
		dividend_id TEXT PRIMARY KEY,
		account_id TEXT NOT NULL,
		symbol TEXT NOT NULL,
		dividend_date TIMESTAMP NOT NULL,
		quantity INTEGER DEFAULT 0,
		dividend_per_share REAL DEFAULT 0.0,
		amount REAL NOT NULL CHECK(amount >= 0),
		isin TEXT,
		remarks TEXT,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
	);`,
	`CREATE INDEX IF NOT EXISTS idx_dividends_account_date ON dividends(account_id, dividend_date);`,
	`CREATE INDEX IF NOT EXISTS idx_dividends_symbol_date ON dividends(symbol, dividend_date);`,
	`CREATE INDEX IF NOT EXISTS idx_dividends_account ON dividends(account_id);`,

	`CREATE TABLE IF NOT EXISTS schema_migrations (
		version INTEGER PRIMARY KEY,
		name TEXT NOT NULL,
		applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);`,
}

// InitSchema initializes a fresh database or safely migrates an existing database to LatestSchemaVersion.
func (db *DB) InitSchema() error {
	ctx := context.Background()
	conn, err := db.Conn(ctx)
	if err != nil {
		return fmt.Errorf("failed to acquire dedicated db connection for migration: %w", err)
	}
	defer conn.Close()

	currentVersion, err := readUserVersion(ctx, conn)
	if err != nil {
		return fmt.Errorf("failed to read database schema version: %w", err)
	}

	if currentVersion > LatestSchemaVersion {
		return fmt.Errorf(
			"database schema version (%d) is newer than supported by this app (%d); please upgrade the application instead of downgrading",
			currentVersion,
			LatestSchemaVersion,
		)
	}

	hasAccountsTable, err := tableExists(ctx, conn, "accounts")
	if err != nil {
		return fmt.Errorf("failed to inspect existing tables: %w", err)
	}

	// Case 1: Brand new empty database
	if currentVersion == 0 && !hasAccountsTable {
		if err := initializeFreshSchema(ctx, conn); err != nil {
			return err
		}
		return finalizePostMigration(ctx, conn)
	}

	// Case 2: Existing pre-versioning database or needs forward migration
	if currentVersion < LatestSchemaVersion {
		reason := fmt.Sprintf("pre_v%d_to_v%d", currentVersion, LatestSchemaVersion)
		if err := db.createAutomaticBackup(reason); err != nil {
			return fmt.Errorf("aborted migration because safety backup failed: %w", err)
		}
	}

	if currentVersion == 0 && hasAccountsTable {
		if err := stampBaselineV1(ctx, conn); err != nil {
			return err
		}
		currentVersion = 1
	}

	for _, m := range schemaMigrations {
		if m.Version <= currentVersion {
			continue
		}
		if err := applyMigration(ctx, conn, m); err != nil {
			return fmt.Errorf("schema migration v%d (%s) failed: %w", m.Version, m.Name, err)
		}
		currentVersion = m.Version
	}

	return finalizePostMigration(ctx, conn)
}

func readUserVersion(ctx context.Context, conn *sql.Conn) (int, error) {
	var version int
	if err := conn.QueryRowContext(ctx, "PRAGMA user_version;").Scan(&version); err != nil {
		return 0, err
	}
	return version, nil
}

func tableExists(ctx context.Context, conn *sql.Conn, tableName string) (bool, error) {
	var count int
	err := conn.QueryRowContext(
		ctx,
		"SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?;",
		tableName,
	).Scan(&count)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func initializeFreshSchema(ctx context.Context, conn *sql.Conn) error {
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, stmt := range baselineStatements {
		if _, err := tx.Exec(stmt); err != nil {
			return fmt.Errorf("schema init error on %q: %w", stmt, err)
		}
	}

	if _, err := tx.Exec(
		`INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (1, 'baseline_schema'), (2, 'harden_constraints_and_audit_trail');`,
	); err != nil {
		return fmt.Errorf("failed to record baseline schema migrations: %w", err)
	}

	if _, err := tx.Exec(fmt.Sprintf("PRAGMA user_version = %d;", LatestSchemaVersion)); err != nil {
		return fmt.Errorf("failed to set user_version: %w", err)
	}

	return tx.Commit()
}

func stampBaselineV1(ctx context.Context, conn *sql.Conn) error {
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, stmt := range baselineStatements {
		if _, err := tx.Exec(stmt); err != nil {
			return fmt.Errorf("baseline table check failed on %q: %w", stmt, err)
		}
	}

	if _, err := tx.Exec(
		`INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (1, 'baseline_schema_legacy_adopt');`,
	); err != nil {
		return fmt.Errorf("failed to record legacy baseline migration: %w", err)
	}

	if _, err := tx.Exec("PRAGMA user_version = 1;"); err != nil {
		return fmt.Errorf("failed to stamp baseline user_version: %w", err)
	}

	return tx.Commit()
}

func applyMigration(ctx context.Context, conn *sql.Conn, m Migration) error {
	if m.RequiresForeignKeysOff {
		// PRAGMA foreign_keys MUST be toggled outside an active transaction in SQLite.
		if _, err := conn.ExecContext(ctx, "PRAGMA foreign_keys = OFF;"); err != nil {
			return fmt.Errorf("failed to disable foreign_keys before migration: %w", err)
		}
		defer func() {
			_, _ = conn.ExecContext(ctx, "PRAGMA foreign_keys = ON;")
		}()
	}

	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if err := m.Up(tx); err != nil {
		return err
	}

	if m.RequiresForeignKeysOff {
		if err := verifyForeignKeysAndIntegrity(tx); err != nil {
			return err
		}
	}

	if _, err := tx.Exec(
		`INSERT OR REPLACE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, CURRENT_TIMESTAMP);`,
		m.Version,
		m.Name,
	); err != nil {
		return fmt.Errorf("failed to record schema migration v%d: %w", m.Version, err)
	}

	if _, err := tx.Exec(fmt.Sprintf("PRAGMA user_version = %d;", m.Version)); err != nil {
		return fmt.Errorf("failed to update user_version to %d: %w", m.Version, err)
	}

	return tx.Commit()
}

func verifyForeignKeysAndIntegrity(tx *sql.Tx) error {
	rows, err := tx.Query("PRAGMA foreign_key_check;")
	if err != nil {
		return fmt.Errorf("foreign_key_check query failed: %w", err)
	}
	hasFKViolation := rows.Next()
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("foreign_key_check iteration failed: %w", err)
	}
	rows.Close()
	if hasFKViolation {
		return fmt.Errorf("foreign key constraint check failed after migration")
	}

	var integrity string
	if err := tx.QueryRow("PRAGMA integrity_check;").Scan(&integrity); err != nil {
		return fmt.Errorf("integrity_check failed: %w", err)
	}
	if !strings.EqualFold(strings.TrimSpace(integrity), "ok") {
		return fmt.Errorf("database integrity check failed: %s", integrity)
	}
	return nil
}

func finalizePostMigration(ctx context.Context, conn *sql.Conn) error {
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	backfillStatements := []string{
		`INSERT OR IGNORE INTO symbols (symbol)
		 SELECT DISTINCT UPPER(TRIM(symbol)) FROM transactions
		 WHERE symbol IS NOT NULL AND TRIM(symbol) != '';`,
		`INSERT OR IGNORE INTO symbols (symbol)
		 SELECT DISTINCT UPPER(TRIM(symbol)) FROM pnl_adjustments
		 WHERE symbol IS NOT NULL AND TRIM(symbol) != '';`,
		`INSERT OR IGNORE INTO symbols (symbol)
		 SELECT DISTINCT UPPER(TRIM(symbol)) FROM dividends
		 WHERE symbol IS NOT NULL AND TRIM(symbol) != '';`,
	}
	for _, stmt := range backfillStatements {
		if _, err := tx.Exec(stmt); err != nil {
			return fmt.Errorf("symbols backfill error: %w", err)
		}
	}

	var count int
	if err := tx.QueryRow("SELECT COUNT(*) FROM accounts;").Scan(&count); err != nil {
		return err
	}
	if count == 0 {
		starterQuery := `INSERT INTO accounts (account_id, user_name, broker) VALUES
			('ZERODHA_DAD', 'Father''s Zerodha', 'Zerodha'),
			('ZERODHA_SELF', 'Self Zerodha', 'Zerodha');`
		if _, err := tx.Exec(starterQuery); err != nil {
			return fmt.Errorf("failed to seed starter accounts: %w", err)
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}

	_, _ = conn.ExecContext(ctx, "PRAGMA foreign_keys = ON;")
	return nil
}

// migrateV1ToV2 ensures schema_migrations exists, repairs legacy v1/v2 constraints safely via table rebuilds
// (without losing rows or triggering cascade deletes), and ensures all indexes exist.
func migrateV1ToV2(tx *sql.Tx) error {
	for _, stmt := range baselineStatements {
		if _, err := tx.Exec(stmt); err != nil {
			return fmt.Errorf("failed ensuring baseline schema objects: %w", err)
		}
	}

	// 1. Upgrade legacy transactions CHECK(price > 0) -> CHECK(price >= 0) for bonus shares
	var txSQL sql.NullString
	if err := tx.QueryRow("SELECT sql FROM sqlite_master WHERE type='table' AND name='transactions';").Scan(&txSQL); err != nil {
		return err
	}
	if txSQL.Valid && strings.Contains(txSQL.String, "price > 0") {
		if err := rebuildTransactionsTable(tx); err != nil {
			return fmt.Errorf("failed migrating transactions table: %w", err)
		}
	}

	// 2. Upgrade legacy pnl_adjustments (drop legacy source_reference or restore missing CHECK constraints)
	var adjSQL sql.NullString
	if err := tx.QueryRow("SELECT sql FROM sqlite_master WHERE type='table' AND name='pnl_adjustments';").Scan(&adjSQL); err != nil {
		return err
	}
	hasSourceRef, err := columnExists(tx, "pnl_adjustments", "source_reference")
	if err != nil {
		return err
	}
	missingChecks := adjSQL.Valid && (!strings.Contains(adjSQL.String, "CARRIED_FORWARD_PROFIT") || !strings.Contains(adjSQL.String, "amount > 0"))
	if hasSourceRef || missingChecks {
		if err := rebuildPnLAdjustmentsTable(tx); err != nil {
			return fmt.Errorf("failed migrating pnl_adjustments table: %w", err)
		}
	}

	return nil
}

func columnExists(tx *sql.Tx, tableName, columnName string) (bool, error) {
	rows, err := tx.Query(fmt.Sprintf("PRAGMA table_info(%s);", tableName))
	if err != nil {
		return false, err
	}
	defer rows.Close()

	for rows.Next() {
		var cid int
		var name, colType string
		var notNull, pk int
		var dfltValue sql.NullString
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dfltValue, &pk); err != nil {
			return false, err
		}
		if strings.EqualFold(name, columnName) {
			return true, nil
		}
	}
	return false, rows.Err()
}

func rebuildTransactionsTable(tx *sql.Tx) error {
	stmts := []string{
		`DROP TABLE IF EXISTS transactions_migrated;`,
		`CREATE TABLE transactions_migrated (
			trade_id TEXT PRIMARY KEY,
			account_id TEXT NOT NULL,
			symbol TEXT NOT NULL,
			transaction_type TEXT NOT NULL CHECK(transaction_type IN ('BUY', 'SELL')),
			quantity INTEGER NOT NULL CHECK(quantity > 0),
			price REAL NOT NULL CHECK(price >= 0),
			trade_date TIMESTAMP NOT NULL,
			notes TEXT,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
		);`,
		`INSERT INTO transactions_migrated (trade_id, account_id, symbol, transaction_type, quantity, price, trade_date, notes, created_at)
		 SELECT trade_id, account_id, symbol, transaction_type, quantity, price, trade_date, notes, created_at
		 FROM transactions;`,
		`DROP TABLE transactions;`,
		`ALTER TABLE transactions_migrated RENAME TO transactions;`,
		`CREATE INDEX IF NOT EXISTS idx_trades_account_symbol_date ON transactions(account_id, symbol, trade_date);`,
		`CREATE INDEX IF NOT EXISTS idx_trades_symbol_date ON transactions(symbol, trade_date);`,
		`CREATE INDEX IF NOT EXISTS idx_trades_account ON transactions(account_id);`,
	}
	for _, s := range stmts {
		if _, err := tx.Exec(s); err != nil {
			return err
		}
	}
	return nil
}

func rebuildPnLAdjustmentsTable(tx *sql.Tx) error {
	stmts := []string{
		`DROP TABLE IF EXISTS pnl_adjustments_migrated;`,
		`CREATE TABLE pnl_adjustments_migrated (
			adjustment_id TEXT PRIMARY KEY,
			account_id TEXT NOT NULL,
			symbol TEXT,
			adjustment_date TIMESTAMP NOT NULL,
			category TEXT NOT NULL CHECK(category IN (
				'CARRIED_FORWARD_PROFIT',
				'CARRIED_FORWARD_LOSS',
				'BROKERAGE_CHARGES',
				'DP_CHARGES',
				'DIVIDEND_INCOME',
				'OTHER_ADJUSTMENT'
			)),
			direction TEXT NOT NULL CHECK(direction IN ('PROFIT', 'LOSS')),
			amount REAL NOT NULL CHECK(amount > 0),
			notes TEXT,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
		);`,
		`INSERT INTO pnl_adjustments_migrated (adjustment_id, account_id, symbol, adjustment_date, category, direction, amount, notes, created_at)
		 SELECT adjustment_id, account_id, symbol, adjustment_date, category, direction, amount, notes, created_at
		 FROM pnl_adjustments;`,
		`DROP TABLE pnl_adjustments;`,
		`ALTER TABLE pnl_adjustments_migrated RENAME TO pnl_adjustments;`,
		`CREATE INDEX IF NOT EXISTS idx_adjustments_account_date ON pnl_adjustments(account_id, adjustment_date);`,
		`CREATE INDEX IF NOT EXISTS idx_adjustments_symbol_date ON pnl_adjustments(symbol, adjustment_date);`,
	}
	for _, s := range stmts {
		if _, err := tx.Exec(s); err != nil {
			return err
		}
	}
	return nil
}

// GetSchemaVersion returns the database's current PRAGMA user_version.
func (db *DB) GetSchemaVersion() (int, error) {
	var version int
	if err := db.QueryRow("PRAGMA user_version;").Scan(&version); err != nil {
		return 0, err
	}
	return version, nil
}

// GetMigrationHistory returns applied schema migrations ordered by version.
func (db *DB) GetMigrationHistory() ([]MigrationRecord, error) {
	rows, err := db.Query("SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC;")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var records []MigrationRecord
	for rows.Next() {
		var r MigrationRecord
		if err := rows.Scan(&r.Version, &r.Name, &r.AppliedAt); err != nil {
			return nil, err
		}
		records = append(records, r)
	}
	return records, rows.Err()
}

// createAutomaticBackup creates a consistent atomic backup in <db_dir>/backups before running schema migrations.
func (db *DB) createAutomaticBackup(reason string) error {
	if db.Path == "" || db.Path == ":memory:" || strings.HasPrefix(db.Path, "file::memory:") {
		return nil
	}
	if _, err := os.Stat(db.Path); err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}

	backupDir := filepath.Join(filepath.Dir(db.Path), "backups")
	if err := os.MkdirAll(backupDir, 0755); err != nil {
		return err
	}

	timestamp := time.Now().Format("20060102_150405.000")
	safeReason := strings.ReplaceAll(reason, " ", "_")
	backupPath := filepath.Join(backupDir, fmt.Sprintf("auto_%s_%s.db", safeReason, timestamp))

	if err := db.Backup(backupPath); err != nil {
		return err
	}

	_ = PruneMatchingBackups(backupDir, "auto_", ".db", maxAutoBackups)
	return nil
}

// PruneMatchingBackups keeps only the `keep` newest files in dir matching prefix and suffix.
func PruneMatchingBackups(dir, prefix, suffix string, keep int) error {
	if keep <= 0 {
		return nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	var matches []os.DirEntry
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasPrefix(entry.Name(), prefix) && strings.HasSuffix(entry.Name(), suffix) {
			matches = append(matches, entry)
		}
	}
	if len(matches) <= keep {
		return nil
	}
	sort.Slice(matches, func(i, j int) bool {
		infoI, errI := matches[i].Info()
		infoJ, errJ := matches[j].Info()
		if errI != nil || errJ != nil {
			return matches[i].Name() < matches[j].Name()
		}
		if !infoI.ModTime().Equal(infoJ.ModTime()) {
			return infoI.ModTime().Before(infoJ.ModTime())
		}
		return matches[i].Name() < matches[j].Name()
	})
	for i := 0; i < len(matches)-keep; i++ {
		if err := os.Remove(filepath.Join(dir, matches[i].Name())); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	return nil
}
