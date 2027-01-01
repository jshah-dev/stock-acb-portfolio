package db

import (
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/shopspring/decimal"
)

func setupTestDB(t *testing.T) *DB {
	t.Helper()
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "test_portfolio.db")

	database, err := Open(dbPath)
	if err != nil {
		t.Fatalf("failed to open test db: %v", err)
	}
	t.Cleanup(func() {
		database.Close()
	})
	return database
}

func TestDB_InitAndStarterAccounts(t *testing.T) {
	database := setupTestDB(t)

	accounts, err := database.GetAccounts()
	if err != nil {
		t.Fatalf("failed to get accounts: %v", err)
	}
	if len(accounts) != 2 {
		t.Fatalf("expected 2 starter accounts, got %d", len(accounts))
	}
	if accounts[0].AccountID != "ZERODHA_DAD" || accounts[1].AccountID != "ZERODHA_SELF" {
		t.Fatalf("unexpected accounts: %+v", accounts)
	}
}

func TestDB_AccountLifecycle(t *testing.T) {
	database := setupTestDB(t)

	// Add Account
	acc, err := database.AddAccount("ZERODHA_MOM", "Mother's Account", "Zerodha")
	if err != nil {
		t.Fatalf("failed to add account: %v", err)
	}
	if acc.AccountID != "ZERODHA_MOM" {
		t.Fatalf("expected ZERODHA_MOM, got %s", acc.AccountID)
	}

	// Add child records (transaction, adjustment, dividend)
	_, err = database.InsertManualTransaction("ZERODHA_MOM", "INFY", "BUY", 10, decimal.NewFromFloat(1500), "2024-03-01 10:00:00", "Mom trade")
	if err != nil {
		t.Fatalf("failed to insert transaction: %v", err)
	}
	_, err = database.InsertPnLAdjustment("ZERODHA_MOM", decimal.NewFromFloat(500), "2024-03-05 10:00:00", "CARRIED_FORWARD_PROFIT", "PROFIT", "INFY", "Mom profit")
	if err != nil {
		t.Fatalf("failed to insert adjustment: %v", err)
	}
	_, err = database.InsertDividend("ZERODHA_MOM", "INFY", "2024-03-10 10:00:00", decimal.NewFromFloat(100), 10, decimal.NewFromFloat(10), "INE009A01021", "Mom div")
	if err != nil {
		t.Fatalf("failed to insert dividend: %v", err)
	}

	// Test clash rejection
	err = database.UpdateAccount("ZERODHA_MOM", "ZERODHA_SELF", "Mommy", "Zerodha")
	if err == nil {
		t.Fatalf("expected clash error when updating to ZERODHA_SELF, got nil")
	}

	// Update Account ID and Name
	err = database.UpdateAccount("ZERODHA_MOM", "ZERODHA_MOTHER", "Mommy", "Angel One")
	if err != nil {
		t.Fatalf("failed to update account: %v", err)
	}

	// Verify update
	accounts, err := database.GetAccounts()
	if err != nil {
		t.Fatalf("failed to get accounts: %v", err)
	}
	found := false
	for _, a := range accounts {
		if a.AccountID == "ZERODHA_MOTHER" && a.UserName == "Mommy" && a.Broker == "Angel One" {
			found = true
			if a.TransactionCount != 1 {
				t.Fatalf("expected 1 transaction for ZERODHA_MOTHER, got %d", a.TransactionCount)
			}
			break
		}
	}
	if !found {
		t.Fatalf("updated account ZERODHA_MOTHER not found")
	}

	// Verify child records moved
	txs, err := database.GetAllTransactions("ZERODHA_MOTHER")
	if err != nil || len(txs) != 1 {
		t.Fatalf("expected 1 transaction for ZERODHA_MOTHER, got %d (err: %v)", len(txs), err)
	}
	adjs, err := database.GetPnLAdjustments("ZERODHA_MOTHER", "", "", 10)
	if err != nil || len(adjs) != 1 {
		t.Fatalf("expected 1 adjustment for ZERODHA_MOTHER, got %d (err: %v)", len(adjs), err)
	}
	divs, err := database.GetDividends("ZERODHA_MOTHER", "", "", "", 10)
	if err != nil || len(divs) != 1 {
		t.Fatalf("expected 1 dividend for ZERODHA_MOTHER, got %d (err: %v)", len(divs), err)
	}

	// Update in-place (same ID, changed broker/user_name)
	err = database.UpdateAccount("ZERODHA_MOTHER", "ZERODHA_MOTHER", "Mommy Dearest", "Upstox")
	if err != nil {
		t.Fatalf("failed to update account in place: %v", err)
	}

	// Delete Account
	if err := database.DeleteAccount("ZERODHA_MOTHER"); err != nil {
		t.Fatalf("failed to delete account: %v", err)
	}
}

