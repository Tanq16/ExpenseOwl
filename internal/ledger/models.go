package ledger

import (
	"errors"
	"fmt"
	"time"
)

const (
	TypeExpense = "expense"
	TypeIncome  = "income"

	CycleLabelStart = "start_month"
	CycleLabelEnd   = "end_month"

	DefaultCategory = "Uncategorized"

	IntervalDaily      = "daily"
	IntervalCustomDays = "custom_days"
	IntervalWeekly     = "weekly"
	IntervalMonthly    = "monthly"
	IntervalQuarterly  = "quarterly"
	IntervalYearly     = "yearly"

	EditScopeSingle = "single"
	EditScopeFuture = "future"
	EditScopeAll    = "all"

	MaxAttachmentPDFBytes = 10 * 1024 * 1024
	MaxBackupBytes        = 100 << 20
	MaxBackupEntries      = 2000

	MinYear = 1900
	MaxYear = 9999

	AllCurrencies = "*"
)

var (
	ErrNotFound = errors.New("not found")
	ErrInvalid  = errors.New("invalid input")
)

type FieldError struct {
	Field string
	Msg   string
}

func (e *FieldError) Error() string { return ErrInvalid.Error() + ": " + e.Msg }

func (e *FieldError) Unwrap() error { return ErrInvalid }

func fieldErr(field, format string, args ...any) error {
	return &FieldError{Field: field, Msg: fmt.Sprintf(format, args...)}
}

type Config struct {
	DefaultCurrency string          `json:"defaultCurrency"`
	CycleStartDay   int             `json:"cycleStartDay"`
	CycleLabel      string          `json:"cycleLabel"`
	Categories      []string        `json:"categories"`
	RecurringRules  []RecurringRule `json:"recurringRules"`
}

type Attachment struct {
	ID       string `json:"id"`
	Filename string `json:"filename"`
	MimeType string `json:"mimeType"`
	Size     int64  `json:"size"`
	Ext      string `json:"ext"`
}

type Transaction struct {
	ID          string       `json:"id"`
	UserID      string       `json:"userId,omitempty"`
	Type        string       `json:"type"`
	Amount      float64      `json:"amount"`
	Currency    string       `json:"currency"`
	Name        string       `json:"name"`
	Category    string       `json:"category"`
	Tags        []string     `json:"tags"`
	Notes       string       `json:"notes"`
	Date        time.Time    `json:"date"`
	Attachments []Attachment `json:"attachments"`
	RecurringID string       `json:"recurringId,omitempty"`
}

type RecurringRule struct {
	ID                string   `json:"id"`
	UserID            string   `json:"userId,omitempty"`
	Name              string   `json:"name"`
	Type              string   `json:"type"`
	Amount            float64  `json:"amount"`
	Currency          string   `json:"currency"`
	Category          string   `json:"category"`
	Tags              []string `json:"tags"`
	Notes             string   `json:"notes"`
	StartDate         string   `json:"startDate"`
	Interval          string   `json:"interval"`
	IntervalDays      int      `json:"intervalDays,omitzero"`
	Active            bool     `json:"active"`
	EndDate           string   `json:"endDate,omitempty"`
	LastGeneratedDate string   `json:"lastGeneratedDate,omitempty"`
	TimezoneOffsetMin int      `json:"timezoneOffsetMin,omitzero"`
}

type RecurringRuleView struct {
	RecurringRule
	NextDate string `json:"nextDate,omitempty"`
}

type Currency struct {
	Code   string `json:"code"`
	Name   string `json:"name"`
	Symbol string `json:"symbol"`
}

type TransactionQuery struct {
	StartDate string
	EndDate   string
	Currency  string
	Type      string
	Category  string
	Tag       string
	UserID    string
	Search    string
	SortBy    string
	SortDir   string
	Loc       *time.Location
}

type TransactionListResult struct {
	Transactions        []Transaction `json:"transactions"`
	TotalIncome         float64       `json:"totalIncome"`
	TotalExpense        float64       `json:"totalExpense"`
	NetBalance          float64       `json:"netBalance"`
	Currency            string        `json:"currency"`
	AvailableCurrencies []string      `json:"availableCurrencies"`
	AvailableTags       []string      `json:"availableTags"`
}

