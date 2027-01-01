package parsers

import (
	"crypto/sha256"
	"encoding/csv"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/shopspring/decimal"
	"github.com/xuri/excelize/v2"

	"stock-acb-tracker/pkg/db"
	"stock-acb-tracker/pkg/model"
)

// BrokerParser defines the contract for parsing broker statement exports.
type BrokerParser interface {
	ParseTrades(filePath, accountID string, dbConn *db.DB) (*model.IngestionResult, []model.Transaction, error)
	ParseDividends(filePath, accountID string, dbConn *db.DB) (*model.IngestionResult, []model.Dividend, error)
}

// ZerodhaParser handles Zerodha Tradebook and Dividend Statement exports.
type ZerodhaParser struct{}

func NewZerodhaParser() *ZerodhaParser {
	return &ZerodhaParser{}
}

var tradeColumnSynonyms = map[string][]string{
	"symbol":           {"tradingsymbol", "symbol", "stock", "instrument", "scrip"},
	"trade_date":       {"order_execution_time", "trade_date", "date", "execution_date", "trade_time"},
	"transaction_type": {"trade_type", "type", "transaction_type", "side", "buy/sell"},
	"quantity":         {"quantity", "qty", "volume", "shares"},
	"price":            {"price", "trade_price", "rate", "avg_price", "execution_price"},
	"trade_id":         {"trade_id", "trade id", "trade_no", "order_id", "id"},
}

var dividendColumnSynonyms = map[string][]string{
	"symbol":             {"symbol", "tradingsymbol", "stock", "instrument", "scrip"},
	"dividend_date":      {"ex_date", "exdate", "record_date", "recorddate", "date", "posting_date", "payment_date", "credit_date", "trade_date"},
	"quantity":           {"qty", "quantity", "shares", "shares_held", "volume", "eligible_shares"},
	"dividend_per_share": {"dividend_per_share", "dividend_rate", "rate", "dps", "rate_per_share", "dividend/share", "div_per_share"},
	"amount":             {"total_dividend", "total_dividend_amount", "gross_dividend", "net_dividend", "amount", "dividend_amount", "total_amount", "payout", "dividend", "net_amount", "gross_amount"},
	"isin":               {"isin", "isin_code", "security_isin"},
	"remarks":            {"remarks", "notes", "narration", "description"},
}

func normalizeToken(v string) string {
	s := strings.ToLower(strings.TrimSpace(v))
	s = strings.ReplaceAll(s, " ", "_")
	s = strings.ReplaceAll(s, "-", "_")
	s = strings.ReplaceAll(s, "/", "_")
	return s
}

// GenerateFallbackTradeID produces a deterministic SHA-256 hash for trades without trade_id.
func GenerateFallbackTradeID(accountID, symbol, tradeDate string, quantity int64, price decimal.Decimal, transactionType string) string {
	pFloat, _ := price.Float64()
	payload := fmt.Sprintf("%s|%s|%s|%d|%.4f|%s", accountID, symbol, tradeDate, quantity, pFloat, transactionType)
	sum := sha256.Sum256([]byte(payload))
	digest := fmt.Sprintf("%x", sum)[:20]
	return fmt.Sprintf("HASH_%s", digest)
}

// GenerateFallbackDividendID produces a deterministic SHA-256 hash for dividends.
func GenerateFallbackDividendID(accountID, symbol, dividendDate string, amount decimal.Decimal) string {
	amtFloat, _ := amount.Float64()
	payload := fmt.Sprintf("%s|%s|%s|%.4f", accountID, symbol, dividendDate, amtFloat)
	sum := sha256.Sum256([]byte(payload))
	digest := fmt.Sprintf("%x", sum)[:20]
	return fmt.Sprintf("DIV_%s", digest)
}

func cleanDividendSymbol(raw string) string {
	s := strings.ToUpper(strings.TrimSpace(raw))
	s = strings.TrimRight(s, "#* ")
	return s
}

