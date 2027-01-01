package engine

import (
	"path/filepath"
	"testing"

	"github.com/shopspring/decimal"

	"stock-acb-tracker/pkg/db"
)

func setupTestEngine(t *testing.T) (*Engine, *db.DB) {
	t.Helper()
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "test_engine.db")

	database, err := db.Open(dbPath)
	if err != nil {
		t.Fatalf("failed to open test db: %v", err)
	}
	t.Cleanup(func() {
		database.Close()
	})
	return New(database), database
}

func TestEngine_ActivePositionAndACB(t *testing.T) {
	eng, database := setupTestEngine(t)

	// Buy 100 shares @ 100 = 10,000
	_, err := database.InsertManualTransaction("ZERODHA_SELF", "TCS", "BUY", 100, decimal.NewFromFloat(100.0), "2024-01-01 10:00:00", "")
	if err != nil {
		t.Fatalf("buy 1 failed: %v", err)
	}
	// Buy 50 shares @ 130 = 6,500. Total Buy: 150 shares for 16,500 (Avg: 110.0)
	_, err = database.InsertManualTransaction("ZERODHA_SELF", "TCS", "BUY", 50, decimal.NewFromFloat(130.0), "2024-01-02 10:00:00", "")
	if err != nil {
		t.Fatalf("buy 2 failed: %v", err)
	}

	// Sell 50 shares @ 150 = 7,500.
	// Cost of 50 sold shares = 50 * 110 = 5,500.
	// Booked P&L = 7,500 - 5,500 = 2,000.
	// Remaining: 100 shares.
	// Actual Exposure = 100 * 110 = 11,000.
	// Net Exposure = 11,000 - 2,000 = 9,000.
	// Effective Avg = 9,000 / 100 = 90.0.
	_, err = database.InsertManualTransaction("ZERODHA_SELF", "TCS", "SELL", 50, decimal.NewFromFloat(150.0), "2024-01-03 10:00:00", "")
	if err != nil {
		t.Fatalf("sell 1 failed: %v", err)
	}

	holdings, err := eng.GetHoldings("ZERODHA_SELF", "", false, false)
	if err != nil {
		t.Fatalf("get holdings failed: %v", err)
	}
	if len(holdings) != 1 {
		t.Fatalf("expected 1 holding, got %d", len(holdings))
	}

	h := holdings[0]
	if h.NetQty != 100 {
		t.Errorf("expected net_qty 100, got %d", h.NetQty)
	}
	if h.AvgBuyPrice != 110.0 {
		t.Errorf("expected avg_buy_price 110.0, got %f", h.AvgBuyPrice)
	}
	if h.ActualExposure != 11000.0 {
		t.Errorf("expected actual_exposure 11000.0, got %f", h.ActualExposure)
	}
	if h.TradeBookedPnL != 2000.0 {
		t.Errorf("expected trade_booked_pnl 2000.0, got %f", h.TradeBookedPnL)
	}
	if h.NetExposure != 9000.0 {
		t.Errorf("expected net_exposure 9000.0, got %f", h.NetExposure)
	}
	if h.EffectiveAvg != 90.0 {
		t.Errorf("expected effective_avg 90.0, got %f", h.EffectiveAvg)
	}
	if h.IsHouseMoney || h.Status != "ACTIVE" {
		t.Errorf("expected status ACTIVE, got %s", h.Status)
	}
}

func TestEngine_HouseMoneyTransition(t *testing.T) {
	eng, database := setupTestEngine(t)

	// Buy 100 @ 100 = 10,000
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "INFY", "BUY", 100, decimal.NewFromFloat(100.0), "2024-01-01 10:00:00", "")
	// Sell 60 @ 250 = 15,000
	// Cost of sold: 60 * 100 = 6,000. Booked P&L = 9,000.
	// Remaining: 40 shares.
	// Actual Exposure = 40 * 100 = 4,000.
	// Net Exposure = 4,000 - 9,000 = -5,000 -> Floored to 0.0 (House Money!)
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "INFY", "SELL", 60, decimal.NewFromFloat(250.0), "2024-01-02 10:00:00", "")

	holdings, err := eng.GetHoldings("ZERODHA_SELF", "", false, false)
	if err != nil {
		t.Fatalf("failed to get holdings: %v", err)
	}
	if len(holdings) != 1 {
		t.Fatalf("expected 1 holding, got %d", len(holdings))
	}

	h := holdings[0]
	if !h.IsHouseMoney {
		t.Errorf("expected position to be House Money")
	}
	if h.Status != "RISK_FREE (House Money)" {
		t.Errorf("expected RISK_FREE status, got %s", h.Status)
	}
	if h.NetExposure != 0.0 {
		t.Errorf("expected net_exposure 0.0, got %f", h.NetExposure)
	}
	if h.EffectiveAvg != 0.0 {
		t.Errorf("expected effective_avg 0.0, got %f", h.EffectiveAvg)
	}
	if h.CashExtracted != 5000.0 {
		t.Errorf("expected cash_extracted 5000.0, got %f", h.CashExtracted)
	}
}

