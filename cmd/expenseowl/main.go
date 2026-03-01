package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"

	"github.com/tanq16/expenseowl/internal/api"
	"github.com/tanq16/expenseowl/internal/storage"
)

var version = "dev"

func runServer(port int) {
	storage, err := storage.InitializeStorage()
	if err != nil {
		log.Fatalf("Failed to initialize storage: %v", err)
	}
	defer storage.Close()
	handler := api.NewHandler(storage)

	// CORS middleware wrapper
	corsHandler := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			// Set CORS headers
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")

			// Handle preflight requests
			if r.Method == "OPTIONS" {
			
	// UI Handlers
	http.HandleFunc("/", corsHandler(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		if err := web.ServeTemplate(w, "index.html"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve template: %v", err)
			http.Error(w, "Failed to serve template", http.StatusInternalServerError)
			return
		}
	}))
	http.HandleFunc("/table", corsHandler(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/table" {
			http.NotFound(w, r)
			return
		}
		if err := web.ServeTemplate(w, "table.html"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve template: %v", err)
			http.Error(w, "Failed to serve template", http.StatusInternalServerError)
			return
		}
	}))
	http.HandleFunc("/settings", corsHandler(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/settings" {
			http.NotFound(w, r)
			return
		}
		if err := web.ServeTemplate(w, "settings.html"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve template: %v", err)
			http.Error(w, "Failed to serve template", http.StatusInternalServerError)
			return
		}
	}))	w.WriteHeader(http.StatusOK)
				return
			}

			// Call the original handler
			h(w, r)
		}
	}

	// Version Handler
	http.HandleFunc("/api/version", corsHandler(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		w.Write([]byte(version))
	}))

	// Config
	http.HandleFunc("/api/config", corsHandler(handler.GetConfig))
	http.HandleFunc("/api/categories", corsHandler(handler.GetCategories))
	http.HandleFunc("/api/categories/edit", corsHandler(handler.UpdateCategories))
	http.HandleFunc("/api/currency", corsHandler(handler.GetCurrency))
	http.HandleFunc("/api/currency/edit", corsHandler(handler.UpdateCurrency))
	http.HandleFunc("/api/startdate", corsHandler(handler.GetStartDate))
	http.HandleFunc("/api/startdate/edit", corsHandler(handler.UpdateStartDate))
	// http.HandleFunc("/api/tags", handler.GetTags)
	// http.HandleFunc("/api/tags/edit", handler.UpdateTags)

	// Expenses
	http.HandleFunc("/api/expense", corsHandler(handler.AddExpense))                     // PUT for add
	http.HandleFunc("/api/expenses", corsHandler(handler.GetExpenses))                   // GET all
	http.HandleFunc("/api/expense/edit", corsHandler(handler.EditExpense))               // PUT for edit
	http.HandleFunc("/api/expense/delete", corsHandler(handler.DeleteExpense))           // DELETE for single
	http.HandleFunc("/api/expenses/delete", corsHandler(handler.DeleteMultipleExpenses)) // DELETE for multiple

	// Recurring Expenses
	http.HandleFunc("/api/recurring-expense", corsHandler(handler.AddRecurringExpense))           // PUT for add
	http.HandleFunc("/api/recurring-expenses", corsHandler(handler.GetRecurringExpenses))         // GET all
	http.HandleFunc("/api/recurring-expense/edit", corsHandler(handler.UpdateRecurringExpense))   // PUT for edit
	http.HandleFunc("/api/recurring-expense/delete", corsHandler(handler.DeleteRecurringExpense)) // DELETE

	// Import/Export
	http.HandleFunc("/api/export/csv", corsHandler(handler.ExportCSV))
	http.HandleFunc("/api/import/csv", corsHandler(handler.ImportCSV))
	http.HandleFunc("/api/import/csvold", corsHandler(handler.ImportOldCSV))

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
