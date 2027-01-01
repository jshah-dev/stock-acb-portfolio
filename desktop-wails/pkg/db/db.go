package db

import (
	"database/sql"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	_ "modernc.org/sqlite"

	"stock-acb-tracker/pkg/model"
)

// DB wraps a SQLite sql.DB handle with helper methods.
type DB struct {
	*sql.DB
	Path        string
	mutationSeq atomic.Int64
}

// MarkDirty increments the in-memory mutation counter whenever data changes.
func (db *DB) MarkDirty() {
	if db != nil {
		db.mutationSeq.Add(1)
	}
}

// MutationSeq returns the current monotonic mutation counter for change-detection.
func (db *DB) MutationSeq() int64 {
	if db == nil {
		return 0
	}
	return db.mutationSeq.Load()
}

// Open creates or opens a SQLite database with busy timeout, WAL mode, and foreign keys enabled.
// It fails loudly rather than silently falling back to a relative working directory.
func Open(dbPath string) (*DB, error) {
	if dbPath == "" {
		return nil, fmt.Errorf("database path cannot be empty")
	}

	if dbPath != ":memory:" && !strings.HasPrefix(dbPath, "file::memory:") {
		dir := filepath.Dir(dbPath)
		if err := os.MkdirAll(dir, 0755); err != nil {
			return nil, fmt.Errorf("failed to create database directory %q: %w", dir, err)
		}
	}

	conn, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("failed to open sqlite database: %w", err)
	}

	// Configure pool for desktop single-user concurrency
	conn.SetMaxOpenConns(10)
	conn.SetMaxIdleConns(5)
	conn.SetConnMaxLifetime(time.Hour)

	if err := applyPragmas(conn); err != nil {
		conn.Close()
		return nil, err
	}

	database := &DB{DB: conn, Path: dbPath}
	if err := database.InitSchema(); err != nil {
		database.Close()
		return nil, fmt.Errorf("failed to initialize schema: %w", err)
	}

	return database, nil
}

func applyPragmas(conn *sql.DB) error {
	pragmas := []string{
		"PRAGMA busy_timeout = 5000;",
		"PRAGMA foreign_keys = ON;",
		"PRAGMA journal_mode = WAL;",
		"PRAGMA synchronous = NORMAL;",
		"PRAGMA temp_store = MEMORY;",
	}
	for _, p := range pragmas {
		if _, err := conn.Exec(p); err != nil {
			return fmt.Errorf("failed to apply pragma %q: %w", p, err)
		}
	}
	return nil
}

// CheckpointAndClose flushes WAL frames into the main database file before closing.
func (db *DB) CheckpointAndClose() error {
	if db == nil || db.DB == nil {
		return nil
	}
	_, _ = db.Exec("PRAGMA wal_checkpoint(TRUNCATE);")
	return db.Close()
}

// --- Accounts Operations ---

func (db *DB) GetAccounts() ([]model.Account, error) {
	query := `
		SELECT a.account_id, a.user_name, a.broker, a.created_at,
		       COUNT(t.trade_id) AS transaction_count
		FROM accounts a
		LEFT JOIN transactions t ON a.account_id = t.account_id
		GROUP BY a.account_id, a.user_name, a.broker, a.created_at
		ORDER BY a.created_at ASC;
	`
	rows, err := db.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	accounts := []model.Account{}
	for rows.Next() {
		var acc model.Account
		if err := rows.Scan(&acc.AccountID, &acc.UserName, &acc.Broker, &acc.CreatedAt, &acc.TransactionCount); err != nil {
			return nil, err
		}
		accounts = append(accounts, acc)
	}
	return accounts, rows.Err()
}

func (db *DB) AddAccount(accountID, userName, broker string) (*model.Account, error) {
	accID := strings.ToUpper(strings.TrimSpace(accountID))
	name := strings.TrimSpace(userName)
	brk := strings.TrimSpace(broker)
	if brk == "" {
		brk = "Zerodha"
	}

	if accID == "" {
		return nil, fmt.Errorf("account ID cannot be empty")
	}
	if name == "" {
		return nil, fmt.Errorf("account user name cannot be empty")
	}

	query := `INSERT INTO accounts (account_id, user_name, broker) VALUES (?, ?, ?);`
	if _, err := db.Exec(query, accID, name, brk); err != nil {
		return nil, err
	}
	db.MarkDirty()

	return &model.Account{
		AccountID: accID,
		UserName:  name,
		Broker:    brk,
	}, nil
}

