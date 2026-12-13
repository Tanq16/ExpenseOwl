package ledger

import (
	"cmp"
	"errors"
	"fmt"
	"maps"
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

func (r RecurringRule) nextDate() string {
	if !r.Active {
		return ""
	}
	start, err := parseYMD(r.StartDate)
	if err != nil {
		return ""
	}
	step := 0
	if lastGen, err := parseYMD(r.LastGeneratedDate); err == nil {
		step = initialStep(start, lastGen, r.Interval, r.IntervalDays)
		for !occurrenceAt(start, r.Interval, r.IntervalDays, step).After(lastGen) {
			step++
		}
	}
	occ := occurrenceAt(start, r.Interval, r.IntervalDays, step)
	if end, err := parseYMD(r.EndDate); err == nil && occ.After(end) {
		return ""
	}
	return formatYMD(occ)
}

func (s *Store) ListRecurringRules(spaceID string) ([]RecurringRuleView, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return nil, err
	}
	sp.mu.Lock()
	defer sp.mu.Unlock()
	if sp.deleted {
		return nil, ErrNotFound
	}
	rules := cloneConfig(sp.cfg).RecurringRules
	views := make([]RecurringRuleView, len(rules))
	for i, r := range rules {
		views[i] = RecurringRuleView{RecurringRule: r, NextDate: r.nextDate()}
	}
	return views, nil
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

func (s *Store) UpdateRecurringRule(spaceID, id string, next RecurringRule, scope, todayYMD string) (RecurringRule, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return RecurringRule{}, err
	}
	return sp.updateRecurringRule(id, next, scope, todayYMD)
}

