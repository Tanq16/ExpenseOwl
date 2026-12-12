package ledger

import (
	"archive/zip"
	"cmp"
	"encoding/csv"
	"encoding/json/v2"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"uuid"
)

func (s *Store) ExportCSV(spaceID string, w io.Writer, q TransactionQuery, todayYMD string) error {
	res, err := s.ListTransactions(spaceID, q, todayYMD)
	if err != nil {
		return err
	}
	cw := csv.NewWriter(w)
	header := []string{"id", "userId", "date", "type", "amount", "currency", "name", "category", "tags", "notes", "recurringId"}
	if err := cw.Write(header); err != nil {
		return err
	}
	for _, tx := range res.Transactions {
		row := []string{
			tx.ID,
			tx.UserID,
			tx.Date.UTC().Format(time.RFC3339),
			tx.Type,
			strconv.FormatFloat(tx.Amount, 'f', 2, 64),
			tx.Currency,
			tx.Name,
			tx.Category,
			strings.Join(tx.Tags, "; "),
			tx.Notes,
			tx.RecurringID,
		}
		if err := cw.Write(row); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

func (s *Store) ExportJSON(spaceID, todayYMD string) (ExportBundle, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return ExportBundle{}, err
	}
	return sp.exportJSON(todayYMD)
}

func (s *spaceStore) exportJSON(todayYMD string) (ExportBundle, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.materializeLocked(todayYMD); err != nil {
		return ExportBundle{}, err
	}
	all, err := s.loadAllTransactionsLocked()
	if err != nil {
		return ExportBundle{}, err
	}
	return ExportBundle{
		Version:      5,
		ExportedAt:   time.Now().UTC(),
		Config:       cloneConfig(s.cfg),
		Transactions: all,
	}, nil
}

func (s *Store) ExportBackupZIP(spaceID string, w io.Writer) error {
	sp, err := s.space(spaceID)
	if err != nil {
		return err
	}
	return sp.exportBackupZIP(w)
}

func (s *spaceStore) exportBackupZIP(w io.Writer) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	zw := zip.NewWriter(w)

	addFile := func(zipPath, diskPath string) error {
		f, err := os.Open(diskPath)
		if err != nil {
			return err
		}
		defer f.Close()
		entry, err := zw.Create(zipPath)
		if err != nil {
			return err
		}
		_, err = io.Copy(entry, f)
		return err
	}

	if err := addFile("config.json", s.configPath); err != nil {
		zw.Close()
		return err
	}

	txEntries, err := os.ReadDir(s.txDir)
	if err != nil {
		zw.Close()
		return err
	}
	for _, e := range txEntries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		if err := addFile("transactions/"+e.Name(), filepath.Join(s.txDir, e.Name())); err != nil {
			zw.Close()
			return err
		}
	}

	attEntries, err := os.ReadDir(s.attachmentsDir)
	if err != nil {
		zw.Close()
		return err
	}
	for _, e := range attEntries {
		if e.IsDir() {
			continue
		}
		if err := addFile("attachments/"+e.Name(), filepath.Join(s.attachmentsDir, e.Name())); err != nil {
			zw.Close()
			return err
		}
	}

	return zw.Close()
}

func (s *Store) ImportTransactions(spaceID, userID string, req ImportRequest) (ImportResult, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return ImportResult{}, err
	}
	return sp.importTransactions(userID, req)
}

func (s *spaceStore) importTransactions(userID string, req ImportRequest) (ImportResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	existing, err := s.loadAllTransactionsLocked()
	if err != nil {
		return ImportResult{}, err
	}
	dupKey := func(tx Transaction) string {
		return tx.Date.UTC().Format("2006-01-02") + "|" + tx.Type + "|" + strconv.FormatFloat(tx.Amount, 'f', 2, 64) + "|" + tx.Currency + "|" + strings.ToLower(strings.TrimSpace(tx.Name))
	}
	seen := make(map[string]bool, len(existing))
	for _, tx := range existing {
		seen[dupKey(tx)] = true
	}

	byYear := map[int][]Transaction{}
	dirtyYears := map[int]bool{}
	loadYear := func(y int) ([]Transaction, error) {
		if txs, ok := byYear[y]; ok {
			return txs, nil
		}
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return nil, err
		}
		byYear[y] = txs
		return txs, nil
	}

	var res ImportResult
	for i, tx := range req.Transactions {
		if err := validateTransaction(&tx, s.cfg); err != nil {
			res.Errors = append(res.Errors, fmt.Sprintf("row %d: %v", i+1, err))
			continue
		}
		k := dupKey(tx)
		if req.SkipDuplicates && seen[k] {
			res.Skipped++
			continue
		}
		tx.ID = uuid.NewV7().String()
		tx.UserID = cmp.Or(strings.TrimSpace(tx.UserID), userID)
		tx.Attachments = []Attachment{}
		y := tx.Date.Year()
		txs, err := loadYear(y)
		if err != nil {
			return res, err
		}
		byYear[y] = append(txs, tx)
		dirtyYears[y] = true
		seen[k] = true
		res.Imported++
	}

	for y := range dirtyYears {
		if err := s.saveYearLocked(y, byYear[y]); err != nil {
			return res, err
		}
	}
	return res, nil
}