func TestDB_TransactionsAndBonusShares(t *testing.T) {
	database := setupTestDB(t)

	// 1. Regular Buy
	tradeID1, err := database.InsertManualTransaction(
		"ZERODHA_SELF", "TCS", "BUY", 10, decimal.NewFromFloat(3500.00), "2024-01-10 10:00:00", "Initial lot",
	)
	if err != nil {
		t.Fatalf("failed to insert buy: %v", err)
	}
	if tradeID1 == "" {
		t.Fatalf("empty tradeID returned")
	}

	// 2. Bonus Shares (Price = 0.00)
	tradeID2, err := database.InsertManualTransaction(
		"ZERODHA_SELF", "TCS", "BUY", 10, decimal.Zero, "2024-02-01 10:00:00", "1:1 Bonus Issue",
	)
	if err != nil {
		t.Fatalf("failed to insert bonus shares with price=0: %v", err)
	}
	if tradeID2 == "" {
		t.Fatalf("empty tradeID returned")
	}

	// 3. Query all
	txs, err := database.GetAllTransactions("ZERODHA_SELF")
	if err != nil {
		t.Fatalf("failed to get transactions: %v", err)
	}
	if len(txs) != 2 {
		t.Fatalf("expected 2 transactions, got %d", len(txs))
	}

	// 4. Update transaction
	err = database.UpdateTransaction(tradeID1, "ZERODHA_SELF", "TCS", "BUY", 15, decimal.NewFromFloat(3450.00), "2024-01-10 10:00:00", "Updated lot")
	if err != nil {
		t.Fatalf("failed to update transaction: %v", err)
	}

	t1, err := database.GetTransaction(tradeID1)
	if err != nil || t1 == nil {
		t.Fatalf("failed to retrieve updated transaction: %v", err)
	}
	if t1.Quantity != 15 {
		t.Fatalf("expected quantity 15, got %d", t1.Quantity)
	}

	// 5. Delete transaction
	if err := database.DeleteTransaction(tradeID2); err != nil {
		t.Fatalf("failed to delete transaction: %v", err)
	}
}

func TestDB_SymbolMappings(t *testing.T) {
	database := setupTestDB(t)

	err := database.AddSymbolMapping("CADILAHC", "ZYDUSLIFE", "Corporate action rename")
	if err != nil {
		t.Fatalf("failed to add mapping: %v", err)
	}

	mappings, err := database.GetSymbolMappings()
	if err != nil {
		t.Fatalf("failed to get mappings: %v", err)
	}
	if len(mappings) != 1 || mappings[0].SourceSymbol != "CADILAHC" || mappings[0].TargetSymbol != "ZYDUSLIFE" {
		t.Fatalf("unexpected mappings: %+v", mappings)
	}

	if err := database.DeleteSymbolMapping("CADILAHC"); err != nil {
		t.Fatalf("failed to delete mapping: %v", err)
	}
}

func TestDB_PnLAdjustmentsAndSummary(t *testing.T) {
	database := setupTestDB(t)

	// Carried profit
	adjID1, err := database.InsertPnLAdjustment(
		"ZERODHA_SELF", decimal.NewFromFloat(15000.00), "2023-03-31 00:00:00", "CARRIED_FORWARD_PROFIT", "PROFIT", "RELIANCE", "FY22 profit",
	)
	if err != nil || adjID1 == "" {
		t.Fatalf("failed to insert carried profit: %v", err)
	}

	// Brokerage charge
	adjID2, err := database.InsertPnLAdjustment(
		"ZERODHA_SELF", decimal.NewFromFloat(500.00), "2023-04-15 00:00:00", "BROKERAGE_CHARGES", "LOSS", "", "April charges",
	)
	if err != nil || adjID2 == "" {
		t.Fatalf("failed to insert brokerage charge: %v", err)
	}

	summary, err := database.GetAdjustmentsSummary("ZERODHA_SELF", "")
	if err != nil {
		t.Fatalf("failed to get adjustments summary: %v", err)
	}

	if !summary.TotalCarriedProfit.Equal(decimal.NewFromFloat(15000.00)) {
		t.Fatalf("expected 15000 profit, got %s", summary.TotalCarriedProfit)
	}
	if !summary.TotalBrokerage.Equal(decimal.NewFromFloat(500.00)) {
		t.Fatalf("expected 500 brokerage, got %s", summary.TotalBrokerage)
	}
	expectedNet := decimal.NewFromFloat(14500.00)
	if !summary.NetAdjustments.Equal(expectedNet) {
		t.Fatalf("expected 14500 net, got %s", summary.NetAdjustments)
	}
}

