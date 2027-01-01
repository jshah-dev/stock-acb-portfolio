package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	goruntime "runtime"
	"strings"
	"sync"
	"time"

	"github.com/shopspring/decimal"
	"github.com/wailsapp/wails/v2/pkg/runtime"

	"stock-acb-tracker/pkg/autobackup"
	"stock-acb-tracker/pkg/config"
	"stock-acb-tracker/pkg/db"
	"stock-acb-tracker/pkg/engine"
	"stock-acb-tracker/pkg/exporter"
	"stock-acb-tracker/pkg/migrator"
	"stock-acb-tracker/pkg/model"
	"stock-acb-tracker/pkg/parsers"
)

// StartupStatus reports database health, schema version, and legacy V1 database discovery.
type StartupStatus struct {
	Ready             bool     `json:"ready"`
	DBPath            string   `json:"db_path"`
	SchemaVersion     int      `json:"schema_version"`
	Error             string   `json:"error,omitempty"`
	DefaultLegacyPath string   `json:"default_legacy_path"`
	LegacyDBsFound    []string `json:"legacy_dbs_found"`
	IsFreshEmptyDB    bool     `json:"is_fresh_empty_db"`
}

// App is the central controller exposing methods to the React frontend via Wails.
type App struct {
	ctx           context.Context
	db            *db.DB
	dbPath        string
	dbInitError   string
	engine        *engine.Engine
	exporter      *exporter.Exporter
	zerodhaParser *parsers.ZerodhaParser
	autoBackup    *autobackup.Manager

	mu               sync.Mutex
	pendingTrades    []model.Transaction
	pendingDividends []model.Dividend
}

// NewApp creates a new App application struct without silently falling back to a blank or in-memory DB.
func NewApp() *App {
	dbPath := config.GetActiveDBPath()
	zp := parsers.NewZerodhaParser()

	app := &App{
		dbPath:        dbPath,
		zerodhaParser: zp,
	}
	app.autoBackup = autobackup.NewManager(
		func() *db.DB { return app.db },
		config.LoadConfig,
		config.SaveConfig,
		func(status autobackup.Status) {
			if app.ctx != nil {
				runtime.EventsEmit(app.ctx, "autobackup:status", status)
			}
		},
	)

	database, err := db.Open(dbPath)
	if err != nil {
		app.dbInitError = err.Error()
		return app
	}

	eng := engine.New(database)
	exp := exporter.New(database, eng)

	app.db = database
	app.dbPath = database.Path
	app.engine = eng
	app.exporter = exp
	return app
}

func (a *App) requireDB() error {
	if a.db == nil {
		if a.dbInitError != "" {
			return fmt.Errorf("database unavailable (%s): %s", a.dbPath, a.dbInitError)
		}
		return fmt.Errorf("database is not initialized")
	}
	return nil
}

// Startup is called when the app starts. The context is saved so we can call the runtime methods.
func (a *App) Startup(ctx context.Context) {
	a.ctx = ctx
	setPlatformDockIcon()
	runtime.OnFileDrop(ctx, func(x, y int, paths []string) {
		runtime.EventsEmit(ctx, "wails:file-drop", paths)
	})
	if a.autoBackup != nil {
		a.autoBackup.Start(ctx)
	}
}

// Shutdown flushes WAL frames and closes the SQLite connection cleanly on exit.
func (a *App) Shutdown(ctx context.Context) {
	if a.autoBackup != nil {
		a.autoBackup.Stop()
	}
	if a.db != nil {
		_ = a.db.CheckpointAndClose()
	}
}

// GetStartupStatus returns database readiness, schema version, and any detected V1 Python databases.
func (a *App) GetStartupStatus() StartupStatus {
	status := StartupStatus{
		Ready:             a.db != nil,
		DBPath:            a.dbPath,
		Error:             a.dbInitError,
		DefaultLegacyPath: config.GetDefaultLegacyPythonDBPath(),
		LegacyDBsFound:    config.DiscoverLegacyPythonDBs(),
	}
	if a.db != nil {
		if info, err := a.db.GetDatabaseInfo(); err == nil {
			status.SchemaVersion = info.SchemaVersion
			status.IsFreshEmptyDB = info.TradesCount == 0 && info.DividendsCount == 0 && info.AdjustmentsCount == 0
		}
	}
	return status
}