func (db *DB) UpdateAccount(oldAccountID, newAccountID, newUserName, newBroker string) error {
	oldID := strings.ToUpper(strings.TrimSpace(oldAccountID))
	newID := strings.ToUpper(strings.TrimSpace(newAccountID))
	name := strings.TrimSpace(newUserName)
	brk := strings.TrimSpace(newBroker)
	if brk == "" {
		brk = "Zerodha"
	}

	if oldID == "" {
		return fmt.Errorf("current account ID cannot be empty")
	}
	if newID == "" || name == "" {
		return fmt.Errorf("account ID and user name cannot be empty")
	}

	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var oldExists int
	if err := tx.QueryRow("SELECT COUNT(*) FROM accounts WHERE account_id = ?;", oldID).Scan(&oldExists); err != nil {
		return err
	}
	if oldExists == 0 {
		return fmt.Errorf("account '%s' does not exist", oldID)
	}

	if oldID != newID {
		var clash int
		if err := tx.QueryRow("SELECT COUNT(*) FROM accounts WHERE account_id = ?;", newID).Scan(&clash); err != nil {
			return err
		}
		if clash > 0 {
			return fmt.Errorf("account ID '%s' is already in use", newID)
		}

		// Insert new account record first to satisfy foreign key references
		if _, err := tx.Exec("INSERT INTO accounts (account_id, user_name, broker) VALUES (?, ?, ?);", newID, name, brk); err != nil {
			return err
		}

		// Cascade update references in child tables
		if _, err := tx.Exec("UPDATE transactions SET account_id = ? WHERE account_id = ?;", newID, oldID); err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE pnl_adjustments SET account_id = ? WHERE account_id = ?;", newID, oldID); err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE dividends SET account_id = ? WHERE account_id = ?;", newID, oldID); err != nil {
			return err
		}

		// Delete old account record
		if _, err := tx.Exec("DELETE FROM accounts WHERE account_id = ?;", oldID); err != nil {
			return err
		}
	} else {
		if _, err := tx.Exec("UPDATE accounts SET user_name = ?, broker = ? WHERE account_id = ?;", name, brk, oldID); err != nil {
			return err
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	db.MarkDirty()
	return nil
}

func (db *DB) DeleteAccount(accountID string) error {
	id := strings.TrimSpace(accountID)
	if id == "" {
		return fmt.Errorf("account ID cannot be empty")
	}

	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Guard: Ensure we do not delete the only remaining account
	var totalAccounts int
	if err := tx.QueryRow("SELECT COUNT(*) FROM accounts;").Scan(&totalAccounts); err != nil {
		return err
	}
	if totalAccounts <= 1 {
		return fmt.Errorf("cannot delete the only remaining account in the portfolio")
	}

	// Delete cascaded child records explicitly to guarantee cleanup
	if _, err := tx.Exec("DELETE FROM transactions WHERE account_id = ? OR UPPER(TRIM(account_id)) = UPPER(TRIM(?));", id, id); err != nil {
		return fmt.Errorf("failed to delete transactions: %w", err)
	}
	if _, err := tx.Exec("DELETE FROM pnl_adjustments WHERE account_id = ? OR UPPER(TRIM(account_id)) = UPPER(TRIM(?));", id, id); err != nil {
		return fmt.Errorf("failed to delete adjustments: %w", err)
	}
	if _, err := tx.Exec("DELETE FROM dividends WHERE account_id = ? OR UPPER(TRIM(account_id)) = UPPER(TRIM(?));", id, id); err != nil {
		return fmt.Errorf("failed to delete dividends: %w", err)
	}

	// Delete from accounts table matching either exact ID or case-insensitive trimmed ID
	res, err := tx.Exec("DELETE FROM accounts WHERE account_id = ? OR UPPER(TRIM(account_id)) = UPPER(TRIM(?));", id, id)
	if err != nil {
		return fmt.Errorf("failed to delete account: %w", err)
	}
	rows, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if rows == 0 {
		return fmt.Errorf("account %q was not found", id)
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	db.MarkDirty()
	return nil
}

func (db *DB) GetAccountTransactionCount(accountID string) (int, error) {
	var count int
	err := db.QueryRow("SELECT COUNT(*) FROM transactions WHERE account_id = ?;", accountID).Scan(&count)
	return count, err
}

// --- Transactions Operations ---

func (db *DB) GetAllTransactions(accountID string) ([]model.Transaction, error) {
	query := `
		SELECT t.trade_id, t.account_id, a.user_name, t.symbol,
		       t.transaction_type, t.quantity, t.price, t.trade_date,
		       COALESCE(t.notes, '') AS notes, t.created_at
		FROM transactions t
		JOIN accounts a ON t.account_id = a.account_id
		WHERE 1=1
	`
	var args []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		query += " AND t.account_id = ?"
		args = append(args, accountID)
	}
	query += " ORDER BY t.trade_date DESC, t.created_at DESC;"

	rows, err := db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	txs := []model.Transaction{}
	for rows.Next() {
		var t model.Transaction
		var priceFloat float64
		if err := rows.Scan(
			&t.TradeID, &t.AccountID, &t.UserName, &t.Symbol,
			&t.TransactionType, &t.Quantity, &priceFloat, &t.TradeDate,
			&t.Notes, &t.CreatedAt,
		); err != nil {
			return nil, err
		}
		t.Price = decimal.NewFromFloat(priceFloat).Round(2).InexactFloat64()
		txs = append(txs, t)
	}
	return txs, rows.Err()
}

func (db *DB) GetTransaction(tradeID string) (*model.Transaction, error) {
	query := `
		SELECT t.trade_id, t.account_id, a.user_name, t.symbol,
		       t.transaction_type, t.quantity, t.price, t.trade_date,
		       COALESCE(t.notes, '') AS notes, t.created_at
		FROM transactions t
		JOIN accounts a ON t.account_id = a.account_id
		WHERE t.trade_id = ?;
	`
	var t model.Transaction
	var priceFloat float64
	err := db.QueryRow(query, tradeID).Scan(
		&t.TradeID, &t.AccountID, &t.UserName, &t.Symbol,
		&t.TransactionType, &t.Quantity, &priceFloat, &t.TradeDate,
		&t.Notes, &t.CreatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	t.Price = decimal.NewFromFloat(priceFloat).Round(2).InexactFloat64()
	return &t, nil
}

func (db *DB) InsertManualTransaction(accountID, symbol, transactionType string, quantity int64, price decimal.Decimal, tradeDate, notes string) (string, error) {
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	transactionType = strings.ToUpper(strings.TrimSpace(transactionType))
	tradeID := fmt.Sprintf("MANUAL_%s", uuid.New().String()[:8])

	query := `
		INSERT INTO transactions (trade_id, account_id, symbol, transaction_type, quantity, price, trade_date, notes)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?);
	`
	pFloat, _ := price.Float64()
	_, err := db.Exec(query, tradeID, accountID, symbol, transactionType, quantity, pFloat, tradeDate, notes)
	if err != nil {
		return "", err
	}
	_ = db.RecordSymbol(symbol)
	db.MarkDirty()
	return tradeID, nil
}

func (db *DB) UpdateTransaction(tradeID, accountID, symbol, transactionType string, quantity int64, price decimal.Decimal, tradeDate, notes string) error {
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	transactionType = strings.ToUpper(strings.TrimSpace(transactionType))
	query := `
		UPDATE transactions
		SET account_id = ?, symbol = ?, transaction_type = ?, quantity = ?, price = ?, trade_date = ?, notes = ?
		WHERE trade_id = ?;
	`
	pFloat, _ := price.Float64()
	res, err := db.Exec(query, accountID, symbol, transactionType, quantity, pFloat, tradeDate, notes, tradeID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("trade ID %s not found", tradeID)
	}
	_ = db.RecordSymbol(symbol)
	db.MarkDirty()
	return nil
}

func (db *DB) DeleteTransaction(tradeID string) error {
	res, err := db.Exec("DELETE FROM transactions WHERE trade_id = ?;", tradeID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("trade ID %s not found", tradeID)
	}
	db.MarkDirty()
	return nil
}

// --- Symbols Operations ---

func (db *DB) GetAllSymbols() ([]string, error) {
	rows, err := db.Query("SELECT symbol FROM symbols ORDER BY symbol ASC;")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	symbols := []string{}
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			return nil, err
		}
		symbols = append(symbols, s)
	}
	return symbols, rows.Err()
}

