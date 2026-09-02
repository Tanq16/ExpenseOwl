package api

import (
	"testing"
	"time"
)

func TestParseDate(t *testing.T) {
	tests := []struct {
		name    string
		input   string
		want    time.Time
		wantErr bool
	}{
		{
			name:  "RFC3339",
			input: "2023-08-14T10:30:00Z",
			want:  time.Date(2023, 8, 14, 10, 30, 0, 0, time.UTC),
		},
		{
			name:  "date only",
			input: "2023-08-14",
			want:  time.Date(2023, 8, 14, 0, 0, 0, 0, time.UTC),
		},
		{
			name:  "short human written date",
			input: "2012/8/14",
			want:  time.Date(2012, 8, 14, 0, 0, 0, 0, time.UTC),
		},
		{
			name:  "date with time and space separator",
			input: "2023-08-14 10:30:00",
			want:  time.Date(2023, 8, 14, 10, 30, 0, 0, time.UTC),
		},
		{
			name:    "ambiguous DD/MM format is rejected",
			input:   "14/08/2023",
			wantErr: true,
		},
		{
			name:    "garbage input",
			input:   "not-a-date",
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := parseDate(tt.input)
			if tt.wantErr {
				if err == nil {
					t.Fatalf("parseDate(%q) expected an error, got %v", tt.input, got)
				}
				return
			}
			if err != nil {
				t.Fatalf("parseDate(%q) unexpected error: %v", tt.input, err)
			}
			if !got.Equal(tt.want) {
				t.Errorf("parseDate(%q) = %v, want %v", tt.input, got, tt.want)
			}
		})
	}
}
