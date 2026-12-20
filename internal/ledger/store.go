package ledger

import (
	"cmp"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"uuid"
)

type Store struct {
	mu         sync.Mutex
	spacesDir  string
	spaces     map[string]*spaceStore
	deleting   map[string]bool
	validSpace func(string) bool
}

type spaceStore struct {
	mu             sync.Mutex
	deleted        bool
	dir            string
	txDir          string
	attachmentsDir string
	configPath     string
	cfg            Config
}

func NewStore(baseDir string) (*Store, error) {
	spacesDir := filepath.Join(baseDir, "spaces")
	if err := os.MkdirAll(spacesDir, 0o700); err != nil {
		return nil, err
	}
	return &Store{
		spacesDir: spacesDir,
		spaces:    map[string]*spaceStore{},
		deleting:  map[string]bool{},
	}, nil
}

func (s *Store) SetSpaceValidator(fn func(string) bool) {
	s.mu.Lock()
	s.validSpace = fn
	s.mu.Unlock()
}

func (s *Store) space(spaceID string) (*spaceStore, error) {
	if _, err := uuid.Parse(spaceID); err != nil {
		return nil, ErrNotFound
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleting[spaceID] {
		return nil, ErrNotFound
	}
	if sp, ok := s.spaces[spaceID]; ok {
		if sp.deleted {
			return nil, ErrNotFound
		}
		return sp, nil
	}
	if s.validSpace != nil && !s.validSpace(spaceID) {
		return nil, ErrNotFound
	}
	dir := filepath.Join(s.spacesDir, spaceID)
	txDir := filepath.Join(dir, "transactions")
	attachmentsDir := filepath.Join(dir, "attachments")
	if _, err := os.Stat(txDir); errors.Is(err, os.ErrNotExist) {
		if err := os.Rename(txDir+".old", txDir); err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
	}
	for _, d := range []string{dir, txDir, attachmentsDir} {
		if err := os.MkdirAll(d, 0o700); err != nil {
			return nil, err
		}
	}
	sp := &spaceStore{
		dir:            dir,
		txDir:          txDir,
		attachmentsDir: attachmentsDir,
		configPath:     filepath.Join(dir, "config.json"),
	}
	if err := sp.loadConfigLocked(); err != nil {
		return nil, err
	}
	s.spaces[spaceID] = sp
	return sp, nil
}

func (s *Store) DeleteSpace(spaceID string) error {
	if _, err := uuid.Parse(spaceID); err != nil {
		return nil
	}
	s.mu.Lock()
	s.deleting[spaceID] = true
	sp := s.spaces[spaceID]
	s.mu.Unlock()
	if sp != nil {
		sp.mu.Lock()
		sp.deleted = true
	}
	err := os.RemoveAll(filepath.Join(s.spacesDir, spaceID))
	if sp != nil {
		sp.mu.Unlock()
	}
	s.mu.Lock()
	delete(s.spaces, spaceID)
	delete(s.deleting, spaceID)
	s.mu.Unlock()
	return err
}

func (s *spaceStore) loadConfigLocked() error {
	data, err := os.ReadFile(s.configPath)
	if errors.Is(err, os.ErrNotExist) {
		s.cfg = DefaultConfig()
		return s.saveConfigValueLocked(s.cfg)
	}
	if err != nil {
		return err
	}
	cfg := DefaultConfig()
	if err := json.Unmarshal(data, &cfg); err != nil {
		return err
	}
	s.cfg = normalizeConfig(cfg)
	return nil
}

func (s *spaceStore) saveConfigValueLocked(cfg Config) error {
	data, err := json.Marshal(cfg, jsontext.WithIndent("  "))
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, data)
}

func writeFileAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, ".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmpName)
		return err
	}
	return os.Rename(tmpName, path)
}

func normalizeConfig(cfg Config) Config {
	cfg.DefaultCurrency = NormalizeCurrency(cfg.DefaultCurrency, "USD")
	if cfg.CycleStartDay < 1 || cfg.CycleStartDay > 31 {
		cfg.CycleStartDay = 1
	}
	if cfg.CycleLabel != CycleLabelStart && cfg.CycleLabel != CycleLabelEnd {
		cfg.CycleLabel = CycleLabelStart
	}
	cfg.Categories = normalizeCategories(cfg.Categories)
	if cfg.RecurringRules == nil {
		cfg.RecurringRules = []RecurringRule{}
	}
	return cfg
}

