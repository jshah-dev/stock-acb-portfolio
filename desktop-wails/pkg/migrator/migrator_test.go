package migrator

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"

	"stock-acb-tracker/pkg/db"
)

func createMockPythonDB(t *testing.T, dbPath string) {
	t.Helper()
	conn, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("failed to create mock python db: %v", err)
	}
	defer conn.Close()

	schema := `
		CREATE TABLE accounts (account_id TEXT PRIMARY KEY, user_name TEXT NOT NULL, broker TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
		CREATE TABLE transactions (trade_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, symbol TEXT NOT NULL, transaction_type TEXT NOT NULL, quantity INTEGER NOT NULL, price REAL NOT NULL, trade_date TIMESTAMP NOT NULL, notes TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
		CREATE TABLE symbol_mappings (source_symbol TEXT PRIMARY KEY, target_symbol TEXT NOT NULL, notes TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
		CREATE TABLE pnl_adjustments (adjustment_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, symbol TEXT, adjustment_date TIMESTAMP NOT NULL, category TEXT NOT NULL, direction TEXT NOT NULL, amount REAL NOT NULL, notes TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
		CREATE TABLE dividends (dividend_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, symbol TEXT NOT NULL, dividend_date TIMESTAMP NOT NULL, quantity INTEGER DEFAULT 0, dividend_per_share REAL DEFAULT 0.0, amount REAL NOT NULL, isin TEXT, remarks TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);

		INSERT INTO accounts VALUES ('ZERODHA_DAD', 'Father', 'Zerodha', '2023-01-01 00:00:00');
		INSERT INTO transactions VALUES ('T1', 'ZERODHA_DAD', 'INFY', 'BUY', 50, 1400.0, '2023-01-10 10:00:00', 'Lot 1', '2023-01-10 10:00:00');
		INSERT INTO transactions VALUES ('T2', 'ZERODHA_DAD', 'INFY', 'SELL', 20, 1600.0, '2023-02-10 10:00:00', 'Partial Exit', '2023-02-10 10:00:00');
		INSERT INTO symbol_mappings VALUES ('CADILAHC', 'ZYDUSLIFE', 'Corporate rename', '2023-01-01 00:00:00');
		INSERT INTO pnl_adjustments VALUES ('A1', 'ZERODHA_DAD', 'INFY', '2023-03-31 00:00:00', 'CARRIED_FORWARD_PROFIT', 'PROFIT', 5000.0, 'Past profit', '2023-03-31 00:00:00');
		INSERT INTO dividends VALUES ('D1', 'ZERODHA_DAD', 'INFY', '2023-06-01 00:00:00', 30, 10.0, 300.0, 'INE009A01021', 'Dividend', '2023-06-01 00:00:00');
	`
	if _, err := conn.Exec(schema); err != nil {
		t.Fatalf("failed to initialize mock schema: %v", err)
	}
}

func TestMigrator_InspectAndMigrate(t *testing.T) {
	tempDir := t.TempDir()
	pythonDBPath := filepath.Join(tempDir, "source_portfolio.db")
	createMockPythonDB(t, pythonDBPath)

	// 1. Inspect source DB
	preview, err := InspectPythonDB(pythonDBPath)
	if err != nil {
		t.Fatalf("inspect failed: %v", err)
	}
	if preview.AccountsCount != 1 {
		t.Errorf("expected 1 account, got %d", preview.AccountsCount)
	}
	if preview.TradesCount != 2 {
		t.Errorf("expected 2 trades, got %d", preview.TradesCount)
	}
	if preview.MappingsCount != 1 {
		t.Errorf("expected 1 mapping, got %d", preview.MappingsCount)
	}
	if preview.AdjustmentsCount != 1 {
		t.Errorf("expected 1 adjustment, got %d", preview.AdjustmentsCount)
	}
	if preview.DividendsCount != 1 {
		t.Errorf("expected 1 dividend, got %d", preview.DividendsCount)
	}

	// 2. Open new Go target DB
	targetDBPath := filepath.Join(tempDir, "target_portfolio_v2.db")
	targetDB, err := db.Open(targetDBPath)
	if err != nil {
		t.Fatalf("failed to open target db: %v", err)
	}
	defer targetDB.Close()

	// 3. Migrate
	result, err := MigrateFromPythonDB(pythonDBPath, targetDB)
	if err != nil {
		t.Fatalf("migration failed: %v", err)
	}
	if !result.Success {
		t.Fatalf("migration result indicated failure")
	}
	if result.TradesImported != 2 {
		t.Errorf("expected 2 trades imported, got %d", result.TradesImported)
	}
	if result.DividendsImported != 1 {
		t.Errorf("expected 1 dividend imported, got %d", result.DividendsImported)
	}

	// 4. Verify snapshot backup was created
	if _, err := os.Stat(result.BackupCreatedPath); err != nil {
		t.Errorf("expected snapshot backup file to exist at %s", result.BackupCreatedPath)
	}

	// 5. Query migrated target DB directly
	txs, err := targetDB.GetAllTransactions("ZERODHA_DAD")
	if err != nil || len(txs) != 2 {
		t.Fatalf("expected 2 transactions in target db, got %d (err: %v)", len(txs), err)
	}

	divs, err := targetDB.GetDividends("ZERODHA_DAD", "", "", "", 0)
	if err != nil || len(divs) != 1 {
		t.Fatalf("expected 1 dividend in target db, got %d", len(divs))
	}
}

