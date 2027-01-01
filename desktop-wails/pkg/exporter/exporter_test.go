package exporter

import (
	"path/filepath"
	"testing"

	"github.com/shopspring/decimal"
	"github.com/xuri/excelize/v2"

	"stock-acb-tracker/pkg/db"
	"stock-acb-tracker/pkg/engine"
)

func TestExporter_GenerateMultiTabExcel(t *testing.T) {
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "test_export.db")

	database, err := db.Open(dbPath)
	if err != nil {
		t.Fatalf("failed to open test db: %v", err)
	}
	defer database.Close()

	// Seed trade
	_, _ = database.InsertManualTransaction("ZERODHA_SELF", "RELIANCE", "BUY", 10, decimal.NewFromFloat(2500.0), "2024-01-01 10:00:00", "Initial buy")
	// Seed adjustment
	_, _ = database.InsertPnLAdjustment("ZERODHA_SELF", decimal.NewFromFloat(1000.0), "2024-01-05 00:00:00", "CARRIED_FORWARD_PROFIT", "PROFIT", "RELIANCE", "Past profit")
	// Seed dividend
	_, _ = database.InsertDividend("ZERODHA_SELF", "RELIANCE", "2024-02-01 00:00:00", decimal.NewFromFloat(150.0), 10, decimal.NewFromFloat(15.0), "", "")

	eng := engine.New(database)
	exp := New(database, eng)

	excelPath := filepath.Join(tempDir, "test_portfolio_export.xlsx")
	outPath, err := exp.ExportToExcel(excelPath, "", true)
	if err != nil {
		t.Fatalf("export failed: %v", err)
	}
	if outPath == "" {
		t.Fatalf("expected non-empty output path")
	}

	// Verify generated file with excelize
	f, err := excelize.OpenFile(excelPath)
	if err != nil {
		t.Fatalf("failed to open generated excel workbook: %v", err)
	}
	defer f.Close()

	sheets := f.GetSheetList()
	expectedSheets := []string{
		"Consolidated Family View",
		"Account-Wise Breakdown",
		"P&L Adjustments & Brokerage",
		"Dividends Ledger",
	}

	for _, es := range expectedSheets {
		found := false
		for _, s := range sheets {
			if s == es {
				found = true
				break
			}
		}
		if !found {
			t.Errorf("expected sheet %q not found in %v", es, sheets)
		}
	}

	// Check Consolidated sheet has data row
	val, err := f.GetCellValue("Consolidated Family View", "A2")
	if err != nil || val != "RELIANCE" {
		t.Errorf("expected cell A2 to be RELIANCE, got %q (err: %v)", val, err)
	}
}

