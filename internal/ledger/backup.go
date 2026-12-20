package ledger

import (
	"archive/zip"
	"encoding/csv"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"
)

func (s *Store) ExportCSV(spaceID string, w io.Writer, q TransactionQuery) error {
	res, err := s.ListTransactions(spaceID, q)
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
	if s.deleted {
		return ErrNotFound
	}
	type entry struct{ zipPath, diskPath string }
	entries := []entry{{"config.json", s.configPath}}
	for _, d := range []struct{ prefix, dir string }{{"transactions/", s.txDir}, {"attachments/", s.attachmentsDir}} {
		list, err := os.ReadDir(d.dir)
		if err != nil {
			return err
		}
		for _, e := range list {
			if e.IsDir() || (d.prefix == "transactions/" && !strings.HasSuffix(e.Name(), ".json")) {
				continue
			}
			entries = append(entries, entry{d.prefix + e.Name(), filepath.Join(d.dir, e.Name())})
		}
	}
	if len(entries) > MaxBackupEntries {
		return fmt.Errorf("%w: backup would hold %d files, over the %d a restore accepts", ErrInvalid, len(entries), MaxBackupEntries)
	}
	var total int64
	for _, e := range entries {
		info, err := os.Stat(e.diskPath)
		if err != nil {
			return err
		}
		if info.Size() > MaxAttachmentPDFBytes {
			return fmt.Errorf("%w: %s is over the 10 MB per-file limit a restore accepts", ErrInvalid, e.zipPath)
		}
		total += info.Size()
	}
	if total > MaxBackupBytes {
		return fmt.Errorf("%w: backup would be %d MB, over the %d MB a restore accepts", ErrInvalid, total>>20, MaxBackupBytes>>20)
	}

	zw := zip.NewWriter(w)
	for _, e := range entries {
		if err := addZipFile(zw, e.zipPath, e.diskPath); err != nil {
			zw.Close()
			return err
		}
	}
	return zw.Close()
}

