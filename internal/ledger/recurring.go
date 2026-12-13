package ledger

import (
	"cmp"
	"fmt"
	"os"
	"slices"
	"strings"
	"time"
	"uuid"
)

func validateRecurringRule(r *RecurringRule, cfg Config) error {
	if err := validateEntryFields(&r.Name, &r.Type, &r.Amount, &r.Currency, &r.Category, &r.Tags, &r.Notes, cfg); err != nil {
		return err
	}
	if _, err := parseYMD(r.StartDate); err != nil {
		return fmt.Errorf("%w: invalid startDate", ErrInvalid)
	}
	if r.EndDate != "" {
		endT, err := parseYMD(r.EndDate)
		if err != nil {
			return fmt.Errorf("%w: invalid endDate", ErrInvalid)
		}
		startT, _ := parseYMD(r.StartDate)
		if endT.Before(startT) {
			return fmt.Errorf("%w: endDate must be on or after startDate", ErrInvalid)
		}
	}
	switch r.Interval {
	case IntervalDaily, IntervalWeekly, IntervalMonthly, IntervalQuarterly, IntervalYearly:
		r.IntervalDays = 0
	case IntervalCustomDays:
		if r.IntervalDays < 1 {
			return fmt.Errorf("%w: intervalDays must be at least 1", ErrInvalid)
		}
	default:
		return fmt.Errorf("%w: invalid interval %q", ErrInvalid, r.Interval)
	}
	return nil
}

func parseYMD(s string) (time.Time, error) {
	return time.Parse("2006-01-02", strings.TrimSpace(s))
}

func formatYMD(t time.Time) string {
	return t.Format("2006-01-02")
}

func localNoonUTC(ymd time.Time, tzOffsetMin int) time.Time {
	noon := time.Date(ymd.Year(), ymd.Month(), ymd.Day(), 12, 0, 0, 0, time.UTC)
	return noon.Add(time.Duration(tzOffsetMin) * time.Minute)
}

func localYMD(utc time.Time, tzOffsetMin int) string {
	return utc.Add(-time.Duration(tzOffsetMin) * time.Minute).Format("2006-01-02")
}

func daysInMonth(year int, month time.Month) int {
	return time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

func addMonthsClamped(anchor time.Time, months int) time.Time {
	totalMonths := anchor.Year()*12 + int(anchor.Month()-1) + months
	y := totalMonths / 12
	m := time.Month(totalMonths%12 + 1)
	d := min(anchor.Day(), daysInMonth(y, m))
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func occurrenceAt(start time.Time, interval string, intervalDays, step int) time.Time {
	switch interval {
	case IntervalDaily:
		return start.AddDate(0, 0, step)
	case IntervalCustomDays:
		return start.AddDate(0, 0, step*max(1, intervalDays))
	case IntervalWeekly:
		return start.AddDate(0, 0, step*7)
	case IntervalMonthly:
		return addMonthsClamped(start, step)
	case IntervalQuarterly:
		return addMonthsClamped(start, step*3)
	case IntervalYearly:
		return addMonthsClamped(start, step*12)
	default:
		return start.AddDate(0, 0, step)
	}
}

func (s *Store) ListRecurringRules(spaceID string) ([]RecurringRule, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return nil, err
	}
	sp.mu.Lock()
	defer sp.mu.Unlock()
	if sp.deleted {
		return nil, ErrNotFound
	}
	return cloneConfig(sp.cfg).RecurringRules, nil
}

func (s *Store) CreateRecurringRule(spaceID string, rule RecurringRule, todayYMD string) (RecurringRule, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return RecurringRule{}, err
	}
	return sp.createRecurringRule(rule, todayYMD)
}

func (s *spaceStore) createRecurringRule(rule RecurringRule, todayYMD string) (RecurringRule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return RecurringRule{}, ErrNotFound
	}
	if err := validateRecurringRule(&rule, s.cfg); err != nil {
		return RecurringRule{}, err
	}
	rule.ID = uuid.NewV7().String()
	rule.Active = true
	rule.LastGeneratedDate = ""
	nextCfg := cloneConfig(s.cfg)
	nextCfg.RecurringRules = append(nextCfg.RecurringRules, rule)
	if err := s.saveConfigValueLocked(nextCfg); err != nil {
		return RecurringRule{}, err
	}
	s.cfg = nextCfg
	if err := s.materializeLocked(todayYMD); err != nil {
		return RecurringRule{}, err
	}
	idx := slices.IndexFunc(s.cfg.RecurringRules, func(r RecurringRule) bool { return r.ID == rule.ID })
	if idx >= 0 {
		return s.cfg.RecurringRules[idx], nil
	}
	return rule, nil
}

