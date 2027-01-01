package engine

import (
	"fmt"
	"sort"
	"strings"

	"github.com/shopspring/decimal"

	"stock-acb-tracker/pkg/db"
	"stock-acb-tracker/pkg/model"
)

// Engine performs Adjusted Cost Basis (ACB), House Money calculations, and executive summaries.
type Engine struct {
	db *db.DB
}

// New creates an Engine instance backed by the SQLite database.
func New(database *db.DB) *Engine {
	return &Engine{db: database}
}

// FormatCutoffDate normalizes date strings to ISO YYYY-MM-DD 23:59:59 if time is not specified.
func FormatCutoffDate(cutoffDate string) string {
	s := strings.TrimSpace(cutoffDate)
	if s == "" {
		return ""
	}
	if len(s) == 10 && s[4] == '-' && s[7] == '-' {
		return fmt.Sprintf("%s 23:59:59", s)
	}
	return s
}

type tradeRow struct {
	tradeID         string
	accountID       string
	userName        string
	originalSymbol  string
	symbol          string
	transactionType string
	quantity        int64
	price           decimal.Decimal
	tradeDate       string
}

type adjRow struct {
	adjustmentID   string
	accountID      string
	originalSymbol string
	symbol         string
	category       string
	direction      string
	amount         decimal.Decimal
	signedAmount   decimal.Decimal
}