func addZipFile(zw *zip.Writer, zipPath, diskPath string) error {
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
	if s.deleted {
		return ImportResult{}, ErrNotFound
	}

	existing, err := s.loadAllTransactionsLocked()
	if err != nil {
		return ImportResult{}, err
	}
	dupKey := func(tx Transaction) string {
		return localYMD(tx.Date, req.TimezoneOffsetMin) + "|" + tx.Type + "|" + strconv.FormatFloat(tx.Amount, 'f', 2, 64) + "|" + tx.Currency + "|" + strings.ToLower(strings.TrimSpace(tx.Name))
	}
	seen := make(map[string]int, len(existing))
	for _, tx := range existing {
		seen[dupKey(tx)]++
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
	var fileCategories []string
	for i, tx := range req.Transactions {
		if err := validateTransaction(&tx, s.cfg); err != nil {
			res.Errors = append(res.Errors, fmt.Sprintf("row %d: %v", i+1, err))
			continue
		}
		fileCategories = append(fileCategories, tx.Category)
		k := dupKey(tx)
		if req.SkipDuplicates && seen[k] > 0 {
			seen[k]--
			res.Skipped++
			continue
		}
		tx.ID = uuid.NewV7().String()
		tx.UserID = userID
		tx.Attachments = []Attachment{}
		y := tx.Date.Year()
		txs, err := loadYear(y)
		if err != nil {
			return res, err
		}
		byYear[y] = append(txs, tx)
		dirtyYears[y] = true
		res.Imported++
	}

	for y := range dirtyYears {
		if err := s.saveYearLocked(y, byYear[y]); err != nil {
			return res, err
		}
	}

	nextCfg := cloneConfig(s.cfg)
	if !req.ReplaceCategories {
		fileCategories = append(nextCfg.Categories, fileCategories...)
	}
	nextCfg.Categories = normalizeCategories(fileCategories)
	if !slices.Equal(nextCfg.Categories, s.cfg.Categories) {
		if err := s.saveConfigValueLocked(nextCfg); err != nil {
			return res, err
		}
		s.cfg = nextCfg
	}
	return res, nil
}

type backupArchive struct {
	cfg      *Config
	txFiles  map[int][]Transaction
	attFiles map[string][]byte
}

func BackupAuthors(r io.ReaderAt, size int64) ([]string, error) {
	b, err := readBackupZIP(r, size)
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	for _, txs := range b.txFiles {
		for _, tx := range txs {
			seen[tx.UserID] = true
		}
	}
	if b.cfg != nil {
		for _, rule := range b.cfg.RecurringRules {
			seen[rule.UserID] = true
		}
	}
	delete(seen, "")
	return slices.Sorted(maps.Keys(seen)), nil
}

func (s *Store) RestoreBackupZIP(spaceID string, author func(userID string) string, r io.ReaderAt, size int64) (ImportResult, error) {
	b, err := readBackupZIP(r, size)
	if err != nil {
		return ImportResult{}, err
	}
	for _, txs := range b.txFiles {
		for i := range txs {
			txs[i].UserID = author(txs[i].UserID)
		}
	}
	if b.cfg != nil {
		for i := range b.cfg.RecurringRules {
			b.cfg.RecurringRules[i].UserID = author(b.cfg.RecurringRules[i].UserID)
		}
	}
	sp, err := s.space(spaceID)
	if err != nil {
		return ImportResult{}, err
	}
	return sp.restoreBackup(b)
}

func readBackupZIP(r io.ReaderAt, size int64) (backupArchive, error) {
	zr, err := zip.NewReader(r, size)
	if err != nil {
		return backupArchive{}, fmt.Errorf("%w: invalid zip archive", ErrInvalid)
	}

	var cfgData []byte
	txFiles := map[int][]Transaction{}
	attFiles := map[string][]byte{}
	var totalBytes int64
	entryCount := 0

	for _, f := range zr.File {
		if f.FileInfo().IsDir() {
			continue
		}
		entryCount++
		if entryCount > MaxBackupEntries {
			return backupArchive{}, fmt.Errorf("%w: backup archive contains too many entries", ErrInvalid)
		}
		name := filepath.ToSlash(filepath.Clean(f.Name))
		if strings.HasPrefix(name, "../") || strings.HasPrefix(name, "/") {
			return backupArchive{}, fmt.Errorf("%w: unsafe archive path %q", ErrInvalid, f.Name)
		}
		rc, err := f.Open()
		if err != nil {
			return backupArchive{}, err
		}
		data, readErr := io.ReadAll(io.LimitReader(rc, MaxAttachmentPDFBytes+1))
		rc.Close()
		if readErr != nil {
			return backupArchive{}, readErr
		}
		if len(data) > MaxAttachmentPDFBytes {
			return backupArchive{}, fmt.Errorf("%w: archive entry %q exceeds 10 MB limit", ErrInvalid, name)
		}
		totalBytes += int64(len(data))
		if totalBytes > MaxBackupBytes {
			return backupArchive{}, fmt.Errorf("%w: backup archive exceeds decompressed size limit", ErrInvalid)
		}
		if name == "config.json" {
			cfgData = data
		} else if rest, ok := strings.CutPrefix(name, "transactions/"); ok && !strings.Contains(rest, "/") && strings.HasSuffix(rest, ".json") {
			yearStr, _ := strings.CutSuffix(rest, ".json")
			y, err := strconv.Atoi(yearStr)
			if err != nil || y < MinYear || y > MaxYear {
				return backupArchive{}, fmt.Errorf("%w: invalid transaction shard name %s", ErrInvalid, rest)
			}
			var txs []Transaction
			if err := json.Unmarshal(data, &txs); err != nil {
				return backupArchive{}, fmt.Errorf("%w: invalid transaction file %s", ErrInvalid, rest)
			}
			for i := range txs {
				for j := range txs[i].Attachments {
					att := &txs[i].Attachments[j]
					if _, err := uuid.Parse(att.ID); err != nil {
						return backupArchive{}, fmt.Errorf("%w: invalid attachment id in %s", ErrInvalid, rest)
					}
					ext := canonicalAttachmentExt(att.Ext)
					mime, ok := CanonicalAttachmentMime(ext)
					if !ok {
						return backupArchive{}, fmt.Errorf("%w: invalid attachment extension %q in %s", ErrInvalid, att.Ext, rest)
					}
					att.Ext = ext
					att.MimeType = mime
					att.Filename = sanitizeFilename(att.Filename)
				}
			}
			txFiles[y] = txs
		} else if rest, ok := strings.CutPrefix(name, "attachments/"); ok && !strings.Contains(rest, "/") && rest != "" {
			ext := strings.ToLower(filepath.Ext(rest))
			idPart := strings.TrimSuffix(rest, filepath.Ext(rest))
			if _, err := uuid.Parse(idPart); err != nil {
				return backupArchive{}, fmt.Errorf("%w: invalid attachment filename %q", ErrInvalid, rest)
			}
			if _, ok := CanonicalAttachmentMime(ext); !ok {
				return backupArchive{}, fmt.Errorf("%w: unsupported attachment file %q", ErrInvalid, rest)
			}
			if len(data) == 0 || !contentMatchesAttachmentExt(data[:min(len(data), 512)], ext) {
				return backupArchive{}, fmt.Errorf("%w: attachment content mismatch for %q", ErrInvalid, rest)
			}
			attFiles[rest] = data
		}
	}

	if cfgData == nil && len(txFiles) == 0 {
		return backupArchive{}, fmt.Errorf("%w: backup archive contains no config or transactions", ErrInvalid)
	}

	b := backupArchive{txFiles: txFiles, attFiles: attFiles}
	if cfgData != nil {
		cfg := DefaultConfig()
		if err := json.Unmarshal(cfgData, &cfg); err != nil {
			return backupArchive{}, fmt.Errorf("%w: invalid config.json", ErrInvalid)
		}
		cfg = normalizeConfig(cfg)
		b.cfg = &cfg
	}
	return b, nil
}

func (s *spaceStore) restoreBackup(b backupArchive) (ImportResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return ImportResult{}, ErrNotFound
	}
	txFiles, attFiles := b.txFiles, b.attFiles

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

	var totalImported int
	if len(txFiles) > 0 {
		if err := s.replaceShardsLocked(txFiles); err != nil {
			return ImportResult{}, err
		}
		for _, txs := range txFiles {
			totalImported += len(txs)
		}
		s.removeUnreferencedAttachmentsLocked(txFiles)
	}

	if b.cfg != nil {
		if err := s.saveConfigValueLocked(*b.cfg); err != nil {
			return ImportResult{}, err
		}
		s.cfg = *b.cfg
	}

	return ImportResult{Imported: totalImported}, nil
}