// RetryOpenDatabase attempts to reopen the configured database after resolving a transient error or file lock.
func (a *App) RetryOpenDatabase() error {
	if a.db != nil {
		return nil
	}
	database, err := db.Open(a.dbPath)
	if err != nil {
		a.dbInitError = err.Error()
		return err
	}
	a.db = database
	a.dbInitError = ""
	a.engine = engine.New(database)
	a.exporter = exporter.New(database, a.engine)
	return nil
}

// buildFileFilters returns OS-safe Wails file filters.
// On macOS, Wails v2.17 passes Pattern "*.*" to UTType.typeWithFilenameExtension:"*",
// which returns nil and breaks NSOpenPanel/NSSavePanel. For database files on macOS we omit
// Filters entirely so .db/.sqlite/.sqlite3/.bak files are always selectable.
func buildFileFilters(filterType string, isSave bool) []runtime.FileFilter {
	isDarwin := goruntime.GOOS == "darwin"

	switch filterType {
	case "trades":
		filters := []runtime.FileFilter{
			{DisplayName: "Tradebook / Excel Files (*.xlsx;*.csv)", Pattern: "*.xlsx;*.csv"},
		}
		if !isDarwin {
			filters = append(filters, runtime.FileFilter{DisplayName: "All Files (*.*)", Pattern: "*.*"})
		}
		return filters
	case "dividends":
		filters := []runtime.FileFilter{
			{DisplayName: "Dividend Statements (*.xlsx;*.csv)", Pattern: "*.xlsx;*.csv"},
		}
		if !isDarwin {
			filters = append(filters, runtime.FileFilter{DisplayName: "All Files (*.*)", Pattern: "*.*"})
		}
		return filters
	case "database":
		if isSave {
			filters := []runtime.FileFilter{
				{DisplayName: "SQLite Database (*.db)", Pattern: "*.db"},
			}
			if !isDarwin {
				filters = append(filters, runtime.FileFilter{DisplayName: "All Files (*.*)", Pattern: "*.*"})
			}
			return filters
		}
		if isDarwin {
			return nil
		}
		return []runtime.FileFilter{
			{DisplayName: "SQLite Database (*.db;*.sqlite;*.sqlite3)", Pattern: "*.db;*.sqlite;*.sqlite3"},
			{DisplayName: "All Files (*.*)", Pattern: "*.*"},
		}
	default:
		filters := []runtime.FileFilter{
			{DisplayName: "Supported Files (*.xlsx;*.csv;*.db)", Pattern: "*.xlsx;*.csv;*.db"},
		}
		if !isDarwin {
			filters = append(filters, runtime.FileFilter{DisplayName: "All Files (*.*)", Pattern: "*.*"})
		}
		return filters
	}
}

func resolveDefaultDatabaseDir() string {
	var candidates []string
	for _, p := range config.DiscoverLegacyPythonDBs() {
		candidates = append(candidates, filepath.Dir(p))
	}
	if def := config.GetDefaultLegacyPythonDBPath(); def != "" {
		candidates = append(candidates, filepath.Dir(def))
	}
	if home, err := os.UserHomeDir(); err == nil {
		candidates = append(candidates, home)
	}
	for _, dir := range candidates {
		if info, err := os.Stat(dir); err == nil && info.IsDir() {
			return dir
		}
	}
	return ""
}

