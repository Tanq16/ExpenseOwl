package server

import (
	"bytes"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/tanq16/expenseowl/internal/auth"
	"github.com/tanq16/expenseowl/internal/ledger"
	"github.com/tanq16/expenseowl/internal/respond"
)

const (
	maxJSONBytes       = 2 << 20
	maxImportJSONBytes = 25 << 20
	maxUploadBytes     = 12 << 20
)

func writeError(w http.ResponseWriter, r *http.Request, err error) {
	if fe, ok := errors.AsType[*ledger.FieldError](err); ok {
		respond.JSON(w, r, http.StatusBadRequest, map[string]string{"error": fe.Msg, "field": fe.Field})
		return
	}
	status := http.StatusInternalServerError
	msg := "internal server error"
	if errors.Is(err, ledger.ErrNotFound) {
		status = http.StatusNotFound
		msg = "not found"
	} else if errors.Is(err, ledger.ErrInvalid) {
		status = http.StatusBadRequest
		msg = strings.TrimPrefix(err.Error(), ledger.ErrInvalid.Error()+": ")
	} else {
		slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
	}
	respond.Error(w, r, status, msg)
}

func readJSON(w http.ResponseWriter, r *http.Request, limit int64, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	if err := json.UnmarshalRead(r.Body, dst); err != nil {
		return fmt.Errorf("%w: %v", ledger.ErrInvalid, err)
	}
	return nil
}

func queryToday(r *http.Request) string {
	if v := strings.TrimSpace(r.URL.Query().Get("today")); v != "" {
		return v
	}
	return time.Now().UTC().Format("2006-01-02")
}

func queryLocation(r *http.Request) *time.Location {
	q := r.URL.Query()
	if name := q.Get("tz"); name != "" {
		if loc, err := time.LoadLocation(name); err == nil {
			return loc
		}
	}
	offset, _ := strconv.Atoi(q.Get("tzOffset"))
	return time.FixedZone("", -offset*60)
}

func parseTxQuery(r *http.Request) ledger.TransactionQuery {
	q := r.URL.Query()
	return ledger.TransactionQuery{
		StartDate: q.Get("start"),
		EndDate:   q.Get("end"),
		Currency:  q.Get("currency"),
		Type:      q.Get("type"),
		Category:  q.Get("category"),
		Tag:       q.Get("tag"),
		UserID:    q.Get("user"),
		Search:    q.Get("q"),
		SortBy:    q.Get("sortBy"),
		SortDir:   q.Get("sortDir"),
		Loc:       queryLocation(r),
	}
}

func (s *Server) handleGetConfig(w http.ResponseWriter, r *http.Request, a auth.Access) {
	cfg, err := s.store.GetConfig(a.Space)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, cfg)
}

func (s *Server) handleUpdateConfig(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var patch ledger.ConfigPatch
	if err := readJSON(w, r, maxJSONBytes, &patch); err != nil {
		writeError(w, r, err)
		return
	}
	updated, err := s.store.UpdateConfig(a.Space, patch)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, updated)
}

func (s *Server) handleRenameCategory(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var payload struct {
		From string `json:"from"`
		To   string `json:"to"`
	}
	if err := readJSON(w, r, maxJSONBytes, &payload); err != nil {
		writeError(w, r, err)
		return
	}
	count, err := s.store.RenameCategory(a.Space, payload.From, payload.To)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, map[string]int{"updated": count})
}

func (s *Server) handleCurrencies(w http.ResponseWriter, r *http.Request, _ auth.Access) {
	respond.JSON(w, r, http.StatusOK, ledger.Currencies())
}

func (s *Server) handleCycle(w http.ResponseWriter, r *http.Request, a auth.Access) {
	cfg, err := s.store.GetConfig(a.Space)
	if err != nil {
		writeError(w, r, err)
		return
	}
	q := r.URL.Query()
	year, errY := strconv.Atoi(q.Get("year"))
	month, errM := strconv.Atoi(q.Get("month"))
	var info ledger.CycleInfo
	if errY == nil && errM == nil && year > 1900 && month >= 1 && month <= 12 {
		info = ledger.CycleForMonth(year, month, cfg.CycleStartDay, cfg.CycleLabel)
	} else {
		info = ledger.CurrentCycle(queryToday(r), cfg.CycleStartDay, cfg.CycleLabel)
	}
	respond.JSON(w, r, http.StatusOK, info)
}

func (s *Server) handleListTransactions(w http.ResponseWriter, r *http.Request, a auth.Access) {
	res, err := s.store.ListTransactions(a.Space, parseTxQuery(r))
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, res)
}