func normalizeCategories(cats []string) []string {
	return normalizeTags(append([]string{DefaultCategory}, cats...))
}

func normalizeTags(tags []string) []string {
	out := make([]string, 0, len(tags))
	seen := make(map[string]bool, len(tags))
	for _, t := range tags {
		t = strings.TrimSpace(t)
		if t == "" {
			continue
		}
		key := strings.ToLower(t)
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, t)
	}
	return out
}

func removeFold(items, drop []string) []string {
	return slices.DeleteFunc(items, func(item string) bool {
		return slices.ContainsFunc(drop, func(d string) bool { return strings.EqualFold(strings.TrimSpace(d), strings.TrimSpace(item)) })
	})
}

func validateEntryFields(name, typ *string, amount *float64, currency, category *string, tags *[]string, notes *string, cfg Config) error {
	*name = strings.TrimSpace(*name)
	if *name == "" {
		return fieldErr("name", "name is required")
	}
	if *typ != TypeExpense && *typ != TypeIncome {
		return fmt.Errorf("%w: type must be expense or income", ErrInvalid)
	}
	if math.IsNaN(*amount) || math.IsInf(*amount, 0) || *amount <= 0 {
		return fieldErr("amount", "amount must be positive")
	}
	*amount = round2(*amount)
	if *currency == "" {
		*currency = cfg.DefaultCurrency
	} else {
		code := strings.ToUpper(strings.TrimSpace(*currency))
		if !IsValidCurrency(code) {
			return fieldErr("currency", "invalid currency %q", *currency)
		}
		*currency = code
	}
	*category = strings.TrimSpace(*category)
	*category = cmp.Or(*category, DefaultCategory)
	*tags = normalizeTags(*tags)
	*notes = strings.TrimSpace(*notes)
	return nil
}

func validateTransaction(tx *Transaction, cfg Config) error {
	if err := validateEntryFields(&tx.Name, &tx.Type, &tx.Amount, &tx.Currency, &tx.Category, &tx.Tags, &tx.Notes, cfg); err != nil {
		return err
	}
	if tx.Date.IsZero() {
		tx.Date = time.Now().UTC()
	} else {
		tx.Date = tx.Date.UTC()
	}
	if y := tx.Date.Year(); y < MinYear || y > MaxYear {
		return fieldErr("date", "date year must be between %d and %d", MinYear, MaxYear)
	}
	if tx.Attachments == nil {
		tx.Attachments = []Attachment{}
	}
	return nil
}

func (s *Store) GetConfig(spaceID string) (Config, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return Config{}, err
	}
	sp.mu.Lock()
	defer sp.mu.Unlock()
	if sp.deleted {
		return Config{}, ErrNotFound
	}
	return cloneConfig(sp.cfg), nil
}

func cloneConfig(c Config) Config {
	c.Categories = slices.Clone(c.Categories)
	rules := make([]RecurringRule, len(c.RecurringRules))
	for i, r := range c.RecurringRules {
		r.Tags = slices.Clone(r.Tags)
		rules[i] = r
	}
	c.RecurringRules = rules
	return c
}

func (s *Store) UpdateConfig(spaceID string, patch ConfigPatch) (Config, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return Config{}, err
	}
	return sp.updateConfig(patch)
}

func (s *spaceStore) updateConfig(patch ConfigPatch) (Config, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return Config{}, ErrNotFound
	}
	next := cloneConfig(s.cfg)
	if patch.DefaultCurrency != "" {
		code := strings.ToUpper(strings.TrimSpace(patch.DefaultCurrency))
		if !IsValidCurrency(code) {
			return Config{}, fmt.Errorf("%w: invalid currency", ErrInvalid)
		}
		next.DefaultCurrency = code
	}
	if patch.CycleStartDay != 0 {
		if patch.CycleStartDay < 1 || patch.CycleStartDay > 31 {
			return Config{}, fmt.Errorf("%w: cycleStartDay must be between 1 and 31", ErrInvalid)
		}
		next.CycleStartDay = patch.CycleStartDay
	}
	if patch.CycleLabel != "" {
		if patch.CycleLabel != CycleLabelStart && patch.CycleLabel != CycleLabelEnd {
			return Config{}, fmt.Errorf("%w: cycleLabel must be start_month or end_month", ErrInvalid)
		}
		next.CycleLabel = patch.CycleLabel
	}
	next.Categories = normalizeCategories(removeFold(append(next.Categories, patch.AddCategories...), patch.RemoveCategories))
	if err := s.saveConfigValueLocked(next); err != nil {
		return Config{}, err
	}
	s.cfg = next
	return cloneConfig(s.cfg), nil
}

