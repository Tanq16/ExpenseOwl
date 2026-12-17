package ledger

import (
	"cmp"
	"maps"
	"math"
	"slices"
	"strings"
	"time"
)

func CycleForMonth(year, month, startDay int, label string) CycleInfo {
	if startDay < 1 || startDay > 31 {
		startDay = 1
	}
	var startYear, startMonth int
	if startDay == 1 || label != CycleLabelEnd {
		startYear, startMonth = year, month
	} else {
		prev := time.Date(year, time.Month(month)-1, 1, 0, 0, 0, 0, time.UTC)
		startYear, startMonth = prev.Year(), int(prev.Month())
	}
	sDay := min(startDay, daysInMonth(startYear, time.Month(startMonth)))
	start := time.Date(startYear, time.Month(startMonth), sDay, 0, 0, 0, 0, time.UTC)

	nextBase := time.Date(startYear, time.Month(startMonth)+1, 1, 0, 0, 0, 0, time.UTC)
	nDay := min(startDay, daysInMonth(nextBase.Year(), nextBase.Month()))
	end := time.Date(nextBase.Year(), nextBase.Month(), nDay, 0, 0, 0, 0, time.UTC).AddDate(0, 0, -1)

	labelTime := time.Date(year, time.Month(month), 1, 0, 0, 0, 0, time.UTC)
	return CycleInfo{
		Year:      year,
		Month:     month,
		StartDate: formatYMD(start),
		EndDate:   formatYMD(end),
		Label:     labelTime.Format("Jan 2006"),
	}
}

func CurrentCycle(todayYMD string, startDay int, label string) CycleInfo {
	today, err := parseYMD(todayYMD)
	if err != nil {
		now := time.Now().UTC()
		today = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	}
	todayYMD = formatYMD(today)
	y, m := today.Year(), int(today.Month())
	for _, offset := range []int{0, -1, 1} {
		t := time.Date(y, time.Month(m)+time.Month(offset), 1, 0, 0, 0, 0, time.UTC)
		c := CycleForMonth(t.Year(), int(t.Month()), startDay, label)
		if todayYMD >= c.StartDate && todayYMD <= c.EndDate {
			return c
		}
	}
	return CycleForMonth(y, m, startDay, label)
}

func (s *Store) ListTransactions(spaceID string, q TransactionQuery) (TransactionListResult, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return TransactionListResult{}, err
	}
	return sp.listTransactions(q)
}

func (s *spaceStore) listTransactions(q TransactionQuery) (TransactionListResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return TransactionListResult{}, ErrNotFound
	}
	all, err := s.loadAllTransactionsLocked()
	if err != nil {
		return TransactionListResult{}, err
	}

	activeCurrency := strings.ToUpper(strings.TrimSpace(q.Currency))
	if activeCurrency == "" {
		activeCurrency = s.cfg.DefaultCurrency
	}

	terms := strings.Fields(strings.ToLower(strings.TrimSpace(q.Search)))
	type scoredTx struct {
		tx      Transaction
		matched int
		score   int
	}
	var matched []scoredTx

	for _, tx := range all {
		if activeCurrency != AllCurrencies && tx.Currency != activeCurrency {
			continue
		}
		if q.Type != "" && q.Type != "all" && tx.Type != q.Type {
			continue
		}
		if q.Category != "" && !strings.EqualFold(tx.Category, q.Category) {
			continue
		}
		if q.Tag != "" && !slices.ContainsFunc(tx.Tags, func(t string) bool { return strings.EqualFold(t, q.Tag) }) {
			continue
		}
		if q.UserID != "" && tx.UserID != q.UserID {
			continue
		}
		if q.StartDate != "" || q.EndDate != "" {
			d := localYMD(tx.Date, q.TZOffsetMin)
			if q.StartDate != "" && d < q.StartDate {
				continue
			}
			if q.EndDate != "" && d > q.EndDate {
				continue
			}
		}
		if len(terms) > 0 {
			mCount, mScore := scoreMultiWordFuzzy(terms, tx)
			if mCount == 0 {
				continue
			}
			matched = append(matched, scoredTx{tx: tx, matched: mCount, score: mScore})
		} else {
			matched = append(matched, scoredTx{tx: tx})
		}
	}

	sortBy := cmp.Or(q.SortBy, "date")
	sortDir := cmp.Or(q.SortDir, "desc")
	compareBase := func(a, b Transaction) int {
		var c int
		if sortBy == "amount" {
			c = cmp.Compare(a.Amount, b.Amount)
		} else {
			c = a.Date.Compare(b.Date)
		}
		if sortDir == "desc" {
			c = -c
		}
		if c != 0 {
			return c
		}
		return cmp.Compare(b.ID, a.ID)
	}

	slices.SortFunc(matched, func(a, b scoredTx) int {
		if len(terms) > 0 {
			if c := cmp.Compare(b.matched, a.matched); c != 0 {
				return c
			}
			if c := cmp.Compare(b.score, a.score); c != 0 {
				return c
			}
		}
		return compareBase(a.tx, b.tx)
	})

	out := make([]Transaction, len(matched))
	var totalIncome, totalExpense float64
	for i, item := range matched {
		out[i] = item.tx
		if item.tx.Type == TypeIncome {
			totalIncome += item.tx.Amount
		} else {
			totalExpense += item.tx.Amount
		}
	}

	return TransactionListResult{
		Transactions:        out,
		TotalIncome:         round2(totalIncome),
		TotalExpense:        round2(totalExpense),
		NetBalance:          round2(totalIncome - totalExpense),
		Currency:            activeCurrency,
		AvailableCurrencies: availableCurrencies(s.cfg.DefaultCurrency, all),
		AvailableTags:       tagsOf(all),
	}, nil
}

