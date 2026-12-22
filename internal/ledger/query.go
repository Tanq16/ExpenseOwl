package ledger

import (
	"cmp"
	"fmt"
	"maps"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

var amountTerm = regexp.MustCompile(`^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$`)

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
			d := formatYMD(tx.Date.In(q.Loc))
			if q.StartDate != "" && d < q.StartDate {
				continue
			}
			if q.EndDate != "" && d > q.EndDate {
				continue
			}
		}
		if len(terms) > 0 {
			mCount, mScore := scoreSearch(terms, tx)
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

func scoreSearch(terms []string, tx Transaction) (int, int) {
	haystack := strings.ToLower(tx.Name + " " + tx.Category + " " + strings.Join(tx.Tags, " ") + " " + tx.Notes)
	matchedWords := 0
	totalScore := 0
	for _, term := range terms {
		var s int
		if amountTerm.MatchString(term) {
			s = numberScore(term, haystack, tx.Amount)
		} else {
			s = fuzzyScore(term, haystack)
		}
		if s >= 0 {
			matchedWords++
			totalScore += s
		}
	}
	return matchedWords, totalScore
}

func numberScore(term, text string, amount float64) int {
	v, err := strconv.ParseFloat(strings.ReplaceAll(term, ",", ""), 64)
	if !strings.Contains(term, ".") {
		amount = math.Trunc(amount)
	}
	if err == nil && amount == v {
		return 1000
	}
	return substringScore(term, text)
}

func substringScore(query, text string) int {
	if idx := strings.Index(text, query); idx >= 0 {
		return 1000 - min(idx, 500)
	}
	return -1
}

func fuzzyScore(query, text string) int {
	if s := substringScore(query, text); s >= 0 {
		return s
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
	period, category, todayYMD, loc := q.Period, q.Category, q.Today, q.Loc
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

	if _, err := parseYMD(todayYMD); err != nil {
		todayYMD = formatYMD(time.Now().UTC())
	}

	cy := cycles{startDay: s.cfg.CycleStartDay, label: s.cfg.CycleLabel}
	current := cy.at(todayYMD)
	var first CycleInfo
	var startDate, endDate string
	endDate = todayYMD
	back := 0
	switch period {
	case "cycle":
		start, err1 := parseYMD(q.StartDate)
		end, err2 := parseYMD(q.EndDate)
		if err1 != nil || err2 != nil || end.Before(start) {
			return AnalysisResult{}, ErrInvalid
		}
		startDate, endDate = formatYMD(start), formatYMD(end)
		first, back = cy.at(startDate), 1
	case "ytd":
		first, back = CycleForMonth(current.Year, 1, cy.startDay, cy.label), 12
	case "1_year":
		first, back = cy.shift(current, -11), 12
	case "all_time":
		endDate = ""
	default:
		period = "6_months"
		first, back = cy.shift(current, -5), 6
	}
	if period != "cycle" && back > 0 {
		startDate = first.StartDate
	}

	var prevFirst CycleInfo
	var prevStart, prevEnd string
	if back > 0 {
		prevFirst = cy.shift(first, -back)
		prevStart = prevFirst.StartDate
		if st, err := parseYMD(startDate); err == nil {
			prevEnd = formatYMD(st.AddDate(0, 0, -1))
		}
	}

	var filtered, scoped []dated
	var earliestYMD, latestYMD, historyYMD, firstYMD string
	var opening, prevNet float64
	for _, tx := range all {
		if tx.Currency != activeCurrency {
			continue
		}
		d := formatYMD(tx.Date.In(loc))
		if historyYMD == "" || d < historyYMD {
			historyYMD = d
		}
		scoped = append(scoped, dated{tx: tx, d: d})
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
		filtered = append(filtered, dated{tx: tx, d: d})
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
		if prevStart != "" && historyYMD != "" && historyYMD <= prevFirst.EndDate {
			carry.PrevNet = new(round2(prevNet))
		}
	} else {
		startDate = earliestYMD
		endDate = latestYMD
	}

	var spans []CycleInfo
	if startDate != "" && endDate != "" {
		spans = cy.span(cy.at(startDate), cy.at(endDate))
	}
	series := make([]SeriesPoint, len(spans))
	for i, c := range spans {
		series[i] = SeriesPoint{Month: fmt.Sprintf("%04d-%02d", c.Year, c.Month), Label: c.Label}
	}

	type catKey struct {
		cat string
		typ string
	}
	catTotals := map[catKey]*CategoryBreakdown{}

	var totalIncome, totalExpense float64
	for _, it := range filtered {
		tx := it.tx
		var bucket *SeriesPoint
		if i, ok := slices.BinarySearchFunc(spans, it.d, cycleContains); ok {
			bucket = &series[i]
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

	for i := range series {
		pt := &series[i]
		pt.Income = round2(pt.Income)
		pt.Expense = round2(pt.Expense)
		pt.Net = round2(pt.Income - pt.Expense)
	}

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

	var insights AnalysisInsights
	if endDate != "" {
		insights.Regular = regularItems(scoped, category, cy, endDate, todayYMD, historyYMD)
	}
	insights.Unusual = unusualItems(scoped, filtered, cy)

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
		Insights:   insights,
	}, nil
}

const (
	regularWindow     = 6
	regularMinCycles  = 4
	unusualLookback   = 6
	unusualMinHistory = 5
	unusualMultiple   = 2.5
	unusualSpread     = 3.0
	madToSigma        = 1.4826
	insightLimit      = 10
)

type dated struct {
	tx Transaction
	d  string
}

type cycles struct {
	startDay int
	label    string
}

func (c cycles) at(ymd string) CycleInfo {
	return CurrentCycle(ymd, c.startDay, c.label)
}

func (c cycles) shift(ci CycleInfo, n int) CycleInfo {
	t := time.Date(ci.Year, time.Month(ci.Month)+time.Month(n), 1, 0, 0, 0, 0, time.UTC)
	return CycleForMonth(t.Year(), int(t.Month()), c.startDay, c.label)
}

func (c cycles) span(from, to CycleInfo) []CycleInfo {
	out := []CycleInfo{from}
	for cur := from; cur.StartDate < to.StartDate; {
		cur = c.shift(cur, 1)
		out = append(out, cur)
	}
	return out
}

func cycleContains(c CycleInfo, ymd string) int {
	switch {
	case c.EndDate < ymd:
		return -1
	case c.StartDate > ymd:
		return 1
	}
	return 0
}

func regularItems(scoped []dated, category string, cy cycles, endYMD, todayYMD, historyYMD string) []RegularItem {
	last := cy.at(min(endYMD, todayYMD))
	if last.EndDate >= todayYMD {
		last = cy.shift(last, -1)
	}
	window := cy.span(cy.shift(last, 1-regularWindow), last)
	live := 0
	for _, c := range window {
		if c.EndDate >= historyYMD {
			live++
		}
	}
	need := max(2, (live*regularMinCycles+regularWindow-1)/regularWindow)

	type agg struct {
		item  RegularItem
		total float64
		seen  map[int]bool
	}
	items := map[string]*agg{}
	for _, it := range scoped {
		tx := it.tx
		if tx.Type == TypeIncome {
			continue
		}
		if category != "" && !strings.EqualFold(tx.Category, category) {
			continue
		}
		i, ok := slices.BinarySearchFunc(window, it.d, cycleContains)
		if !ok {
			continue
		}
		key := strings.ToLower(strings.TrimSpace(tx.Name)) + "|" + strings.ToLower(tx.Category)
		a := items[key]
		if a == nil {
			a = &agg{item: RegularItem{Name: tx.Name, Category: tx.Category}, seen: map[int]bool{}}
			items[key] = a
		}
		a.total += tx.Amount
		a.seen[i] = true
		a.item.Recurring = a.item.Recurring || tx.RecurringID != ""
	}

	out := make([]RegularItem, 0)
	for _, a := range items {
		if len(a.seen) < need {
			continue
		}
		a.item.Cycles = len(a.seen)
		a.item.Window = live
		a.item.Monthly = round2(a.total / float64(live))
		out = append(out, a.item)
	}
	slices.SortFunc(out, func(a, b RegularItem) int {
		if c := cmp.Compare(b.Monthly, a.Monthly); c != 0 {
			return c
		}
		return cmp.Compare(a.Name, b.Name)
	})
	return out[:min(len(out), insightLimit)]
}

func unusualItems(scoped, candidates []dated, cy cycles) []UnusualItem {
	history := map[string][]dated{}
	for _, it := range scoped {
		if it.tx.Type != TypeIncome && it.tx.RecurringID == "" {
			k := strings.ToLower(it.tx.Category)
			history[k] = append(history[k], it)
		}
	}
	byDate := func(it dated, d string) int { return cmp.Compare(it.d, d) }
	for _, h := range history {
		slices.SortFunc(h, func(a, b dated) int { return cmp.Compare(a.d, b.d) })
	}

	out := make([]UnusualItem, 0)
	for _, it := range candidates {
		tx := it.tx
		if tx.Type == TypeIncome || tx.RecurringID != "" {
			continue
		}
		h := history[strings.ToLower(tx.Category)]
		lo, _ := slices.BinarySearchFunc(h, cy.shift(cy.at(it.d), -unusualLookback).StartDate, byDate)
		hi, _ := slices.BinarySearchFunc(h, it.d, byDate)
		if hi-lo < unusualMinHistory {
			continue
		}
		amounts := make([]float64, hi-lo)
		for i, p := range h[lo:hi] {
			amounts[i] = p.tx.Amount
		}
		typical := median(amounts)
		for i, a := range amounts {
			amounts[i] = math.Abs(a - typical)
		}
		spread := median(amounts) * madToSigma
		if typical <= 0 || tx.Amount < unusualMultiple*typical || tx.Amount <= typical+unusualSpread*spread {
			continue
		}
		out = append(out, UnusualItem{Transaction: tx, Typical: round2(typical), Ratio: round2(tx.Amount / typical)})
	}
	slices.SortFunc(out, func(a, b UnusualItem) int {
		if c := cmp.Compare(b.Ratio, a.Ratio); c != 0 {
			return c
		}
		return b.Transaction.Date.Compare(a.Transaction.Date)
	})
	return out[:min(len(out), insightLimit)]
}

func median(v []float64) float64 {
	slices.Sort(v)
	n := len(v)
	if n%2 == 1 {
		return v[n/2]
	}
	return (v[n/2-1] + v[n/2]) / 2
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