// SelectFiles prompts the user with the native macOS/Windows file chooser dialog to pick one or more files.
func (a *App) SelectFiles(title string, filterType string) ([]string, error) {
	opts := runtime.OpenDialogOptions{
		Title:           title,
		Filters:         buildFileFilters(filterType, false),
		ShowHiddenFiles: filterType == "database",
	}
	if filterType == "database" {
		opts.DefaultDirectory = resolveDefaultDatabaseDir()
	}
	return runtime.OpenMultipleFilesDialog(a.ctx, opts)
}

// SelectFile prompts the user with the native macOS/Windows file chooser dialog.
func (a *App) SelectFile(title string, filterType string) (string, error) {
	opts := runtime.OpenDialogOptions{
		Title:           title,
		Filters:         buildFileFilters(filterType, false),
		ShowHiddenFiles: filterType == "database",
	}
	if filterType == "database" {
		opts.DefaultDirectory = resolveDefaultDatabaseDir()
	}
	return runtime.OpenFileDialog(a.ctx, opts)
}

// --- Holdings & Summary ---

func (a *App) GetHoldings(accountID, cutoffDate string, includeClosed, includeDividends bool) ([]model.Holding, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.engine.GetHoldings(accountID, cutoffDate, includeClosed, includeDividends)
}

func (a *App) GetPortfolioSummary(accountID, cutoffDate string, includeDividends bool) (*model.PortfolioSummary, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	holdings, err := a.engine.GetHoldings(accountID, cutoffDate, true, includeDividends)
	if err != nil {
		return nil, err
	}
	return a.engine.GetPortfolioSummary(holdings, accountID, cutoffDate, includeDividends)
}

// --- Accounts ---

func (a *App) GetAccounts() ([]model.Account, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.db.GetAccounts()
}

func (a *App) AddAccount(accountID, userName, broker string) (*model.Account, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.db.AddAccount(accountID, userName, broker)
}

func (a *App) UpdateAccount(oldAccountID, newAccountID, newUserName, newBroker string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	return a.db.UpdateAccount(oldAccountID, newAccountID, newUserName, newBroker)
}

func (a *App) DeleteAccount(accountID string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	return a.db.DeleteAccount(accountID)
}

// --- Transactions ---

func (a *App) GetAllTransactions(accountID string) ([]model.Transaction, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.db.GetAllTransactions(accountID)
}

func (a *App) InsertManualTransaction(accountID, symbol, transactionType string, quantity int64, price float64, tradeDate, notes string) (string, error) {
	if err := a.requireDB(); err != nil {
		return "", err
	}
	pDec := decimal.NewFromFloat(price).Round(2)
	return a.db.InsertManualTransaction(accountID, symbol, transactionType, quantity, pDec, tradeDate, notes)
}

func (a *App) UpdateTransaction(tradeID, accountID, symbol, transactionType string, quantity int64, price float64, tradeDate, notes string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	pDec := decimal.NewFromFloat(price).Round(2)
	return a.db.UpdateTransaction(tradeID, accountID, symbol, transactionType, quantity, pDec, tradeDate, notes)
}

func (a *App) DeleteTransaction(tradeID string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	return a.db.DeleteTransaction(tradeID)
}

// --- Symbol Mappings ---

func (a *App) GetSymbolMappings() ([]model.SymbolMapping, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.db.GetSymbolMappings()
}

func (a *App) AddSymbolMapping(sourceSymbol, targetSymbol, notes string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	return a.db.AddSymbolMapping(sourceSymbol, targetSymbol, notes)
}

func (a *App) DeleteSymbolMapping(sourceSymbol string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	return a.db.DeleteSymbolMapping(sourceSymbol)
}

// --- P&L Adjustments ---

func (a *App) GetPnLAdjustments(accountID, symbol, cutoffDate string, limit int) ([]model.PnLAdjustment, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.db.GetPnLAdjustments(accountID, symbol, cutoffDate, limit)
}

func (a *App) InsertPnLAdjustment(accountID string, amount float64, adjustmentDate, category, direction, symbol, notes string) (string, error) {
	if err := a.requireDB(); err != nil {
		return "", err
	}
	amtDec := decimal.NewFromFloat(amount).Round(2)
	return a.db.InsertPnLAdjustment(accountID, amtDec, adjustmentDate, category, direction, symbol, notes)
}