func tagsOf(txs []Transaction) []string {
	set := map[string]bool{}
	for _, tx := range txs {
		for _, t := range tx.Tags {
			set[t] = true
		}
	}
	return slices.Sorted(maps.Keys(set))
}

func (s *Store) ListTags(spaceID string) ([]string, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return nil, err
	}
	sp.mu.Lock()
	defer sp.mu.Unlock()
	if sp.deleted {
		return nil, ErrNotFound
	}
	all, err := sp.loadAllTransactionsLocked()
	if err != nil {
		return nil, err
	}
	return tagsOf(all), nil
}

func scoreMultiWordFuzzy(terms []string, tx Transaction) (int, int) {
	haystack := strings.ToLower(tx.Name + " " + tx.Category + " " + strings.Join(tx.Tags, " ") + " " + tx.Notes)
	matchedWords := 0
	totalScore := 0
	for _, term := range terms {
		s := fuzzyScore(term, haystack)
		if s >= 0 {
			matchedWords++
			totalScore += s
		}
	}
	return matchedWords, totalScore
}

func fuzzyScore(query, text string) int {
	if idx := strings.Index(text, query); idx >= 0 {
		return 1000 - min(idx, 500)
	}
	score := 0
	ti := 0
	streak := 0
	for i := range len(query) {
		found := strings.IndexByte(text[ti:], query[i])
		if found < 0 {
			return -1
		}
		if found == 0 {
			streak++
		} else {
			streak = 0
		}
		score += 1 + streak*2
		ti += found + 1
	}
	return score
}

func (s *Store) Analyze(spaceID string, q AnalysisQuery) (AnalysisResult, error) {
	sp, err := s.space(spaceID)
	if err != nil {
		return AnalysisResult{}, err
	}
	return sp.analyze(q)
}