func (db *DB) RecordSymbol(symbol string) error {
	sym := strings.ToUpper(strings.TrimSpace(symbol))
	if sym == "" {
		return nil
	}
	query := `INSERT INTO symbols (symbol, last_used) VALUES (?, CURRENT_TIMESTAMP)
	          ON CONFLICT(symbol) DO UPDATE SET last_used = CURRENT_TIMESTAMP;`
	_, err := db.Exec(query, sym)
	return err
}

// --- Symbol Mappings Operations ---

func (db *DB) GetSymbolMappings() ([]model.SymbolMapping, error) {
	query := "SELECT source_symbol, target_symbol, COALESCE(notes, ''), created_at FROM symbol_mappings ORDER BY source_symbol ASC;"
	rows, err := db.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := []model.SymbolMapping{}
	for rows.Next() {
		var m model.SymbolMapping
		if err := rows.Scan(&m.SourceSymbol, &m.TargetSymbol, &m.Notes, &m.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, m)
	}
	return list, rows.Err()
}

func (db *DB) AddSymbolMapping(sourceSymbol, targetSymbol, notes string) error {
	src := strings.ToUpper(strings.TrimSpace(sourceSymbol))
	tgt := strings.ToUpper(strings.TrimSpace(targetSymbol))
	if src == "" || tgt == "" {
		return fmt.Errorf("source and target symbols cannot be empty")
	}
	if src == tgt {
		return fmt.Errorf("source and target symbols cannot be identical")
	}

	query := `INSERT INTO symbol_mappings (source_symbol, target_symbol, notes) VALUES (?, ?, ?)
	          ON CONFLICT(source_symbol) DO UPDATE SET target_symbol = excluded.target_symbol, notes = excluded.notes;`
	_, err := db.Exec(query, src, tgt, notes)
	if err != nil {
		return err
	}
	_ = db.RecordSymbol(tgt)
	db.MarkDirty()
	return nil
}