func (s *Store) RenameCategory(spaceID, from, to string) (int, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return 0, err
	}
	return sp.renameCategory(from, to)
}

func (s *spaceStore) renameCategory(from, to string) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return 0, ErrNotFound
	}
	to = strings.TrimSpace(to)
	if to == "" {
		return 0, fieldErr("name", "name is required")
	}
	next := cloneConfig(s.cfg)
	i := slices.IndexFunc(next.Categories, func(c string) bool { return strings.EqualFold(c, strings.TrimSpace(from)) })
	if i < 0 {
		return 0, fmt.Errorf("%w: unknown category %q", ErrInvalid, from)
	}
	from = next.Categories[i]
	if from == DefaultCategory {
		return 0, fmt.Errorf("%w: %s cannot be renamed", ErrInvalid, DefaultCategory)
	}
	if j := slices.IndexFunc(next.Categories, func(c string) bool { return c != from && strings.EqualFold(c, to) }); j >= 0 {
		to = next.Categories[j]
		next.Categories = slices.Delete(next.Categories, i, i+1)
	} else {
		next.Categories[i] = to
	}
	for k := range next.RecurringRules {
		if strings.EqualFold(next.RecurringRules[k].Category, from) {
			next.RecurringRules[k].Category = to
		}
	}

	years, err := s.listYearsLocked()
	if err != nil {
		return 0, err
	}
	updated := 0
	for _, y := range years {
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return updated, err
		}
		changed := false
		for t := range txs {
			if strings.EqualFold(txs[t].Category, from) && txs[t].Category != to {
				txs[t].Category = to
				changed = true
				updated++
			}
		}
		if changed {
			if err := s.saveYearLocked(y, txs); err != nil {
				return updated, err
			}
		}
	}
	if err := s.saveConfigValueLocked(next); err != nil {
		return updated, err
	}
	s.cfg = next
	return updated, nil
}

func (s *spaceStore) yearPath(year int) string {
	return filepath.Join(s.txDir, fmt.Sprintf("%04d.json", year))
}

func (s *spaceStore) listYearsLocked() ([]int, error) {
	entries, err := os.ReadDir(s.txDir)
	if err != nil {
		return nil, err
	}
	years := make([]int, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name, ok := strings.CutSuffix(e.Name(), ".json")
		if !ok {
			continue
		}
		y, err := strconv.Atoi(name)
		if err != nil {
			continue
		}
		years = append(years, y)
	}
	slices.Sort(years)
	return years, nil
}

func (s *spaceStore) loadYearLocked(year int) ([]Transaction, error) {
	data, err := os.ReadFile(s.yearPath(year))
	if errors.Is(err, os.ErrNotExist) {
		return []Transaction{}, nil
	}
	if err != nil {
		return nil, err
	}
	var txs []Transaction
	if err := json.Unmarshal(data, &txs); err != nil {
		return nil, err
	}
	for i := range txs {
		if txs[i].Tags == nil {
			txs[i].Tags = []string{}
		}
		if txs[i].Attachments == nil {
			txs[i].Attachments = []Attachment{}
		}
	}
	return txs, nil
}

func (s *spaceStore) saveYearLocked(year int, txs []Transaction) error {
	return writeShard(s.yearPath(year), txs)
}

func writeShard(path string, txs []Transaction) error {
	if len(txs) == 0 {
		err := os.Remove(path)
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	slices.SortFunc(txs, func(a, b Transaction) int {
		if c := b.Date.Compare(a.Date); c != 0 {
			return c
		}
		return cmp.Compare(b.ID, a.ID)
	})
	data, err := json.Marshal(txs, jsontext.WithIndent("  "))
	if err != nil {
		return err
	}
	return writeFileAtomic(path, data)
}

func (s *spaceStore) loadAllTransactionsLocked() ([]Transaction, error) {
	byYear, err := s.loadYearsLocked()
	if err != nil {
		return nil, err
	}
	var all []Transaction
	for _, y := range slices.Sorted(maps.Keys(byYear)) {
		all = append(all, byYear[y]...)
	}
	return all, nil
}

func (s *spaceStore) findTransactionLocked(id string) (Transaction, int, int, []Transaction, error) {
	years, err := s.listYearsLocked()
	if err != nil {
		return Transaction{}, 0, -1, nil, err
	}
	for _, y := range years {
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return Transaction{}, 0, -1, nil, err
		}
		idx := slices.IndexFunc(txs, func(t Transaction) bool { return t.ID == id })
		if idx >= 0 {
			return txs[idx], y, idx, txs, nil
		}
	}
	return Transaction{}, 0, -1, nil, ErrNotFound
}