func TestMigrator_NullableFieldsAndUncheckpointedWAL(t *testing.T) {
	tempDir := t.TempDir()
	pythonDBPath := filepath.Join(tempDir, "wal_nullable_portfolio.db")

	// Open in WAL mode and leave an uncheckpointed transaction in -wal
	conn, err := sql.Open("sqlite", pythonDBPath)
	if err != nil {
		t.Fatalf("failed creating v1 db: %v", err)
	}
	if _, err := conn.Exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA wal_autocheckpoint = 0;
		CREATE TABLE accounts (account_id TEXT PRIMARY KEY, user_name TEXT NOT NULL, broker TEXT, created_at TIMESTAMP);
		CREATE TABLE transactions (trade_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, symbol TEXT NOT NULL, transaction_type TEXT NOT NULL, quantity INTEGER NOT NULL, price REAL NOT NULL, trade_date TIMESTAMP NOT NULL, notes TEXT, created_at TIMESTAMP);
		CREATE TABLE symbol_mappings (source_symbol TEXT PRIMARY KEY, target_symbol TEXT NOT NULL, notes TEXT, created_at TIMESTAMP);
		CREATE TABLE pnl_adjustments (adjustment_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, symbol TEXT, adjustment_date TIMESTAMP NOT NULL, category TEXT NOT NULL, direction TEXT NOT NULL, amount REAL NOT NULL, notes TEXT, created_at TIMESTAMP);
		CREATE TABLE dividends (dividend_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, symbol TEXT NOT NULL, dividend_date TIMESTAMP NOT NULL, quantity INTEGER, dividend_per_share REAL, amount REAL NOT NULL, isin TEXT, remarks TEXT, created_at TIMESTAMP);

		INSERT INTO accounts VALUES ('ACC1', 'User 1', NULL, NULL);
		INSERT INTO transactions VALUES ('TR1', 'ACC1', 'TCS', 'BUY', 10, 0.0, '2024-01-01 10:00:00', NULL, NULL);
		INSERT INTO symbol_mappings VALUES ('MINDTREE', 'LTIM', NULL, NULL);
		INSERT INTO pnl_adjustments VALUES ('AD1', 'ACC1', NULL, '2024-02-01 00:00:00', 'BROKERAGE_CHARGES', 'LOSS', 120.5, NULL, NULL);
		INSERT INTO dividends VALUES ('DV1', 'ACC1', 'TCS', '2024-03-01 00:00:00', NULL, NULL, 250.0, NULL, NULL, NULL);
	`); err != nil {
		conn.Close()
		t.Fatalf("failed inserting WAL rows: %v", err)
	}
	// Keep conn open (or ensure WAL exists) so WAL frames haven't been checkpointed yet
	preview, err := InspectPythonDB(pythonDBPath)
	if err != nil {
		conn.Close()
		t.Fatalf("InspectPythonDB failed on WAL DB: %v", err)
	}
	if preview.TradesCount != 1 || preview.MappingsCount != 1 || preview.AdjustmentsCount != 1 || preview.DividendsCount != 1 {
		conn.Close()
		t.Fatalf("unexpected preview counts (WAL rows missed?): %+v", preview)
	}

	targetDBPath := filepath.Join(tempDir, "target_v2.db")
	targetDB, err := db.Open(targetDBPath)
	if err != nil {
		conn.Close()
		t.Fatalf("failed opening target db: %v", err)
	}
	defer targetDB.Close()

	res, err := MigrateFromPythonDB(pythonDBPath, targetDB)
	conn.Close()
	if err != nil {
		t.Fatalf("MigrateFromPythonDB failed with nullable fields/WAL: %v", err)
	}
	if res.MappingsImported != 1 || res.TradesImported != 1 || res.AdjustmentsImport != 1 || res.DividendsImported != 1 {
		t.Fatalf("expected all rows imported (no silent NULL drops), got %+v", res)
	}

	mappings, err := targetDB.GetSymbolMappings()
	if err != nil || len(mappings) != 1 || mappings[0].SourceSymbol != "MINDTREE" {
		t.Fatalf("expected MINDTREE->LTIM mapping with NULL notes to survive migration, got %+v (err: %v)", mappings, err)
	}
}

