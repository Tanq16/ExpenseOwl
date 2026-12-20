package server

import (
	"embed"
	"io/fs"
	"log/slog"
	"net/http"
	"time"

	"github.com/tanq16/expenseowl/internal/auth"
	"github.com/tanq16/expenseowl/internal/ledger"
	"github.com/tanq16/expenseowl/internal/respond"
)

//go:embed static
var staticFiles embed.FS

const csp = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

type Server struct {
	addr   string
	auth   *auth.Auth
	store  *ledger.Store
	mux    *http.ServeMux
	assets map[string]func() (*asset, error)
}

func New(addr string, authSvc *auth.Auth, store *ledger.Store) *Server {
	return &Server{
		addr:  addr,
		auth:  authSvc,
		store: store,
		mux:   http.NewServeMux(),
	}
}

func (s *Server) route(pattern string, lvl auth.Level, h auth.Handler) {
	s.mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
		acc, status := s.auth.Check(r, lvl)
		if status != 0 {
			http.Error(w, http.StatusText(status), status)
			return
		}
		h(w, r, acc)
	})
}

func withHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) Setup() error {
	staticFS, err := fs.Sub(staticFiles, "static")
	if err != nil {
		return err
	}
	if s.assets, err = loadAssets(staticFS); err != nil {
		return err
	}

	s.route("GET /static/", auth.Public, s.handleStatic)
	s.route("GET /sw.js", auth.Public, s.handleSW)
	s.route("GET /api/health", auth.Public, s.handleHealth)

	s.route("GET /api/auth/setup", auth.Public, s.auth.HandleSetupStatus)
	s.route("POST /api/auth/setup", auth.Public, s.auth.HandleSetup)
	s.route("POST /api/auth/login", auth.Public, s.auth.HandleLogin)
	s.route("POST /api/auth/login/code", auth.Public, s.auth.HandleLoginCode)
	s.route("POST /api/auth/login/password", auth.Public, s.auth.HandleLoginPassword)

	s.route("GET /api/auth/me", auth.Account, s.auth.HandleMe)
	s.route("POST /api/auth/logout", auth.Account, s.auth.HandleLogout)
	s.route("POST /api/auth/password", auth.Account, s.auth.HandleChangePassword)
	s.route("POST /api/auth/mfa", auth.Account, s.auth.HandleMFAStart)
	s.route("PUT /api/auth/mfa", auth.Account, s.auth.HandleMFAConfirm)
	s.route("DELETE /api/auth/mfa", auth.Account, s.auth.HandleMFARemove)
	s.route("GET /api/auth/tokens", auth.Account, s.auth.HandleTokensList)
	s.route("POST /api/auth/tokens", auth.Account, s.auth.HandleTokenCreate)
	s.route("DELETE /api/auth/tokens/{id}", auth.Account, s.auth.HandleTokenDelete)

	s.route("GET /api/admin/users", auth.Admin, s.auth.HandleAdminUsersList)
	s.route("POST /api/admin/users", auth.Admin, s.auth.HandleAdminUserCreate)
	s.route("POST /api/admin/users/{id}/password", auth.Admin, s.auth.HandleAdminUserResetPassword)
	s.route("DELETE /api/admin/users/{id}/mfa", auth.Admin, s.auth.HandleAdminUserResetMFA)
	s.route("DELETE /api/admin/users/{id}/sessions", auth.Admin, s.auth.HandleAdminUserRevokeSessions)
	s.route("DELETE /api/admin/users/{id}", auth.Admin, s.auth.HandleAdminUserDelete)
	s.route("GET /api/admin/spaces", auth.Admin, s.auth.HandleAdminSpacesList)
	s.route("POST /api/admin/spaces", auth.Admin, s.auth.HandleAdminSpaceCreate)
	s.route("PUT /api/admin/spaces/{id}", auth.Admin, s.auth.HandleAdminSpaceUpdate)
	s.route("POST /api/admin/spaces/{id}/members", auth.Admin, s.auth.HandleAdminSpaceAddMember)
	s.route("DELETE /api/admin/spaces/{id}/members/{userId}", auth.Admin, s.auth.HandleAdminSpaceRemoveMember)
	s.route("DELETE /api/admin/spaces/{id}", auth.Admin, s.auth.HandleAdminSpaceDelete)
	s.route("GET /api/admin/tokens", auth.Admin, s.auth.HandleAdminTokensList)
	s.route("DELETE /api/admin/tokens/{id}", auth.Admin, s.auth.HandleAdminTokenDelete)
	s.route("GET /api/admin/log", auth.Admin, s.auth.HandleAdminLog)

	s.route("GET /api/currencies", auth.Authed(auth.Read), s.handleCurrencies)
	s.route("GET /api/spaces", auth.Authed(auth.Read), s.auth.HandleListMySpaces)

	spaceRead := auth.Need(auth.Read, auth.PathSpace("space"))
	spaceWrite := auth.Need(auth.Write, auth.PathSpace("space"))

	s.route("GET /api/spaces/{space}/config", spaceRead, s.handleGetConfig)
	s.route("PATCH /api/spaces/{space}/config", spaceWrite, s.handleUpdateConfig)
	s.route("POST /api/spaces/{space}/categories/rename", spaceWrite, s.handleRenameCategory)
	s.route("GET /api/spaces/{space}/cycle", spaceRead, s.handleCycle)

	s.route("GET /api/spaces/{space}/tags", spaceRead, s.handleListTags)
	s.route("GET /api/spaces/{space}/transactions", spaceRead, s.handleListTransactions)
	s.route("POST /api/spaces/{space}/transactions", spaceWrite, s.handleCreateTransaction)
	s.route("GET /api/spaces/{space}/transactions/{id}", spaceRead, s.handleGetTransaction)
	s.route("PUT /api/spaces/{space}/transactions/{id}", spaceWrite, s.handleUpdateTransaction)
	s.route("DELETE /api/spaces/{space}/transactions/{id}", spaceWrite, s.handleDeleteTransaction)
	s.route("POST /api/spaces/{space}/transactions/bulk/update", spaceWrite, s.handleBulkUpdate)
	s.route("POST /api/spaces/{space}/transactions/bulk/delete", spaceWrite, s.handleBulkDelete)

	s.route("POST /api/spaces/{space}/transactions/{id}/attachments", spaceWrite, s.handleUploadAttachment)
	s.route("DELETE /api/spaces/{space}/transactions/{id}/attachments/{attId}", spaceWrite, s.handleDeleteAttachment)
	s.route("GET /api/spaces/{space}/attachments/{id}", spaceRead, s.handleGetAttachment)

	s.route("GET /api/spaces/{space}/recurring", spaceRead, s.handleListRecurring)
	s.route("POST /api/spaces/{space}/recurring", spaceWrite, s.handleCreateRecurring)
	s.route("POST /api/spaces/{space}/recurring/materialize", spaceWrite, s.handleMaterializeRecurring)
	s.route("PUT /api/spaces/{space}/recurring/{id}", spaceWrite, s.handleUpdateRecurring)
	s.route("DELETE /api/spaces/{space}/recurring/{id}", spaceWrite, s.handleDeleteRecurring)
	s.route("POST /api/spaces/{space}/recurring/{id}/pause", spaceWrite, s.handlePauseRecurring)
	s.route("POST /api/spaces/{space}/recurring/{id}/resume", spaceWrite, s.handleResumeRecurring)

	s.route("GET /api/spaces/{space}/analysis", spaceRead, s.handleAnalysis)

	s.route("GET /api/spaces/{space}/export/csv", spaceRead, s.handleExportCSV)
	s.route("GET /api/spaces/{space}/export/backup", spaceRead, s.handleExportBackup)
	s.route("POST /api/spaces/{space}/import/transactions", spaceWrite, s.handleImportTransactions)
	s.route("POST /api/spaces/{space}/import/backup", spaceWrite, s.handleImportBackup)
	s.route("POST /api/spaces/{space}/import/backup/check", spaceRead, s.handleCheckBackup)

	s.route("/", auth.Public, s.handleIndex)
	return nil
}

func (s *Server) Run() error {
	go s.materializeLoop()
	slog.Info("listening", "addr", s.addr)
	srv := &http.Server{
		Addr:              s.addr,
		Handler:           withHeaders(http.NewCrossOriginProtection().Handler(s.mux)),
		ReadHeaderTimeout: 10 * time.Second,
	}
	return srv.ListenAndServe()
}

func (s *Server) materializeLoop() {
	run := func() {
		if err := s.store.MaterializeAll(); err != nil {
			slog.Error("failed to materialize recurring rules", "err", err)
		}
	}
	run()
	for range time.Tick(time.Hour) {
		run()
	}
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request, _ auth.Access) {
	respond.JSON(w, r, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleSW(w http.ResponseWriter, r *http.Request, _ auth.Access) {
	w.Header().Set("Content-Type", "text/javascript")
	http.ServeFileFS(w, r, staticFiles, "static/sw.js")
}

func (s *Server) handleIndex(w http.ResponseWriter, _ *http.Request, _ auth.Access) {
	data, err := staticFiles.ReadFile("static/index.html")
	if err != nil {
		http.Error(w, "Not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "text/html")
	w.Write(data)
}