func TestEngine_BonusShares(t *testing.T) {
	eng, database := setupTestEngine(t)

	// Buy 100 @ 200 = 20,000
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "WIPRO", "BUY", 100, decimal.NewFromFloat(200.0), "2024-01-01 10:00:00", "")
	// 1:1 Bonus: 100 shares @ 0.0
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "WIPRO", "BUY", 100, decimal.Zero, "2024-01-10 10:00:00", "Bonus shares")

	holdings, err := eng.GetHoldings("ZERODHA_SELF", "", false, false)
	if err != nil {
		t.Fatalf("failed: %v", err)
	}
	h := holdings[0]
	if h.NetQty != 200 {
		t.Errorf("expected net_qty 200, got %d", h.NetQty)
	}
	// Total buy cost remains 20,000, avg buy price becomes 100.0
	if h.TotalBuyCost != 20000.0 {
		t.Errorf("expected total_buy_cost 20000.0, got %f", h.TotalBuyCost)
	}
	if h.AvgBuyPrice != 100.0 {
		t.Errorf("expected avg_buy_price 100.0, got %f", h.AvgBuyPrice)
	}
	if h.ActualExposure != 20000.0 {
		t.Errorf("expected actual_exposure 20000.0, got %f", h.ActualExposure)
	}
}

func TestEngine_SymbolMapping(t *testing.T) {
	eng, database := setupTestEngine(t)

	// Old trades under CADILAHC
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "CADILAHC", "BUY", 50, decimal.NewFromFloat(300.0), "2021-01-01 10:00:00", "")
	// Map CADILAHC -> ZYDUSLIFE
	_ = database.AddSymbolMapping("CADILAHC", "ZYDUSLIFE", "Corporate action rename")
	// New trade under ZYDUSLIFE
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "ZYDUSLIFE", "BUY", 50, decimal.NewFromFloat(400.0), "2022-01-01 10:00:00", "")

	holdings, err := eng.GetHoldings("ZERODHA_SELF", "", false, false)
	if err != nil {
		t.Fatalf("failed: %v", err)
	}
	if len(holdings) != 1 {
		t.Fatalf("expected 1 consolidated holding, got %d", len(holdings))
	}
	h := holdings[0]
	if h.Symbol != "ZYDUSLIFE" {
		t.Errorf("expected canonical symbol ZYDUSLIFE, got %s", h.Symbol)
	}
	if h.NetQty != 100 {
		t.Errorf("expected net_qty 100, got %d", h.NetQty)
	}
	if len(h.MappedSources) != 1 || h.MappedSources[0] != "CADILAHC" {
		t.Errorf("expected mapped sources [CADILAHC], got %+v", h.MappedSources)
	}
}

func TestEngine_DividendOffset(t *testing.T) {
	eng, database := setupTestEngine(t)

	// Buy 100 @ 100 = 10,000
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "COALINDIA", "BUY", 100, decimal.NewFromFloat(100.0), "2024-01-01 10:00:00", "")
	// Partial sell 50 @ 150 = 7,500. Booked P&L = 2,500. Remaining actual exposure = 5,000.
	// Net Exposure without dividends = 5,000 - 2,500 = 2,500.
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "COALINDIA", "SELL", 50, decimal.NewFromFloat(150.0), "2024-02-01 10:00:00", "")

	// Receive 3,000 dividend. With dividends: 5,000 - (2,500 + 3,000) = -500 (Risk Free!)
	_, _ = database.InsertDividend("ZERODHA_SELF", "COALINDIA", "2024-03-01 00:00:00", decimal.NewFromFloat(3000.0), 50, decimal.NewFromFloat(60.0), "", "")

	// 1. Without dividends
	hNoDiv, _ := eng.GetHoldings("ZERODHA_SELF", "", false, false)
	if hNoDiv[0].IsHouseMoney || hNoDiv[0].NetExposure != 2500.0 {
		t.Errorf("expected 2500 net exposure without dividends, got %f", hNoDiv[0].NetExposure)
	}

	// 2. With dividends
	hWithDiv, _ := eng.GetHoldings("ZERODHA_SELF", "", false, true)
	if !hWithDiv[0].IsHouseMoney || hWithDiv[0].NetExposure != 0.0 {
		t.Errorf("expected House Money with dividends offset, got status: %s", hWithDiv[0].Status)
	}
	if hWithDiv[0].DividendReceived != 3000.0 {
		t.Errorf("expected 3000 dividend, got %f", hWithDiv[0].DividendReceived)
	}
}

