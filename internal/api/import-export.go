package api

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/tanq16/expenseowl/internal/storage"
)

// exports all expenses to CSV
func (h *Handler) ExportCSV(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, ErrorResponse{Error: "Method not allowed"})
		return
	}
	expenses, err := h.storage.GetAllExpenses()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, ErrorResponse{Error: "Failed to retrieve expenses"})
		log.Printf("API ERROR: Failed to retrieve expenses for CSV export: %v\n", err)
		return
	}
	w.Header().Set("Content-Type", "text/csv")
	w.Header().Set("Content-Disposition", "attachment; filename=expenses.csv")
	writer := csv.NewWriter(w)
	defer writer.Flush()

	// Write header
	headers := []string{"ID", "Name", "Category", "Amount", "Currency", "Date", "Tags"}
	if err := writer.Write(headers); err != nil {
		log.Printf("API ERROR: Failed to write CSV header: %v\n", err)
		return
	}

	// Write records
	for _, expense := range expenses {
		record := []string{
			expense.ID,
			expense.Name,
			expense.Category,
			// expense.Currency,
			strconv.FormatFloat(expense.Amount, 'f', 2, 64),
			expense.Currency,
			expense.Date.Format(time.RFC3339),
			strings.Join(expense.Tags, ","),
		}
		if err := writer.Write(record); err != nil {
			log.Printf("API ERROR: Failed to write CSV record for expense ID %s: %v\n", expense.ID, err)
			continue
		}
	}
	log.Println("HTTP: Exported expenses to CSV")
}

// imports expenses from CSV
func (h *Handler) ImportCSV(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, ErrorResponse{Error: "Method not allowed"})
		return
	}
	if err := r.ParseMultipartForm(10 << 20); err != nil { // 10MB max file size
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Could not parse multipart form"})
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Error retrieving the file"})
		return
	}
	defer file.Close()
	reader, err := newCSVReader(file, r.FormValue("delimiter"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Failed to read CSV file"})
		return
	}
	records, err := reader.ReadAll()
	if err != nil {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Failed to read CSV file"})
		return
	}
	if len(records) < 2 {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "CSV file must have a header and at least one data row"})
		return
	}

	header := records[0]
	colMap := make(map[string]int)
	for i, col := range header {
		colMap[strings.ToLower(strings.TrimSpace(col))] = i
	}
	// Check for mandatory columns
	requiredCols := []string{"name", "amount", "date"}
	for _, col := range requiredCols {
		if _, ok := colMap[col]; !ok {
			writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: fmt.Sprintf("Missing required column: %s", col)})
			return
		}
	}
	// Get optional column indices
	idIdx, idExists := colMap["id"]
	categoryIdx, categoryExists := colMap["category"]
	tagsIdx, tagsExists := colMap["tags"]
	currencyIdx, currencyExists := colMap["currency"]
	defaultCategory := strings.TrimSpace(r.FormValue("defaultCategory"))
	if defaultCategory == "" {
		defaultCategory = "Miscellaneous"
	}

	currentCategories, err := h.storage.GetCategories()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, ErrorResponse{Error: "Could not retrieve current categories"})
		return
	}
	categorySet := make(map[string]bool)
	for _, cat := range currentCategories {
		categorySet[strings.ToLower(cat)] = true
	}
	var newCategories []string
	var importedCount, skippedCount int
	// TODO: might be worth setting default currency when we have currency updation behavior
	currencyVal, err := h.storage.GetDefaultCurrency()
	if err != nil {
		log.Printf("Error: Could not retrieve currency, shutting down import: %v\n", err)
		writeJSON(w, http.StatusInternalServerError, ErrorResponse{Error: "Could not retrieve currency"})
		return
	}

	for i, record := range records[1:] {
		if len(record) != len(header) {
			log.Printf("Warning: Skipping row %d due to incorrect column count\n", i+2)
			skippedCount++
			continue
		}

		// Check if expense exists by ID, if provided - without doing a clash resolution
		if idExists {
			id := record[idIdx]
			if _, err := h.storage.GetExpense(id); err == nil {
				log.Printf("Info: Skipping row %d because expense with ID '%s' already exists\n", i+2, id)
				skippedCount++
				continue
			}
		}

		// Check for currency field, if provided - default is retrieved
		localCurrency := currencyVal
		if currencyExists {
			currency := record[currencyIdx]
			if !storage.IsValidCurrency(currency) {
				log.Printf("Warning: Skipping row %d due to invalid currency: %s\n", i+2, currency)
				skippedCount++
				continue
			}
			localCurrency = strings.ToUpper(strings.TrimSpace(currency))
		}

		amount, err := parseAmount(record[colMap["amount"]])
		if err != nil {
			log.Printf("Warning: Skipping row %d due to invalid amount: %s\n", i+2, record[colMap["amount"]])
			skippedCount++
			continue
		}
		date, err := parseDate(record[colMap["date"]])
		if err != nil {
			log.Printf("Warning: Skipping row %d due to invalid date: %v\n", i+2, err)
			skippedCount++
			continue
		}
		category := defaultCategory
		if categoryExists {
			if trimmed := strings.TrimSpace(record[categoryIdx]); trimmed != "" {
				category = trimmed
			}
		}
		if _, ok := categorySet[strings.ToLower(category)]; !ok {
			newCategories = append(newCategories, category)
			categorySet[strings.ToLower(category)] = true // Add to set to handle duplicates in the same file
		}
		var tags []string
		if tagsExists {
			tagsStr := record[tagsIdx]
			if tagsStr != "" {
				tags = strings.Split(tagsStr, ",")
				for i := range tags {
					tags[i] = strings.TrimSpace(tags[i])
				}
			}
		}

		expense := storage.Expense{
			Name:     strings.TrimSpace(record[colMap["name"]]),
			Category: category,
			Amount:   amount,
			Currency: localCurrency,
			Date:     date,
			Tags:     tags,
		}
		if err := expense.Validate(); err != nil {
			log.Printf("Warning: Skipping row %d due to validation error: %v\n", i+2, err)
			skippedCount++
			continue
		}
		if err := h.storage.AddExpense(expense); err != nil {
			log.Printf("Error: Could not add expense from row %d: %v\n", i+2, err)
			skippedCount++
			continue
		}
		importedCount++
		time.Sleep(10 * time.Millisecond) // Throttle to reduce storage overhead
	}

	if len(newCategories) > 0 {
		if err := h.storage.UpdateCategories(append(currentCategories, newCategories...)); err != nil {
			log.Printf("Warning: Failed to add new categories to config: %v\n", err)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":          "success",
		"total_processed": len(records) - 1,
		"imported":        importedCount,
		"skipped":         skippedCount,
		"new_categories":  newCategories,
	})
	log.Printf("HTTP: Imported %d expenses from CSV file. Skipped %d records.", importedCount, skippedCount)
}