func (s *Store) UpdateRecurringRule(spaceID, id string, next RecurringRule, todayYMD string) (RecurringRule, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return RecurringRule{}, err
	}
	return sp.updateRecurringRule(id, next, todayYMD)
}

func (s *spaceStore) updateRecurringRule(id string, next RecurringRule, todayYMD string) (RecurringRule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return RecurringRule{}, ErrNotFound
	}
	idx := slices.IndexFunc(s.cfg.RecurringRules, func(r RecurringRule) bool { return r.ID == id })
	if idx < 0 {
		return RecurringRule{}, ErrNotFound
	}
	existing := s.cfg.RecurringRules[idx]
	if err := validateRecurringRule(&next, s.cfg); err != nil {
		return RecurringRule{}, err
	}
	next.ID = existing.ID
	next.UserID = cmp.Or(existing.UserID, next.UserID)
	if next.StartDate != existing.StartDate {
		next.LastGeneratedDate = ""
	} else {
		next.LastGeneratedDate = existing.LastGeneratedDate
	}
	nextCfg := cloneConfig(s.cfg)
	nextCfg.RecurringRules[idx] = next
	if err := s.saveConfigValueLocked(nextCfg); err != nil {
		return RecurringRule{}, err
	}
	s.cfg = nextCfg
	if next.Active {
		if err := s.materializeLocked(todayYMD); err != nil {
			return RecurringRule{}, err
		}
	}
	return s.cfg.RecurringRules[idx], nil
}

func (s *Store) PauseRecurringRule(spaceID, id string) (RecurringRule, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return RecurringRule{}, err
	}
	return sp.pauseRecurringRule(id)
}

func (s *spaceStore) pauseRecurringRule(id string) (RecurringRule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return RecurringRule{}, ErrNotFound
	}
	idx := slices.IndexFunc(s.cfg.RecurringRules, func(r RecurringRule) bool { return r.ID == id })
	if idx < 0 {
		return RecurringRule{}, ErrNotFound
	}
	nextCfg := cloneConfig(s.cfg)
	nextCfg.RecurringRules[idx].Active = false
	if err := s.saveConfigValueLocked(nextCfg); err != nil {
		return RecurringRule{}, err
	}
	s.cfg = nextCfg
	return s.cfg.RecurringRules[idx], nil
}

func (s *Store) ResumeRecurringRule(spaceID, id string, next RecurringRule, todayYMD string) (RecurringRule, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return RecurringRule{}, err
	}
	return sp.resumeRecurringRule(id, next, todayYMD)
}

func (s *spaceStore) resumeRecurringRule(id string, next RecurringRule, todayYMD string) (RecurringRule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return RecurringRule{}, ErrNotFound
	}
	idx := slices.IndexFunc(s.cfg.RecurringRules, func(r RecurringRule) bool { return r.ID == id })
	if idx < 0 {
		return RecurringRule{}, ErrNotFound
	}
	existing := s.cfg.RecurringRules[idx]
	if err := validateRecurringRule(&next, s.cfg); err != nil {
		return RecurringRule{}, err
	}
	next.ID = id
	next.UserID = cmp.Or(existing.UserID, next.UserID)
	next.Active = true
	next.LastGeneratedDate = ""
	nextCfg := cloneConfig(s.cfg)
	nextCfg.RecurringRules[idx] = next
	if err := s.saveConfigValueLocked(nextCfg); err != nil {
		return RecurringRule{}, err
	}
	s.cfg = nextCfg
	if err := s.materializeLocked(todayYMD); err != nil {
		return RecurringRule{}, err
	}
	return s.cfg.RecurringRules[idx], nil
}

func (s *Store) DeleteRecurringRule(spaceID, id string, deleteHistory bool) error {
	sp, err := s.space(spaceID)
	if err != nil {
		return err
	}
	return sp.deleteRecurringRule(id, deleteHistory)
}