type CycleInfo struct {
	Year      int    `json:"year"`
	Month     int    `json:"month"`
	StartDate string `json:"startDate"`
	EndDate   string `json:"endDate"`
	Label     string `json:"label"`
}

type AnalysisQuery struct {
	Period    string
	StartDate string
	EndDate   string
	Currency  string
	Category  string
	Today     string
	Loc       *time.Location
}

type AnalysisSummary struct {
	TotalIncome      float64 `json:"totalIncome"`
	TotalExpense     float64 `json:"totalExpense"`
	NetCashflow      float64 `json:"netCashflow"`
	SavingsRate      float64 `json:"savingsRate"`
	TransactionCount int     `json:"transactionCount"`
	AvgMonthlyIncome float64 `json:"avgMonthlyIncome"`
	AvgMonthlySpend  float64 `json:"avgMonthlySpend"`
}

type SeriesPoint struct {
	Month   string  `json:"month"`
	Label   string  `json:"label"`
	Income  float64 `json:"income"`
	Expense float64 `json:"expense"`
	Net     float64 `json:"net"`
}

type CategoryBreakdown struct {
	Category string  `json:"category"`
	Type     string  `json:"type"`
	Total    float64 `json:"total"`
	Count    int     `json:"count"`
	Percent  float64 `json:"percent"`
}

type RegularItem struct {
	Name      string  `json:"name"`
	Category  string  `json:"category"`
	Monthly   float64 `json:"monthly"`
	Cycles    int     `json:"cycles"`
	Window    int     `json:"window"`
	Recurring bool    `json:"recurring"`
}

type UnusualItem struct {
	Transaction Transaction `json:"transaction"`
	Typical     float64     `json:"typical"`
	Ratio       float64     `json:"ratio"`
}

type AnalysisInsights struct {
	Regular []RegularItem `json:"regular"`
	Unusual []UnusualItem `json:"unusual"`
}

type Carry struct {
	Opening  float64  `json:"opening"`
	Closing  float64  `json:"closing"`
	PrevNet  *float64 `json:"prevNet"`
	AsOf     string   `json:"asOf,omitempty"`
	Earliest string   `json:"earliest,omitempty"`
}

type AnalysisResult struct {
	Period              string              `json:"period"`
	StartDate           string              `json:"startDate"`
	EndDate             string              `json:"endDate"`
	Currency            string              `json:"currency"`
	Category            string              `json:"category,omitempty"`
	AvailableCurrencies []string            `json:"availableCurrencies"`
	Summary             AnalysisSummary     `json:"summary"`
	Carry               Carry               `json:"carry"`
	Series              []SeriesPoint       `json:"series"`
	Categories          []CategoryBreakdown `json:"categories"`
	Insights            AnalysisInsights    `json:"insights"`
}

type BulkPatch struct {
	Type       string   `json:"type,omitempty"`
	Category   string   `json:"category,omitempty"`
	AddTags    []string `json:"addTags,omitempty"`
	RemoveTags []string `json:"removeTags,omitempty"`
}

type ConfigPatch struct {
	DefaultCurrency  string   `json:"defaultCurrency,omitempty"`
	CycleStartDay    int      `json:"cycleStartDay,omitzero"`
	CycleLabel       string   `json:"cycleLabel,omitempty"`
	AddCategories    []string `json:"addCategories,omitempty"`
	RemoveCategories []string `json:"removeCategories,omitempty"`
}

type ImportRequest struct {
	Transactions      []Transaction `json:"transactions"`
	SkipDuplicates    bool          `json:"skipDuplicates"`
	ReplaceCategories bool          `json:"replaceCategories"`
	TimezoneOffsetMin int           `json:"timezoneOffsetMin"`
}

type ImportResult struct {
	Imported int      `json:"imported"`
	Skipped  int      `json:"skipped"`
	Errors   []string `json:"errors,omitempty"`
}

func DefaultConfig() Config {
	return Config{
		DefaultCurrency: "USD",
		CycleStartDay:   1,
		CycleLabel:      CycleLabelStart,
		Categories:      []string{DefaultCategory},
		RecurringRules:  []RecurringRule{},
	}
}
