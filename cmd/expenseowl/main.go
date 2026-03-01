package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"

	"github.com/tanq16/expenseowl/internal/api"
	"github.com/tanq16/expenseowl/internal/storage"
	"github.com/tanq16/expenseowl/internal/web"
)

var version = "dev"

func runServer(port int) {
	storage, err := storage.InitializeStorage()
	if err != nil {
		log.Fatalf("Failed to initialize storage: %v", err)
	}
	defer storage.Close()
	handler := api.NewHandler(storage)

	// Version Handler
	http.HandleFunc("/api/version", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		w.Write([]byte(version))
	})

	// UI Handlers
	http.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html")
		if err := web.ServeTemplate(w, "index.html"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve template: %v", err)
			http.Error(w, "Failed to serve template", http.StatusInternalServerError)
			return
		}
	})
	http.HandleFunc("/api/table", handler.ServeTableView)
	http.HandleFunc("/api/settings", handler.ServeSettingsPage)

	// Static File Handlers
	http.HandleFunc("/api/functions.js", handler.ServeStaticFile)
	http.HandleFunc("/api/manifest.json", handler.ServeStaticFile)
	http.HandleFunc("/api/sw.js", handler.ServeStaticFile)
	http.HandleFunc("/api/pwa/", handler.ServeStaticFile)
	http.HandleFunc("/api/style.css", handler.ServeStaticFile)
	http.HandleFunc("/api/favicon.ico", handler.ServeStaticFile)
	http.HandleFunc("/api/chart.min.js", handler.ServeStaticFile)
	http.HandleFunc("/api/fa.min.css", handler.ServeStaticFile)
	http.HandleFunc("/api/webfonts/", handler.ServeStaticFile)

	// Config
	http.HandleFunc("/api/config", handler.GetConfig)
	http.HandleFunc("/api/categories", handler.GetCategories)
	http.HandleFunc("/api/categories/edit", handler.UpdateCategories)
	http.HandleFunc("/api/currency", handler.GetCurrency)
	http.HandleFunc("/api/currency/edit", handler.UpdateCurrency)
	http.HandleFunc("/api/startdate", handler.GetStartDate)
	http.HandleFunc("/api/startdate/edit", handler.UpdateStartDate)
	// http.HandleFunc("/api/tags", handler.GetTags)
	// http.HandleFunc("/api/tags/edit", handler.UpdateTags)

	// Expenses
	http.HandleFunc("/api/expense", handler.AddExpense)                     // PUT for add
	http.HandleFunc("/api/expenses", handler.GetExpenses)                   // GET all
	http.HandleFunc("/api/expense/edit", handler.EditExpense)               // PUT for edit
	http.HandleFunc("/api/expense/delete", handler.DeleteExpense)           // DELETE for single
	http.HandleFunc("/api/expenses/delete", handler.DeleteMultipleExpenses) // DELETE for multiple

	// Recurring Expenses
	http.HandleFunc("/api/recurring-expense", handler.AddRecurringExpense)           // PUT for add
	http.HandleFunc("/api/recurring-expenses", handler.GetRecurringExpenses)         // GET all
	http.HandleFunc("/api/recurring-expense/edit", handler.UpdateRecurringExpense)   // PUT for edit
	http.HandleFunc("/api/recurring-expense/delete", handler.DeleteRecurringExpense) // DELETE

	// Import/Export
	http.HandleFunc("/api/export/csv", handler.ExportCSV)
	http.HandleFunc("/api/import/csv", handler.ImportCSV)
	http.HandleFunc("/api/import/csvold", handler.ImportOldCSV)

	log.Println("Starting server on port", port, "...")
	if err := http.ListenAndServe(fmt.Sprint(":", port), nil); err != nil {
		log.Fatalf("Server failed to start: %v", err)
	}
}

func main() {
	port := flag.Int("port", 8080, "Port to serve from")
	flag.Parse()
	runServer(*port)
}
