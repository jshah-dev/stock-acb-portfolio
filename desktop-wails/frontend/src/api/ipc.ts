import {
  Account,
  AutoBackupStatus,
  DatabaseInfo,
  Dividend,
  Holding,
  IngestionResult,
  MigrationPreview,
  MigrationResult,
  PnLAdjustment,
  PortfolioSummary,
  StartupStatus,
  SymbolMapping,
  Transaction,
} from '../types/models';

declare global {
  interface Window {
    go?: {
      main?: {
        App?: {
          GetHoldings: (accountID: string, cutoffDate: string, includeClosed: boolean, includeDividends: boolean) => Promise<Holding[]>;
          GetPortfolioSummary: (accountID: string, cutoffDate: string, includeDividends: boolean) => Promise<PortfolioSummary>;
          GetAccounts: () => Promise<Account[]>;
          AddAccount: (accountID: string, userName: string, broker: string) => Promise<Account>;
          UpdateAccount: (oldID: string, newID: string, name: string, broker: string) => Promise<void>;
          DeleteAccount: (accountID: string) => Promise<void>;
          GetAllTransactions: (accountID: string) => Promise<Transaction[]>;
          InsertManualTransaction: (accountID: string, symbol: string, trType: string, qty: number, price: number, date: string, notes: string) => Promise<string>;
          UpdateTransaction: (tradeID: string, accountID: string, symbol: string, trType: string, qty: number, price: number, date: string, notes: string) => Promise<void>;
          DeleteTransaction: (tradeID: string) => Promise<void>;
          GetSymbolMappings: () => Promise<SymbolMapping[]>;
          AddSymbolMapping: (src: string, tgt: string, notes: string) => Promise<void>;
          DeleteSymbolMapping: (src: string) => Promise<void>;
          GetPnLAdjustments: (accountID: string, symbol: string, cutoffDate: string, limit: number) => Promise<PnLAdjustment[]>;
          InsertPnLAdjustment: (accountID: string, amount: number, date: string, category: string, direction: string, symbol: string, notes: string) => Promise<string>;
          UpdatePnLAdjustment: (adjID: string, accountID: string, amount: number, date: string, category: string, direction: string, symbol: string, notes: string) => Promise<void>;
          DeletePnLAdjustment: (adjID: string) => Promise<void>;
          GetDividends: (accountID: string, symbol: string, start: string, end: string, limit: number) => Promise<Dividend[]>;
          InsertDividend: (accountID: string, symbol: string, date: string, amount: number, qty: number, dps: number, isin: string, remarks: string) => Promise<string>;
          UpdateDividend: (divID: string, accountID: string, symbol: string, date: string, amount: number, qty: number, dps: number, isin: string, remarks: string) => Promise<void>;
          DeleteDividend: (divID: string) => Promise<void>;
          InspectPythonDatabase: (dbPath: string) => Promise<MigrationPreview>;
          MigrateFromPython: (dbPath: string) => Promise<MigrationResult>;
          ParseTradebookFile: (filePath: string, accountID: string) => Promise<IngestionResult>;
          ParseTradebookFiles: (filePaths: string[], accountID: string) => Promise<IngestionResult>;
          CommitPendingTrades: () => Promise<number>;
          ParseDividendFile: (filePath: string, accountID: string) => Promise<IngestionResult>;
          ParseDividendFiles: (filePaths: string[], accountID: string) => Promise<IngestionResult>;
          CommitPendingDividends: () => Promise<number>;
          ExportExcel: (cutoffDate: string, includeClosed: boolean) => Promise<string>;
          RevealInFinder: (filePath: string) => Promise<void>;
          SelectFile: (title: string, filterType: string) => Promise<string>;
          SelectFiles: (title: string, filterType: string) => Promise<string[]>;
          GetDatabaseInfo: () => Promise<DatabaseInfo>;
          GetStartupStatus: () => Promise<StartupStatus>;
          RetryOpenDatabase: () => Promise<void>;
          BackupDatabase: () => Promise<string>;
          RestoreDatabase: () => Promise<string>;
          GetAutoBackupStatus: () => Promise<AutoBackupStatus>;
          SaveAutoBackupSettings: (
            enabled: boolean,
            backupDir: string,
            intervalMinutes: number,
            retentionCount: number,
            backupOnExit: boolean,
          ) => Promise<AutoBackupStatus>;
          SelectBackupDirectory: () => Promise<string>;
          TriggerAutoBackupNow: () => Promise<AutoBackupStatus>;
        };
      };
    };
    runtime?: {
      EventsOn: (eventName: string, callback: (...args: any[]) => void) => () => void;
      EventsOff: (eventName: string) => void;
    };
  }
}

