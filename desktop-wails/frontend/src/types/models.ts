export interface Account {
  account_id: string;
  user_name: string;
  broker: string;
  created_at: string;
  transaction_count: number;
}

export interface Transaction {
  trade_id: string;
  account_id: string;
  user_name?: string;
  symbol: string;
  original_symbol?: string;
  transaction_type: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  trade_date: string;
  notes?: string;
  created_at?: string;
}

export interface Holding {
  symbol: string;
  account_id: string;
  user_name: string;
  net_qty: number;
  total_buy_qty: number;
  total_buy_cost: number;
  total_sell_qty: number;
  total_proceeds: number;
  avg_buy_price: number;
  actual_exposure: number;
  trade_booked_pnl: number;
  stock_adj_pnl: number;
  stock_carried_profit: number;
  stock_charges: number;
  dividend_received: number;
  booked_pnl: number;
  net_exposure: number;
  net_capital_at_risk: number;
  effective_avg: number;
  raw_effective_avg: number;
  cash_extracted: number;
  realized_pnl: number;
  is_house_money: boolean;
  is_closed: boolean;
  is_anomalous: boolean;
  status: string; // 'ACTIVE' | 'RISK_FREE (House Money)' | 'CLOSED' | 'ANOMALOUS (Sell > Buy)'
  mapped_sources: string[];
}

export interface PortfolioSummary {
  total_net_exposure: number;
  total_actual_exposure: number;
  total_booked_profit: number;
  total_booked_pnl: number;
  total_trade_booked_pnl: number;
  total_carried_profit: number;
  total_carried_loss: number;
  total_brokerage: number;
  total_dividend: number;
  total_dividends_received: number;
  total_net_adjustments: number;
  total_net_realized_pnl: number;
  adjustments_count: number;
  total_net_capital_at_risk: number;
  total_realized_proceeds: number;
  total_realized_pnl_closed: number;
  total_cash_extracted: number;
  active_stocks_count: number;
  risk_free_stocks_count: number;
  closed_stocks_count: number;
  anomalous_stocks_count: number;
}

export interface PnLAdjustment {
  adjustment_id: string;
  account_id: string;
  symbol: string;
  adjustment_date: string;
  category: string;
  direction: 'PROFIT' | 'LOSS';
  amount: number;
  signed_amount?: number;
  notes: string;
  created_at?: string;
}

export interface Dividend {
  dividend_id: string;
  account_id: string;
  symbol: string;
  dividend_date: string;
  quantity: number;
  dividend_per_share: number;
  amount: number;
  isin: string;
  remarks: string;
  created_at?: string;
}

export interface SymbolMapping {
  source_symbol: string;
  target_symbol: string;
  notes: string;
  created_at: string;
}

export interface MigrationPreview {
  python_db_path: string;
  accounts_count: number;
  trades_count: number;
  mappings_count: number;
  adjustments_count: number;
  dividends_count: number;
  earliest_trade: string;
  latest_trade: string;
}

export interface MigrationResult {
  success: boolean;
  backup_created_path: string;
  accounts_imported: number;
  trades_imported: number;
  mappings_imported: number;
  adjustments_imported: number;
  dividends_imported: number;
  error_message?: string;
}

export interface IngestionResult {
  file_name: string;
  account_id: string;
  total_rows: number;
  valid_rows: number;
  duplicate_rows: number;
  inserted_rows: number;
  date_range_start: string;
  date_range_end: string;
  symbols: string[];
}

export interface DatabaseInfo {
  path: string;
  file_size: string;
  file_size_bytes: number;
  last_modified: string;
  schema_version?: number;
  accounts_count: number;
  trades_count: number;
  dividends_count: number;
  adjustments_count: number;
}

export interface StartupStatus {
  ready: boolean;
  db_path: string;
  schema_version: number;
  error?: string;
  default_legacy_path: string;
  legacy_dbs_found: string[];
  is_fresh_empty_db: boolean;
}

export interface AutoBackupStatus {
  enabled: boolean;
  backup_dir: string;
  interval_minutes: number;
  retention_count: number;
  backup_on_exit: boolean;
  last_backup_at: string;
  last_backup_path: string;
  snapshot_count: number;
  last_error?: string;
  suggested_dirs: string[];
}