func (a *App) UpdatePnLAdjustment(adjustmentID, accountID string, amount float64, adjustmentDate, category, direction, symbol, notes string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	amtDec := decimal.NewFromFloat(amount).Round(2)
	return a.db.UpdatePnLAdjustment(adjustmentID, accountID, amtDec, adjustmentDate, category, direction, symbol, notes)
}

func (a *App) DeletePnLAdjustment(adjustmentID string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	return a.db.DeletePnLAdjustment(adjustmentID)
}

// --- Dividends ---

func (a *App) GetDividends(accountID, symbol, startDate, endDate string, limit int) ([]model.Dividend, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.db.GetDividends(accountID, symbol, startDate, endDate, limit)
}

func (a *App) InsertDividend(accountID, symbol, dividendDate string, amount float64, quantity int64, dps float64, isin, remarks string) (string, error) {
	if err := a.requireDB(); err != nil {
		return "", err
	}
	amtDec := decimal.NewFromFloat(amount).Round(2)
	dpsDec := decimal.NewFromFloat(dps).Round(2)
	return a.db.InsertDividend(accountID, symbol, dividendDate, amtDec, quantity, dpsDec, isin, remarks)
}

func (a *App) UpdateDividend(dividendID, accountID, symbol, dividendDate string, amount float64, quantity int64, dps float64, isin, remarks string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	amtDec := decimal.NewFromFloat(amount).Round(2)
	dpsDec := decimal.NewFromFloat(dps).Round(2)
	return a.db.UpdateDividend(dividendID, accountID, symbol, dividendDate, amtDec, quantity, dpsDec, isin, remarks)
}

func (a *App) DeleteDividend(dividendID string) error {
	if err := a.requireDB(); err != nil {
		return err
	}
	return a.db.DeleteDividend(dividendID)
}

// --- Python Migration Wizard ---

func (a *App) InspectPythonDatabase(pythonDBPath string) (*migrator.MigrationPreview, error) {
	return migrator.InspectPythonDB(pythonDBPath)
}

func (a *App) MigrateFromPython(pythonDBPath string) (*migrator.MigrationResult, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return migrator.MigrateFromPythonDB(pythonDBPath, a.db)
}

// --- Broker Ingestion ---

func (a *App) ParseTradebookFiles(filePaths []string, accountID string) (*model.IngestionResult, error) {
	if len(filePaths) == 0 {
		return nil, fmt.Errorf("no tradebook files provided")
	}

	var combinedResult model.IngestionResult
	var allTxs []model.Transaction
	seenTradeIDs := make(map[string]bool)

	// Pre-load existing trades for this account from db to check duplicates
	existingTxs, _ := a.db.GetAllTransactions(accountID)
	for _, tx := range existingTxs {
		seenTradeIDs[tx.TradeID] = true
	}

	var fileNames []string
	symbolsMap := make(map[string]bool)

	for _, fp := range filePaths {
		cleanPath := strings.TrimSpace(fp)
		if cleanPath == "" {
			continue
		}
		fileNames = append(fileNames, filepath.Base(cleanPath))
		res, txs, err := a.zerodhaParser.ParseTrades(cleanPath, accountID, a.db)
		if err != nil {
			return nil, fmt.Errorf("error parsing %s: %w", filepath.Base(cleanPath), err)
		}

		combinedResult.TotalRows += res.TotalRows
		combinedResult.DuplicateRows += res.DuplicateRows

		for _, tx := range txs {
			if seenTradeIDs[tx.TradeID] {
				combinedResult.DuplicateRows++
				continue
			}
			seenTradeIDs[tx.TradeID] = true
			allTxs = append(allTxs, tx)
			symbolsMap[tx.Symbol] = true

			if combinedResult.DateRangeStart == "" || tx.TradeDate < combinedResult.DateRangeStart {
				combinedResult.DateRangeStart = tx.TradeDate
			}
			if combinedResult.DateRangeEnd == "" || tx.TradeDate > combinedResult.DateRangeEnd {
				combinedResult.DateRangeEnd = tx.TradeDate
			}
		}
	}

	combinedResult.FileName = strings.Join(fileNames, ", ")
	combinedResult.AccountID = accountID
	combinedResult.ValidRows = len(allTxs)
	for sym := range symbolsMap {
		combinedResult.Symbols = append(combinedResult.Symbols, sym)
	}

	a.mu.Lock()
	a.pendingTrades = allTxs
	a.mu.Unlock()

	return &combinedResult, nil
}