func TestDB_Dividends(t *testing.T) {
	database := setupTestDB(t)

	divID, err := database.InsertDividend(
		"ZERODHA_SELF", "INFY", "2024-06-01 00:00:00", decimal.NewFromFloat(180.00), 10, decimal.NewFromFloat(18.00), "INE009A01021", "Final Dividend",
	)
	if err != nil || divID == "" {
		t.Fatalf("failed to insert dividend: %v", err)
	}

	divs, err := database.GetDividends("ZERODHA_SELF", "", "", "", 0)
	if err != nil || len(divs) != 1 {
		t.Fatalf("expected 1 dividend, got %d (err: %v)", len(divs), err)
	}

	total, err := database.GetDividendsTotal("ZERODHA_SELF", "")
	if err != nil || !total.Equal(decimal.NewFromFloat(180.00)) {
		t.Fatalf("expected 180.00 total dividend, got %s", total)
	}

	bySymbol, err := database.GetAllDividendsBySymbol("ZERODHA_SELF", "")
	if err != nil || !bySymbol["INFY"].Equal(decimal.NewFromFloat(180.00)) {
		t.Fatalf("expected 180.00 for INFY, got %+v", bySymbol)
	}
}

func TestDB_FreshSchemaVersionAndAuditTrail(t *testing.T) {
	database := setupTestDB(t)

	version, err := database.GetSchemaVersion()
	if err != nil {
		t.Fatalf("failed to get schema version: %v", err)
	}
	if version != LatestSchemaVersion {
		t.Fatalf("expected schema version %d, got %d", LatestSchemaVersion, version)
	}

	history, err := database.GetMigrationHistory()
	if err != nil {
		t.Fatalf("failed to get migration history: %v", err)
	}
	if len(history) == 0 {
		t.Fatalf("expected recorded migration history entries, got 0")
	}
}

