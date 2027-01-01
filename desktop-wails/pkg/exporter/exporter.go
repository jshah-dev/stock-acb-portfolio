package exporter

import (
	"fmt"
	"path/filepath"
	"time"

	"github.com/shopspring/decimal"
	"github.com/xuri/excelize/v2"

	"stock-acb-tracker/pkg/db"
	"stock-acb-tracker/pkg/engine"
)

// Exporter generates multi-tab formatted Excel workbooks matching the PySide6 exporter.
type Exporter struct {
	db     *db.DB
	engine *engine.Engine
}

func New(database *db.DB, eng *engine.Engine) *Exporter {
	return &Exporter{db: database, engine: eng}
}

// ExportToExcel creates a styled .xlsx report.
func (exp *Exporter) ExportToExcel(destPath, cutoffDate string, includeClosed bool) (string, error) {
	f := excelize.NewFile()
	defer f.Close()

	// Styles
	headerStyle, err := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "FFFFFF", Size: 11, Family: "Segoe UI"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"1E293B"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border: []excelize.Border{
			{Type: "left", Color: "CBD5E1", Style: 1},
			{Type: "right", Color: "CBD5E1", Style: 1},
			{Type: "top", Color: "CBD5E1", Style: 1},
			{Type: "bottom", Color: "CBD5E1", Style: 1},
		},
	})
	if err != nil {
		return "", err
	}

	dataBorder := []excelize.Border{
		{Type: "left", Color: "CBD5E1", Style: 1},
		{Type: "right", Color: "CBD5E1", Style: 1},
		{Type: "top", Color: "CBD5E1", Style: 1},
		{Type: "bottom", Color: "CBD5E1", Style: 1},
	}

	regularStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Color: "1E293B", Size: 11, Family: "Segoe UI"},
		Alignment: &excelize.Alignment{Vertical: "center"},
		Border:    dataBorder,
	})

	riskFreeStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Color: "1E293B", Size: 11, Family: "Segoe UI"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"DCFCE7"}, Pattern: 1},
		Alignment: &excelize.Alignment{Vertical: "center"},
		Border:    dataBorder,
	})

	anomalousStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Color: "1E293B", Size: 11, Family: "Segoe UI"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"FEF3C7"}, Pattern: 1},
		Alignment: &excelize.Alignment{Vertical: "center"},
		Border:    dataBorder,
	})

	closedStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Color: "64748B", Size: 11, Family: "Segoe UI", Italic: true},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"F1F5F9"}, Pattern: 1},
		Alignment: &excelize.Alignment{Vertical: "center"},
		Border:    dataBorder,
	})

	boldSummaryStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "0F172A", Size: 11, Family: "Segoe UI"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"E2E8F0"}, Pattern: 1},
		Alignment: &excelize.Alignment{Vertical: "center"},
		Border:    dataBorder,
	})

	headers := []string{
		"Stock Symbol",
		"Status / Flag",
		"Shares Held",
		"Total Buy Cost (₹)",
		"Total Proceeds (₹)",
		"Actual Exposure (₹)",
		"Booked P&L (₹)",
		"Dividends (₹)",
		"Net Exposure (₹)",
		"Effective Avg Price (₹)",
	}

	// ==========================================
	// 1. SHEET: Consolidated Family View
	// ==========================================
	sheet1 := "Consolidated Family View"
	f.SetSheetName("Sheet1", sheet1)

	// Fetch holdings
	holdings, err := exp.engine.GetHoldings("", cutoffDate, includeClosed, true)
	if err != nil {
		return "", err
	}

	// Write Headers
	for c, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(c+1, 1)
		f.SetCellValue(sheet1, cell, h)
		f.SetCellStyle(sheet1, cell, cell, headerStyle)
	}
	f.SetRowHeight(sheet1, 1, 28)

	// Write Data
	curRow := 2
	var sumBuyCost, sumProceeds, sumActualExp, sumBookedPnL, sumDividends, sumNetExp decimal.Decimal

	for _, h := range holdings {
		rowStyle := regularStyle
		if h.IsHouseMoney {
			rowStyle = riskFreeStyle
		} else if h.IsAnomalous {
			rowStyle = anomalousStyle
		} else if h.IsClosed {
			rowStyle = closedStyle
		}

		sumBuyCost = sumBuyCost.Add(decimal.NewFromFloat(h.TotalBuyCost))
		sumProceeds = sumProceeds.Add(decimal.NewFromFloat(h.TotalProceeds))
		sumActualExp = sumActualExp.Add(decimal.NewFromFloat(h.ActualExposure))
		sumBookedPnL = sumBookedPnL.Add(decimal.NewFromFloat(h.BookedPnL))
		sumDividends = sumDividends.Add(decimal.NewFromFloat(h.DividendReceived))
		sumNetExp = sumNetExp.Add(decimal.NewFromFloat(h.NetExposure))

		effStr := fmt.Sprintf("₹%.2f", h.EffectiveAvg)
		if h.IsHouseMoney {
			effStr = "₹0.00 (Risk Free)"
		}

		f.SetCellValue(sheet1, fmt.Sprintf("A%d", curRow), h.Symbol)
		f.SetCellValue(sheet1, fmt.Sprintf("B%d", curRow), h.Status)
		f.SetCellValue(sheet1, fmt.Sprintf("C%d", curRow), h.NetQty)
		f.SetCellValue(sheet1, fmt.Sprintf("D%d", curRow), h.TotalBuyCost)
		f.SetCellValue(sheet1, fmt.Sprintf("E%d", curRow), h.TotalProceeds)
		f.SetCellValue(sheet1, fmt.Sprintf("F%d", curRow), h.ActualExposure)
		f.SetCellValue(sheet1, fmt.Sprintf("G%d", curRow), h.BookedPnL)
		f.SetCellValue(sheet1, fmt.Sprintf("H%d", curRow), h.DividendReceived)
		f.SetCellValue(sheet1, fmt.Sprintf("I%d", curRow), h.NetExposure)
		f.SetCellValue(sheet1, fmt.Sprintf("J%d", curRow), effStr)

		startCell, _ := excelize.CoordinatesToCellName(1, curRow)
		endCell, _ := excelize.CoordinatesToCellName(len(headers), curRow)
		f.SetCellStyle(sheet1, startCell, endCell, rowStyle)
		f.SetRowHeight(sheet1, curRow, 22)
		curRow++
	}

	// Summary Total Row
	totalRow := curRow
	f.SetCellValue(sheet1, fmt.Sprintf("A%d", totalRow), "TOTAL")
	f.SetCellValue(sheet1, fmt.Sprintf("B%d", totalRow), fmt.Sprintf("%d Positions", len(holdings)))
	f.SetCellValue(sheet1, fmt.Sprintf("C%d", totalRow), "")
	sBuy, _ := sumBuyCost.Float64()
	sProc, _ := sumProceeds.Float64()
	sAct, _ := sumActualExp.Float64()
	sBook, _ := sumBookedPnL.Float64()
	sDiv, _ := sumDividends.Float64()
	sNet, _ := sumNetExp.Float64()

	f.SetCellValue(sheet1, fmt.Sprintf("D%d", totalRow), sBuy)
	f.SetCellValue(sheet1, fmt.Sprintf("E%d", totalRow), sProc)
	f.SetCellValue(sheet1, fmt.Sprintf("F%d", totalRow), sAct)
	f.SetCellValue(sheet1, fmt.Sprintf("G%d", totalRow), sBook)
	f.SetCellValue(sheet1, fmt.Sprintf("H%d", totalRow), sDiv)
	f.SetCellValue(sheet1, fmt.Sprintf("I%d", totalRow), sNet)
	f.SetCellValue(sheet1, fmt.Sprintf("J%d", totalRow), "")

	totStart, _ := excelize.CoordinatesToCellName(1, totalRow)
	totEnd, _ := excelize.CoordinatesToCellName(len(headers), totalRow)
	f.SetCellStyle(sheet1, totStart, totEnd, boldSummaryStyle)
	f.SetRowHeight(sheet1, totalRow, 24)

	// Auto column widths & Freeze Panes
	for c := 1; c <= len(headers); c++ {
		colName, _ := excelize.ColumnNumberToName(c)
		f.SetColWidth(sheet1, colName, colName, 18)
	}
	_ = f.SetPanes(sheet1, &excelize.Panes{
		Freeze:      true,
		Split:       false,
		XSplit:      0,
		YSplit:      1,
		TopLeftCell: "A2",
		ActivePane:  "bottomLeft",
	})

	// ==========================================
	// 2. SHEET: Account-Wise Breakdown
	// ==========================================
	sheet2 := "Account-Wise Breakdown"
	f.NewSheet(sheet2)

	accounts, err := exp.db.GetAccounts()
	if err == nil {
		row2 := 1
		for _, acc := range accounts {
			accHoldings, errH := exp.engine.GetHoldings(acc.AccountID, cutoffDate, includeClosed, true)
			if errH != nil || len(accHoldings) == 0 {
				continue
			}

			// Subheader banner
			accTitle := fmt.Sprintf("%s (%s - %s)", acc.UserName, acc.AccountID, acc.Broker)
			f.SetCellValue(sheet2, fmt.Sprintf("A%d", row2), accTitle)
			f.SetRowHeight(sheet2, row2, 26)
			secBannerStyle, _ := f.NewStyle(&excelize.Style{
				Font:      &excelize.Font{Bold: true, Color: "0F172A", Size: 12, Family: "Segoe UI"},
				Fill:      excelize.Fill{Type: "pattern", Color: []string{"CBD5E1"}, Pattern: 1},
				Alignment: &excelize.Alignment{Vertical: "center"},
			})
			f.SetCellStyle(sheet2, fmt.Sprintf("A%d", row2), fmt.Sprintf("J%d", row2), secBannerStyle)
			row2++

			// Column headers
			for c, h := range headers {
				cell, _ := excelize.CoordinatesToCellName(c+1, row2)
				f.SetCellValue(sheet2, cell, h)
				f.SetCellStyle(sheet2, cell, cell, headerStyle)
			}
			f.SetRowHeight(sheet2, row2, 26)
			row2++

			for _, h := range accHoldings {
				rowStyle := regularStyle
				if h.IsHouseMoney {
					rowStyle = riskFreeStyle
				} else if h.IsAnomalous {
					rowStyle = anomalousStyle
				} else if h.IsClosed {
					rowStyle = closedStyle
				}

				effStr := fmt.Sprintf("₹%.2f", h.EffectiveAvg)
				if h.IsHouseMoney {
					effStr = "₹0.00 (Risk Free)"
				}

				f.SetCellValue(sheet2, fmt.Sprintf("A%d", row2), h.Symbol)
				f.SetCellValue(sheet2, fmt.Sprintf("B%d", row2), h.Status)
				f.SetCellValue(sheet2, fmt.Sprintf("C%d", row2), h.NetQty)
				f.SetCellValue(sheet2, fmt.Sprintf("D%d", row2), h.TotalBuyCost)
				f.SetCellValue(sheet2, fmt.Sprintf("E%d", row2), h.TotalProceeds)
				f.SetCellValue(sheet2, fmt.Sprintf("F%d", row2), h.ActualExposure)
				f.SetCellValue(sheet2, fmt.Sprintf("G%d", row2), h.BookedPnL)
				f.SetCellValue(sheet2, fmt.Sprintf("H%d", row2), h.DividendReceived)
				f.SetCellValue(sheet2, fmt.Sprintf("I%d", row2), h.NetExposure)
				f.SetCellValue(sheet2, fmt.Sprintf("J%d", row2), effStr)

				startCell, _ := excelize.CoordinatesToCellName(1, row2)
				endCell, _ := excelize.CoordinatesToCellName(len(headers), row2)
				f.SetCellStyle(sheet2, startCell, endCell, rowStyle)
				f.SetRowHeight(sheet2, row2, 22)
				row2++
			}
			row2 += 2 // blank spacing
		}
		for c := 1; c <= len(headers); c++ {
			colName, _ := excelize.ColumnNumberToName(c)
			f.SetColWidth(sheet2, colName, colName, 18)
		}
	}

	// ==========================================
	// 3. SHEET: P&L Adjustments & Brokerage
	// ==========================================
	sheet3 := "P&L Adjustments & Brokerage"
	f.NewSheet(sheet3)

	adjHeaders := []string{"Adjustment ID", "Account ID", "Symbol", "Date", "Category", "Direction", "Amount (₹)", "Notes"}
	for c, h := range adjHeaders {
		cell, _ := excelize.CoordinatesToCellName(c+1, 1)
		f.SetCellValue(sheet3, cell, h)
		f.SetCellStyle(sheet3, cell, cell, headerStyle)
	}
	f.SetRowHeight(sheet3, 1, 28)

	adjs, err := exp.db.GetPnLAdjustments("", "", cutoffDate, 0)
	if err == nil {
		row3 := 2
		for _, a := range adjs {
			f.SetCellValue(sheet3, fmt.Sprintf("A%d", row3), a.AdjustmentID)
			f.SetCellValue(sheet3, fmt.Sprintf("B%d", row3), a.AccountID)
			f.SetCellValue(sheet3, fmt.Sprintf("C%d", row3), a.Symbol)
			f.SetCellValue(sheet3, fmt.Sprintf("D%d", row3), a.AdjustmentDate)
			f.SetCellValue(sheet3, fmt.Sprintf("E%d", row3), a.Category)
			f.SetCellValue(sheet3, fmt.Sprintf("F%d", row3), a.Direction)
			f.SetCellValue(sheet3, fmt.Sprintf("G%d", row3), a.Amount)
			f.SetCellValue(sheet3, fmt.Sprintf("H%d", row3), a.Notes)

			startCell, _ := excelize.CoordinatesToCellName(1, row3)
			endCell, _ := excelize.CoordinatesToCellName(len(adjHeaders), row3)
			f.SetCellStyle(sheet3, startCell, endCell, regularStyle)
			f.SetRowHeight(sheet3, row3, 22)
			row3++
		}
		for c := 1; c <= len(adjHeaders); c++ {
			colName, _ := excelize.ColumnNumberToName(c)
			f.SetColWidth(sheet3, colName, colName, 16)
		}
		_ = f.SetPanes(sheet3, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2"})
	}

	// ==========================================
	// 4. SHEET: Dividends Ledger
	// ==========================================
	sheet4 := "Dividends Ledger"
	f.NewSheet(sheet4)

	divHeaders := []string{"Dividend ID", "Account ID", "Symbol", "Date", "Quantity", "DPS (₹)", "Amount (₹)", "ISIN", "Remarks"}
	for c, h := range divHeaders {
		cell, _ := excelize.CoordinatesToCellName(c+1, 1)
		f.SetCellValue(sheet4, cell, h)
		f.SetCellStyle(sheet4, cell, cell, headerStyle)
	}
	f.SetRowHeight(sheet4, 1, 28)

	divs, err := exp.db.GetDividends("", "", "", cutoffDate, 0)
	if err == nil {
		row4 := 2
		for _, d := range divs {
			f.SetCellValue(sheet4, fmt.Sprintf("A%d", row4), d.DividendID)
			f.SetCellValue(sheet4, fmt.Sprintf("B%d", row4), d.AccountID)
			f.SetCellValue(sheet4, fmt.Sprintf("C%d", row4), d.Symbol)
			f.SetCellValue(sheet4, fmt.Sprintf("D%d", row4), d.DividendDate)
			f.SetCellValue(sheet4, fmt.Sprintf("E%d", row4), d.Quantity)
			f.SetCellValue(sheet4, fmt.Sprintf("F%d", row4), d.DividendPerShare)
			f.SetCellValue(sheet4, fmt.Sprintf("G%d", row4), d.Amount)
			f.SetCellValue(sheet4, fmt.Sprintf("H%d", row4), d.ISIN)
			f.SetCellValue(sheet4, fmt.Sprintf("I%d", row4), d.Remarks)

			startCell, _ := excelize.CoordinatesToCellName(1, row4)
			endCell, _ := excelize.CoordinatesToCellName(len(divHeaders), row4)
			f.SetCellStyle(sheet4, startCell, endCell, regularStyle)
			f.SetRowHeight(sheet4, row4, 22)
			row4++
		}
		for c := 1; c <= len(divHeaders); c++ {
			colName, _ := excelize.ColumnNumberToName(c)
			f.SetColWidth(sheet4, colName, colName, 16)
		}
		_ = f.SetPanes(sheet4, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2"})
	}

	if destPath == "" {
		timestamp := time.Now().Format("20060102_150405")
		destPath = fmt.Sprintf("StockACB_Portfolio_Report_%s.xlsx", timestamp)
	}

	if err := f.SaveAs(destPath); err != nil {
		return "", fmt.Errorf("failed to save excel workbook: %w", err)
	}

	absPath, _ := filepath.Abs(destPath)
	return absPath, nil
}