func (db *DB) DeleteSymbolMapping(sourceSymbol string) error {
	src := strings.ToUpper(strings.TrimSpace(sourceSymbol))
	res, err := db.Exec("DELETE FROM symbol_mappings WHERE source_symbol = ?;", src)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("mapping for %s not found", src)
	}
	db.MarkDirty()
	return nil
}

func (db *DB) GetSymbolTradeCount(symbol string) (int, error) {
	sym := strings.ToUpper(strings.TrimSpace(symbol))
	var count int
	err := db.QueryRow("SELECT COUNT(*) FROM transactions WHERE UPPER(TRIM(symbol)) = ?;", sym).Scan(&count)
	return count, err
}

// --- P&L Adjustments Operations ---

func (db *DB) GetPnLAdjustments(accountID, symbol, cutoffDate string, limit int) ([]model.PnLAdjustment, error) {
	query := `
		SELECT adjustment_id, account_id, COALESCE(symbol, '') AS symbol,
		       adjustment_date, category, direction, amount,
		       COALESCE(notes, '') AS notes, created_at
		FROM pnl_adjustments
		WHERE 1=1
	`
	var args []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		query += " AND account_id = ?"
		args = append(args, accountID)
	}
	if symbol != "" {
		query += " AND UPPER(TRIM(symbol)) = ?"
		args = append(args, strings.ToUpper(strings.TrimSpace(symbol)))
	}
	if cutoffDate != "" {
		query += " AND adjustment_date <= ?"
		args = append(args, cutoffDate)
	}
	query += " ORDER BY adjustment_date DESC, created_at DESC"
	if limit > 0 {
		query += fmt.Sprintf(" LIMIT %d", limit)
	}
	query += ";"

	rows, err := db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	adjs := []model.PnLAdjustment{}
	for rows.Next() {
		var a model.PnLAdjustment
		var amtFloat float64
		if err := rows.Scan(
			&a.AdjustmentID, &a.AccountID, &a.Symbol,
			&a.AdjustmentDate, &a.Category, &a.Direction, &amtFloat,
			&a.Notes, &a.CreatedAt,
		); err != nil {
			return nil, err
		}
		a.Amount = decimal.NewFromFloat(amtFloat).Round(2).InexactFloat64()
		if a.Direction == "PROFIT" {
			a.SignedAmount = a.Amount
		} else {
			a.SignedAmount = -a.Amount
		}
		adjs = append(adjs, a)
	}
	return adjs, rows.Err()
}

func (db *DB) InsertPnLAdjustment(accountID string, amount decimal.Decimal, adjustmentDate, category, direction, symbol, notes string) (string, error) {
	adjID := fmt.Sprintf("ADJ_%s", uuid.New().String()[:8])
	category = strings.ToUpper(strings.TrimSpace(category))
	direction = strings.ToUpper(strings.TrimSpace(direction))
	sym := strings.ToUpper(strings.TrimSpace(symbol))

	query := `
		INSERT INTO pnl_adjustments (adjustment_id, account_id, symbol, adjustment_date, category, direction, amount, notes)
		VALUES (?, ?, NULLIF(?, ''), ?, ?, ?, ?, ?);
	`
	aFloat, _ := amount.Float64()
	_, err := db.Exec(query, adjID, accountID, sym, adjustmentDate, category, direction, aFloat, notes)
	if err != nil {
		return "", err
	}
	if sym != "" {
		_ = db.RecordSymbol(sym)
	}
	db.MarkDirty()
	return adjID, nil
}