func TestDB_MigrateFromUnversionedLegacySchema(t *testing.T) {
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "legacy_unversioned.db")

	// Simulate an older v1/v2.0 DB: user_version = 0, old CHECK(price > 0), legacy source_reference column, no dividends table
	raw, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("failed creating legacy db: %v", err)
	}
	legacySQL := `
		PRAGMA foreign_keys = ON;
		CREATE TABLE accounts (
			account_id TEXT PRIMARY KEY,
			user_name TEXT NOT NULL,
			broker TEXT NOT NULL DEFAULT 'Zerodha',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
		);
		CREATE TABLE transactions (
			trade_id TEXT PRIMARY KEY,
			account_id TEXT NOT NULL,
			symbol TEXT NOT NULL,
			transaction_type TEXT NOT NULL CHECK(transaction_type IN ('BUY', 'SELL')),
			quantity INTEGER NOT NULL CHECK(quantity > 0),
			price REAL NOT NULL CHECK(price > 0),
			trade_date TIMESTAMP NOT NULL,
			notes TEXT,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
		);
		CREATE TABLE pnl_adjustments (
			adjustment_id TEXT PRIMARY KEY,
			account_id TEXT NOT NULL,
			symbol TEXT,
			adjustment_date TIMESTAMP NOT NULL,
			category TEXT NOT NULL,
			direction TEXT NOT NULL,
			amount REAL NOT NULL,
			source_reference TEXT,
			notes TEXT,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
		);
		INSERT INTO accounts (account_id, user_name, broker) VALUES ('CUSTOM_ACC', 'Custom User', 'Zerodha');
		INSERT INTO transactions (trade_id, account_id, symbol, transaction_type, quantity, price, trade_date, notes)
			VALUES ('T_LEGACY_1', 'CUSTOM_ACC', 'TCS', 'BUY', 10, 3200.5, '2023-05-01 10:00:00', 'Pre-upgrade trade');
		INSERT INTO pnl_adjustments (adjustment_id, account_id, symbol, adjustment_date, category, direction, amount, source_reference, notes)
			VALUES ('ADJ_LEGACY_1', 'CUSTOM_ACC', 'TCS', '2023-06-01 00:00:00', 'CARRIED_FORWARD_PROFIT', 'PROFIT', 2500.0, 'legacy_ref', 'Legacy profit');
	`
	if _, err := raw.Exec(legacySQL); err != nil {
		raw.Close()
		t.Fatalf("failed seeding legacy db: %v", err)
	}
	raw.Close()

	// Open with v2 DB engine -> triggers pre-migration backup + baseline adoption + v2 table rebuilds
	database, err := Open(dbPath)
	if err != nil {
		t.Fatalf("failed migrating legacy db: %v", err)
	}
	defer database.Close()

	// 1. Verify schema version upgraded
	version, err := database.GetSchemaVersion()
	if err != nil || version != LatestSchemaVersion {
		t.Fatalf("expected schema version %d, got %d (err: %v)", LatestSchemaVersion, version, err)
	}

	// 2. Verify zero data loss for custom account, trades, and adjustments
	accounts, err := database.GetAccounts()
	if err != nil || len(accounts) != 1 || accounts[0].AccountID != "CUSTOM_ACC" {
		t.Fatalf("expected CUSTOM_ACC preserved without overwriting, got %+v (err: %v)", accounts, err)
	}
	txs, err := database.GetAllTransactions("CUSTOM_ACC")
	if err != nil || len(txs) != 1 || txs[0].TradeID != "T_LEGACY_1" {
		t.Fatalf("expected T_LEGACY_1 preserved, got %+v (err: %v)", txs, err)
	}
	adjs, err := database.GetPnLAdjustments("CUSTOM_ACC", "", "", 0)
	if err != nil || len(adjs) != 1 || adjs[0].AdjustmentID != "ADJ_LEGACY_1" {
		t.Fatalf("expected ADJ_LEGACY_1 preserved, got %+v (err: %v)", adjs, err)
	}

	// 3. Verify transactions now supports bonus shares (price = 0)
	if _, err := database.InsertManualTransaction("CUSTOM_ACC", "TCS", "BUY", 5, decimal.Zero, "2024-01-01 10:00:00", "Bonus"); err != nil {
		t.Fatalf("expected price=0 bonus share insert to succeed after migration: %v", err)
	}

	// 4. Verify legacy source_reference column was removed cleanly
	var colCount int
	if err := database.QueryRow("SELECT COUNT(*) FROM pragma_table_info('pnl_adjustments') WHERE name='source_reference';").Scan(&colCount); err != nil {
		t.Fatalf("failed checking columns: %v", err)
	}
	if colCount != 0 {
		t.Fatalf("expected source_reference column to be dropped")
	}

	// 5. Verify automatic pre-migration backup was created
	backupDir := filepath.Join(tempDir, "backups")
	entries, err := os.ReadDir(backupDir)
	if err != nil {
		t.Fatalf("expected backups directory at %s: %v", backupDir, err)
	}
	foundAutoBackup := false
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), "auto_pre_v0_to_v") && strings.HasSuffix(e.Name(), ".db") {
			foundAutoBackup = true
			break
		}
	}
	if !foundAutoBackup {
		t.Fatalf("expected automatic pre-migration backup in %s", backupDir)
	}
}

func TestDB_RefuseDowngradeFromNewerSchema(t *testing.T) {
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "future.db")

	raw, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("failed opening future db: %v", err)
	}
	if _, err := raw.Exec("CREATE TABLE accounts (account_id TEXT PRIMARY KEY); PRAGMA user_version = 999;"); err != nil {
		raw.Close()
		t.Fatalf("failed setting future user_version: %v", err)
	}
	raw.Close()

	if _, err := Open(dbPath); err == nil {
		t.Fatalf("expected Open to refuse newer schema version 999, got nil")
	}
}