func (a *App) ParseTradebookFile(filePath, accountID string) (*model.IngestionResult, error) {
	return a.ParseTradebookFiles([]string{filePath}, accountID)
}

func (a *App) CommitPendingTrades() (int, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.pendingTrades) == 0 {
		return 0, nil
	}
	count, err := a.zerodhaParser.CommitTrades(a.pendingTrades, a.db)
	if err == nil {
		a.pendingTrades = nil
	}
	return count, err
}

func (a *App) ParseDividendFiles(filePaths []string, accountID string) (*model.IngestionResult, error) {
	if len(filePaths) == 0 {
		return nil, fmt.Errorf("no dividend files provided")
	}

	var combinedResult model.IngestionResult
	var allDivs []model.Dividend
	seenDivIDs := make(map[string]bool)

	// Pre-load existing dividends for this account to check duplicates
	existingDivs, _ := a.db.GetDividends(accountID, "", "", "", 0)
	for _, div := range existingDivs {
		seenDivIDs[div.DividendID] = true
	}

	var fileNames []string
	symbolsMap := make(map[string]bool)

	for _, fp := range filePaths {
		cleanPath := strings.TrimSpace(fp)
		if cleanPath == "" {
			continue
		}
		fileNames = append(fileNames, filepath.Base(cleanPath))
		res, divs, err := a.zerodhaParser.ParseDividends(cleanPath, accountID, a.db)
		if err != nil {
			return nil, fmt.Errorf("error parsing %s: %w", filepath.Base(cleanPath), err)
		}

		combinedResult.TotalRows += res.TotalRows
		combinedResult.DuplicateRows += res.DuplicateRows

		for _, div := range divs {
			if seenDivIDs[div.DividendID] {
				combinedResult.DuplicateRows++
				continue
			}
			seenDivIDs[div.DividendID] = true
			allDivs = append(allDivs, div)
			symbolsMap[div.Symbol] = true

			if combinedResult.DateRangeStart == "" || div.DividendDate < combinedResult.DateRangeStart {
				combinedResult.DateRangeStart = div.DividendDate
			}
			if combinedResult.DateRangeEnd == "" || div.DividendDate > combinedResult.DateRangeEnd {
				combinedResult.DateRangeEnd = div.DividendDate
			}
		}
	}

	combinedResult.FileName = strings.Join(fileNames, ", ")
	combinedResult.AccountID = accountID
	combinedResult.ValidRows = len(allDivs)
	for sym := range symbolsMap {
		combinedResult.Symbols = append(combinedResult.Symbols, sym)
	}

	a.mu.Lock()
	a.pendingDividends = allDivs
	a.mu.Unlock()

	return &combinedResult, nil
}

func (a *App) ParseDividendFile(filePath, accountID string) (*model.IngestionResult, error) {
	return a.ParseDividendFiles([]string{filePath}, accountID)
}

func (a *App) CommitPendingDividends() (int, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.pendingDividends) == 0 {
		return 0, nil
	}
	count, err := a.zerodhaParser.CommitDividends(a.pendingDividends, a.db)
	if err == nil {
		a.pendingDividends = nil
	}
	return count, err
}

// --- Excel Export ---