// handles importing from ExpenseOwl < v4.0
// TODO: remove this in the future
func (h *Handler) ImportOldCSV(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, ErrorResponse{Error: "Method not allowed"})
		return
	}
	if err := r.ParseMultipartForm(10 << 20); err != nil { // 10MB max file size
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Could not parse multipart form"})
		return
	}

	currency := r.FormValue("currency")
	if currency == "" {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Error retrieving the currency"})
		return
	}
	if !storage.IsValidCurrency(currency) {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Invalid currency"})
		return
	}
	currency = strings.ToUpper(strings.TrimSpace(currency))

	file, _, err := r.FormFile("file")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Error retrieving the file"})
		return
	}
	defer file.Close()
	reader, err := newCSVReader(file, r.FormValue("delimiter"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Failed to read CSV file"})
		return
	}
	records, err := reader.ReadAll()
	if err != nil {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "Failed to read CSV file"})
		return
	}
	if len(records) < 2 {
		writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: "CSV file must have a header and at least one data row"})
		return
	}

	header := records[0]
	colMap := make(map[string]int)
	for i, col := range header {
		colMap[strings.ToLower(strings.TrimSpace(col))] = i
	}
	requiredCols := []string{"name", "category", "amount", "date"}
	for _, col := range requiredCols {
		if _, ok := colMap[col]; !ok {
			writeJSON(w, http.StatusBadRequest, ErrorResponse{Error: fmt.Sprintf("Missing required column: %s", col)})
			return
		}
	}

	currentCategories, err := h.storage.GetCategories()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, ErrorResponse{Error: "Could not retrieve current categories"})
		return
	}
	categorySet := make(map[string]bool)
	for _, cat := range currentCategories {
		categorySet[strings.ToLower(cat)] = true
	}
	var newCategories []string
	var importedCount, skippedCount int

	for i, record := range records[1:] {
		if len(record) != len(header) {
			log.Printf("Warning: Skipping row %d due to incorrect column count\n", i+2)
			skippedCount++
			continue
		}
		amount, err := parseAmount(record[colMap["amount"]])
		if err != nil {
			log.Printf("Warning: Skipping row %d due to invalid amount: %s\n", i+2, record[colMap["amount"]])
			skippedCount++
			continue
		}
		date, err := parseDate(record[colMap["date"]])
		if err != nil {
			log.Printf("Warning: Skipping row %d due to invalid date: %v\n", i+2, err)
			skippedCount++
			continue
		}
		category := strings.TrimSpace(record[colMap["category"]])
		if _, ok := categorySet[strings.ToLower(category)]; !ok {
			newCategories = append(newCategories, category)
			categorySet[strings.ToLower(category)] = true // Add to set to handle duplicates in the same file
		}

		// switches sign for new expenseowl
		amountUpdated := amount
		if category != "Income" {
			amountUpdated = amount * -1
		}
		expense := storage.Expense{
			Name:     strings.TrimSpace(record[colMap["name"]]),
			Category: category,
			Currency: currency,
			Amount:   amountUpdated,
			Date:     date,
		}
		if err := expense.Validate(); err != nil {
			log.Printf("Warning: Skipping row %d due to validation error: %v\n", i+2, err)
			skippedCount++
			continue
		}
		if err := h.storage.AddExpense(expense); err != nil {
			log.Printf("Error: Could not add expense from row %d: %v\n", i+2, err)
			skippedCount++
			continue
		}
		importedCount++
		time.Sleep(10 * time.Millisecond)
	}

	if len(newCategories) > 0 {
		if err := h.storage.UpdateCategories(append(currentCategories, newCategories...)); err != nil {
			log.Printf("Warning: Failed to add new categories to config: %v\n", err)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":          "success",
		"total_processed": len(records) - 1,
		"imported":        importedCount,
		"skipped":         skippedCount,
		"new_categories":  newCategories,
	})
	log.Printf("HTTP: Imported %d expenses from CSV file. Skipped %d records.", importedCount, skippedCount)
}