func (s *spaceStore) replaceShardsLocked(txFiles map[int][]Transaction) error {
	stage := s.txDir + ".restore"
	old := s.txDir + ".old"
	for _, d := range []string{stage, old} {
		if err := os.RemoveAll(d); err != nil {
			return err
		}
	}
	if err := os.Mkdir(stage, 0o700); err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	for y, txs := range txFiles {
		if err := writeShard(filepath.Join(stage, fmt.Sprintf("%04d.json", y)), txs); err != nil {
			return err
		}
	}
	if err := os.Rename(s.txDir, old); err != nil {
		return err
	}
	if err := os.Rename(stage, s.txDir); err != nil {
		if rerr := os.Rename(old, s.txDir); rerr != nil {
			return errors.Join(err, rerr)
		}
		return err
	}
	if err := os.RemoveAll(old); err != nil {
		slog.Error("failed to remove replaced transaction shards", "dir", old, "err", err)
	}
	return nil
}

func (s *spaceStore) removeUnreferencedAttachmentsLocked(txFiles map[int][]Transaction) {
	keep := map[string]bool{}
	for _, txs := range txFiles {
		for _, tx := range txs {
			for _, att := range tx.Attachments {
				keep[att.ID+att.Ext] = true
			}
		}
	}
	entries, err := os.ReadDir(s.attachmentsDir)
	if err != nil {
		slog.Error("failed to list attachments", "dir", s.attachmentsDir, "err", err)
		return
	}
	var orphans []Attachment
	for _, e := range entries {
		if name := e.Name(); !e.IsDir() && !keep[name] {
			ext := filepath.Ext(name)
			orphans = append(orphans, Attachment{ID: strings.TrimSuffix(name, ext), Ext: ext})
		}
	}
	s.removeAttachmentFilesLocked(orphans)
}