// ExportExcel prompts the user with the native Save dialog and writes the styled Excel report.
func (a *App) ExportExcel(cutoffDate string, includeClosed bool) (string, error) {
	timestamp := time.Now().Format("20060102_150405")
	defaultFilename := fmt.Sprintf("StockACB_Portfolio_Report_%s.xlsx", timestamp)

	savePath, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Save Excel Portfolio Report",
		DefaultFilename: defaultFilename,
		Filters: []runtime.FileFilter{
			{DisplayName: "Excel Spreadsheet (*.xlsx)", Pattern: "*.xlsx"},
		},
	})
	if err != nil {
		return "", err
	}
	if savePath == "" {
		return "", nil // User cancelled
	}

	return a.exporter.ExportToExcel(savePath, cutoffDate, includeClosed)
}

// RevealInFinder reveals the given file path in Finder (macOS), File Explorer (Windows), or file manager (Linux).
func (a *App) RevealInFinder(filePath string) error {
	if filePath == "" {
		return nil
	}
	clean := filepath.Clean(filePath)
	switch goruntime.GOOS {
	case "windows":
		return exec.Command("explorer", "/select,"+clean).Start()
	case "darwin":
		return exec.Command("open", "-R", clean).Start()
	default:
		return exec.Command("xdg-open", filepath.Dir(clean)).Start()
	}
}

// GetDatabaseInfo returns active storage metrics, schema version, and row counts.
func (a *App) GetDatabaseInfo() (*db.DatabaseInfo, error) {
	if err := a.requireDB(); err != nil {
		return nil, err
	}
	return a.db.GetDatabaseInfo()
}

// BackupDatabase prompts the user with the native Save dialog and creates an atomic snapshot of the SQLite database.
func (a *App) BackupDatabase() (string, error) {
	if err := a.requireDB(); err != nil {
		return "", err
	}
	timestamp := time.Now().Format("20060102_150405")
	defaultFilename := fmt.Sprintf("portfolio_backup_%s.db", timestamp)

	savePath, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Save Database Backup Snapshot",
		DefaultFilename: defaultFilename,
		Filters:         buildFileFilters("database", true),
	})
	if err != nil {
		return "", err
	}
	if savePath == "" {
		return "", nil // User cancelled
	}

	if err := a.db.Backup(savePath); err != nil {
		return "", err
	}
	return savePath, nil
}

// RestoreDatabase prompts the user with the native Open dialog and restores from a selected backup file.
// Also works in recovery mode if the active database failed to open on startup.
func (a *App) RestoreDatabase() (string, error) {
	openPath, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:           "Select Backup Database to Restore",
		Filters:         buildFileFilters("database", false),
		ShowHiddenFiles: true,
	})
	if err != nil {
		return "", err
	}
	if openPath == "" {
		return "", nil // User cancelled
	}

	if a.db == nil {
		target := &db.DB{Path: a.dbPath}
		if err := target.Restore(openPath); err != nil {
			return "", err
		}
		a.db = target
		a.dbInitError = ""
	} else {
		if err := a.db.Restore(openPath); err != nil {
			return "", err
		}
	}

	// Reinitialize calculation engine with restored database handle
	a.engine = engine.New(a.db)
	a.exporter = exporter.New(a.db, a.engine)

	return openPath, nil
}

// --- Automatic Cloud-Folder Sync Backup ---

func (a *App) GetAutoBackupStatus() autobackup.Status {
	return a.autoBackup.GetStatus()
}

func (a *App) SaveAutoBackupSettings(enabled bool, backupDir string, intervalMinutes int, retentionCount int, backupOnExit bool) (autobackup.Status, error) {
	return a.autoBackup.SaveSettings(enabled, backupDir, intervalMinutes, retentionCount, backupOnExit)
}

func (a *App) SelectBackupDirectory() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Select Google Drive / Sync Folder for Automatic Backups",
	})
}

func (a *App) TriggerAutoBackupNow() (autobackup.Status, error) {
	return a.autoBackup.RunOnce(true)
}