func (s *spaceStore) analyze(q AnalysisQuery) (AnalysisResult, error) {
	period, category, todayYMD, tzOffsetMin := q.Period, q.Category, q.Today, q.TZOffsetMin
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleted {
		return AnalysisResult{}, ErrNotFound
	}
	all, err := s.loadAllTransactionsLocked()
	if err != nil {
		return AnalysisResult{}, err
	}

	availCurrencies := availableCurrencies(s.cfg.DefaultCurrency, all)

	activeCurrency := strings.ToUpper(strings.TrimSpace(q.Currency))
	if activeCurrency == "" {
		activeCurrency = s.cfg.DefaultCurrency
	}

	today, err := parseYMD(todayYMD)
	if err != nil {
		now := time.Now().UTC()
		today = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
		todayYMD = formatYMD(today)
	}

	var startDate, endDate string
	endDate = todayYMD
	switch period {
	case "cycle":
		start, err1 := parseYMD(q.StartDate)
		end, err2 := parseYMD(q.EndDate)
		if err1 != nil || err2 != nil || end.Before(start) {
			return AnalysisResult{}, ErrInvalid
		}
		startDate, endDate = formatYMD(start), formatYMD(end)
	case "6_months":
		startDate = formatYMD(time.Date(today.Year(), today.Month()-5, 1, 0, 0, 0, 0, time.UTC))
	case "ytd":
		startDate = formatYMD(time.Date(today.Year(), 1, 1, 0, 0, 0, 0, time.UTC))
	case "1_year":
		startDate = formatYMD(time.Date(today.Year(), today.Month()-11, 1, 0, 0, 0, 0, time.UTC))
	case "all_time":
		startDate = ""
		endDate = ""
	default:
		period = "6_months"
		startDate = formatYMD(time.Date(today.Year(), today.Month()-5, 1, 0, 0, 0, 0, time.UTC))
	}

	prevStart, prevEnd := previousSpan(period, startDate, s.cfg.CycleStartDay, s.cfg.CycleLabel)

	var filtered []Transaction
	var earliestYMD, latestYMD, historyYMD, firstYMD string
	var opening, prevNet float64
	for _, tx := range all {
		if tx.Currency != activeCurrency {
			continue
		}
		d := localYMD(tx.Date, tzOffsetMin)
		if historyYMD == "" || d < historyYMD {
			historyYMD = d
		}
		if category != "" && !strings.EqualFold(tx.Category, category) {
			continue
		}
		if firstYMD == "" || d < firstYMD {
			firstYMD = d
		}
		signed := tx.Amount
		if tx.Type != TypeIncome {
			signed = -signed
		}
		if prevStart != "" && d >= prevStart && d <= prevEnd {
			prevNet += signed
		}
		if startDate != "" && d < startDate {
			opening += signed
			continue
		}
		if endDate != "" && d > endDate {
			continue
		}
		filtered = append(filtered, tx)
		if earliestYMD == "" || d < earliestYMD {
			earliestYMD = d
		}
		if latestYMD == "" || d > latestYMD {
			latestYMD = d
		}
	}

	carry := Carry{Earliest: firstYMD}
	if startDate != "" {
		carry.Opening = round2(opening)
		if st, err := parseYMD(startDate); err == nil {
			carry.AsOf = formatYMD(st.AddDate(0, 0, -1))
		}
		if prevStart != "" && historyYMD != "" && historyYMD[:7] <= prevStart[:7] {
			carry.PrevNet = new(round2(prevNet))
		}
	} else {
		startDate = earliestYMD
		endDate = latestYMD
	}

	monthBuckets := map[string]*SeriesPoint{}
	if startDate != "" && endDate != "" {
		sT, err1 := parseYMD(startDate)
		eT, err2 := parseYMD(endDate)
		if err1 == nil && err2 == nil {
			cur := time.Date(sT.Year(), sT.Month(), 1, 0, 0, 0, 0, time.UTC)
			endM := time.Date(eT.Year(), eT.Month(), 1, 0, 0, 0, 0, time.UTC)
			for !cur.After(endM) {
				key := cur.Format("2006-01")
				monthBuckets[key] = &SeriesPoint{Month: key, Label: cur.Format("Jan 2006")}
				cur = cur.AddDate(0, 1, 0)
			}
		}
	}

	type catKey struct {
		cat string
		typ string
	}
	catTotals := map[catKey]*CategoryBreakdown{}

	type itemAgg struct {
		name      string
		category  string
		total     float64
		months    map[string]bool
		count     int
		recurring bool
	}
	itemMap := map[string]*itemAgg{}

	var totalIncome, totalExpense float64
	var expenses []Transaction

	for _, tx := range filtered {
		d := localYMD(tx.Date, tzOffsetMin)
		mKey := d[:7]
		bucket, ok := monthBuckets[mKey]
		if !ok {
			if mt, err := time.Parse("2006-01", mKey); err == nil {
				bucket = &SeriesPoint{Month: mKey, Label: mt.Format("Jan 2006")}
				monthBuckets[mKey] = bucket
			}
		}
		if tx.Type == TypeIncome {
			totalIncome += tx.Amount
			if bucket != nil {
				bucket.Income += tx.Amount
			}
		} else {
			totalExpense += tx.Amount
			if bucket != nil {
				bucket.Expense += tx.Amount
			}
			expenses = append(expenses, tx)
			ikey := strings.ToLower(strings.TrimSpace(tx.Name)) + "|" + strings.ToLower(tx.Category)
			agg, ok := itemMap[ikey]
			if !ok {
				agg = &itemAgg{name: tx.Name, category: tx.Category, months: map[string]bool{}}
				itemMap[ikey] = agg
			}
			agg.total += tx.Amount
			agg.count++
			agg.months[mKey] = true
			if tx.RecurringID != "" {
				agg.recurring = true
			}
		}
		ck := catKey{cat: tx.Category, typ: tx.Type}
		cb, ok := catTotals[ck]
		if !ok {
			cb = &CategoryBreakdown{Category: tx.Category, Type: tx.Type}
			catTotals[ck] = cb
		}
		cb.Total += tx.Amount
		cb.Count++
	}

	series := make([]SeriesPoint, 0, len(monthBuckets))
	for _, pt := range monthBuckets {
		pt.Income = round2(pt.Income)
		pt.Expense = round2(pt.Expense)
		pt.Net = round2(pt.Income - pt.Expense)
		series = append(series, *pt)
	}
	slices.SortFunc(series, func(a, b SeriesPoint) int { return cmp.Compare(a.Month, b.Month) })

	categories := make([]CategoryBreakdown, 0, len(catTotals))
	for _, cb := range catTotals {
		cb.Total = round2(cb.Total)
		denom := totalExpense
		if cb.Type == TypeIncome {
			denom = totalIncome
		}
		if denom > 0 {
			cb.Percent = round2((cb.Total / denom) * 100)
		}
		categories = append(categories, *cb)
	}
	slices.SortFunc(categories, func(a, b CategoryBreakdown) int {
		if c := cmp.Compare(b.Total, a.Total); c != 0 {
			return c
		}
		return cmp.Compare(a.Category, b.Category)
	})

	recent := slices.Clone(filtered)
	slices.SortFunc(recent, func(a, b Transaction) int { return b.Date.Compare(a.Date) })
	recent = recent[:min(len(recent), 10)]

	slices.SortFunc(expenses, func(a, b Transaction) int {
		if c := cmp.Compare(b.Amount, a.Amount); c != 0 {
			return c
		}
		return b.Date.Compare(a.Date)
	})
	largest := expenses
	if len(largest) > 5 {
		largest = largest[:5]
	}

	consistent := make([]ConsistentItem, 0)
	for _, agg := range itemMap {
		if len(agg.months) >= 2 || (agg.recurring && agg.count >= 1) {
			consistent = append(consistent, ConsistentItem{
				Name:       agg.name,
				Category:   agg.category,
				Total:      round2(agg.total),
				AvgMonthly: round2(agg.total / float64(max(1, len(agg.months)))),
				Months:     len(agg.months),
				Count:      agg.count,
				Recurring:  agg.recurring,
			})
		}
	}
	slices.SortFunc(consistent, func(a, b ConsistentItem) int {
		if c := cmp.Compare(b.Total, a.Total); c != 0 {
			return c
		}
		return cmp.Compare(b.Months, a.Months)
	})
	if len(consistent) > 6 {
		consistent = consistent[:6]
	}

	monthCount := max(1, len(series))
	if period == "cycle" {
		monthCount = 1
	}
	var savingsRate float64
	if totalIncome > 0 {
		savingsRate = round2(((totalIncome - totalExpense) / totalIncome) * 100)
	}
	carry.Closing = round2(carry.Opening + totalIncome - totalExpense)

	return AnalysisResult{
		Period:              period,
		StartDate:           startDate,
		EndDate:             endDate,
		Currency:            activeCurrency,
		Category:            category,
		AvailableCurrencies: availCurrencies,
		Summary: AnalysisSummary{
			TotalIncome:      round2(totalIncome),
			TotalExpense:     round2(totalExpense),
			NetCashflow:      round2(totalIncome - totalExpense),
			SavingsRate:      savingsRate,
			TransactionCount: len(filtered),
			AvgMonthlyIncome: round2(totalIncome / float64(monthCount)),
			AvgMonthlySpend:  round2(totalExpense / float64(monthCount)),
		},
		Carry:      carry,
		Series:     series,
		Categories: categories,
		Insights: AnalysisInsights{
			LargestExpenses: largest,
			ConsistentItems: consistent,
		},
		Recent: recent,
	}, nil
}

func previousSpan(period, startYMD string, cycleStartDay int, cycleLabel string) (string, string) {
	start, err := parseYMD(startYMD)
	if err != nil {
		return "", ""
	}
	end := formatYMD(start.AddDate(0, 0, -1))
	switch period {
	case "cycle":
		c := CurrentCycle(end, cycleStartDay, cycleLabel)
		return c.StartDate, c.EndDate
	case "6_months":
		return formatYMD(start.AddDate(0, -6, 0)), end
	case "ytd", "1_year":
		return formatYMD(start.AddDate(-1, 0, 0)), end
	}
	return "", ""
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

func availableCurrencies(defaultCurrency string, txs []Transaction) []string {
	set := map[string]bool{defaultCurrency: true}
	for _, tx := range txs {
		set[tx.Currency] = true
	}
	return slices.Sorted(maps.Keys(set))
}