func TestDB_RestoreMigratesOlderBackup(t *testing.T) {
	tempDir := t.TempDir()
	backupPath := filepath.Join(tempDir, "old_backup.db")

	raw, err := sql.Open("sqlite", backupPath)
	if err != nil {
		t.Fatalf("failed creating backup db: %v", err)
	}
	_, err = raw.Exec(`
		CREATE TABLE accounts (account_id TEXT PRIMARY KEY, user_name TEXT NOT NULL, broker TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
		CREATE TABLE transactions (trade_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, symbol TEXT NOT NULL, transaction_type TEXT NOT NULL, quantity INTEGER NOT NULL, price REAL NOT NULL CHECK(price > 0), trade_date TIMESTAMP NOT NULL, notes TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
		INSERT INTO accounts (account_id, user_name, broker) VALUES ('BACKUP_ACC', 'Backup User', 'Zerodha');
		INSERT INTO transactions (trade_id, account_id, symbol, transaction_type, quantity, price, trade_date) VALUES ('B_T1', 'BACKUP_ACC', 'INFY', 'BUY', 10, 1500.0, '2023-01-01 10:00:00');
	`)
	raw.Close()
	if err != nil {
		t.Fatalf("failed seeding old backup: %v", err)
	}

	activeDB := setupTestDB(t)
	if err := activeDB.Restore(backupPath); err != nil {
		t.Fatalf("Restore failed: %v", err)
	}

	version, err := activeDB.GetSchemaVersion()
	if err != nil || version != LatestSchemaVersion {
		t.Fatalf("expected restored db to be migrated to v%d, got v%d (err: %v)", LatestSchemaVersion, version, err)
	}

	txs, err := activeDB.GetAllTransactions("BACKUP_ACC")
	if err != nil || len(txs) != 1 || txs[0].TradeID != "B_T1" {
		t.Fatalf("expected B_T1 from restored backup, got %+v (err: %v)", txs, err)
	}
}

func TestDB_FailLoudlyOnInvalidDirectory(t *testing.T) {
	tempDir := t.TempDir()
	// Create a regular file where a parent directory is expected so MkdirAll fails
	blockingFile := filepath.Join(tempDir, "not_a_dir")
	if err := os.WriteFile(blockingFile, []byte("x"), 0644); err != nil {
		t.Fatalf("failed creating blocking file: %v", err)
	}
	badDBPath := filepath.Join(blockingFile, "portfolio_v2.db")
	if _, err := Open(badDBPath); err == nil {
		t.Fatalf("expected Open to fail loudly when directory creation fails, got nil")
	}
}

func TestDB_MutationSeqAndPruneMatchingBackups(t *testing.T) {
	database := setupTestDB(t)
	startSeq := database.MutationSeq()

	_, err := database.InsertManualTransaction("ZERODHA_SELF", "RELIANCE", "BUY", 5, decimal.NewFromFloat(2500), "2024-04-01 10:00:00", "test")
	if err != nil {
		t.Fatalf("insert failed: %v", err)
	}
	if database.MutationSeq() <= startSeq {
		t.Fatalf("expected MutationSeq to increment after insert")
	}

	dir := t.TempDir()
	// Create 12 matching backups + 1 unrelated file
	for i := 0; i < 12; i++ {
		p := filepath.Join(dir, "portfolio_auto_backup_"+string(rune('a'+i))+".db")
		if err := os.WriteFile(p, []byte("x"), 0644); err != nil {
			t.Fatalf("failed writing backup stub: %v", err)
		}
	}
	unrelated := filepath.Join(dir, "notes.txt")
	if err := os.WriteFile(unrelated, []byte("keep me"), 0644); err != nil {
		t.Fatalf("failed writing unrelated file: %v", err)
	}

	if err := PruneMatchingBackups(dir, "portfolio_auto_backup_", ".db", 10); err != nil {
		t.Fatalf("PruneMatchingBackups failed: %v", err)
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("ReadDir failed: %v", err)
	}
	var matchingCount int
	var unrelatedFound bool
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), "portfolio_auto_backup_") {
			matchingCount++
		}
		if e.Name() == "notes.txt" {
			unrelatedFound = true
		}
	}
	if matchingCount != 10 {
		t.Fatalf("expected 10 retained backups, got %d", matchingCount)
	}
	if !unrelatedFound {
		t.Fatalf("expected unrelated file notes.txt to remain untouched")
	}
}