const getApp = () => {
  if (typeof window !== 'undefined' && window.go?.main?.App) {
    return window.go.main.App;
  }
  return null;
};

// Fallback mock accounts for browser dev mode
const mockAccounts: Account[] = [
  { account_id: 'ZERODHA_DAD', user_name: "Father's Zerodha", broker: 'Zerodha', created_at: '2024-01-01', transaction_count: 42 },
  { account_id: 'ZERODHA_SELF', user_name: 'Self Zerodha', broker: 'Zerodha', created_at: '2024-01-01', transaction_count: 85 },
];

export const api = {
  getHoldings: async (accountID: string, cutoffDate: string, includeClosed: boolean, includeDividends: boolean): Promise<Holding[]> => {
    const app = getApp();
    if (app) return app.GetHoldings(accountID, cutoffDate, includeClosed, includeDividends);
    return [];
  },

  getPortfolioSummary: async (accountID: string, cutoffDate: string, includeDividends: boolean): Promise<PortfolioSummary> => {
    const app = getApp();
    if (app) return app.GetPortfolioSummary(accountID, cutoffDate, includeDividends);
    return {
      total_net_exposure: 0,
      total_actual_exposure: 0,
      total_booked_profit: 0,
      total_booked_pnl: 0,
      total_trade_booked_pnl: 0,
      total_carried_profit: 0,
      total_carried_loss: 0,
      total_brokerage: 0,
      total_dividend: 0,
      total_dividends_received: 0,
      total_net_adjustments: 0,
      total_net_realized_pnl: 0,
      adjustments_count: 0,
      total_net_capital_at_risk: 0,
      total_realized_proceeds: 0,
      total_realized_pnl_closed: 0,
      total_cash_extracted: 0,
      active_stocks_count: 0,
      risk_free_stocks_count: 0,
      closed_stocks_count: 0,
      anomalous_stocks_count: 0,
    };
  },

  getAccounts: async (): Promise<Account[]> => {
    const app = getApp();
    if (app) return app.GetAccounts();
    return mockAccounts;
  },

  addAccount: async (accountID: string, userName: string, broker: string): Promise<Account> => {
    const app = getApp();
    if (app) return app.AddAccount(accountID, userName, broker);
    return { account_id: accountID, user_name: userName, broker, created_at: new Date().toISOString(), transaction_count: 0 };
  },

  updateAccount: async (oldID: string, newID: string, name: string, broker: string): Promise<void> => {
    const app = getApp();
    if (app) return app.UpdateAccount(oldID, newID, name, broker);
    const target = mockAccounts.find((a) => a.account_id === oldID);
    if (target) {
      target.account_id = newID;
      target.user_name = name;
      target.broker = broker;
    }
  },

  deleteAccount: async (accountID: string): Promise<void> => {
    const app = getApp();
    if (app) return app.DeleteAccount(accountID);
  },

  getAllTransactions: async (accountID: string): Promise<Transaction[]> => {
    const app = getApp();
    if (app) return app.GetAllTransactions(accountID);
    return [];
  },

  insertManualTransaction: async (accountID: string, symbol: string, trType: string, qty: number, price: number, date: string, notes: string): Promise<string> => {
    const app = getApp();
    if (app) return app.InsertManualTransaction(accountID, symbol, trType, qty, price, date, notes);
    return 'MOCK_ID';
  },

  updateTransaction: async (tradeID: string, accountID: string, symbol: string, trType: string, qty: number, price: number, date: string, notes: string): Promise<void> => {
    const app = getApp();
    if (app) return app.UpdateTransaction(tradeID, accountID, symbol, trType, qty, price, date, notes);
  },

  deleteTransaction: async (tradeID: string): Promise<void> => {
    const app = getApp();
    if (app) return app.DeleteTransaction(tradeID);
  },

  getSymbolMappings: async (): Promise<SymbolMapping[]> => {
    const app = getApp();
    if (app) return app.GetSymbolMappings();
    return [];
  },

  addSymbolMapping: async (src: string, tgt: string, notes: string): Promise<void> => {
    const app = getApp();
    if (app) return app.AddSymbolMapping(src, tgt, notes);
  },

  deleteSymbolMapping: async (src: string): Promise<void> => {
    const app = getApp();
    if (app) return app.DeleteSymbolMapping(src);
  },

  getPnLAdjustments: async (accountID: string, symbol: string, cutoffDate: string, limit: number): Promise<PnLAdjustment[]> => {
    const app = getApp();
    if (app) return app.GetPnLAdjustments(accountID, symbol, cutoffDate, limit);
    return [];
  },

  insertPnLAdjustment: async (accountID: string, amount: number, date: string, category: string, direction: string, symbol: string, notes: string): Promise<string> => {
    const app = getApp();
    if (app) return app.InsertPnLAdjustment(accountID, amount, date, category, direction, symbol, notes);
    return 'MOCK_ADJ';
  },

  deletePnLAdjustment: async (adjID: string): Promise<void> => {
    const app = getApp();
    if (app) return app.DeletePnLAdjustment(adjID);
  },

  getDividends: async (accountID: string, symbol: string, start: string, end: string, limit: number): Promise<Dividend[]> => {
    const app = getApp();
    if (app) return app.GetDividends(accountID, symbol, start, end, limit);
    return [];
  },

  insertDividend: async (accountID: string, symbol: string, date: string, amount: number, qty: number, dps: number, isin: string, remarks: string): Promise<string> => {
    const app = getApp();
    if (app) return app.InsertDividend(accountID, symbol, date, amount, qty, dps, isin, remarks);
    return 'MOCK_DIV';
  },

  updateDividend: async (divID: string, accountID: string, symbol: string, date: string, amount: number, qty: number, dps: number, isin: string, remarks: string): Promise<void> => {
    const app = getApp();
    if (app) return app.UpdateDividend(divID, accountID, symbol, date, amount, qty, dps, isin, remarks);
  },

  deleteDividend: async (divID: string): Promise<void> => {
    const app = getApp();
    if (app) return app.DeleteDividend(divID);
  },

  inspectPythonDB: async (dbPath: string): Promise<MigrationPreview> => {
    const app = getApp();
    if (app) return app.InspectPythonDatabase(dbPath);
    return {
      python_db_path: dbPath,
      accounts_count: 2,
      trades_count: 140,
      mappings_count: 3,
      adjustments_count: 12,
      dividends_count: 18,
      earliest_trade: '2021-04-01',
      latest_trade: '2024-03-31',
    };
  },

  migrateFromPython: async (dbPath: string): Promise<MigrationResult> => {
    const app = getApp();
    if (app) return app.MigrateFromPython(dbPath);
    return {
      success: true,
      backup_created_path: '/tmp/backup.db',
      accounts_imported: 2,
      trades_imported: 140,
      mappings_imported: 3,
      adjustments_imported: 12,
      dividends_imported: 18,
    };
  },

  parseTradebookFile: async (filePath: string, accountID: string): Promise<IngestionResult> => {
    const app = getApp();
    if (app) return app.ParseTradebookFile(filePath, accountID);
    return {
      file_name: 'sample_tradebook.xlsx',
      account_id: accountID,
      total_rows: 50,
      valid_rows: 50,
      duplicate_rows: 0,
      inserted_rows: 0,
      date_range_start: '2023-04-01',
      date_range_end: '2024-03-31',
      symbols: ['TCS', 'INFY'],
    };
  },

  parseTradebookFiles: async (filePaths: string[], accountID: string): Promise<IngestionResult> => {
    const app = getApp();
    if (app && app.ParseTradebookFiles) return app.ParseTradebookFiles(filePaths, accountID);
    return {
      file_name: filePaths.join(', '),
      account_id: accountID,
      total_rows: 50 * filePaths.length,
      valid_rows: 50 * filePaths.length,
      duplicate_rows: 0,
      inserted_rows: 0,
      date_range_start: '2023-04-01',
      date_range_end: '2024-03-31',
      symbols: ['TCS', 'INFY'],
    };
  },

  commitPendingTrades: async (): Promise<number> => {
    const app = getApp();
    if (app) return app.CommitPendingTrades();
    return 50;
  },

  parseDividendFile: async (filePath: string, accountID: string): Promise<IngestionResult> => {
    const app = getApp();
    if (app) return app.ParseDividendFile(filePath, accountID);
    return {
      file_name: 'sample_dividends.csv',
      account_id: accountID,
      total_rows: 15,
      valid_rows: 15,
      duplicate_rows: 0,
      inserted_rows: 0,
      date_range_start: '2023-04-01',
      date_range_end: '2024-03-31',
      symbols: ['TCS', 'INFY'],
    };
  },

  parseDividendFiles: async (filePaths: string[], accountID: string): Promise<IngestionResult> => {
    const app = getApp();
    if (app && app.ParseDividendFiles) return app.ParseDividendFiles(filePaths, accountID);
    return {
      file_name: filePaths.join(', '),
      account_id: accountID,
      total_rows: 15 * filePaths.length,
      valid_rows: 15 * filePaths.length,
      duplicate_rows: 0,
      inserted_rows: 0,
      date_range_start: '2023-04-01',
      date_range_end: '2024-03-31',
      symbols: ['TCS', 'INFY'],
    };
  },

  commitPendingDividends: async (): Promise<number> => {
    const app = getApp();
    if (app) return app.CommitPendingDividends();
    return 15;
  },

  exportExcel: async (cutoffDate: string, includeClosed: boolean): Promise<string> => {
    const app = getApp();
    if (app) return app.ExportExcel(cutoffDate, includeClosed);
    return 'exported.xlsx';
  },

  revealInFinder: async (filePath: string): Promise<void> => {
    const app = getApp();
    if (app && app.RevealInFinder) return app.RevealInFinder(filePath);
  },

  getDatabaseInfo: async (): Promise<DatabaseInfo> => {
    const app = getApp();
    if (app && app.GetDatabaseInfo) return app.GetDatabaseInfo();
    return {
      path: '~/.stockacbportfoliotrackergo/portfolio_v2.db',
      file_size: '1.25 MB',
      file_size_bytes: 1310720,
      last_modified: '2026-11-15 14:00:00',
      schema_version: 2,
      accounts_count: 3,
      trades_count: 145,
      dividends_count: 24,
      adjustments_count: 8,
    };
  },

  getStartupStatus: async (): Promise<StartupStatus> => {
    const app = getApp();
    if (app && app.GetStartupStatus) return app.GetStartupStatus();
    return {
      ready: true,
      db_path: '~/.stockacbportfoliotrackergo/portfolio_v2.db',
      schema_version: 2,
      default_legacy_path: '~/.stockacbportfoliotracker/portfolio.db',
      legacy_dbs_found: [],
      is_fresh_empty_db: false,
    };
  },

  retryOpenDatabase: async (): Promise<void> => {
    const app = getApp();
    if (app && app.RetryOpenDatabase) return app.RetryOpenDatabase();
  },

  backupDatabase: async (): Promise<string> => {
    const app = getApp();
    if (app && app.BackupDatabase) return app.BackupDatabase();
    return '';
  },

  restoreDatabase: async (): Promise<string> => {
    const app = getApp();
    if (app && app.RestoreDatabase) return app.RestoreDatabase();
    return '';
  },

  getAutoBackupStatus: async (): Promise<AutoBackupStatus> => {
    const app = getApp();
    if (app && app.GetAutoBackupStatus) return app.GetAutoBackupStatus();
    return {
      enabled: false,
      backup_dir: '',
      interval_minutes: 30,
      retention_count: 10,
      backup_on_exit: true,
      last_backup_at: '',
      last_backup_path: '',
      snapshot_count: 0,
      suggested_dirs: [],
    };
  },

  saveAutoBackupSettings: async (
    enabled: boolean,
    backupDir: string,
    intervalMinutes: number,
    retentionCount: number,
    backupOnExit: boolean,
  ): Promise<AutoBackupStatus> => {
    const app = getApp();
    if (app && app.SaveAutoBackupSettings) {
      return app.SaveAutoBackupSettings(enabled, backupDir, intervalMinutes, retentionCount, backupOnExit);
    }
    return {
      enabled,
      backup_dir: backupDir,
      interval_minutes: intervalMinutes,
      retention_count: retentionCount,
      backup_on_exit: backupOnExit,
      last_backup_at: '',
      last_backup_path: '',
      snapshot_count: 0,
      suggested_dirs: [],
    };
  },

  selectBackupDirectory: async (): Promise<string> => {
    const app = getApp();
    if (app && app.SelectBackupDirectory) return app.SelectBackupDirectory();
    return '';
  },

  triggerAutoBackupNow: async (): Promise<AutoBackupStatus> => {
    const app = getApp();
    if (app && app.TriggerAutoBackupNow) return app.TriggerAutoBackupNow();
    return api.getAutoBackupStatus();
  },

  onAutoBackupStatus: (callback: (status: AutoBackupStatus) => void): (() => void) => {
    if (typeof window !== 'undefined' && window.runtime?.EventsOn) {
      return window.runtime.EventsOn('autobackup:status', (status: AutoBackupStatus) => {
        if (status) callback(status);
      });
    }
    return () => {};
  },

  selectFile: async (title: string, filterType: string): Promise<string> => {
    const app = getApp();
    if (app && app.SelectFile) return app.SelectFile(title, filterType);
    return '';
  },

  selectFiles: async (title: string, filterType: string): Promise<string[]> => {
    const app = getApp();
    if (app && app.SelectFiles) return app.SelectFiles(title, filterType);
    return [];
  },

  onFileDrop: (callback: (paths: string[]) => void): (() => void) => {
    if (typeof window !== 'undefined' && window.runtime?.EventsOn) {
      return window.runtime.EventsOn('wails:file-drop', (paths: string[]) => {
        if (Array.isArray(paths) && paths.length > 0) {
          callback(paths);
        }
      });
    }
    return () => {};
  },
};
