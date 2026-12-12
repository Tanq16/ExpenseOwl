package server

import (
	"embed"
	"io/fs"
	"log/slog"
	"net/http"
	"time"

	"github.com/tanq16/expenseowl/internal/ledger"
)

//go:embed static
var staticFiles embed.FS

type Server struct {
	addr      string
	configDir string
	store     *ledger.Store
	mux       *http.ServeMux
	assets    map[string]func() (*asset, error)
}

func New(addr, configDir string, store *ledger.Store) *Server {
	return &Server{
		addr:      addr,
		configDir: configDir,
		store:     store,
		mux:       http.NewServeMux(),
	}
}

func (s *Server) Setup() error {
	staticFS, err := fs.Sub(staticFiles, "static")
	if err != nil {
		return err
	}
	if s.assets, err = loadAssets(staticFS); err != nil {
		return err
	}
	s.mux.HandleFunc("GET /static/", s.handleStatic)
	s.mux.HandleFunc("GET /sw.js", s.handleSW)

	s.mux.HandleFunc("GET /api/health", s.handleHealth)
	s.mux.HandleFunc("GET /api/config", s.handleGetConfig)
	s.mux.HandleFunc("PUT /api/config", s.handleUpdateConfig)
	s.mux.HandleFunc("GET /api/currencies", s.handleCurrencies)
	s.mux.HandleFunc("GET /api/cycle", s.handleCycle)

	s.mux.HandleFunc("GET /api/transactions", s.handleListTransactions)
	s.mux.HandleFunc("POST /api/transactions", s.handleCreateTransaction)
	s.mux.HandleFunc("GET /api/transactions/{id}", s.handleGetTransaction)
	s.mux.HandleFunc("PUT /api/transactions/{id}", s.handleUpdateTransaction)
	s.mux.HandleFunc("DELETE /api/transactions/{id}", s.handleDeleteTransaction)
	s.mux.HandleFunc("POST /api/transactions/bulk/category", s.handleBulkCategory)
	s.mux.HandleFunc("POST /api/transactions/bulk/delete", s.handleBulkDelete)

	s.mux.HandleFunc("POST /api/transactions/{id}/attachments", s.handleUploadAttachment)
	s.mux.HandleFunc("DELETE /api/transactions/{id}/attachments/{attId}", s.handleDeleteAttachment)
	s.mux.HandleFunc("GET /api/attachments/{id}", s.handleGetAttachment)

	s.mux.HandleFunc("GET /api/recurring", s.handleListRecurring)
	s.mux.HandleFunc("POST /api/recurring", s.handleCreateRecurring)
	s.mux.HandleFunc("PUT /api/recurring/{id}", s.handleUpdateRecurring)
	s.mux.HandleFunc("DELETE /api/recurring/{id}", s.handleDeleteRecurring)
	s.mux.HandleFunc("POST /api/recurring/{id}/pause", s.handlePauseRecurring)
	s.mux.HandleFunc("POST /api/recurring/{id}/resume", s.handleResumeRecurring)

	s.mux.HandleFunc("GET /api/analysis", s.handleAnalysis)

	s.mux.HandleFunc("GET /api/export/csv", s.handleExportCSV)
	s.mux.HandleFunc("GET /api/export/json", s.handleExportJSON)
	s.mux.HandleFunc("GET /api/export/backup", s.handleExportBackup)
	s.mux.HandleFunc("POST /api/import/transactions", s.handleImportTransactions)
	s.mux.HandleFunc("POST /api/import/backup", s.handleImportBackup)

	s.mux.HandleFunc("/", s.handleIndex)
	return nil
}

func (s *Server) Run() error {
	slog.Info("listening", "addr", s.addr)
	srv := &http.Server{
		Addr:              s.addr,
		Handler:           http.NewCrossOriginProtection().Handler(s.mux),
		ReadHeaderTimeout: 10 * time.Second,
	}
	return srv.ListenAndServe()
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte(`{"status":"ok"}`))
}

func (s *Server) handleSW(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/javascript")
	http.ServeFileFS(w, r, staticFiles, "static/sw.js")
}

func (s *Server) handleIndex(w http.ResponseWriter, r *http.Request) {
	data, err := staticFiles.ReadFile("static/index.html")
	if err != nil {
		http.Error(w, "Not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "text/html")
	w.Write(data)
}
