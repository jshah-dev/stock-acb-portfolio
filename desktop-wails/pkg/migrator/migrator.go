package migrator

import (
	"database/sql"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"stock-acb-tracker/pkg/config"
	"stock-acb-tracker/pkg/db"
)

// MigrationPreview contains summary metadata of the Python SQLite database before committing migration.
type MigrationPreview struct {
	PythonDBPath     string `json:"python_db_path"`
	AccountsCount    int    `json:"accounts_count"`
	TradesCount      int    `json:"trades_count"`
	MappingsCount    int    `json:"mappings_count"`
	AdjustmentsCount int    `json:"adjustments_count"`
	DividendsCount   int    `json:"dividends_count"`
	EarliestTrade    string `json:"earliest_trade"`
	LatestTrade      string `json:"latest_trade"`
}

// MigrationResult reports the outcome of the import process.
type MigrationResult struct {
	Success           bool   `json:"success"`
	BackupCreatedPath string `json:"backup_created_path"`
	AccountsImported  int    `json:"accounts_imported"`
	TradesImported    int    `json:"trades_imported"`
	MappingsImported  int    `json:"mappings_imported"`
	AdjustmentsImport int    `json:"adjustments_imported"`
	DividendsImported int    `json:"dividends_imported"`
	ErrorMessage      string `json:"error_message,omitempty"`
}

// openSafeSnapshotCopy copies the source DB (along with any -wal / -shm sidecar files) into an
// isolated temporary directory, checkpoints any unmerged WAL frames into the temp copy, and opens it.
// This guarantees zero modification to the original V1 database while never missing uncheckpointed WAL rows.
func openSafeSnapshotCopy(sourcePath string) (*sql.DB, string, func(), error) {
	resolved := config.ExpandPath(sourcePath)
	info, err := os.Stat(resolved)
	if err != nil || info.IsDir() {
		return nil, "", func() {}, fmt.Errorf("python database not found at %s", resolved)
	}

	tmpDir, err := os.MkdirTemp("", "acb-v1-snapshot-*")
	if err != nil {
		return nil, "", func() {}, fmt.Errorf("failed to create temp snapshot directory: %w", err)
	}
	cleanup := func() {
		_ = os.RemoveAll(tmpDir)
	}

	tmpDB := filepath.Join(tmpDir, "source.db")
	if err := copyFile(resolved, tmpDB); err != nil {
		cleanup()
		return nil, "", func() {}, fmt.Errorf("failed to snapshot source database: %w", err)
	}

	// Copy WAL/SHM sidecars if present so uncheckpointed writes are preserved
	for _, suffix := range []string{"-wal", "-shm"} {
		sidecar := resolved + suffix
		if sInfo, err := os.Stat(sidecar); err == nil && !sInfo.IsDir() {
			if err := copyFile(sidecar, tmpDB+suffix); err != nil {
				cleanup()
				return nil, "", func() {}, fmt.Errorf("failed to copy sidecar %s: %w", sidecar, err)
			}
		}
	}

	conn, err := sql.Open("sqlite", tmpDB)
	if err != nil {
		cleanup()
		return nil, "", func() {}, fmt.Errorf("failed to open snapshot database: %w", err)
	}

	// Checkpoint WAL inside the isolated temp copy so all data lives cleanly in tmpDB
	_, _ = conn.Exec("PRAGMA wal_checkpoint(TRUNCATE);")

	return conn, resolved, func() {
		_ = conn.Close()
		cleanup()
	}, nil
}

func copyFile(srcPath, dstPath string) error {
	src, err := os.Open(srcPath)
	if err != nil {
		return err
	}
	defer src.Close()

	dst, err := os.Create(dstPath)
	if err != nil {
		return err
	}
	if _, err := io.Copy(dst, src); err != nil {
		dst.Close()
		return err
	}
	return dst.Close()
}

func srcTableExists(conn *sql.DB, tableName string) (bool, error) {
	var count int
	err := conn.QueryRow(
		"SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?;",
		tableName,
	).Scan(&count)
	return count > 0, err
}

