package ingestservice

import (
	"testing"
	"time"
)

func validUptimeInput(now time.Time) UptimeResultsInput {
	code := 200
	return UptimeResultsInput{
		Region:        "weur",
		Colo:          "FRA",
		ProberVersion: "abc123",
		Results: []UptimeResultInput{
			{MonitorID: "upm_b", Revision: 2, ScheduledAt: now.Add(-time.Second).Format(time.RFC3339Nano), StartedAt: now.Format(time.RFC3339Nano), OK: true, StatusCode: &code, DurationMs: 120, Attempts: 1},
			{MonitorID: "upm_a", Revision: 1, ScheduledAt: now.Add(-time.Minute).Format(time.RFC3339Nano), StartedAt: now.Add(-time.Minute).Format(time.RFC3339Nano), OK: true, StatusCode: &code, DurationMs: 95, Attempts: 1},
		},
	}
}

func TestValidateUptimeResultsSortsByStartTime(t *testing.T) {
	now := time.Now().UTC()
	results, err := validateUptimeResults(validUptimeInput(now), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(results) != 2 || results[0].input.MonitorID != "upm_a" {
		t.Fatalf("expected results oldest first, got %+v", results)
	}
}

func TestValidateUptimeResultsRejectsMalformedBatches(t *testing.T) {
	now := time.Now().UTC()
	badCategory := "exploded"
	statusError := "status"
	badCode := 700

	cases := map[string]func(*UptimeResultsInput){
		"region":           func(input *UptimeResultsInput) { input.Region = "Western Europe" },
		"colo":             func(input *UptimeResultsInput) { input.Colo = "" },
		"error category":   func(input *UptimeResultsInput) { input.Results[0].OK = false; input.Results[0].Error = &badCategory },
		"ok without error": func(input *UptimeResultsInput) { input.Results[0].OK = false },
		"error while ok":   func(input *UptimeResultsInput) { input.Results[0].Error = &statusError },
		"status code":      func(input *UptimeResultsInput) { input.Results[0].StatusCode = &badCode },
		"future result": func(input *UptimeResultsInput) {
			input.Results[0].StartedAt = now.Add(time.Hour).Format(time.RFC3339Nano)
		},
		"result over a week": func(input *UptimeResultsInput) {
			input.Results[0].StartedAt = now.Add(-8 * 24 * time.Hour).Format(time.RFC3339Nano)
		},
		"attempts":            func(input *UptimeResultsInput) { input.Results[0].Attempts = 3 },
		"negative duration":   func(input *UptimeResultsInput) { input.Results[0].DurationMs = -1 },
		"unparseable started": func(input *UptimeResultsInput) { input.Results[0].StartedAt = "yesterday" },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			input := validUptimeInput(now)
			mutate(&input)
			if _, err := validateUptimeResults(input, now); err == nil {
				t.Fatalf("expected %s to be rejected", name)
			}
		})
	}
}

func TestValidateUptimeResultsCapsBatchSize(t *testing.T) {
	now := time.Now().UTC()
	input := validUptimeInput(now)
	for len(input.Results) <= maxUptimeResults {
		input.Results = append(input.Results, input.Results[0])
	}
	if _, err := validateUptimeResults(input, now); err == nil {
		t.Fatal("expected an oversized batch to be rejected")
	}
}