func parseDateFlexible(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return time.Now().Format("2006-01-02 15:04:05")
	}

	formats := []string{
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05",
		"2006-01-02",
		"02-01-2006 15:04:05",
		"02-01-2006",
		"02/01/2006 15:04:05",
		"02/01/2006",
		"2006/01/02",
	}

	for _, f := range formats {
		if t, err := time.Parse(f, s); err == nil {
			return t.Format("2006-01-02 15:04:05")
		}
	}
	return s
}

// ParseTrades parses a Zerodha Tradebook (.xlsx, .xls, .csv).
func (p *ZerodhaParser) ParseTrades(filePath, accountID string, dbConn *db.DB) (*model.IngestionResult, []model.Transaction, error) {
	ext := strings.ToLower(filepath.Ext(filePath))
	var rows [][]string

	if ext == ".xlsx" || ext == ".xls" {
		f, err := excelize.OpenFile(filePath)
		if err != nil {
			return nil, nil, fmt.Errorf("failed to open excel file: %w", err)
		}
		defer f.Close()

		sheets := f.GetSheetList()
		if len(sheets) == 0 {
			return nil, nil, fmt.Errorf("no sheets found in %s", filepath.Base(filePath))
		}
		sheetRows, err := f.GetRows(sheets[0])
		if err != nil {
			return nil, nil, fmt.Errorf("failed to read sheet rows: %w", err)
		}
		rows = sheetRows
	} else if ext == ".csv" || ext == ".txt" {
		file, err := os.Open(filePath)
		if err != nil {
			return nil, nil, err
		}
		defer file.Close()

		reader := csv.NewReader(file)
		reader.FieldsPerRecord = -1
		reader.LazyQuotes = true
		for {
			record, err := reader.Read()
			if err == io.EOF {
				break
			}
			if err != nil {
				continue
			}
			rows = append(rows, record)
		}
	} else {
		return nil, nil, fmt.Errorf("unsupported file extension %s", ext)
	}

	// 1. Detect dynamic header row (scan first 25 rows)
	headerRowIdx := -1
	colIndices := make(map[string]int)

	maxScan := 25
	if len(rows) < maxScan {
		maxScan = len(rows)
	}

	for r := 0; r < maxScan; r++ {
		rowVals := rows[r]
		tempIndices := make(map[string]int)

		for colIdx, val := range rowVals {
			norm := normalizeToken(val)
			if norm == "" {
				continue
			}
			for standardName, synonyms := range tradeColumnSynonyms {
				if _, already := tempIndices[standardName]; already {
					continue
				}
				for _, syn := range synonyms {
					if norm == syn || (len(syn) > 4 && strings.Contains(norm, syn)) {
						tempIndices[standardName] = colIdx
						break
					}
				}
			}
		}

		// Required essential columns
		if _, hasSym := tempIndices["symbol"]; hasSym {
			if _, hasType := tempIndices["transaction_type"]; hasType {
				if _, hasQty := tempIndices["quantity"]; hasQty {
					if _, hasPrice := tempIndices["price"]; hasPrice {
						headerRowIdx = r
						colIndices = tempIndices
						break
					}
				}
			}
		}
	}

	if headerRowIdx == -1 {
		return nil, nil, fmt.Errorf("could not locate tradebook table headers within the first 25 rows of %s", filepath.Base(filePath))
	}

	// Fetch existing trade IDs from database to detect duplicates
	existingIDs := make(map[string]bool)
	if dbConn != nil {
		qRows, err := dbConn.Query("SELECT trade_id FROM transactions;")
		if err == nil {
			defer qRows.Close()
			for qRows.Next() {
				var tid string
				if errScan := qRows.Scan(&tid); errScan == nil {
					existingIDs[tid] = true
				}
			}
		}
	}

	var validTransactions []model.Transaction
	var duplicates int
	var earliestDate, latestDate string
	symbolSet := make(map[string]bool)

	for r := headerRowIdx + 1; r < len(rows); r++ {
		row := rows[r]
		if len(row) <= colIndices["symbol"] {
			continue
		}

		rawSym := strings.ToUpper(strings.TrimSpace(row[colIndices["symbol"]]))
		if rawSym == "" {
			continue
		}

		rawType := strings.ToUpper(strings.TrimSpace(row[colIndices["transaction_type"]]))
		var normType string
		if strings.HasPrefix(rawType, "B") {
			normType = "BUY"
		} else if strings.HasPrefix(rawType, "S") {
			normType = "SELL"
		} else {
			continue
		}

		// Quantity
		qtyStr := strings.TrimSpace(row[colIndices["quantity"]])
		qtyFloat, err := strconv.ParseFloat(strings.ReplaceAll(qtyStr, ",", ""), 64)
		if err != nil || qtyFloat <= 0 {
			continue
		}
		quantity := int64(qtyFloat)

		// Price (price >= 0 supported for bonus shares)
		priceStr := strings.TrimSpace(row[colIndices["price"]])
		priceFloat, err := strconv.ParseFloat(strings.ReplaceAll(priceStr, ",", ""), 64)
		if err != nil || priceFloat < 0 {
			continue
		}
		price := decimal.NewFromFloat(priceFloat).Round(2)

		// Date
		tradeDate := time.Now().Format("2006-01-02 15:04:05")
		if dIdx, ok := colIndices["trade_date"]; ok && dIdx < len(row) {
			tradeDate = parseDateFlexible(row[dIdx])
		}

		// Trade ID
		var tradeID string
		if tIdx, ok := colIndices["trade_id"]; ok && tIdx < len(row) {
			val := strings.TrimSpace(row[tIdx])
			if val != "" {
				tradeID = val
			}
		}
		if tradeID == "" {
			tradeID = GenerateFallbackTradeID(accountID, rawSym, tradeDate, quantity, price, normType)
		}

		if existingIDs[tradeID] {
			duplicates++
			continue
		}
		existingIDs[tradeID] = true

		if earliestDate == "" || tradeDate < earliestDate {
			earliestDate = tradeDate
		}
		if latestDate == "" || tradeDate > latestDate {
			latestDate = tradeDate
		}
		symbolSet[rawSym] = true

		validTransactions = append(validTransactions, model.Transaction{
			TradeID:         tradeID,
			AccountID:       accountID,
			Symbol:          rawSym,
			TransactionType: normType,
			Quantity:        quantity,
			Price:           price.Round(2).InexactFloat64(),
			TradeDate:       tradeDate,
			Notes:           fmt.Sprintf("Imported from %s", filepath.Base(filePath)),
		})
	}

	var symbols []string
	for s := range symbolSet {
		symbols = append(symbols, s)
	}

	result := &model.IngestionResult{
		FileName:       filepath.Base(filePath),
		AccountID:      accountID,
		TotalRows:      len(rows) - headerRowIdx - 1,
		ValidRows:      len(validTransactions),
		DuplicateRows:  duplicates,
		DateRangeStart: earliestDate,
		DateRangeEnd:   latestDate,
		Symbols:        symbols,
	}

	return result, validTransactions, nil
}