func (db *DB) UpdatePnLAdjustment(adjustmentID, accountID string, amount decimal.Decimal, adjustmentDate, category, direction, symbol, notes string) error {
	category = strings.ToUpper(strings.TrimSpace(category))
	direction = strings.ToUpper(strings.TrimSpace(direction))
	sym := strings.ToUpper(strings.TrimSpace(symbol))

	query := `
		UPDATE pnl_adjustments
		SET account_id = ?, symbol = NULLIF(?, ''), adjustment_date = ?, category = ?, direction = ?, amount = ?, notes = ?
		WHERE adjustment_id = ?;
	`
	aFloat, _ := amount.Float64()
	res, err := db.Exec(query, accountID, sym, adjustmentDate, category, direction, aFloat, notes, adjustmentID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("adjustment ID %s not found", adjustmentID)
	}
	if sym != "" {
		_ = db.RecordSymbol(sym)
	}
	db.MarkDirty()
	return nil
}

func (db *DB) DeletePnLAdjustment(adjustmentID string) error {
	res, err := db.Exec("DELETE FROM pnl_adjustments WHERE adjustment_id = ?;", adjustmentID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("adjustment ID %s not found", adjustmentID)
	}
	db.MarkDirty()
	return nil
}

// AdjustmentsSummary contains totals for carried profits, losses, and charges.
type AdjustmentsSummary struct {
	TotalCarriedProfit decimal.Decimal
	TotalCarriedLoss   decimal.Decimal
	TotalBrokerage     decimal.Decimal
	TotalDividend      decimal.Decimal
	NetAdjustments     decimal.Decimal
	AdjustmentsCount   int
}

func (db *DB) GetAdjustmentsSummary(accountID, cutoffDate string) (AdjustmentsSummary, error) {
	summary := AdjustmentsSummary{
		TotalCarriedProfit: decimal.Zero,
		TotalCarriedLoss:   decimal.Zero,
		TotalBrokerage:     decimal.Zero,
		TotalDividend:      decimal.Zero,
		NetAdjustments:     decimal.Zero,
	}

	query := `
		SELECT category, direction, SUM(amount), COUNT(*)
		FROM pnl_adjustments
		WHERE 1=1
	`
	var args []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		query += " AND account_id = ?"
		args = append(args, accountID)
	}
	if cutoffDate != "" {
		query += " AND adjustment_date <= ?"
		args = append(args, cutoffDate)
	}
	query += " GROUP BY category, direction;"

	rows, err := db.Query(query, args...)
	if err != nil {
		return summary, err
	}
	defer rows.Close()

	for rows.Next() {
		var cat, dir string
		var sumAmt float64
		var count int
		if err := rows.Scan(&cat, &dir, &sumAmt, &count); err != nil {
			return summary, err
		}
		summary.AdjustmentsCount += count
		amt := decimal.NewFromFloat(sumAmt).Round(2)

		switch cat {
		case "CARRIED_FORWARD_PROFIT":
			summary.TotalCarriedProfit = summary.TotalCarriedProfit.Add(amt)
		case "CARRIED_FORWARD_LOSS":
			summary.TotalCarriedLoss = summary.TotalCarriedLoss.Add(amt)
		case "BROKERAGE_CHARGES", "DP_CHARGES":
			summary.TotalBrokerage = summary.TotalBrokerage.Add(amt)
		case "DIVIDEND_INCOME":
			summary.TotalDividend = summary.TotalDividend.Add(amt)
		}

		if dir == "PROFIT" {
			summary.NetAdjustments = summary.NetAdjustments.Add(amt)
		} else {
			summary.NetAdjustments = summary.NetAdjustments.Sub(amt)
		}
	}

	return summary, rows.Err()
}

// --- Dividends Operations ---