func (s *Store) RestoreBackupZIP(spaceID string, r io.ReaderAt, size int64) (ImportResult, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return ImportResult{}, err
	}
	return sp.restoreBackupZIP(r, size)
}

func (s *spaceStore) restoreBackupZIP(r io.ReaderAt, size int64) (ImportResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	zr, err := zip.NewReader(r, size)
	if err != nil {
		return ImportResult{}, fmt.Errorf("%w: invalid zip archive", ErrInvalid)
	}

	var cfgData []byte
	txFiles := map[string][]Transaction{}
	attFiles := map[string][]byte{}

	for _, f := range zr.File {
		if f.FileInfo().IsDir() {
			continue
		}
		name := filepath.ToSlash(filepath.Clean(f.Name))
		if strings.HasPrefix(name, "../") || strings.HasPrefix(name, "/") {
			return ImportResult{}, fmt.Errorf("%w: unsafe archive path %q", ErrInvalid, f.Name)
		}
		rc, err := f.Open()
		if err != nil {
			return ImportResult{}, err
		}
		data, readErr := io.ReadAll(io.LimitReader(rc, MaxAttachmentPDFBytes+1))
		rc.Close()
		if readErr != nil {
			return ImportResult{}, readErr
		}
		if name == "config.json" {
			cfgData = data
		} else if rest, ok := strings.CutPrefix(name, "transactions/"); ok && !strings.Contains(rest, "/") && strings.HasSuffix(rest, ".json") {
			var txs []Transaction
			if err := json.Unmarshal(data, &txs); err != nil {
				return ImportResult{}, fmt.Errorf("%w: invalid transaction file %s", ErrInvalid, rest)
			}
			txFiles[rest] = txs
		} else if rest, ok := strings.CutPrefix(name, "attachments/"); ok && !strings.Contains(rest, "/") && rest != "" {
			attFiles[rest] = data
		}
	}

	if cfgData == nil && len(txFiles) == 0 {
		return ImportResult{}, fmt.Errorf("%w: backup archive contains no config or transactions", ErrInvalid)
	}

	if cfgData != nil {
		cfg := DefaultConfig()
		if err := json.Unmarshal(cfgData, &cfg); err != nil {
			return ImportResult{}, fmt.Errorf("%w: invalid config.json", ErrInvalid)
		}
		s.cfg = normalizeConfig(cfg)
		if err := s.saveConfigLocked(); err != nil {
			return ImportResult{}, err
		}
	}

	existingYears, _ := s.listYearsLocked()
	for _, y := range existingYears {
		_ = os.Remove(s.yearPath(y))
	}

	var totalImported int
	for fileName, txs := range txFiles {
		yearStr, _ := strings.CutSuffix(fileName, ".json")
		y, err := strconv.Atoi(yearStr)
		if err != nil {
			continue
		}
		if err := s.saveYearLocked(y, txs); err != nil {
			return ImportResult{}, err
		}
		totalImported += len(txs)
	}

	if len(attFiles) > 0 {
		root, err := os.OpenRoot(s.attachmentsDir)
		if err != nil {
			return ImportResult{}, err
		}
		defer root.Close()
		for name, data := range attFiles {
			f, err := root.OpenFile(name, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
			if err != nil {
				return ImportResult{}, err
			}
			_, werr := f.Write(data)
			cerr := f.Close()
			if werr != nil {
				return ImportResult{}, werr
			}
			if cerr != nil {
				return ImportResult{}, cerr
			}
		}
	}

	return ImportResult{Imported: totalImported}, nil
}
