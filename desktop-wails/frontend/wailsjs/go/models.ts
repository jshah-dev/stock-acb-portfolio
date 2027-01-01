export namespace autobackup {
	
	export class Status {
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
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.backup_dir = source["backup_dir"];
	        this.interval_minutes = source["interval_minutes"];
	        this.retention_count = source["retention_count"];
	        this.backup_on_exit = source["backup_on_exit"];
	        this.last_backup_at = source["last_backup_at"];
	        this.last_backup_path = source["last_backup_path"];
	        this.snapshot_count = source["snapshot_count"];
	        this.last_error = source["last_error"];
	        this.suggested_dirs = source["suggested_dirs"];
	    }
	}

}

export namespace db {
	
	export class DatabaseInfo {
	    path: string;
	    file_size: string;
	    file_size_bytes: number;
	    last_modified: string;
	    schema_version: number;
	    accounts_count: number;
	    trades_count: number;
	    dividends_count: number;
	    adjustments_count: number;
	
	    static createFrom(source: any = {}) {
	        return new DatabaseInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.file_size = source["file_size"];
	        this.file_size_bytes = source["file_size_bytes"];
	        this.last_modified = source["last_modified"];
	        this.schema_version = source["schema_version"];
	        this.accounts_count = source["accounts_count"];
	        this.trades_count = source["trades_count"];
	        this.dividends_count = source["dividends_count"];
	        this.adjustments_count = source["adjustments_count"];
	    }
	}

}

export namespace main {
	
	export class StartupStatus {
	    ready: boolean;
	    db_path: string;
	    schema_version: number;
	    error?: string;
	    default_legacy_path: string;
	    legacy_dbs_found: string[];
	    is_fresh_empty_db: boolean;
	
	    static createFrom(source: any = {}) {
	        return new StartupStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ready = source["ready"];
	        this.db_path = source["db_path"];
	        this.schema_version = source["schema_version"];
	        this.error = source["error"];
	        this.default_legacy_path = source["default_legacy_path"];
	        this.legacy_dbs_found = source["legacy_dbs_found"];
	        this.is_fresh_empty_db = source["is_fresh_empty_db"];
	    }
	}

}

export namespace migrator {
	
	export class MigrationPreview {
	    python_db_path: string;
	    accounts_count: number;
	    trades_count: number;
	    mappings_count: number;
	    adjustments_count: number;
	    dividends_count: number;
	    earliest_trade: string;
	    latest_trade: string;
	
	    static createFrom(source: any = {}) {
	        return new MigrationPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.python_db_path = source["python_db_path"];
	        this.accounts_count = source["accounts_count"];
	        this.trades_count = source["trades_count"];
	        this.mappings_count = source["mappings_count"];
	        this.adjustments_count = source["adjustments_count"];
	        this.dividends_count = source["dividends_count"];
	        this.earliest_trade = source["earliest_trade"];
	        this.latest_trade = source["latest_trade"];
	    }
	}
	export class MigrationResult {
	    success: boolean;
	    backup_created_path: string;
	    accounts_imported: number;
	    trades_imported: number;
	    mappings_imported: number;
	    adjustments_imported: number;
	    dividends_imported: number;
	    error_message?: string;
	
	    static createFrom(source: any = {}) {
	        return new MigrationResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.backup_created_path = source["backup_created_path"];
	        this.accounts_imported = source["accounts_imported"];
	        this.trades_imported = source["trades_imported"];
	        this.mappings_imported = source["mappings_imported"];
	        this.adjustments_imported = source["adjustments_imported"];
	        this.dividends_imported = source["dividends_imported"];
	        this.error_message = source["error_message"];
	    }
	}

}

export namespace model {
	
	export class Account {
	    account_id: string;
	    user_name: string;
	    broker: string;
	    created_at: string;
	    transaction_count: number;
	
	    static createFrom(source: any = {}) {
	        return new Account(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.account_id = source["account_id"];
	        this.user_name = source["user_name"];
	        this.broker = source["broker"];
	        this.created_at = source["created_at"];
	        this.transaction_count = source["transaction_count"];
	    }
	}
	export class Dividend {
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
	
	    static createFrom(source: any = {}) {
	        return new Dividend(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dividend_id = source["dividend_id"];
	        this.account_id = source["account_id"];
	        this.symbol = source["symbol"];
	        this.dividend_date = source["dividend_date"];
	        this.quantity = source["quantity"];
	        this.dividend_per_share = source["dividend_per_share"];
	        this.amount = source["amount"];
	        this.isin = source["isin"];
	        this.remarks = source["remarks"];
	        this.created_at = source["created_at"];
	    }
	}
	export class Holding {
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
	    status: string;
	    mapped_sources: string[];
	