func (s *spaceStore) deleteRecurringRule(id string, deleteHistory bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return ErrNotFound
	}
	idx := slices.IndexFunc(s.cfg.RecurringRules, func(r RecurringRule) bool { return r.ID == id })
	if idx < 0 {
		return ErrNotFound
	}
	nextCfg := cloneConfig(s.cfg)
	nextCfg.RecurringRules = slices.Delete(nextCfg.RecurringRules, idx, idx+1)
	if err := s.saveConfigValueLocked(nextCfg); err != nil {
		return err
	}
	s.cfg = nextCfg
	if !deleteHistory {
		return nil
	}
	years, err := s.listYearsLocked()
	if err != nil {
		return err
	}
	for _, y := range years {
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return err
		}
		var kept []Transaction
		var removedAttachments []Attachment
		for _, tx := range txs {
			if tx.RecurringID == id {
				removedAttachments = append(removedAttachments, tx.Attachments...)
				continue
			}
			kept = append(kept, tx)
		}
		if len(kept) != len(txs) {
			if err := s.saveYearLocked(y, kept); err != nil {
				return err
			}
			s.removeAttachmentFilesLocked(removedAttachments)
		}
	}
	return nil
}

func (s *Store) MaterializeRecurring(spaceID, todayYMD string) error {
	sp, err := s.space(spaceID)
	if err != nil {
		return err
	}
	sp.mu.Lock()
	defer sp.mu.Unlock()
	if sp.deleted {
		return ErrNotFound
	}
	return sp.materializeLocked(todayYMD)
}

func (s *Store) MaterializeAll(todayYMD string) error {
	entries, err := os.ReadDir(s.spacesDir)
	if err != nil {
		return err
	}
	var firstErr error
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if err := s.MaterializeRecurring(e.Name(), todayYMD); err != nil && err != ErrNotFound && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

func clampMaterializeToday(todayYMD string) time.Time {
	now := time.Now().UTC()
	serverToday := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if todayYMD == "" {
		return serverToday
	}
	parsed, err := parseYMD(todayYMD)
	if err != nil {
		return serverToday
	}
	minDay := serverToday.AddDate(0, 0, -1)
	maxDay := serverToday.AddDate(0, 0, 1)
	if parsed.Before(minDay) {
		return minDay
	}
	if parsed.After(maxDay) {
		return maxDay
	}
	return parsed
}

func initialStep(start, lastGen time.Time, interval string, intervalDays int) int {
	if lastGen.Before(start) {
		return 0
	}
	days := int(lastGen.Sub(start) / (24 * time.Hour))
	var step int
	switch interval {
	case IntervalDaily:
		step = days
	case IntervalCustomDays:
		step = days / max(1, intervalDays)
	case IntervalWeekly:
		step = days / 7
	case IntervalMonthly:
		step = (lastGen.Year()-start.Year())*12 + int(lastGen.Month()-start.Month())
	case IntervalQuarterly:
		step = ((lastGen.Year()-start.Year())*12 + int(lastGen.Month()-start.Month())) / 3
	case IntervalYearly:
		step = lastGen.Year() - start.Year()
	default:
		step = days
	}
	return max(0, step-1)
}

func (s *spaceStore) materializeLocked(todayYMD string) error {
	today := clampMaterializeToday(todayYMD)

	yearCache := map[int][]Transaction{}
	dirtyYears := map[int]bool{}
	existingKeys := map[string]bool{}
	loadedExisting := false

	loadYear := func(y int) ([]Transaction, error) {
		if txs, ok := yearCache[y]; ok {
			return txs, nil
		}
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return nil, err
		}
		yearCache[y] = txs
		return txs, nil
	}

	ensureExistingKeys := func() error {
		if loadedExisting {
			return nil
		}
		years, err := s.listYearsLocked()
		if err != nil {
			return err
		}
		for _, y := range years {
			txs, err := loadYear(y)
			if err != nil {
				return err
			}
			for _, tx := range txs {
				if tx.RecurringID != "" {
					existingKeys[tx.RecurringID+"|"+tx.Date.UTC().Format("2006-01-02")] = true
				}
			}
		}
		loadedExisting = true
		return nil
	}

	nextCfg := cloneConfig(s.cfg)
	cfgDirty := false
	for i := range nextCfg.RecurringRules {
		rule := &nextCfg.RecurringRules[i]
		if !rule.Active {
			continue
		}
		start, err := parseYMD(rule.StartDate)
		if err != nil {
			continue
		}
		limit := today
		var hasEnd bool
		var end time.Time
		if rule.EndDate != "" {
			if e, err := parseYMD(rule.EndDate); err == nil {
				hasEnd = true
				end = e
				if end.Before(limit) {
					limit = end
				}
			}
		}
		var lastGen time.Time
		hasLast := false
		if rule.LastGeneratedDate != "" {
			if lg, err := parseYMD(rule.LastGeneratedDate); err == nil {
				lastGen = lg
				hasLast = true
			}
		}
		if start.After(limit) {
			continue
		}
		startStep := 0
		if hasLast {
			startStep = initialStep(start, lastGen, rule.Interval, rule.IntervalDays)
		}
		generated := 0
		for step := startStep; generated < 4000; step++ {
			occ := occurrenceAt(start, rule.Interval, rule.IntervalDays, step)
			if occ.After(limit) {
				if hasEnd && occ.After(end) && !today.Before(end) {
					rule.Active = false
					cfgDirty = true
				}
				break
			}
			if hasLast && !occ.After(lastGen) {
				continue
			}
			if err := ensureExistingKeys(); err != nil {
				return err
			}
			txDate := localNoonUTC(occ, rule.TimezoneOffsetMin)
			key := rule.ID + "|" + txDate.UTC().Format("2006-01-02")
			if !existingKeys[key] {
				y := txDate.Year()
				txs, err := loadYear(y)
				if err != nil {
					return err
				}
				tx := Transaction{
					ID:          uuid.NewV7().String(),
					UserID:      rule.UserID,
					Type:        rule.Type,
					Amount:      rule.Amount,
					Currency:    rule.Currency,
					Name:        rule.Name,
					Category:    rule.Category,
					Tags:        slices.Clone(rule.Tags),
					Notes:       rule.Notes,
					Date:        txDate,
					Attachments: []Attachment{},
					RecurringID: rule.ID,
				}
				yearCache[y] = append(txs, tx)
				dirtyYears[y] = true
				existingKeys[key] = true
			}
			rule.LastGeneratedDate = formatYMD(occ)
			cfgDirty = true
			generated++
		}
	}

	for y := range dirtyYears {
		if err := s.saveYearLocked(y, yearCache[y]); err != nil {
			return err
		}
	}
	if cfgDirty {
		if err := s.saveConfigValueLocked(nextCfg); err != nil {
			return err
		}
		s.cfg = nextCfg
	}
	return nil
}