func (s *Store) CreateTransaction(spaceID string, tx Transaction) (Transaction, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return Transaction{}, err
	}
	return sp.createTransaction(tx)
}

func (s *spaceStore) createTransaction(tx Transaction) (Transaction, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return Transaction{}, ErrNotFound
	}
	if err := validateTransaction(&tx, s.cfg); err != nil {
		return Transaction{}, err
	}
	tx.ID = uuid.NewV7().String()
	year := tx.Date.Year()
	txs, err := s.loadYearLocked(year)
	if err != nil {
		return Transaction{}, err
	}
	txs = append(txs, tx)
	if err := s.saveYearLocked(year, txs); err != nil {
		return Transaction{}, err
	}
	return tx, nil
}

func (s *Store) GetTransaction(spaceID, id string) (Transaction, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return Transaction{}, err
	}
	sp.mu.Lock()
	defer sp.mu.Unlock()
	if sp.deleted {
		return Transaction{}, ErrNotFound
	}
	tx, _, _, _, err := sp.findTransactionLocked(id)
	return tx, err
}

func (s *Store) UpdateTransaction(spaceID, id string, updated Transaction, scope string) (Transaction, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return Transaction{}, err
	}
	return sp.updateTransaction(id, updated, scope)
}

func (s *spaceStore) updateTransaction(id string, updated Transaction, scope string) (Transaction, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return Transaction{}, ErrNotFound
	}
	existing, oldYear, idx, oldSlice, err := s.findTransactionLocked(id)
	if err != nil {
		return Transaction{}, err
	}
	if err := validateTransaction(&updated, s.cfg); err != nil {
		return Transaction{}, err
	}
	updated.ID = existing.ID
	updated.UserID = cmp.Or(existing.UserID, updated.UserID)
	updated.Attachments = existing.Attachments
	updated.RecurringID = existing.RecurringID

	if existing.RecurringID != "" && (scope == EditScopeFuture || scope == EditScopeAll) {
		return s.updateRecurringTransactionsLocked(existing, updated, scope)
	}

	newYear := updated.Date.Year()
	if newYear == oldYear {
		oldSlice[idx] = updated
		if err := s.saveYearLocked(oldYear, oldSlice); err != nil {
			return Transaction{}, err
		}
		return updated, nil
	}
	newSlice, err := s.loadYearLocked(newYear)
	if err != nil {
		return Transaction{}, err
	}
	newSlice = append(newSlice, updated)
	if err := s.saveYearLocked(newYear, newSlice); err != nil {
		return Transaction{}, err
	}
	oldSlice = slices.Delete(oldSlice, idx, idx+1)
	if err := s.saveYearLocked(oldYear, oldSlice); err != nil {
		return Transaction{}, err
	}
	return updated, nil
}

func (s *Store) DeleteTransaction(spaceID, id string) error {
	sp, err := s.space(spaceID)
	if err != nil {
		return err
	}
	return sp.deleteTransaction(id)
}

func (s *spaceStore) deleteTransaction(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return ErrNotFound
	}
	existing, year, idx, txs, err := s.findTransactionLocked(id)
	if err != nil {
		return err
	}
	txs = slices.Delete(txs, idx, idx+1)
	if err := s.saveYearLocked(year, txs); err != nil {
		return err
	}
	s.removeAttachmentFilesLocked(existing.Attachments)
	return nil
}

func (s *Store) BulkUpdateTransactions(spaceID string, ids []string, patch BulkPatch) (int, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return 0, err
	}
	return sp.bulkUpdateTransactions(ids, patch)
}