func (db *DB) GetDividends(accountID, symbol, startDate, endDate string, limit int) ([]model.Dividend, error) {
	query := `
		SELECT dividend_id, account_id, symbol, dividend_date,
		       quantity, dividend_per_share, amount,
		       COALESCE(isin, '') AS isin, COALESCE(remarks, '') AS remarks,
		       created_at
		FROM dividends
		WHERE 1=1
	`
	var args []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		query += " AND account_id = ?"
		args = append(args, accountID)
	}
	if symbol != "" {
		query += " AND UPPER(TRIM(symbol)) = ?"
		args = append(args, strings.ToUpper(strings.TrimSpace(symbol)))
	}
	if startDate != "" {
		s := strings.TrimSpace(startDate)
		if len(s) == 10 && s[4] == '-' && s[7] == '-' {
			s += " 00:00:00"
		}
		query += " AND dividend_date >= ?"
		args = append(args, s)
	}
	if endDate != "" {
		e := strings.TrimSpace(endDate)
		if len(e) == 10 && e[4] == '-' && e[7] == '-' {
			e += " 23:59:59"
		}
		query += " AND dividend_date <= ?"
		args = append(args, e)
	}
	query += " ORDER BY dividend_date DESC, created_at DESC"
	if limit > 0 {
		query += fmt.Sprintf(" LIMIT %d", limit)
	}
	query += ";"

	rows, err := db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	dividends := []model.Dividend{}
	for rows.Next() {
		var d model.Dividend
		var dpsFloat, amtFloat float64
		if err := rows.Scan(
			&d.DividendID, &d.AccountID, &d.Symbol, &d.DividendDate,
			&d.Quantity, &dpsFloat, &amtFloat,
			&d.ISIN, &d.Remarks, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		d.DividendPerShare = decimal.NewFromFloat(dpsFloat).Round(2).InexactFloat64()
		d.Amount = decimal.NewFromFloat(amtFloat).Round(2).InexactFloat64()
		dividends = append(dividends, d)
	}
	return dividends, rows.Err()
}

func (db *DB) InsertDividend(accountID, symbol, dividendDate string, amount decimal.Decimal, quantity int64, dps decimal.Decimal, isin, remarks string) (string, error) {
	divID := fmt.Sprintf("DIV_%s", uuid.New().String()[:8])
	sym := strings.ToUpper(strings.TrimSpace(symbol))

	query := `
		INSERT INTO dividends (dividend_id, account_id, symbol, dividend_date, quantity, dividend_per_share, amount, isin, remarks)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
	`
	amtFloat, _ := amount.Float64()
	dpsFloat, _ := dps.Float64()
	_, err := db.Exec(query, divID, accountID, sym, dividendDate, quantity, dpsFloat, amtFloat, isin, remarks)
	if err != nil {
		return "", err
	}
	_ = db.RecordSymbol(sym)
	db.MarkDirty()
	return divID, nil
}

func (db *DB) UpdateDividend(dividendID, accountID, symbol, dividendDate string, amount decimal.Decimal, quantity int64, dps decimal.Decimal, isin, remarks string) error {
	sym := strings.ToUpper(strings.TrimSpace(symbol))
	query := `
		UPDATE dividends
		SET account_id = ?, symbol = ?, dividend_date = ?, quantity = ?, dividend_per_share = ?, amount = ?, isin = ?, remarks = ?
		WHERE dividend_id = ?;
	`
	amtFloat, _ := amount.Float64()
	dpsFloat, _ := dps.Float64()
	res, err := db.Exec(query, accountID, sym, dividendDate, quantity, dpsFloat, amtFloat, isin, remarks, dividendID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("dividend ID %s not found", dividendID)
	}
	_ = db.RecordSymbol(sym)
	db.MarkDirty()
	return nil
}

func (db *DB) DeleteDividend(dividendID string) error {
	res, err := db.Exec("DELETE FROM dividends WHERE dividend_id = ?;", dividendID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("dividend ID %s not found", dividendID)
	}
	db.MarkDirty()
	return nil
}

func (db *DB) GetDividendsTotal(accountID, cutoffDate string) (decimal.Decimal, error) {
	query := "SELECT COALESCE(SUM(amount), 0) FROM dividends WHERE 1=1"
	var args []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		query += " AND account_id = ?"
		args = append(args, accountID)
	}
	if cutoffDate != "" {
		c := strings.TrimSpace(cutoffDate)
		if len(c) == 10 && c[4] == '-' && c[7] == '-' {
			c += " 23:59:59"
		}
		query += " AND dividend_date <= ?"
		args = append(args, c)
	}
	query += ";"

	var totalFloat float64
	err := db.QueryRow(query, args...).Scan(&totalFloat)
	if err != nil {
		return decimal.Zero, err
	}
	return decimal.NewFromFloat(totalFloat).Round(2), nil
}