func (s *Server) handleCreateTransaction(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var tx ledger.Transaction
	if err := readJSON(w, r, maxJSONBytes, &tx); err != nil {
		writeError(w, r, err)
		return
	}
	tx.UserID = a.User.ID
	created, err := s.store.CreateTransaction(a.Space, tx)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusCreated, created)
}

func (s *Server) handleGetTransaction(w http.ResponseWriter, r *http.Request, a auth.Access) {
	tx, err := s.store.GetTransaction(a.Space, r.PathValue("id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, tx)
}

func (s *Server) handleUpdateTransaction(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var tx ledger.Transaction
	if err := readJSON(w, r, maxJSONBytes, &tx); err != nil {
		writeError(w, r, err)
		return
	}
	tx.UserID = a.User.ID
	scope := r.URL.Query().Get("scope")
	updated, err := s.store.UpdateTransaction(a.Space, r.PathValue("id"), tx, scope)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, updated)
}

func (s *Server) handleDeleteTransaction(w http.ResponseWriter, r *http.Request, a auth.Access) {
	if err := s.store.DeleteTransaction(a.Space, r.PathValue("id")); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleListTags(w http.ResponseWriter, r *http.Request, a auth.Access) {
	tags, err := s.store.ListTags(a.Space)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, tags)
}

func (s *Server) handleBulkUpdate(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var payload struct {
		IDs   []string         `json:"ids"`
		Patch ledger.BulkPatch `json:"patch"`
	}
	if err := readJSON(w, r, maxJSONBytes, &payload); err != nil {
		writeError(w, r, err)
		return
	}
	count, err := s.store.BulkUpdateTransactions(a.Space, payload.IDs, payload.Patch)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, map[string]int{"updated": count})
}

func (s *Server) handleBulkDelete(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var payload struct {
		IDs []string `json:"ids"`
	}
	if err := readJSON(w, r, maxJSONBytes, &payload); err != nil {
		writeError(w, r, err)
		return
	}
	count, err := s.store.BulkDeleteTransactions(a.Space, payload.IDs)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, map[string]int{"deleted": count})
}

func (s *Server) handleUploadAttachment(w http.ResponseWriter, r *http.Request, a auth.Access) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadBytes)
	if err := r.ParseMultipartForm(maxUploadBytes); err != nil {
		writeError(w, r, fmt.Errorf("%w: upload too large or invalid form", ledger.ErrInvalid))
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, r, fmt.Errorf("%w: missing file field", ledger.ErrInvalid))
		return
	}
	defer file.Close()

	att, err := s.store.AddAttachment(a.Space, r.PathValue("id"), header.Filename, file)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusCreated, att)
}

