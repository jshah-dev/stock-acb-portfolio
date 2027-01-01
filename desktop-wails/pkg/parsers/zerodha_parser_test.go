package parsers

import (
	"os"
	"path/filepath"
	"testing"

	"stock-acb-tracker/pkg/db"
)

func TestZerodhaParser_CSVTrades(t *testing.T) {
	tempDir := t.TempDir()
	csvPath := filepath.Join(tempDir, "tradebook.csv")

	// Mock Zerodha Tradebook with 3 metadata banner rows, then table header
	content := `Zerodha Broking Limited
Client ID: FT8594
Tradebook from 01-04-2023 to 31-03-2024
symbol,trade_date,trade_type,quantity,price,order_execution_time
INFY,2023-05-10,BUY,10,1450.50,2023-05-10 10:15:30
TCS,2023-06-15,BUY,5,3200.00,2023-06-15 11:20:00
INFY,2023-07-20,SELL,5,1550.00,2023-07-20 14:05:00
`
	if err := os.WriteFile(csvPath, []byte(content), 0644); err != nil {
		t.Fatalf("failed to write csv: %v", err)
	}

	dbPath := filepath.Join(tempDir, "test.db")
	database, err := db.Open(dbPath)
	if err != nil {
		t.Fatalf("failed to open db: %v", err)
	}
	defer database.Close()

	parser := NewZerodhaParser()

	// 1. Initial Parse
	res, txs, err := parser.ParseTrades(csvPath, "ZERODHA_SELF", database)
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	if res.ValidRows != 3 {
		t.Errorf("expected 3 valid rows, got %d", res.ValidRows)
	}
	if res.DuplicateRows != 0 {
		t.Errorf("expected 0 duplicates, got %d", res.DuplicateRows)
	}

	// 2. Commit
	inserted, err := parser.CommitTrades(txs, database)
	if err != nil {
		t.Fatalf("commit failed: %v", err)
	}
	if inserted != 3 {
		t.Errorf("expected 3 inserted, got %d", inserted)
	}

	// 3. Repeat Parse to test deduplication
	res2, txs2, err := parser.ParseTrades(csvPath, "ZERODHA_SELF", database)
	if err != nil {
		t.Fatalf("second parse failed: %v", err)
	}
	if res2.DuplicateRows != 3 {
		t.Errorf("expected 3 duplicates on repeat, got %d", res2.DuplicateRows)
	}
	if len(txs2) != 0 {
		t.Errorf("expected 0 new transactions on repeat, got %d", len(txs2))
	}
}

func TestZerodhaParser_CSVDividends(t *testing.T) {
	tempDir := t.TempDir()
	csvPath := filepath.Join(tempDir, "dividends.csv")

	// Notice corporate action marker 'HDFCBANK#' and metadata banner
	content := `Dividend Statement
Financial Year 2023-24
Symbol,Posting Date,Shares Held,Gross Amount,Rate Per Share,ISIN
HDFCBANK#,2023-08-10,50,950.00,19.00,INE040A01034
INFY*,2023-10-25,10,180.00,18.00,INE009A01021
`
	if err := os.WriteFile(csvPath, []byte(content), 0644); err != nil {
		t.Fatalf("failed to write csv: %v", err)
	}

	dbPath := filepath.Join(tempDir, "test_div.db")
	database, err := db.Open(dbPath)
	if err != nil {
		t.Fatalf("failed to open db: %v", err)
	}
	defer database.Close()

	parser := NewZerodhaParser()

	// 1. Parse
	res, divs, err := parser.ParseDividends(csvPath, "ZERODHA_SELF", database)
	if err != nil {
		t.Fatalf("parse dividends failed: %v", err)
	}
	if res.ValidRows != 2 {
		t.Errorf("expected 2 valid rows, got %d", res.ValidRows)
	}
	// Check cleaned symbols
	if divs[0].Symbol != "HDFCBANK" {
		t.Errorf("expected HDFCBANK (stripped #), got %s", divs[0].Symbol)
	}
	if divs[1].Symbol != "INFY" {
		t.Errorf("expected INFY (stripped *), got %s", divs[1].Symbol)
	}

	// 2. Commit
	inserted, err := parser.CommitDividends(divs, database)
	if err != nil {
		t.Fatalf("commit dividends failed: %v", err)
	}
	if inserted != 2 {
		t.Errorf("expected 2 inserted, got %d", inserted)
	}
}

func TestZerodhaParser_RealSampleExcel(t *testing.T) {
	samplePath := filepath.Join("..", "..", "..", "test_data", "tradebook-FT8594-EQ.xlsx")
	if _, err := os.Stat(samplePath); err != nil {
		t.Skip("sample tradebook-FT8594-EQ.xlsx not present, skipping")
	}

	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "test_excel.db")
	database, err := db.Open(dbPath)
	if err != nil {
		t.Fatalf("failed to open db: %v", err)
	}
	defer database.Close()

	parser := NewZerodhaParser()
	res, txs, err := parser.ParseTrades(samplePath, "ZERODHA_SELF", database)
	if err != nil {
		t.Fatalf("parsing real sample tradebook failed: %v", err)
	}

	if res.ValidRows == 0 {
		t.Fatalf("expected valid rows from sample excel, got 0")
	}

	inserted, err := parser.CommitTrades(txs, database)
	if err != nil {
		t.Fatalf("commit real sample trades failed: %v", err)
	}
	if inserted != res.ValidRows {
		t.Errorf("expected %d inserted, got %d", res.ValidRows, inserted)
	}
}