func (s *spaceStore) updateRecurringTransactionsLocked(existing, updated Transaction, scope string) (Transaction, error) {
	years, err := s.listYearsLocked()
	if err != nil {
		return Transaction{}, err
	}
	byYear := map[int][]Transaction{}
	dirtyYears := map[int]bool{}
	for _, y := range years {
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return Transaction{}, err
		}
		byYear[y] = txs
	}

	applyFields := func(dst *Transaction, isTarget bool) {
		dst.Name = updated.Name
		dst.Type = updated.Type
		dst.Amount = updated.Amount
		dst.Currency = updated.Currency
		dst.Category = updated.Category
		dst.Tags = slices.Clone(updated.Tags)
		dst.Notes = updated.Notes
		if isTarget {
			dst.Date = updated.Date
		}
	}

	var movedTarget *Transaction
	for _, y := range years {
		txs := byYear[y]
		for i := 0; i < len(txs); i++ {
			tx := &txs[i]
			if tx.RecurringID != existing.RecurringID {
				continue
			}
			if scope == EditScopeFuture && tx.Date.Before(existing.Date) {
				continue
			}
			isTarget := tx.ID == existing.ID
			applyFields(tx, isTarget)
			dirtyYears[y] = true
			if isTarget && tx.Date.Year() != y {
				cp := *tx
				movedTarget = &cp
				txs = slices.Delete(txs, i, i+1)
				byYear[y] = txs
				i--
			}
		}
	}
	if movedTarget != nil {
		ny := movedTarget.Date.Year()
		if _, ok := byYear[ny]; !ok {
			txs, err := s.loadYearLocked(ny)
			if err != nil {
				return Transaction{}, err
			}
			byYear[ny] = txs
		}
		byYear[ny] = append(byYear[ny], *movedTarget)
		dirtyYears[ny] = true
	}

	for y := range dirtyYears {
		if err := s.saveYearLocked(y, byYear[y]); err != nil {
			return Transaction{}, err
		}
	}

	ruleIdx := slices.IndexFunc(s.cfg.RecurringRules, func(r RecurringRule) bool { return r.ID == existing.RecurringID })
	if ruleIdx >= 0 {
		nextCfg := cloneConfig(s.cfg)
		r := &nextCfg.RecurringRules[ruleIdx]
		r.Name = updated.Name
		r.Type = updated.Type
		r.Amount = updated.Amount
		r.Currency = updated.Currency
		r.Category = updated.Category
		r.Tags = slices.Clone(updated.Tags)
		r.Notes = updated.Notes
		if err := s.saveConfigValueLocked(nextCfg); err != nil {
			return Transaction{}, err
		}
		s.cfg = nextCfg
	}
	return updated, nil
}