func newCSVReader(r io.Reader, delimiter string) (*csv.Reader, error) {
	data, err := io.ReadAll(r)
	if err != nil {
		return nil, err
	}
	reader := csv.NewReader(bytes.NewReader(data))
	switch delimiter {
	case ";":
		reader.Comma = ';'
	case "\t", "tab":
		reader.Comma = '\t'
	case ",":
		reader.Comma = ','
	default:
		firstLine := string(bytes.SplitN(data, []byte("\n"), 2)[0])
		commaCount := strings.Count(firstLine, ",")
		semiCount := strings.Count(firstLine, ";")
		tabCount := strings.Count(firstLine, "\t")
		if semiCount > commaCount && semiCount >= tabCount {
			reader.Comma = ';'
		} else if tabCount > commaCount && tabCount > semiCount {
			reader.Comma = '\t'
		}
	}
	return reader, nil
}

func parseAmount(raw string) (float64, error) {
	s := strings.TrimSpace(raw)
	lastComma := strings.LastIndex(s, ",")
	lastDot := strings.LastIndex(s, ".")
	if lastComma != -1 && lastDot != -1 {
		if lastComma > lastDot {
			s = strings.ReplaceAll(s, ".", "")
			s = strings.ReplaceAll(s, ",", ".")
		} else {
			s = strings.ReplaceAll(s, ",", "")
		}
	} else if lastComma != -1 {
		if strings.Count(s, ",") == 1 {
			s = strings.ReplaceAll(s, ",", ".")
		} else {
			s = strings.ReplaceAll(s, ",", "")
		}
	}
	return strconv.ParseFloat(s, 64)
}

func parseDate(dateStr string) (time.Time, error) {
	dateFormats := []string{
		time.RFC3339,
		"02.01.2006",
		"2006-01-02T15:04:05Z07:00",
		"2006-01-02 15:04:05",
		"2006-01-02",
		"2006-1-2",
		"2006/01/02",
		"2006/1/2",
	}
	for _, format := range dateFormats {
		if d, err := time.Parse(format, dateStr); err == nil {
			return d.UTC(), nil
		}
	}
	return time.Time{}, fmt.Errorf("unable to parse date: %s", dateStr)
}