func (s *Server) handleDeleteAttachment(w http.ResponseWriter, r *http.Request, a auth.Access) {
	if err := s.store.DeleteAttachment(a.Space, r.PathValue("id"), r.PathValue("attId")); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleGetAttachment(w http.ResponseWriter, r *http.Request, a auth.Access) {
	f, att, err := s.store.OpenAttachment(a.Space, r.PathValue("id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	defer f.Close()
	mime, ok := ledger.CanonicalAttachmentMime(att.Ext)
	if !ok {
		http.Error(w, "unsupported media type", http.StatusUnsupportedMediaType)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", fmt.Sprintf(`inline; filename=%q`, att.Filename))
	w.Header().Set("Cache-Control", "private, max-age=3600")
	info, err := f.Stat()
	if err != nil {
		slog.Error("failed to stat attachment", "err", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	http.ServeContent(w, r, att.Filename, info.ModTime(), f)
}

func (s *Server) handleListRecurring(w http.ResponseWriter, r *http.Request, a auth.Access) {
	rules, err := s.store.ListRecurringRules(a.Space)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, rules)
}

func (s *Server) handleMaterializeRecurring(w http.ResponseWriter, r *http.Request, a auth.Access) {
	if err := s.store.MaterializeRecurring(a.Space, queryToday(r)); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleCreateRecurring(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var rule ledger.RecurringRule
	if err := readJSON(w, r, maxJSONBytes, &rule); err != nil {
		writeError(w, r, err)
		return
	}
	rule.UserID = a.User.ID
	created, err := s.store.CreateRecurringRule(a.Space, rule, queryToday(r))
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusCreated, created)
}

func (s *Server) handleUpdateRecurring(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var rule ledger.RecurringRule
	if err := readJSON(w, r, maxJSONBytes, &rule); err != nil {
		writeError(w, r, err)
		return
	}
	rule.UserID = a.User.ID
	updated, err := s.store.UpdateRecurringRule(a.Space, r.PathValue("id"), rule, r.URL.Query().Get("scope"), queryToday(r))
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, updated)
}

func (s *Server) handlePauseRecurring(w http.ResponseWriter, r *http.Request, a auth.Access) {
	updated, err := s.store.PauseRecurringRule(a.Space, r.PathValue("id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, updated)
}

func (s *Server) handleResumeRecurring(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var rule ledger.RecurringRule
	if err := readJSON(w, r, maxJSONBytes, &rule); err != nil {
		writeError(w, r, err)
		return
	}
	rule.UserID = a.User.ID
	updated, err := s.store.ResumeRecurringRule(a.Space, r.PathValue("id"), rule, queryToday(r))
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, updated)
}

func (s *Server) handleDeleteRecurring(w http.ResponseWriter, r *http.Request, a auth.Access) {
	deleteHistory := r.URL.Query().Get("deleteHistory") == "true"
	if err := s.store.DeleteRecurringRule(a.Space, r.PathValue("id"), deleteHistory); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleAnalysis(w http.ResponseWriter, r *http.Request, a auth.Access) {
	q := r.URL.Query()
	res, err := s.store.Analyze(a.Space, ledger.AnalysisQuery{
		Period:    q.Get("period"),
		StartDate: q.Get("start"),
		EndDate:   q.Get("end"),
		Currency:  q.Get("currency"),
		Category:  q.Get("category"),
		Today:     queryToday(r),
		Loc:       queryLocation(r),
	})
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, res)
}

func (s *Server) handleExportCSV(w http.ResponseWriter, r *http.Request, a auth.Access) {
	query := parseTxQuery(r)
	if query.Currency == "" {
		query.Currency = ledger.AllCurrencies
	}
	var buf bytes.Buffer
	if err := s.store.ExportCSV(a.Space, &buf, query); err != nil {
		writeError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="expenseowl-export.csv"`)
	w.WriteHeader(http.StatusOK)
	w.Write(buf.Bytes())
}

func (s *Server) handleExportBackup(w http.ResponseWriter, r *http.Request, a auth.Access) {
	tmp, err := os.CreateTemp("", "expenseowl-backup-*.zip")
	if err != nil {
		writeError(w, r, err)
		return
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)
	defer tmp.Close()

	if err := s.store.ExportBackupZIP(a.Space, tmp); err != nil {
		writeError(w, r, err)
		return
	}
	info, err := tmp.Stat()
	if err != nil {
		writeError(w, r, err)
		return
	}
	if info.Size() > ledger.MaxBackupBytes {
		writeError(w, r, fmt.Errorf("%w: backup archive would be %d MB, over the %d MB a restore accepts", ledger.ErrInvalid, info.Size()>>20, ledger.MaxBackupBytes>>20))
		return
	}
	if _, err := tmp.Seek(0, io.SeekStart); err != nil {
		writeError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="expenseowl-backup.zip"`)
	w.Header().Set("Content-Length", strconv.FormatInt(info.Size(), 10))
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, tmp)
}

func (s *Server) handleImportTransactions(w http.ResponseWriter, r *http.Request, a auth.Access) {
	var req ledger.ImportRequest
	if err := readJSON(w, r, maxImportJSONBytes, &req); err != nil {
		writeError(w, r, err)
		return
	}
	res, err := s.store.ImportTransactions(a.Space, a.User.ID, req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, res)
}

func readBackupFile(w http.ResponseWriter, r *http.Request) (multipart.File, int64, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, ledger.MaxBackupBytes)
	if err := r.ParseMultipartForm(ledger.MaxBackupBytes); err != nil {
		writeError(w, r, fmt.Errorf("%w: backup archive too large or invalid form", ledger.ErrInvalid))
		return nil, 0, false
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, r, fmt.Errorf("%w: missing file field", ledger.ErrInvalid))
		return nil, 0, false
	}
	return file, header.Size, true
}

func (s *Server) handleImportBackup(w http.ResponseWriter, r *http.Request, a auth.Access) {
	file, size, ok := readBackupFile(w, r)
	if !ok {
		return
	}
	defer file.Close()
	author := func(id string) string {
		if s.auth.IsMember(a.Space, id) {
			return id
		}
		return a.User.ID
	}
	res, err := s.store.RestoreBackupZIP(a.Space, author, file, size)
	if err != nil {
		writeError(w, r, err)
		return
	}
	respond.JSON(w, r, http.StatusOK, res)
}

func (s *Server) handleCheckBackup(w http.ResponseWriter, r *http.Request, a auth.Access) {
	file, size, ok := readBackupFile(w, r)
	if !ok {
		return
	}
	defer file.Close()
	ids, err := ledger.BackupAuthors(file, size)
	if err != nil {
		writeError(w, r, err)
		return
	}
	others := slices.DeleteFunc(ids, func(id string) bool { return id == a.User.ID || !s.auth.IsMember(a.Space, id) })
	respond.JSON(w, r, http.StatusOK, map[string][]string{"authors": others})
}