// GetHoldings calculates ACB metrics across active and closed stock positions.
func (e *Engine) GetHoldings(accountID, cutoffDate string, includeClosed, includeDividends bool) ([]model.Holding, error) {
	cutoffStr := FormatCutoffDate(cutoffDate)

	// 1. Fetch trades
	tradeQuery := `
		SELECT t.trade_id, t.account_id, a.user_name,
		       t.symbol AS original_symbol,
		       COALESCE(m.target_symbol, t.symbol) AS symbol,
		       t.transaction_type, t.quantity, t.price, t.trade_date
		FROM transactions t
		JOIN accounts a ON t.account_id = a.account_id
		LEFT JOIN symbol_mappings m ON UPPER(TRIM(t.symbol)) = UPPER(TRIM(m.source_symbol))
		WHERE 1=1
	`
	var tradeArgs []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		tradeQuery += " AND t.account_id = ?"
		tradeArgs = append(tradeArgs, accountID)
	}
	if cutoffStr != "" {
		tradeQuery += " AND t.trade_date <= ?"
		tradeArgs = append(tradeArgs, cutoffStr)
	}
	tradeQuery += " ORDER BY t.trade_date ASC;"

	tradeRows, err := e.db.Query(tradeQuery, tradeArgs...)
	if err != nil {
		return nil, fmt.Errorf("failed to query trades: %w", err)
	}
	defer tradeRows.Close()

	var trades []tradeRow
	for tradeRows.Next() {
		var tr tradeRow
		var pFloat float64
		if err := tradeRows.Scan(
			&tr.tradeID, &tr.accountID, &tr.userName,
			&tr.originalSymbol, &tr.symbol,
			&tr.transactionType, &tr.quantity, &pFloat, &tr.tradeDate,
		); err != nil {
			return nil, err
		}
		tr.symbol = strings.ToUpper(strings.TrimSpace(tr.symbol))
		tr.originalSymbol = strings.ToUpper(strings.TrimSpace(tr.originalSymbol))
		tr.price = decimal.NewFromFloat(pFloat)
		trades = append(trades, tr)
	}

	// 2. Fetch stock-specific adjustments
	adjQuery := `
		SELECT adj.adjustment_id, adj.account_id,
		       adj.symbol AS original_symbol,
		       COALESCE(m.target_symbol, adj.symbol) AS symbol,
		       adj.category, adj.direction, adj.amount,
		       CASE WHEN adj.direction = 'PROFIT' THEN adj.amount ELSE -adj.amount END AS signed_amount
		FROM pnl_adjustments adj
		LEFT JOIN symbol_mappings m ON UPPER(TRIM(adj.symbol)) = UPPER(TRIM(m.source_symbol))
		WHERE adj.symbol IS NOT NULL AND TRIM(adj.symbol) != ''
	`
	var adjArgs []interface{}
	if accountID != "" && accountID != "CONSOLIDATED" {
		adjQuery += " AND adj.account_id = ?"
		adjArgs = append(adjArgs, accountID)
	}
	if cutoffStr != "" {
		adjQuery += " AND adj.adjustment_date <= ?"
		adjArgs = append(adjArgs, cutoffStr)
	}

	adjRowsRes, err := e.db.Query(adjQuery, adjArgs...)
	if err != nil {
		return nil, fmt.Errorf("failed to query adjustments: %w", err)
	}
	defer adjRowsRes.Close()

	var adjustments []adjRow
	for adjRowsRes.Next() {
		var ar adjRow
		var amtFloat, signedFloat float64
		if err := adjRowsRes.Scan(
			&ar.adjustmentID, &ar.accountID,
			&ar.originalSymbol, &ar.symbol,
			&ar.category, &ar.direction, &amtFloat, &signedFloat,
		); err != nil {
			return nil, err
		}
		ar.symbol = strings.ToUpper(strings.TrimSpace(ar.symbol))
		ar.amount = decimal.NewFromFloat(amtFloat)
		ar.signedAmount = decimal.NewFromFloat(signedFloat)
		adjustments = append(adjustments, ar)
	}

	// 3. Fetch dividends if enabled
	var dividendsBySymbol map[string]decimal.Decimal
	if includeDividends {
		dividendsBySymbol, err = e.db.GetAllDividendsBySymbol(accountID, cutoffStr)
		if err != nil {
			return nil, fmt.Errorf("failed to query dividends: %w", err)
		}
	} else {
		dividendsBySymbol = make(map[string]decimal.Decimal)
	}

	// 4. Group trades
	type groupKey struct {
		accountID string
		userName  string
		symbol    string
	}

	groupedTrades := make(map[groupKey][]tradeRow)
	var orderedKeys []groupKey

	for _, tr := range trades {
		var key groupKey
		if accountID != "" && accountID != "CONSOLIDATED" {
			key = groupKey{accountID: tr.accountID, userName: tr.userName, symbol: tr.symbol}
		} else {
			key = groupKey{accountID: "CONSOLIDATED", userName: "Family Consolidated View", symbol: tr.symbol}
		}

		if _, exists := groupedTrades[key]; !exists {
			orderedKeys = append(orderedKeys, key)
		}
		groupedTrades[key] = append(groupedTrades[key], tr)
	}

	seenSymbols := make(map[string]bool)
	records := []model.Holding{}

	for _, key := range orderedKeys {
		grp := groupedTrades[key]
		seenSymbols[key.symbol] = true

		// Collect mapped source symbols
		rawSymMap := make(map[string]bool)
		for _, tr := range grp {
			if tr.originalSymbol != "" && tr.originalSymbol != key.symbol {
				rawSymMap[tr.originalSymbol] = true
			}
		}
		var mappedSources []string
		for s := range rawSymMap {
			mappedSources = append(mappedSources, s)
		}
		sort.Strings(mappedSources)

		// Calculate stock-specific adjustments
		stockAdjPnL := decimal.Zero
		stockCarriedProfit := decimal.Zero
		stockCharges := decimal.Zero

		for _, ar := range adjustments {
			if ar.symbol == key.symbol {
				if accountID != "" && accountID != "CONSOLIDATED" && ar.accountID != key.accountID {
					continue
				}
				stockAdjPnL = stockAdjPnL.Add(ar.signedAmount)
				if ar.category == "CARRIED_FORWARD_PROFIT" {
					stockCarriedProfit = stockCarriedProfit.Add(ar.amount)
				}
				if ar.category == "BROKERAGE_CHARGES" || ar.category == "DP_CHARGES" {
					stockCharges = stockCharges.Add(ar.amount)
				}
			}
		}

		symbolDivAmt := decimal.Zero
		if includeDividends {
			if val, ok := dividendsBySymbol[key.symbol]; ok {
				symbolDivAmt = val
			}
		}

		// Calculate Buys and Sells
		var totalBuyQty, totalSellQty int64
		totalBuyCost := decimal.Zero
		totalProceeds := decimal.Zero

		for _, tr := range grp {
			qtyDec := decimal.NewFromInt(tr.quantity)
			cost := qtyDec.Mul(tr.price)

			if tr.transactionType == "BUY" {
				totalBuyQty += tr.quantity
				totalBuyCost = totalBuyCost.Add(cost)
			} else if tr.transactionType == "SELL" {
				totalSellQty += tr.quantity
				totalProceeds = totalProceeds.Add(cost)
			}
		}

		netQty := totalBuyQty - totalSellQty
		avgBuyPrice := decimal.Zero
		if totalBuyQty > 0 {
			avgBuyPrice = totalBuyCost.Div(decimal.NewFromInt(totalBuyQty))
		}

		var isAnomalous, isClosed, isHouseMoney bool
		var status string
		var actualExposure, tradeBookedPnL, bookedPnL, netExposure, netCapitalAtRisk decimal.Decimal
		var effectiveAvg, rawEffectiveAvg, cashExtracted, realizedPnL decimal.Decimal

		if netQty < 0 || (totalSellQty > 0 && totalBuyQty == 0) {
			isAnomalous = true
			status = "ANOMALOUS (Sell > Buy)"
			actualExposure = decimal.Zero
			tradeBookedPnL = totalProceeds.Sub(totalBuyCost)
			bookedPnL = tradeBookedPnL.Add(stockAdjPnL)
			netExposure = decimal.Zero
			netCapitalAtRisk = totalBuyCost.Sub(totalProceeds).Sub(stockAdjPnL).Sub(symbolDivAmt)
			effectiveAvg = decimal.Zero
			rawEffectiveAvg = decimal.Zero
			if totalProceeds.GreaterThan(totalBuyCost) {
				cashExtracted = totalProceeds.Sub(totalBuyCost)
			} else {
				cashExtracted = decimal.Zero
			}
			realizedPnL = bookedPnL

		} else if netQty == 0 {
			isClosed = true
			status = "CLOSED"
			actualExposure = decimal.Zero
			tradeBookedPnL = totalProceeds.Sub(totalBuyCost)
			bookedPnL = tradeBookedPnL.Add(stockAdjPnL)
			netExposure = decimal.Zero
			netCapitalAtRisk = decimal.Zero
			effectiveAvg = decimal.Zero
			rawEffectiveAvg = decimal.Zero
			if totalProceeds.GreaterThan(totalBuyCost) {
				cashExtracted = totalProceeds.Sub(totalBuyCost)
			} else {
				cashExtracted = decimal.Zero
			}
			realizedPnL = bookedPnL

		} else {
			// Active Position (Shares held > 0)
			netQtyDec := decimal.NewFromInt(netQty)
			sellQtyDec := decimal.NewFromInt(totalSellQty)

			// 1. Actual Exposure = net_qty * avg_buy_price
			actualExposure = netQtyDec.Mul(avgBuyPrice)

			// 2. Booked P&L = proceeds - (sold_qty * avg_buy_price) + stock_adj_pnl
			tradeBookedPnL = totalProceeds.Sub(sellQtyDec.Mul(avgBuyPrice))
			bookedPnL = tradeBookedPnL.Add(stockAdjPnL)
			realizedPnL = bookedPnL

			// 3. Net Capital at Risk / Excess: Actual Exposure - (Booked P&L + Dividends if enabled)
			var netDiff decimal.Decimal
			if includeDividends {
				netDiff = actualExposure.Sub(bookedPnL.Add(symbolDivAmt))
			} else {
				netDiff = actualExposure.Sub(bookedPnL)
			}
			netCapitalAtRisk = netDiff

			if netDiff.LessThanOrEqual(decimal.Zero) {
				isHouseMoney = true
				status = "RISK_FREE (House Money)"
				netExposure = decimal.Zero // Fully recovered
				effectiveAvg = decimal.Zero
				rawEffectiveAvg = netDiff.Div(netQtyDec)
				cashExtracted = netDiff.Abs()
			} else {
				status = "ACTIVE"
				netExposure = netDiff
				effectiveAvg = netDiff.Div(netQtyDec)
				rawEffectiveAvg = effectiveAvg
				cashExtracted = decimal.Zero
			}
		}

		if !includeClosed && isClosed {
			continue
		}

		records = append(records, model.Holding{
			Symbol:             key.symbol,
			AccountID:          key.accountID,
			UserName:           key.userName,
			NetQty:             netQty,
			TotalBuyQty:        totalBuyQty,
			TotalBuyCost:       totalBuyCost.Round(2).InexactFloat64(),
			TotalSellQty:       totalSellQty,
			TotalProceeds:      totalProceeds.Round(2).InexactFloat64(),
			AvgBuyPrice:        avgBuyPrice.Round(2).InexactFloat64(),
			ActualExposure:     actualExposure.Round(2).InexactFloat64(),
			TradeBookedPnL:     tradeBookedPnL.Round(2).InexactFloat64(),
			StockAdjPnL:        stockAdjPnL.Round(2).InexactFloat64(),
			StockCarriedProfit: stockCarriedProfit.Round(2).InexactFloat64(),
			StockCharges:       stockCharges.Round(2).InexactFloat64(),
			DividendReceived:   symbolDivAmt.Round(2).InexactFloat64(),
			BookedPnL:          bookedPnL.Round(2).InexactFloat64(),
			NetExposure:        netExposure.Round(2).InexactFloat64(),
			NetCapitalAtRisk:   netCapitalAtRisk.Round(2).InexactFloat64(),
			EffectiveAvg:       effectiveAvg.Round(2).InexactFloat64(),
			RawEffectiveAvg:    rawEffectiveAvg.Round(2).InexactFloat64(),
			CashExtracted:      cashExtracted.Round(2).InexactFloat64(),
			RealizedPnL:        realizedPnL.Round(2).InexactFloat64(),
			IsHouseMoney:       isHouseMoney,
			IsClosed:           isClosed,
			IsAnomalous:        isAnomalous,
			Status:             status,
			MappedSources:      mappedSources,
		})
	}

	// 5. Append closed symbols that only have adjustments or dividends
	if includeClosed {
		extraSymbolsMap := make(map[string]bool)
		for _, ar := range adjustments {
			if !seenSymbols[ar.symbol] {
				extraSymbolsMap[ar.symbol] = true
			}
		}
		if includeDividends {
			for sym := range dividendsBySymbol {
				if !seenSymbols[sym] {
					extraSymbolsMap[sym] = true
				}
			}
		}

		var extraSymbols []string
		for sym := range extraSymbolsMap {
			extraSymbols = append(extraSymbols, sym)
		}
		sort.Strings(extraSymbols)

		for _, extraSym := range extraSymbols {
			extraAdjPnL := decimal.Zero
			extraCarried := decimal.Zero
			extraCharges := decimal.Zero

			for _, ar := range adjustments {
				if ar.symbol == extraSym {
					if accountID != "" && accountID != "CONSOLIDATED" && ar.accountID != accountID {
						continue
					}
					extraAdjPnL = extraAdjPnL.Add(ar.signedAmount)
					if ar.category == "CARRIED_FORWARD_PROFIT" {
						extraCarried = extraCarried.Add(ar.amount)
					}
					if ar.category == "BROKERAGE_CHARGES" || ar.category == "DP_CHARGES" {
						extraCharges = extraCharges.Add(ar.amount)
					}
				}
			}

			extraDiv := decimal.Zero
			if includeDividends {
				if d, ok := dividendsBySymbol[extraSym]; ok {
					extraDiv = d
				}
			}

			accID := "CONSOLIDATED"
			usrName := "Family Consolidated View"
			if accountID != "" && accountID != "CONSOLIDATED" {
				accID = accountID
				usrName = accountID
			}

			records = append(records, model.Holding{
				Symbol:             extraSym,
				AccountID:          accID,
				UserName:           usrName,
				NetQty:             0,
				TotalBuyQty:        0,
				TotalBuyCost:       0,
				TotalSellQty:       0,
				TotalProceeds:      0,
				AvgBuyPrice:        0,
				ActualExposure:     0,
				TradeBookedPnL:     0,
				StockAdjPnL:        extraAdjPnL.Round(2).InexactFloat64(),
				StockCarriedProfit: extraCarried.Round(2).InexactFloat64(),
				StockCharges:       extraCharges.Round(2).InexactFloat64(),
				DividendReceived:   extraDiv.Round(2).InexactFloat64(),
				BookedPnL:          extraAdjPnL.Round(2).InexactFloat64(),
				NetExposure:        0,
				NetCapitalAtRisk:   0,
				EffectiveAvg:       0,
				RawEffectiveAvg:    0,
				CashExtracted:      0,
				RealizedPnL:        extraAdjPnL.Round(2).InexactFloat64(),
				IsHouseMoney:       false,
				IsClosed:           true,
				IsAnomalous:        false,
				Status:             "CLOSED",
				MappedSources:      nil,
			})
		}
	}

	// 6. Sort records: active first, then net_exposure descending, actual_exposure descending, symbol ascending
	sort.SliceStable(records, func(i, j int) bool {
		// Active before closed
		if records[i].IsClosed != records[j].IsClosed {
			return !records[i].IsClosed
		}
		// Net exposure descending
		if records[i].NetExposure != records[j].NetExposure {
			return records[i].NetExposure > records[j].NetExposure
		}
		// Actual exposure descending
		if records[i].ActualExposure != records[j].ActualExposure {
			return records[i].ActualExposure > records[j].ActualExposure
		}
		// Symbol ascending
		return records[i].Symbol < records[j].Symbol
	})

	return records, nil
}