// InspectPythonDB inspects an isolated snapshot of the source database and gathers preview statistics.
func InspectPythonDB(pythonDBPath string) (*MigrationPreview, error) {
	conn, resolvedPath, cleanup, err := openSafeSnapshotCopy(pythonDBPath)
	if err != nil {
		return nil, err
	}
	defer cleanup()

	hasAccounts, err := srcTableExists(conn, "accounts")
	if err != nil || !hasAccounts {
		return nil, fmt.Errorf("file at %s is not a valid Stock ACB Portfolio database (missing accounts table)", resolvedPath)
	}

	preview := &MigrationPreview{PythonDBPath: resolvedPath}

	if err := conn.QueryRow("SELECT COUNT(*) FROM accounts;").Scan(&preview.AccountsCount); err != nil {
		return nil, fmt.Errorf("failed to inspect accounts: %w", err)
	}

	if ok, err := srcTableExists(conn, "transactions"); err == nil && ok {
		if err := conn.QueryRow("SELECT COUNT(*) FROM transactions;").Scan(&preview.TradesCount); err != nil {
			return nil, fmt.Errorf("failed to inspect transactions: %w", err)
		}
		var minDate, maxDate sql.NullString
		_ = conn.QueryRow("SELECT MIN(trade_date), MAX(trade_date) FROM transactions;").Scan(&minDate, &maxDate)
		if minDate.Valid {
			preview.EarliestTrade = minDate.String
		}
		if maxDate.Valid {
			preview.LatestTrade = maxDate.String
		}
	}

	if ok, err := srcTableExists(conn, "symbol_mappings"); err == nil && ok {
		_ = conn.QueryRow("SELECT COUNT(*) FROM symbol_mappings;").Scan(&preview.MappingsCount)
	}
	if ok, err := srcTableExists(conn, "pnl_adjustments"); err == nil && ok {
		_ = conn.QueryRow("SELECT COUNT(*) FROM pnl_adjustments;").Scan(&preview.AdjustmentsCount)
	}
	if ok, err := srcTableExists(conn, "dividends"); err == nil && ok {
		_ = conn.QueryRow("SELECT COUNT(*) FROM dividends;").Scan(&preview.DividendsCount)
	}

	return preview, nil
}

