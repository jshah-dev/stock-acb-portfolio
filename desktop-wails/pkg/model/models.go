package model

// Account represents an individual or family demat investment account.
type Account struct {
	AccountID        string `json:"account_id"`
	UserName         string `json:"user_name"`
	Broker           string `json:"broker"`
	CreatedAt        string `json:"created_at"`
	TransactionCount int    `json:"transaction_count"`
}

// Transaction represents a trade execution record (Buy or Sell).
type Transaction struct {
	TradeID         string  `json:"trade_id"`
	AccountID       string  `json:"account_id"`
	UserName        string  `json:"user_name,omitempty"`
	Symbol          string  `json:"symbol"`
	OriginalSymbol  string  `json:"original_symbol,omitempty"`
	TransactionType string  `json:"transaction_type"` // "BUY" or "SELL"
	Quantity        int64   `json:"quantity"`
	Price           float64 `json:"price"`
	TradeDate       string  `json:"trade_date"`
	Notes           string  `json:"notes"`
	CreatedAt       string  `json:"created_at,omitempty"`
}

// SymbolMapping represents a corporate action ticker name transition (e.g. CADILAHC -> ZYDUSLIFE).
type SymbolMapping struct {
	SourceSymbol string `json:"source_symbol"`
	TargetSymbol string `json:"target_symbol"`
	Notes        string `json:"notes"`
	CreatedAt    string `json:"created_at"`
}

// PnLAdjustment represents an accounting entry for carried-forward profits/losses or broker fees.
type PnLAdjustment struct {
	AdjustmentID   string  `json:"adjustment_id"`
	AccountID      string  `json:"account_id"`
	Symbol         string  `json:"symbol"`
	OriginalSymbol string  `json:"original_symbol,omitempty"`
	AdjustmentDate string  `json:"adjustment_date"`
	Category       string  `json:"category"`  // CARRIED_FORWARD_PROFIT, CARRIED_FORWARD_LOSS, BROKERAGE_CHARGES, DP_CHARGES, DIVIDEND_INCOME, OTHER_ADJUSTMENT
	Direction      string  `json:"direction"` // PROFIT or LOSS
	Amount         float64 `json:"amount"`
	SignedAmount   float64 `json:"signed_amount,omitempty"`
	Notes          string  `json:"notes"`
	CreatedAt      string  `json:"created_at,omitempty"`
}

// Dividend represents a cash dividend distribution record.
type Dividend struct {
	DividendID       string  `json:"dividend_id"`
	AccountID        string  `json:"account_id"`
	Symbol           string  `json:"symbol"`
	DividendDate     string  `json:"dividend_date"`
	Quantity         int64   `json:"quantity"`
	DividendPerShare float64 `json:"dividend_per_share"`
	Amount           float64 `json:"amount"`
	ISIN             string  `json:"isin"`
	Remarks          string  `json:"remarks"`
	CreatedAt        string  `json:"created_at,omitempty"`
}

// Holding represents an aggregated stock position with Adjusted Cost Basis (ACB) ledger metrics.
type Holding struct {
	Symbol             string   `json:"symbol"`
	AccountID          string   `json:"account_id"`
	UserName           string   `json:"user_name"`
	NetQty             int64    `json:"net_qty"`
	TotalBuyQty        int64    `json:"total_buy_qty"`
	TotalBuyCost       float64  `json:"total_buy_cost"`
	TotalSellQty       int64    `json:"total_sell_qty"`
	TotalProceeds      float64  `json:"total_proceeds"`
	AvgBuyPrice        float64  `json:"avg_buy_price"`
	ActualExposure     float64  `json:"actual_exposure"`
	TradeBookedPnL     float64  `json:"trade_booked_pnl"`
	StockAdjPnL        float64  `json:"stock_adj_pnl"`
	StockCarriedProfit float64  `json:"stock_carried_profit"`
	StockCharges       float64  `json:"stock_charges"`
	DividendReceived   float64  `json:"dividend_received"`
	BookedPnL          float64  `json:"booked_pnl"`
	NetExposure        float64  `json:"net_exposure"`
	NetCapitalAtRisk   float64  `json:"net_capital_at_risk"`
	EffectiveAvg       float64  `json:"effective_avg"`
	RawEffectiveAvg    float64  `json:"raw_effective_avg"`
	CashExtracted      float64  `json:"cash_extracted"`
	RealizedPnL        float64  `json:"realized_pnl"`
	IsHouseMoney       bool     `json:"is_house_money"`
	IsClosed           bool     `json:"is_closed"`
	IsAnomalous        bool     `json:"is_anomalous"`
	Status             string   `json:"status"` // "ACTIVE", "RISK_FREE (House Money)", "CLOSED", "ANOMALOUS (Sell > Buy)"
	MappedSources      []string `json:"mapped_sources"`
}

// PortfolioSummary represents executive metric card summaries across holdings and adjustments.
type PortfolioSummary struct {
	TotalNetExposure       float64 `json:"total_net_exposure"`
	TotalActualExposure    float64 `json:"total_actual_exposure"`
	TotalBookedProfit      float64 `json:"total_booked_profit"`
	TotalBookedPnL         float64 `json:"total_booked_pnl"`
	TotalTradeBookedPnL    float64 `json:"total_trade_booked_pnl"`
	TotalCarriedProfit     float64 `json:"total_carried_profit"`
	TotalCarriedLoss       float64 `json:"total_carried_loss"`
	TotalBrokerage         float64 `json:"total_brokerage"`
	TotalDividend          float64 `json:"total_dividend"`
	TotalDividendsReceived float64 `json:"total_dividends_received"`
	TotalNetAdjustments    float64 `json:"total_net_adjustments"`
	TotalNetRealizedPnL    float64 `json:"total_net_realized_pnl"`
	AdjustmentsCount       int     `json:"adjustments_count"`
	TotalNetCapitalAtRisk  float64 `json:"total_net_capital_at_risk"`
	TotalRealizedProceeds  float64 `json:"total_realized_proceeds"`
	TotalRealizedPnLClosed float64 `json:"total_realized_pnl_closed"`
	TotalCashExtracted     float64 `json:"total_cash_extracted"`
	ActiveStocksCount      int     `json:"active_stocks_count"`
	RiskFreeStocksCount    int     `json:"risk_free_stocks_count"`
	ClosedStocksCount      int     `json:"closed_stocks_count"`
	AnomalousStocksCount   int     `json:"anomalous_stocks_count"`
}

// IngestionResult represents summary statistics returned after parsing broker tradebook or dividend files.
type IngestionResult struct {
	FileName       string   `json:"file_name"`
	AccountID      string   `json:"account_id"`
	TotalRows      int      `json:"total_rows"`
	ValidRows      int      `json:"valid_rows"`
	DuplicateRows  int      `json:"duplicate_rows"`
	InsertedRows   int      `json:"inserted_rows"`
	DateRangeStart string   `json:"date_range_start"`
	DateRangeEnd   string   `json:"date_range_end"`
	Symbols        []string `json:"symbols"`
}