func (db *DB) GetAllDividendsBySymbol(accountID, cutoffDate string) (map[string]decimal.Decimal, error) {
	query := `
		SELECT COALESCE(m.target_symbol, d.symbol) AS symbol, SUM(d.amount)
		FROM dividends d
		LEFT JOIN symbol_mappings m ON UPPER(TRIM(d.symbol)) = UPPER(TRIM(m.source_symbol))
		WHERE 1=1
	`
	var args []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		query += " AND d.account_id = ?"
		args = append(args, accountID)
	}
	if cutoffDate != "" {
		c := strings.TrimSpace(cutoffDate)
		if len(c) == 10 && c[4] == '-' && c[7] == '-' {
			c += " 23:59:59"
		}
		query += " AND d.dividend_date <= ?"
		args = append(args, c)
	}
	query += " GROUP BY COALESCE(m.target_symbol, d.symbol);"

	rows, err := db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make(map[string]decimal.Decimal)
	for rows.Next() {
		var sym string
		var sumAmt float64
		if err := rows.Scan(&sym, &sumAmt); err != nil {
			return nil, err
		}
		result[sym] = decimal.NewFromFloat(sumAmt).Round(2)
	}
	return result, rows.Err()
}

// DatabaseInfo provides details on the active database location, size, schema version, and row counts.
type DatabaseInfo struct {
	Path             string `json:"path"`
	FileSize         string `json:"file_size"`
	FileSizeBytes    int64  `json:"file_size_bytes"`
	LastModified     string `json:"last_modified"`
	SchemaVersion    int    `json:"schema_version"`
	AccountsCount    int    `json:"accounts_count"`
	TradesCount      int    `json:"trades_count"`
	DividendsCount   int    `json:"dividends_count"`
	AdjustmentsCount int    `json:"adjustments_count"`
}

// GetDatabaseInfo inspects the active database file and collects runtime metrics.
func (db *DB) GetDatabaseInfo() (*DatabaseInfo, error) {
	info := &DatabaseInfo{
		Path: db.Path,
	}

	fi, err := os.Stat(db.Path)
	if err == nil {
		info.FileSizeBytes = fi.Size()
		info.LastModified = fi.ModTime().Format("2006-01-02 15:04:05")
		if fi.Size() < 1024 {
			info.FileSize = fmt.Sprintf("%d B", fi.Size())
		} else if fi.Size() < 1024*1024 {
			info.FileSize = fmt.Sprintf("%.1f KB", float64(fi.Size())/1024.0)
		} else {
			info.FileSize = fmt.Sprintf("%.2f MB", float64(fi.Size())/(1024.0*1024.0))
		}
	} else {
		info.FileSize = "Unknown"
		info.LastModified = "N/A"
	}

	if v, err := db.GetSchemaVersion(); err == nil {
		info.SchemaVersion = v
	}
	_ = db.QueryRow("SELECT COUNT(*) FROM accounts;").Scan(&info.AccountsCount)
	_ = db.QueryRow("SELECT COUNT(*) FROM transactions;").Scan(&info.TradesCount)
	_ = db.QueryRow("SELECT COUNT(*) FROM dividends;").Scan(&info.DividendsCount)
	_ = db.QueryRow("SELECT COUNT(*) FROM pnl_adjustments;").Scan(&info.AdjustmentsCount)

	return info, nil
}

// Backup creates a clean, single-file atomic snapshot of the database using VACUUM INTO
// (falling back to checkpoint + file copy if VACUUM INTO is unavailable).
func (db *DB) Backup(destPath string) error {
	if err := os.MkdirAll(filepath.Dir(destPath), 0755); err != nil {
		return err
	}

	// VACUUM INTO requires the destination file not to exist; write to a temp file and rename atomically.
	tmpDest := destPath + ".tmp"
	_ = os.Remove(tmpDest)

	_, _ = db.Exec("PRAGMA wal_checkpoint(TRUNCATE);")
	if _, err := db.Exec("VACUUM INTO ?;", tmpDest); err == nil {
		if renameErr := os.Rename(tmpDest, destPath); renameErr != nil {
			_ = os.Remove(tmpDest)
			return fmt.Errorf("failed to finalize backup file: %w", renameErr)
		}
		return nil
	}
	_ = os.Remove(tmpDest)

	// Fallback: checkpoint + direct copy
	src, err := os.Open(db.Path)
	if err != nil {
		return fmt.Errorf("failed to open source db: %w", err)
	}
	defer src.Close()

	dst, err := os.Create(destPath)
	if err != nil {
		return fmt.Errorf("failed to create destination backup: %w", err)
	}

	if _, err := io.Copy(dst, src); err != nil {
		dst.Close()
		return fmt.Errorf("failed to copy database: %w", err)
	}
	return dst.Close()
}