func (s *spaceStore) bulkUpdateTransactions(ids []string, patch BulkPatch) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return 0, ErrNotFound
	}
	if patch.Type != "" && patch.Type != TypeExpense && patch.Type != TypeIncome {
		return 0, fmt.Errorf("%w: type must be expense or income", ErrInvalid)
	}
	patch.Category = strings.TrimSpace(patch.Category)
	patch.AddTags = normalizeTags(patch.AddTags)
	patch.RemoveTags = normalizeTags(patch.RemoveTags)
	if patch.Type == "" && patch.Category == "" && len(patch.AddTags) == 0 && len(patch.RemoveTags) == 0 {
		return 0, fmt.Errorf("%w: nothing to update", ErrInvalid)
	}
	idSet := make(map[string]bool, len(ids))
	for _, id := range ids {
		idSet[id] = true
	}
	years, err := s.listYearsLocked()
	if err != nil {
		return 0, err
	}
	updated := 0
	for _, y := range years {
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return updated, err
		}
		changed := false
		for i := range txs {
			if !idSet[txs[i].ID] {
				continue
			}
			tx := &txs[i]
			tx.Type = cmp.Or(patch.Type, tx.Type)
			tx.Category = cmp.Or(patch.Category, tx.Category)
			tx.Tags = removeFold(normalizeTags(append(tx.Tags, patch.AddTags...)), patch.RemoveTags)
			changed = true
			updated++
		}
		if changed {
			if err := s.saveYearLocked(y, txs); err != nil {
				return updated, err
			}
		}
	}
	return updated, nil
}

func (s *Store) BulkDeleteTransactions(spaceID string, ids []string) (int, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return 0, err
	}
	return sp.bulkDeleteTransactions(ids)
}

func (s *spaceStore) bulkDeleteTransactions(ids []string) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return 0, ErrNotFound
	}
	idSet := make(map[string]bool, len(ids))
	for _, id := range ids {
		idSet[id] = true
	}
	return s.deleteWhereLocked(func(tx Transaction) bool { return idSet[tx.ID] })
}

func (s *spaceStore) deleteWhereLocked(match func(Transaction) bool) (int, error) {
	years, err := s.listYearsLocked()
	if err != nil {
		return 0, err
	}
	deleted := 0
	for _, y := range years {
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return deleted, err
		}
		var removed []Attachment
		kept := slices.DeleteFunc(slices.Clone(txs), func(tx Transaction) bool {
			if !match(tx) {
				return false
			}
			removed = append(removed, tx.Attachments...)
			return true
		})
		if len(kept) == len(txs) {
			continue
		}
		if err := s.saveYearLocked(y, kept); err != nil {
			return deleted, err
		}
		deleted += len(txs) - len(kept)
		s.removeAttachmentFilesLocked(removed)
	}
	return deleted, nil
}

func (s *Store) AddAttachment(spaceID, txID, filename string, r io.Reader) (Attachment, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return Attachment{}, err
	}
	return sp.addAttachment(txID, filename, r)
}

func (s *spaceStore) addAttachment(txID, filename string, r io.Reader) (Attachment, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return Attachment{}, ErrNotFound
	}
	tx, year, idx, txs, err := s.findTransactionLocked(txID)
	if err != nil {
		return Attachment{}, err
	}
	var head [512]byte
	hn, readErr := io.ReadFull(r, head[:])
	if readErr != nil && !errors.Is(readErr, io.EOF) && !errors.Is(readErr, io.ErrUnexpectedEOF) {
		return Attachment{}, readErr
	}
	if hn == 0 {
		return Attachment{}, fmt.Errorf("%w: empty attachment", ErrInvalid)
	}
	ext, canonicalMime, ok := detectAttachmentType(head[:hn])
	if !ok {
		return Attachment{}, fmt.Errorf("%w: attachments must be an image or a PDF", ErrInvalid)
	}
	attID := uuid.New().String()
	storedName := attID + ext
	root, err := os.OpenRoot(s.attachmentsDir)
	if err != nil {
		return Attachment{}, err
	}
	defer root.Close()
	f, err := root.OpenFile(storedName, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return Attachment{}, err
	}
	var written int64
	wn, writeErr := f.Write(head[:hn])
	written += int64(wn)
	var copyErr error
	if writeErr == nil {
		var cn int64
		cn, copyErr = io.Copy(f, io.LimitReader(r, MaxAttachmentPDFBytes+1-written))
		written += cn
	}
	closeErr := f.Close()
	if writeErr != nil || copyErr != nil || closeErr != nil {
		root.Remove(storedName)
		return Attachment{}, cmp.Or(writeErr, copyErr, closeErr)
	}
	if written > MaxAttachmentPDFBytes {
		root.Remove(storedName)
		return Attachment{}, fmt.Errorf("%w: attachment exceeds 10 MB limit", ErrInvalid)
	}
	att := Attachment{
		ID:       attID,
		Filename: sanitizeFilename(filename),
		MimeType: canonicalMime,
		Size:     written,
		Ext:      ext,
	}
	tx.Attachments = append(tx.Attachments, att)
	txs[idx] = tx
	if err := s.saveYearLocked(year, txs); err != nil {
		root.Remove(storedName)
		return Attachment{}, err
	}
	return att, nil
}