// GetPortfolioSummary computes executive summary KPI card values.
func (e *Engine) GetPortfolioSummary(holdings []model.Holding, accountID, cutoffDate string, includeDividends bool) (*model.PortfolioSummary, error) {
	cutoffStr := FormatCutoffDate(cutoffDate)

	summary := &model.PortfolioSummary{
		TotalNetExposure:        0,
		TotalActualExposure:     0,
		TotalBookedProfit:       0,
		TotalBookedPnL:          0,
		TotalTradeBookedPnL:     0,
		TotalCarriedProfit:      0,
		TotalCarriedLoss:        0,
		TotalBrokerage:          0,
		TotalDividend:           0,
		TotalDividendsReceived:  0,
		TotalNetAdjustments:     0,
		TotalNetRealizedPnL:     0,
		TotalNetCapitalAtRisk:   0,
		TotalRealizedProceeds:   0,
		TotalRealizedPnLClosed:  0,
		TotalCashExtracted:      0,
		ActiveStocksCount:       0,
		RiskFreeStocksCount:     0,
		ClosedStocksCount:       0,
		AnomalousStocksCount:    0,
	}

	// Fetch P&L adjustments summary
	adjSummary, err := e.db.GetAdjustmentsSummary(accountID, cutoffStr)
	if err == nil {
		summary.TotalCarriedProfit = adjSummary.TotalCarriedProfit.Round(2).InexactFloat64()
		summary.TotalCarriedLoss = adjSummary.TotalCarriedLoss.Round(2).InexactFloat64()
		summary.TotalBrokerage = adjSummary.TotalBrokerage.Round(2).InexactFloat64()
		summary.TotalDividend = adjSummary.TotalDividend.Round(2).InexactFloat64()
		summary.TotalNetAdjustments = adjSummary.NetAdjustments.Round(2).InexactFloat64()
		summary.AdjustmentsCount = adjSummary.AdjustmentsCount
	}

	// Fetch total dividends received if enabled
	if includeDividends {
		totalDiv, err := e.db.GetDividendsTotal(accountID, cutoffStr)
		if err == nil {
			summary.TotalDividendsReceived = totalDiv.Round(2).InexactFloat64()
		}
	}

	totRealizedProceeds := decimal.Zero
	totCashExtracted := decimal.Zero
	totBookedPnL := decimal.Zero
	totTradeBookedPnL := decimal.Zero
	totBookedProfit := decimal.Zero
	totRealizedPnLClosed := decimal.Zero
	totNetExposure := decimal.Zero
	totActualExposure := decimal.Zero
	totNetCapitalAtRisk := decimal.Zero

	for _, h := range holdings {
		totRealizedProceeds = totRealizedProceeds.Add(decimal.NewFromFloat(h.TotalProceeds))
		totCashExtracted = totCashExtracted.Add(decimal.NewFromFloat(h.CashExtracted))
		totBookedPnL = totBookedPnL.Add(decimal.NewFromFloat(h.BookedPnL))
		totTradeBookedPnL = totTradeBookedPnL.Add(decimal.NewFromFloat(h.TradeBookedPnL))

		if h.BookedPnL > 0 {
			totBookedProfit = totBookedProfit.Add(decimal.NewFromFloat(h.BookedPnL))
		}

		if h.IsClosed {
			summary.ClosedStocksCount++
			totRealizedPnLClosed = totRealizedPnLClosed.Add(decimal.NewFromFloat(h.RealizedPnL))
		} else if h.IsAnomalous {
			summary.AnomalousStocksCount++
		} else {
			// Active non-anomalous position
			summary.ActiveStocksCount++
			if h.IsHouseMoney {
				summary.RiskFreeStocksCount++
			}
			totNetExposure = totNetExposure.Add(decimal.NewFromFloat(h.NetExposure))
			totActualExposure = totActualExposure.Add(decimal.NewFromFloat(h.ActualExposure))

			if h.NetCapitalAtRisk > 0 {
				totNetCapitalAtRisk = totNetCapitalAtRisk.Add(decimal.NewFromFloat(h.NetCapitalAtRisk))
			}
		}
	}

	summary.TotalRealizedProceeds = totRealizedProceeds.Round(2).InexactFloat64()
	summary.TotalCashExtracted = totCashExtracted.Round(2).InexactFloat64()
	summary.TotalBookedPnL = totBookedPnL.Round(2).InexactFloat64()
	summary.TotalTradeBookedPnL = totTradeBookedPnL.Round(2).InexactFloat64()
	summary.TotalBookedProfit = totBookedProfit.Round(2).InexactFloat64()
	summary.TotalRealizedPnLClosed = totRealizedPnLClosed.Round(2).InexactFloat64()
	summary.TotalNetExposure = totNetExposure.Round(2).InexactFloat64()
	summary.TotalActualExposure = totActualExposure.Round(2).InexactFloat64()
	summary.TotalNetCapitalAtRisk = totNetCapitalAtRisk.Round(2).InexactFloat64()

	totNetRealizedPnL := totTradeBookedPnL.Add(decimal.NewFromFloat(summary.TotalNetAdjustments))
	summary.TotalNetRealizedPnL = totNetRealizedPnL.Round(2).InexactFloat64()

	return summary, nil
}