	    static createFrom(source: any = {}) {
	        return new Holding(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.symbol = source["symbol"];
	        this.account_id = source["account_id"];
	        this.user_name = source["user_name"];
	        this.net_qty = source["net_qty"];
	        this.total_buy_qty = source["total_buy_qty"];
	        this.total_buy_cost = source["total_buy_cost"];
	        this.total_sell_qty = source["total_sell_qty"];
	        this.total_proceeds = source["total_proceeds"];
	        this.avg_buy_price = source["avg_buy_price"];
	        this.actual_exposure = source["actual_exposure"];
	        this.trade_booked_pnl = source["trade_booked_pnl"];
	        this.stock_adj_pnl = source["stock_adj_pnl"];
	        this.stock_carried_profit = source["stock_carried_profit"];
	        this.stock_charges = source["stock_charges"];
	        this.dividend_received = source["dividend_received"];
	        this.booked_pnl = source["booked_pnl"];
	        this.net_exposure = source["net_exposure"];
	        this.net_capital_at_risk = source["net_capital_at_risk"];
	        this.effective_avg = source["effective_avg"];
	        this.raw_effective_avg = source["raw_effective_avg"];
	        this.cash_extracted = source["cash_extracted"];
	        this.realized_pnl = source["realized_pnl"];
	        this.is_house_money = source["is_house_money"];
	        this.is_closed = source["is_closed"];
	        this.is_anomalous = source["is_anomalous"];
	        this.status = source["status"];
	        this.mapped_sources = source["mapped_sources"];
	    }
	}
	export class IngestionResult {
	    file_name: string;
	    account_id: string;
	    total_rows: number;
	    valid_rows: number;
	    duplicate_rows: number;
	    inserted_rows: number;
	    date_range_start: string;
	    date_range_end: string;
	    symbols: string[];
	
	    static createFrom(source: any = {}) {
	        return new IngestionResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.file_name = source["file_name"];
	        this.account_id = source["account_id"];
	        this.total_rows = source["total_rows"];
	        this.valid_rows = source["valid_rows"];
	        this.duplicate_rows = source["duplicate_rows"];
	        this.inserted_rows = source["inserted_rows"];
	        this.date_range_start = source["date_range_start"];
	        this.date_range_end = source["date_range_end"];
	        this.symbols = source["symbols"];
	    }
	}
	export class PnLAdjustment {
	    adjustment_id: string;
	    account_id: string;
	    symbol: string;
	    original_symbol?: string;
	    adjustment_date: string;
	    category: string;
	    direction: string;
	    amount: number;
	    signed_amount?: number;
	    notes: string;
	    created_at?: string;
	
	    static createFrom(source: any = {}) {
	        return new PnLAdjustment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.adjustment_id = source["adjustment_id"];
	        this.account_id = source["account_id"];
	        this.symbol = source["symbol"];
	        this.original_symbol = source["original_symbol"];
	        this.adjustment_date = source["adjustment_date"];
	        this.category = source["category"];
	        this.direction = source["direction"];
	        this.amount = source["amount"];
	        this.signed_amount = source["signed_amount"];
	        this.notes = source["notes"];
	        this.created_at = source["created_at"];
	    }
	}
	export class PortfolioSummary {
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
	
	    static createFrom(source: any = {}) {
	        return new PortfolioSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.total_net_exposure = source["total_net_exposure"];
	        this.total_actual_exposure = source["total_actual_exposure"];
	        this.total_booked_profit = source["total_booked_profit"];
	        this.total_booked_pnl = source["total_booked_pnl"];
	        this.total_trade_booked_pnl = source["total_trade_booked_pnl"];
	        this.total_carried_profit = source["total_carried_profit"];
	        this.total_carried_loss = source["total_carried_loss"];
	        this.total_brokerage = source["total_brokerage"];
	        this.total_dividend = source["total_dividend"];
	        this.total_dividends_received = source["total_dividends_received"];
	        this.total_net_adjustments = source["total_net_adjustments"];
	        this.total_net_realized_pnl = source["total_net_realized_pnl"];
	        this.adjustments_count = source["adjustments_count"];
	        this.total_net_capital_at_risk = source["total_net_capital_at_risk"];
	        this.total_realized_proceeds = source["total_realized_proceeds"];
	        this.total_realized_pnl_closed = source["total_realized_pnl_closed"];
	        this.total_cash_extracted = source["total_cash_extracted"];
	        this.active_stocks_count = source["active_stocks_count"];
	        this.risk_free_stocks_count = source["risk_free_stocks_count"];
	        this.closed_stocks_count = source["closed_stocks_count"];
	        this.anomalous_stocks_count = source["anomalous_stocks_count"];
	    }
	}
	export class SymbolMapping {
	    source_symbol: string;
	    target_symbol: string;
	    notes: string;
	    created_at: string;
	
	    static createFrom(source: any = {}) {
	        return new SymbolMapping(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source_symbol = source["source_symbol"];
	        this.target_symbol = source["target_symbol"];
	        this.notes = source["notes"];
	        this.created_at = source["created_at"];
	    }
	}
	export class Transaction {
	    trade_id: string;
	    account_id: string;
	    user_name?: string;
	    symbol: string;
	    original_symbol?: string;
	    transaction_type: string;
	    quantity: number;
	    price: number;
	    trade_date: string;
	    notes: string;
	    created_at?: string;
	
	    static createFrom(source: any = {}) {
	        return new Transaction(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.trade_id = source["trade_id"];
	        this.account_id = source["account_id"];
	        this.user_name = source["user_name"];
	        this.symbol = source["symbol"];
	        this.original_symbol = source["original_symbol"];
	        this.transaction_type = source["transaction_type"];
	        this.quantity = source["quantity"];
	        this.price = source["price"];
	        this.trade_date = source["trade_date"];
	        this.notes = source["notes"];
	        this.created_at = source["created_at"];
	    }
	}

}