func (s *Store) DeleteAttachment(spaceID, txID, attID string) error {
	sp, err := s.space(spaceID)
	if err != nil {
		return err
	}
	return sp.deleteAttachment(txID, attID)
}

func (s *spaceStore) deleteAttachment(txID, attID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return ErrNotFound
	}
	tx, year, idx, txs, err := s.findTransactionLocked(txID)
	if err != nil {
		return err
	}
	attIdx := slices.IndexFunc(tx.Attachments, func(a Attachment) bool { return a.ID == attID })
	if attIdx < 0 {
		return ErrNotFound
	}
	att := tx.Attachments[attIdx]
	tx.Attachments = slices.Delete(tx.Attachments, attIdx, attIdx+1)
	txs[idx] = tx
	if err := s.saveYearLocked(year, txs); err != nil {
		return err
	}
	s.removeAttachmentFilesLocked([]Attachment{att})
	return nil
}

func (s *Store) OpenAttachment(spaceID, attID string) (*os.File, Attachment, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return nil, Attachment{}, err
	}
	return sp.openAttachment(attID)
}

func (s *spaceStore) openAttachment(attID string) (*os.File, Attachment, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return nil, Attachment{}, ErrNotFound
	}
	if _, err := uuid.Parse(attID); err != nil {
		return nil, Attachment{}, ErrNotFound
	}
	all, err := s.loadAllTransactionsLocked()
	if err != nil {
		return nil, Attachment{}, err
	}
	for _, tx := range all {
		for _, att := range tx.Attachments {
			if att.ID == attID {
				root, err := os.OpenRoot(s.attachmentsDir)
				if err != nil {
					return nil, Attachment{}, err
				}
				defer root.Close()
				f, err := root.Open(att.ID + att.Ext)
				if err != nil {
					if errors.Is(err, os.ErrNotExist) {
						return nil, Attachment{}, ErrNotFound
					}
					return nil, Attachment{}, err
				}
				return f, att, nil
			}
		}
	}
	return nil, Attachment{}, ErrNotFound
}

func (s *spaceStore) removeAttachmentFilesLocked(atts []Attachment) {
	if len(atts) == 0 {
		return
	}
	root, err := os.OpenRoot(s.attachmentsDir)
	if err != nil {
		slog.Error("failed to open attachments directory", "dir", s.attachmentsDir, "err", err)
		return
	}
	defer root.Close()
	for _, a := range atts {
		if a.ID == "" || a.Ext == "" {
			continue
		}
		if err := root.Remove(a.ID + a.Ext); err != nil && !errors.Is(err, os.ErrNotExist) {
			slog.Error("failed to remove attachment file", "file", a.ID+a.Ext, "err", err)
		}
	}
}

var attachmentTypes = []struct{ ext, mime string }{
	{".webp", "image/webp"},
	{".jpg", "image/jpeg"},
	{".png", "image/png"},
	{".gif", "image/gif"},
	{".pdf", "application/pdf"},
}

func canonicalAttachmentExt(ext string) string {
	ext = strings.ToLower(strings.TrimSpace(ext))
	if ext == ".jpeg" {
		return ".jpg"
	}
	return ext
}

func CanonicalAttachmentMime(ext string) (string, bool) {
	ext = canonicalAttachmentExt(ext)
	for _, t := range attachmentTypes {
		if t.ext == ext {
			return t.mime, true
		}
	}
	return "", false
}

func detectAttachmentType(sample []byte) (string, string, bool) {
	detected := http.DetectContentType(sample)
	for _, t := range attachmentTypes {
		if t.mime == detected {
			return t.ext, t.mime, true
		}
	}
	return "", "", false
}

func contentMatchesAttachmentExt(sample []byte, ext string) bool {
	want, ok := CanonicalAttachmentMime(ext)
	if !ok {
		return false
	}
	detected := http.DetectContentType(sample)
	return detected == want
}

func sanitizeFilename(name string) string {
	base := filepath.Base(strings.TrimSpace(name))
	if base == "" || base == "." || base == "/" {
		return "attachment"
	}
	return base
}