// Restore overwrites the current database from a selected backup snapshot with validation,
// automatic forward schema migration, and rollback on failure.
func (db *DB) Restore(sourceBackupPath string) error {
	srcInfo, err := os.Stat(sourceBackupPath)
	if err != nil || srcInfo.IsDir() {
		return fmt.Errorf("invalid source backup file: %s", sourceBackupPath)
	}

	// Validate it's a valid SQLite database with accounts table, passing integrity_check, and compatible schema version.
	testConn, err := sql.Open("sqlite", sourceBackupPath)
	if err != nil {
		return fmt.Errorf("failed to open backup database: %w", err)
	}
	var count int
	err = testConn.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='accounts';").Scan(&count)
	if err != nil || count == 0 {
		testConn.Close()
		return fmt.Errorf("backup file is not a valid Stock ACB database (missing accounts table)")
	}
	var integrity string
	if err := testConn.QueryRow("PRAGMA integrity_check;").Scan(&integrity); err != nil || !strings.EqualFold(strings.TrimSpace(integrity), "ok") {
		testConn.Close()
		return fmt.Errorf("backup database failed integrity check: %v %s", err, integrity)
	}
	var backupVersion int
	if err := testConn.QueryRow("PRAGMA user_version;").Scan(&backupVersion); err == nil && backupVersion > LatestSchemaVersion {
		testConn.Close()
		return fmt.Errorf("backup schema version (%d) is newer than supported (%d); please upgrade the app first", backupVersion, LatestSchemaVersion)
	}
	testConn.Close()

	// Create safety snapshot of current database if it exists before overwriting
	timestamp := time.Now().Format("20060102_150405")
	backupDir := filepath.Join(filepath.Dir(db.Path), "backups")
	_ = os.MkdirAll(backupDir, 0755)
	safetyBackup := filepath.Join(backupDir, fmt.Sprintf("pre_restore_%s.db", timestamp))
	hasExistingDB := false
	if _, statErr := os.Stat(db.Path); statErr == nil {
		hasExistingDB = true
		if db.DB != nil {
			if err := db.Backup(safetyBackup); err != nil {
				return fmt.Errorf("failed to create safety backup before restore: %w", err)
			}
		} else if err := copyFileContents(db.Path, safetyBackup); err != nil {
			return fmt.Errorf("failed to copy existing database before restore: %w", err)
		}
	}

	// Flush and close current connection if open
	if db.DB != nil {
		_, _ = db.Exec("PRAGMA wal_checkpoint(TRUNCATE);")
		_ = db.Close()
		db.DB = nil
	}

	if err := os.MkdirAll(filepath.Dir(db.Path), 0755); err != nil {
		return fmt.Errorf("failed to create database directory: %w", err)
	}

	if err := copyFileContents(sourceBackupPath, db.Path); err != nil {
		if hasExistingDB {
			_ = db.reopenWithPragmas()
		}
		return err
	}
	_ = os.Remove(db.Path + "-wal")
	_ = os.Remove(db.Path + "-shm")

	if err := db.reopenWithPragmas(); err != nil {
		return fmt.Errorf("failed to reopen restored database: %w", err)
	}

	// Ensure older backup schemas are upgraded cleanly to LatestSchemaVersion
	if err := db.InitSchema(); err != nil {
		// Roll back to pre-restore snapshot if one existed
		_ = db.Close()
		db.DB = nil
		if hasExistingDB {
			_ = copyFileContents(safetyBackup, db.Path)
			_ = os.Remove(db.Path + "-wal")
			_ = os.Remove(db.Path + "-shm")
			_ = db.reopenWithPragmas()
		}
		return fmt.Errorf("restored backup migration failed (reverted to previous state): %w", err)
	}

	db.MarkDirty()
	return nil
}

func (db *DB) reopenWithPragmas() error {
	conn, err := sql.Open("sqlite", db.Path)
	if err != nil {
		return err
	}
	conn.SetMaxOpenConns(10)
	conn.SetMaxIdleConns(5)
	conn.SetConnMaxLifetime(time.Hour)
	if err := applyPragmas(conn); err != nil {
		conn.Close()
		return err
	}
	db.DB = conn
	return nil
}

func copyFileContents(srcPath, dstPath string) error {
	src, err := os.Open(srcPath)
	if err != nil {
		return fmt.Errorf("failed to read source file: %w", err)
	}
	defer src.Close()

	dst, err := os.Create(dstPath)
	if err != nil {
		return fmt.Errorf("failed to write destination file: %w", err)
	}
	if _, err := io.Copy(dst, src); err != nil {
		dst.Close()
		return fmt.Errorf("failed to copy file contents: %w", err)
	}
	return dst.Close()
}