// MigrateFromPythonDB copies all data from the Python database to the target Go database atomically.
// Any row scan or insert error rolls back the migration instead of silently dropping records.
func MigrateFromPythonDB(pythonDBPath string, targetDB *db.DB) (*MigrationResult, error) {
	if targetDB == nil || targetDB.DB == nil {
		return nil, fmt.Errorf("target database is not open")
	}

	srcConn, resolvedPath, cleanup, err := openSafeSnapshotCopy(pythonDBPath)
	if err != nil {
		return nil, err
	}
	defer cleanup()

	hasAccounts, err := srcTableExists(srcConn, "accounts")
	if err != nil || !hasAccounts {
		return nil, fmt.Errorf("source database at %s is missing the accounts table", resolvedPath)
	}

	// 1. Create permanent single-file safety backup of the V1 database (including merged WAL data)
	timestamp := time.Now().Format("20060102_150405")
	backupDir := filepath.Join(filepath.Dir(targetDB.Path), "backups")
	if err := os.MkdirAll(backupDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create backup directory: %w", err)
	}
	backupPath := filepath.Join(backupDir, fmt.Sprintf("python_db_snapshot_%s.db", timestamp))
	if _, err := srcConn.Exec("VACUUM INTO ?;", backupPath); err != nil {
		// Fallback to direct file copy of checkpointed snapshot
		if errCopy := copyFile(resolvedPath, backupPath); errCopy != nil {
			return nil, fmt.Errorf("failed to create safety backup before migration: %w", err)
		}
	}

	// 2. Begin ACID transaction on the target Go database
	tx, err := targetDB.Begin()
	if err != nil {
		return nil, fmt.Errorf("failed to begin transaction on target database: %w", err)
	}
	defer tx.Rollback()

	result := &MigrationResult{
		BackupCreatedPath: backupPath,
	}

	// 3. Migrate Accounts
	accRows, err := srcConn.Query("SELECT account_id, user_name, broker, created_at FROM accounts;")
	if err != nil {
		return nil, fmt.Errorf("failed to read accounts from source db: %w", err)
	}
	defer accRows.Close()

	accStmt, err := tx.Prepare(`
		INSERT INTO accounts (account_id, user_name, broker, created_at)
		VALUES (?, ?, ?, COALESCE(NULLIF(?, ''), CURRENT_TIMESTAMP))
		ON CONFLICT(account_id) DO UPDATE SET
			user_name = excluded.user_name,
			broker = excluded.broker;
	`)
	if err != nil {
		return nil, err
	}
	defer accStmt.Close()

	for accRows.Next() {
		var accID, user string
		var broker, created sql.NullString
		if err := accRows.Scan(&accID, &user, &broker, &created); err != nil {
			return nil, fmt.Errorf("failed scanning account row: %w", err)
		}
		brk := strings.TrimSpace(broker.String)
		if brk == "" {
			brk = "Zerodha"
		}
		if _, err := accStmt.Exec(accID, user, brk, created.String); err != nil {
			return nil, fmt.Errorf("failed importing account %q: %w", accID, err)
		}
		result.AccountsImported++
	}
	if err := accRows.Err(); err != nil {
		return nil, fmt.Errorf("error iterating accounts: %w", err)
	}

	// 4. Migrate Transactions
	if ok, err := srcTableExists(srcConn, "transactions"); err != nil {
		return nil, err
	} else if ok {
		txRows, err := srcConn.Query("SELECT trade_id, account_id, symbol, transaction_type, quantity, price, trade_date, notes, created_at FROM transactions;")
		if err != nil {
			return nil, fmt.Errorf("failed to read transactions from source db: %w", err)
		}
		defer txRows.Close()

		txStmt, err := tx.Prepare(`
			INSERT OR IGNORE INTO transactions (trade_id, account_id, symbol, transaction_type, quantity, price, trade_date, notes, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(NULLIF(?, ''), CURRENT_TIMESTAMP));
		`)
		if err != nil {
			return nil, err
		}
		defer txStmt.Close()

		for txRows.Next() {
			var tradeID, accID, symbol, trType, tradeDate string
			var notes, created sql.NullString
			var qty int64
			var price float64
			if err := txRows.Scan(&tradeID, &accID, &symbol, &trType, &qty, &price, &tradeDate, &notes, &created); err != nil {
				return nil, fmt.Errorf("failed scanning transaction row: %w", err)
			}
			res, err := txStmt.Exec(tradeID, accID, symbol, trType, qty, price, tradeDate, notes.String, created.String)
			if err != nil {
				return nil, fmt.Errorf("failed importing transaction %q: %w", tradeID, err)
			}
			if aff, _ := res.RowsAffected(); aff > 0 {
				result.TradesImported++
			}
		}
		if err := txRows.Err(); err != nil {
			return nil, fmt.Errorf("error iterating transactions: %w", err)
		}
	}

	// 5. Migrate Symbol Mappings (nullable notes/created_at handled via sql.NullString)
	if ok, err := srcTableExists(srcConn, "symbol_mappings"); err != nil {
		return nil, err
	} else if ok {
		mapRows, err := srcConn.Query("SELECT source_symbol, target_symbol, notes, created_at FROM symbol_mappings;")
		if err != nil {
			return nil, fmt.Errorf("failed to read symbol_mappings from source db: %w", err)
		}
		defer mapRows.Close()

		mapStmt, err := tx.Prepare(`
			INSERT OR REPLACE INTO symbol_mappings (source_symbol, target_symbol, notes, created_at)
			VALUES (?, ?, ?, COALESCE(NULLIF(?, ''), CURRENT_TIMESTAMP));
		`)
		if err != nil {
			return nil, err
		}
		defer mapStmt.Close()

		for mapRows.Next() {
			var src, tgt string
			var notes, created sql.NullString
			if err := mapRows.Scan(&src, &tgt, &notes, &created); err != nil {
				return nil, fmt.Errorf("failed scanning symbol mapping row: %w", err)
			}
			if _, err := mapStmt.Exec(src, tgt, notes.String, created.String); err != nil {
				return nil, fmt.Errorf("failed importing symbol mapping %q -> %q: %w", src, tgt, err)
			}
			result.MappingsImported++
		}
		if err := mapRows.Err(); err != nil {
			return nil, fmt.Errorf("error iterating symbol_mappings: %w", err)
		}
	}

	// 6. Migrate P&L Adjustments
	if ok, err := srcTableExists(srcConn, "pnl_adjustments"); err != nil {
		return nil, err
	} else if ok {
		adjRows, err := srcConn.Query("SELECT adjustment_id, account_id, symbol, adjustment_date, category, direction, amount, notes, created_at FROM pnl_adjustments;")
		if err != nil {
			return nil, fmt.Errorf("failed to read pnl_adjustments from source db: %w", err)
		}
		defer adjRows.Close()

		adjStmt, err := tx.Prepare(`
			INSERT OR IGNORE INTO pnl_adjustments (adjustment_id, account_id, symbol, adjustment_date, category, direction, amount, notes, created_at)
			VALUES (?, ?, NULLIF(?, ''), ?, ?, ?, ?, ?, COALESCE(NULLIF(?, ''), CURRENT_TIMESTAMP));
		`)
		if err != nil {
			return nil, err
		}
		defer adjStmt.Close()

		for adjRows.Next() {
			var adjID, accID, adjDate, cat, dir string
			var sym, notes, created sql.NullString
			var amt float64
			if err := adjRows.Scan(&adjID, &accID, &sym, &adjDate, &cat, &dir, &amt, &notes, &created); err != nil {
				return nil, fmt.Errorf("failed scanning pnl_adjustment row: %w", err)
			}
			res, err := adjStmt.Exec(adjID, accID, sym.String, adjDate, cat, dir, amt, notes.String, created.String)
			if err != nil {
				return nil, fmt.Errorf("failed importing pnl_adjustment %q: %w", adjID, err)
			}
			if aff, _ := res.RowsAffected(); aff > 0 {
				result.AdjustmentsImport++
			}
		}
		if err := adjRows.Err(); err != nil {
			return nil, fmt.Errorf("error iterating pnl_adjustments: %w", err)
		}
	}

	// 7. Migrate Dividends
	if ok, err := srcTableExists(srcConn, "dividends"); err != nil {
		return nil, err
	} else if ok {
		divRows, err := srcConn.Query("SELECT dividend_id, account_id, symbol, dividend_date, quantity, dividend_per_share, amount, isin, remarks, created_at FROM dividends;")
		if err != nil {
			return nil, fmt.Errorf("failed to read dividends from source db: %w", err)
		}
		defer divRows.Close()

		divStmt, err := tx.Prepare(`
			INSERT OR IGNORE INTO dividends (dividend_id, account_id, symbol, dividend_date, quantity, dividend_per_share, amount, isin, remarks, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(NULLIF(?, ''), CURRENT_TIMESTAMP));
		`)
		if err != nil {
			return nil, err
		}
		defer divStmt.Close()

		for divRows.Next() {
			var divID, accID, symbol, divDate string
			var isin, remarks, created sql.NullString
			var qty sql.NullInt64
			var dps sql.NullFloat64
			var amt float64
			if err := divRows.Scan(&divID, &accID, &symbol, &divDate, &qty, &dps, &amt, &isin, &remarks, &created); err != nil {
				return nil, fmt.Errorf("failed scanning dividend row: %w", err)
			}
			res, err := divStmt.Exec(divID, accID, symbol, divDate, qty.Int64, dps.Float64, amt, isin.String, remarks.String, created.String)
			if err != nil {
				return nil, fmt.Errorf("failed importing dividend %q: %w", divID, err)
			}
			if aff, _ := res.RowsAffected(); aff > 0 {
				result.DividendsImported++
			}
		}
		if err := divRows.Err(); err != nil {
			return nil, fmt.Errorf("error iterating dividends: %w", err)
		}
	}

	// 8. Backfill symbols
	for _, stmt := range []string{
		`INSERT OR IGNORE INTO symbols (symbol)
		 SELECT DISTINCT UPPER(TRIM(symbol)) FROM transactions WHERE symbol IS NOT NULL AND TRIM(symbol) != '';`,
		`INSERT OR IGNORE INTO symbols (symbol)
		 SELECT DISTINCT UPPER(TRIM(symbol)) FROM pnl_adjustments WHERE symbol IS NOT NULL AND TRIM(symbol) != '';`,
		`INSERT OR IGNORE INTO symbols (symbol)
		 SELECT DISTINCT UPPER(TRIM(symbol)) FROM dividends WHERE symbol IS NOT NULL AND TRIM(symbol) != '';`,
	} {
		if _, err := tx.Exec(stmt); err != nil {
			return nil, fmt.Errorf("failed backfilling symbols: %w", err)
		}
	}

	if errCommit := tx.Commit(); errCommit != nil {
		return nil, fmt.Errorf("failed to commit migration transaction: %w", errCommit)
	}

	if result.AccountsImported > 0 || result.TradesImported > 0 || result.MappingsImported > 0 || result.AdjustmentsImport > 0 || result.DividendsImported > 0 {
		targetDB.MarkDirty()
	}
	result.Success = true
	return result, nil
}