func (s *spaceStore) updateRecurringRule(id string, next RecurringRule, scope, todayYMD string) (RecurringRule, error) {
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
	next.LastGeneratedDate = existing.LastGeneratedDate
	if scope == EditScopeAll {
		if err := s.rewriteRuleHistoryLocked(existing, &next, todayYMD); err != nil {
			return RecurringRule{}, err
		}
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
	if deleteHistory {
		years, err := s.listYearsLocked()
		if err != nil {
			return err
		}
		for _, y := range years {
			txs, err := s.loadYearLocked(y)
			if err != nil {
				return err
			}
			kept := slices.DeleteFunc(slices.Clone(txs), func(tx Transaction) bool { return tx.RecurringID == id })
			if len(kept) == len(txs) {
				continue
			}
			if err := s.saveYearLocked(y, kept); err != nil {
				return err
			}
			var removed []Attachment
			for _, tx := range txs {
				if tx.RecurringID == id {
					removed = append(removed, tx.Attachments...)
				}
			}
			s.removeAttachmentFilesLocked(removed)
		}
	}
	nextCfg := cloneConfig(s.cfg)
	nextCfg.RecurringRules = slices.Delete(nextCfg.RecurringRules, idx, idx+1)
	if err := s.saveConfigValueLocked(nextCfg); err != nil {
		return err
	}
	s.cfg = nextCfg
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

func (s *Store) MaterializeAll() error {
	entries, err := os.ReadDir(s.spacesDir)
	if err != nil {
		return err
	}
	var firstErr error
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if err := s.MaterializeRecurring(e.Name(), ""); err != nil && !errors.Is(err, ErrNotFound) && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

func clampMaterializeToday(todayYMD string, tzOffsetMin int) time.Time {
	now := time.Now().UTC()
	serverToday := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if todayYMD == "" {
		todayYMD = localYMD(now, tzOffsetMin)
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
		today := clampMaterializeToday(todayYMD, rule.TimezoneOffsetMin)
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
					Date:        txDate,
					Attachments: []Attachment{},
					RecurringID: rule.ID,
				}
				copyEntryFields(&tx, rule.entry())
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

func (r RecurringRule) entry() Transaction {
	return Transaction{Name: r.Name, Type: r.Type, Amount: r.Amount, Currency: r.Currency, Category: r.Category, Tags: r.Tags, Notes: r.Notes}
}

func copyEntryFields(dst *Transaction, src Transaction) {
	dst.Name = src.Name
	dst.Type = src.Type
	dst.Amount = src.Amount
	dst.Currency = src.Currency
	dst.Category = src.Category
	dst.Tags = slices.Clone(src.Tags)
	dst.Notes = src.Notes
}

func (r *RecurringRule) setEntry(src Transaction) {
	r.Name = src.Name
	r.Type = src.Type
	r.Amount = src.Amount
	r.Currency = src.Currency
	r.Category = src.Category
	r.Tags = slices.Clone(src.Tags)
	r.Notes = src.Notes
}

func (s *spaceStore) loadYearsLocked() (map[int][]Transaction, error) {
	years, err := s.listYearsLocked()
	if err != nil {
		return nil, err
	}
	byYear := make(map[int][]Transaction, len(years))
	for _, y := range years {
		txs, err := s.loadYearLocked(y)
		if err != nil {
			return nil, err
		}
		byYear[y] = txs
	}
	return byYear, nil
}

func (s *spaceStore) saveShardsLocked(before map[int][]Transaction, final map[int][]Transaction, touched map[int]bool) error {
	ids := func(txs []Transaction) map[string]bool {
		m := make(map[string]bool, len(txs))
		for _, tx := range txs {
			m[tx.ID] = true
		}
		return m
	}
	years := slices.Sorted(maps.Keys(touched))
	done := map[int]bool{}
	for _, y := range years {
		had := ids(before[y])
		if !slices.ContainsFunc(final[y], func(tx Transaction) bool { return !had[tx.ID] }) {
			continue
		}
		keep := ids(final[y])
		staged := slices.Clone(final[y])
		for _, tx := range before[y] {
			if !keep[tx.ID] {
				staged = append(staged, tx)
			}
		}
		if err := s.saveYearLocked(y, staged); err != nil {
			return err
		}
		done[y] = len(staged) == len(final[y])
	}
	for _, y := range years {
		if done[y] {
			continue
		}
		if err := s.saveYearLocked(y, slices.Clone(final[y])); err != nil {
			return err
		}
	}
	return nil
}

func (s *spaceStore) updateRecurringTransactionsLocked(existing, updated Transaction, scope string) (Transaction, error) {
	before, err := s.loadYearsLocked()
	if err != nil {
		return Transaction{}, err
	}
	final := map[int][]Transaction{}
	touched := map[int]bool{}
	for y, txs := range before {
		for _, tx := range txs {
			if tx.RecurringID == existing.RecurringID && (scope != EditScopeFuture || !tx.Date.Before(existing.Date)) {
				copyEntryFields(&tx, updated)
				if tx.ID == existing.ID {
					tx.Date = updated.Date
				}
				touched[y] = true
				touched[tx.Date.Year()] = true
			}
			final[tx.Date.Year()] = append(final[tx.Date.Year()], tx)
		}
	}
	if err := s.saveShardsLocked(before, final, touched); err != nil {
		return Transaction{}, err
	}

	ruleIdx := slices.IndexFunc(s.cfg.RecurringRules, func(r RecurringRule) bool { return r.ID == existing.RecurringID })
	if ruleIdx >= 0 {
		nextCfg := cloneConfig(s.cfg)
		nextCfg.RecurringRules[ruleIdx].setEntry(updated)
		if err := s.saveConfigValueLocked(nextCfg); err != nil {
			return Transaction{}, err
		}
		s.cfg = nextCfg
	}
	return updated, nil
}

func (s *spaceStore) rewriteRuleHistoryLocked(existing RecurringRule, next *RecurringRule, todayYMD string) error {
	before, err := s.loadYearsLocked()
	if err != nil {
		return err
	}
	final := map[int][]Transaction{}
	touched := map[int]bool{}
	var linked []Transaction
	for y, txs := range before {
		for _, tx := range txs {
			if tx.RecurringID == existing.ID {
				linked = append(linked, tx)
				touched[y] = true
				continue
			}
			final[y] = append(final[y], tx)
		}
	}
	slices.SortFunc(linked, func(a, b Transaction) int {
		if c := a.Date.Compare(b.Date); c != 0 {
			return c
		}
		return cmp.Compare(a.ID, b.ID)
	})

	reschedule := existing.StartDate != next.StartDate || existing.Interval != next.Interval || existing.IntervalDays != next.IntervalDays || existing.EndDate != next.EndDate
	var start, limit time.Time
	var steps []int
	if reschedule {
		start, err = parseYMD(next.StartDate)
		if err != nil {
			return fmt.Errorf("%w: invalid startDate", ErrInvalid)
		}
		limit = clampMaterializeToday(todayYMD, next.TimezoneOffsetMin)
		if end, err := parseYMD(next.EndDate); err == nil && end.Before(limit) {
			limit = end
		}
		steps = scheduleSteps(existing, linked)
		next.LastGeneratedDate = ""
	}

	var removed []Attachment
	for i, tx := range linked {
		if reschedule {
			occ := occurrenceAt(start, next.Interval, next.IntervalDays, steps[i])
			if occ.After(limit) {
				removed = append(removed, tx.Attachments...)
				continue
			}
			tx.Date = localNoonUTC(occ, next.TimezoneOffsetMin)
			next.LastGeneratedDate = formatYMD(occ)
		}
		copyEntryFields(&tx, next.entry())
		final[tx.Date.Year()] = append(final[tx.Date.Year()], tx)
		touched[tx.Date.Year()] = true
	}
	if err := s.saveShardsLocked(before, final, touched); err != nil {
		return err
	}
	s.removeAttachmentFilesLocked(removed)
	return nil
}

func scheduleSteps(rule RecurringRule, linked []Transaction) []int {
	steps := make([]int, len(linked))
	start, err := parseYMD(rule.StartDate)
	if err != nil {
		for i := range steps {
			steps[i] = i
		}
		return steps
	}
	step, prev := 0, -1
	for i, tx := range linked {
		day, _ := parseYMD(localYMD(tx.Date, rule.TimezoneOffsetMin))
		for !occurrenceAt(start, rule.Interval, rule.IntervalDays, step+1).After(day) {
			step++
		}
		steps[i] = max(step, prev+1)
		prev = steps[i]
	}
	return steps
}