// CommitTrades writes validated transactions to the database in an ACID transaction.
func (p *ZerodhaParser) CommitTrades(transactions []model.Transaction, dbConn *db.DB) (int, error) {
	if len(transactions) == 0 {
		return 0, nil
	}

	tx, err := dbConn.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare(`
		INSERT OR IGNORE INTO transactions (trade_id, account_id, symbol, transaction_type, quantity, price, trade_date, notes)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?);
	`)
	if err != nil {
		return 0, err
	}
	defer stmt.Close()

	var inserted int
	for _, t := range transactions {
		res, err := stmt.Exec(t.TradeID, t.AccountID, t.Symbol, t.TransactionType, t.Quantity, t.Price, t.TradeDate, t.Notes)
		if err == nil {
			if aff, _ := res.RowsAffected(); aff > 0 {
				inserted++
			}
		}
	}

	// Backfill symbols
	_, _ = tx.Exec(`
		INSERT OR IGNORE INTO symbols (symbol)
		SELECT DISTINCT UPPER(TRIM(symbol)) FROM transactions WHERE symbol IS NOT NULL AND TRIM(symbol) != '';
	`)

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if inserted > 0 {
		dbConn.MarkDirty()
	}
	return inserted, nil
}

// ParseDividends parses a Zerodha Dividend Statement (.xlsx, .csv).
func (p *ZerodhaParser) ParseDividends(filePath, accountID string, dbConn *db.DB) (*model.IngestionResult, []model.Dividend, error) {
	ext := strings.ToLower(filepath.Ext(filePath))
	var rows [][]string

	if ext == ".xlsx" || ext == ".xls" {
		f, err := excelize.OpenFile(filePath)
		if err != nil {
			return nil, nil, fmt.Errorf("failed to open excel file: %w", err)
		}
		defer f.Close()

		sheets := f.GetSheetList()
		if len(sheets) == 0 {
			return nil, nil, fmt.Errorf("no sheets found in %s", filepath.Base(filePath))
		}
		sheetRows, err := f.GetRows(sheets[0])
		if err != nil {
			return nil, nil, fmt.Errorf("failed to read sheet rows: %w", err)
		}
		rows = sheetRows
	} else if ext == ".csv" || ext == ".txt" {
		file, err := os.Open(filePath)
		if err != nil {
			return nil, nil, err
		}
		defer file.Close()

		reader := csv.NewReader(file)
		reader.FieldsPerRecord = -1
		reader.LazyQuotes = true
		for {
			record, err := reader.Read()
			if err == io.EOF {
				break
			}
			if err != nil {
				continue
			}
			rows = append(rows, record)
		}
	} else {
		return nil, nil, fmt.Errorf("unsupported file extension %s", ext)
	}

	// 1. Detect dynamic dividend header (scan first 30 rows)
	headerRowIdx := -1
	colIndices := make(map[string]int)

	maxScan := 30
	if len(rows) < maxScan {
		maxScan = len(rows)
	}

	for r := 0; r < maxScan; r++ {
		rowVals := rows[r]
		tempIndices := make(map[string]int)

		for colIdx, val := range rowVals {
			norm := normalizeToken(val)
			if norm == "" {
				continue
			}
			for standardName, synonyms := range dividendColumnSynonyms {
				if _, already := tempIndices[standardName]; already {
					continue
				}
				for _, syn := range synonyms {
					if norm == syn || (len(syn) > 4 && strings.Contains(norm, syn)) {
						tempIndices[standardName] = colIdx
						break
					}
				}
			}
		}

		if _, hasSym := tempIndices["symbol"]; hasSym {
			if _, hasAmt := tempIndices["amount"]; hasAmt {
				headerRowIdx = r
				colIndices = tempIndices
				break
			}
		}
	}

	if headerRowIdx == -1 {
		return nil, nil, fmt.Errorf("could not locate dividend table headers within the first 30 rows of %s", filepath.Base(filePath))
	}

	existingIDs := make(map[string]bool)
	if dbConn != nil {
		qRows, err := dbConn.Query("SELECT dividend_id FROM dividends;")
		if err == nil {
			defer qRows.Close()
			for qRows.Next() {
				var did string
				if errScan := qRows.Scan(&did); errScan == nil {
					existingIDs[did] = true
				}
			}
		}
	}

	var validDividends []model.Dividend
	var duplicates int
	var earliestDate, latestDate string
	symbolSet := make(map[string]bool)

	for r := headerRowIdx + 1; r < len(rows); r++ {
		row := rows[r]
		if len(row) <= colIndices["symbol"] || len(row) <= colIndices["amount"] {
			continue
		}

		rawSym := cleanDividendSymbol(row[colIndices["symbol"]])
		if rawSym == "" {
			continue
		}

		amtStr := strings.TrimSpace(row[colIndices["amount"]])
		amtFloat, err := strconv.ParseFloat(strings.ReplaceAll(amtStr, ",", ""), 64)
		if err != nil || amtFloat <= 0 {
			continue
		}
		amount := decimal.NewFromFloat(amtFloat).Round(2)

		divDate := time.Now().Format("2006-01-02 15:04:05")
		if dIdx, ok := colIndices["dividend_date"]; ok && dIdx < len(row) {
			divDate = parseDateFlexible(row[dIdx])
		}

		var qty int64
		if qIdx, ok := colIndices["quantity"]; ok && qIdx < len(row) {
			if qf, err := strconv.ParseFloat(strings.ReplaceAll(row[qIdx], ",", ""), 64); err == nil {
				qty = int64(qf)
			}
		}

		dps := decimal.Zero
		if dpsIdx, ok := colIndices["dividend_per_share"]; ok && dpsIdx < len(row) {
			if df, err := strconv.ParseFloat(strings.ReplaceAll(row[dpsIdx], ",", ""), 64); err == nil {
				dps = decimal.NewFromFloat(df).Round(2)
			}
		}

		isin := ""
		if isinIdx, ok := colIndices["isin"]; ok && isinIdx < len(row) {
			isin = strings.TrimSpace(row[isinIdx])
		}

		remarks := ""
		if remIdx, ok := colIndices["remarks"]; ok && remIdx < len(row) {
			remarks = strings.TrimSpace(row[remIdx])
		}

		divID := GenerateFallbackDividendID(accountID, rawSym, divDate, amount)
		if existingIDs[divID] {
			duplicates++
			continue
		}
		existingIDs[divID] = true

		if earliestDate == "" || divDate < earliestDate {
			earliestDate = divDate
		}
		if latestDate == "" || divDate > latestDate {
			latestDate = divDate
		}
		symbolSet[rawSym] = true

		validDividends = append(validDividends, model.Dividend{
			DividendID:       divID,
			AccountID:        accountID,
			Symbol:           rawSym,
			DividendDate:     divDate,
			Quantity:         qty,
			DividendPerShare: dps.Round(2).InexactFloat64(),
			Amount:           amount.Round(2).InexactFloat64(),
			ISIN:             isin,
			Remarks:          remarks,
		})
	}

	var symbols []string
	for s := range symbolSet {
		symbols = append(symbols, s)
	}

	result := &model.IngestionResult{
		FileName:       filepath.Base(filePath),
		AccountID:      accountID,
		TotalRows:      len(rows) - headerRowIdx - 1,
		ValidRows:      len(validDividends),
		DuplicateRows:  duplicates,
		DateRangeStart: earliestDate,
		DateRangeEnd:   latestDate,
		Symbols:        symbols,
	}

	return result, validDividends, nil
}

// CommitDividends writes validated dividends to the database in an ACID transaction.
func (p *ZerodhaParser) CommitDividends(dividends []model.Dividend, dbConn *db.DB) (int, error) {
	if len(dividends) == 0 {
		return 0, nil
	}

	tx, err := dbConn.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare(`
		INSERT OR IGNORE INTO dividends (dividend_id, account_id, symbol, dividend_date, quantity, dividend_per_share, amount, isin, remarks)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
	`)
	if err != nil {
		return 0, err
	}
	defer stmt.Close()

	var inserted int
	for _, d := range dividends {
		res, err := stmt.Exec(d.DividendID, d.AccountID, d.Symbol, d.DividendDate, d.Quantity, d.DividendPerShare, d.Amount, d.ISIN, d.Remarks)
		if err == nil {
			if aff, _ := res.RowsAffected(); aff > 0 {
				inserted++
			}
		}
	}

	_, _ = tx.Exec(`
		INSERT OR IGNORE INTO symbols (symbol)
		SELECT DISTINCT UPPER(TRIM(symbol)) FROM dividends WHERE symbol IS NOT NULL AND TRIM(symbol) != '';
	`)

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if inserted > 0 {
		dbConn.MarkDirty()
	}
	return inserted, nil
}

