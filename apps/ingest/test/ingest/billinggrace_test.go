package ingest_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/test"
)

func TestBillingGraceAcrossSignals(t *testing.T) {
	withIngestFlowEnv(t, func(ctx context.Context, addr string, postgresDB *pgclient.Client, clickhouseDB *chclient.Client, clickhouseRaw chdriver.Conn) {
		now := time.Now().UTC()
		for i, scenario := range []struct {
			name     string
			status   string
			graceEnd *time.Time
			trialEnd *time.Time
			allowed  bool
		}{
			{name: "paid renewal during grace", status: "past_due", graceEnd: timePtr(now.Add(time.Hour)), trialEnd: timePtr(now.Add(-24 * time.Hour)), allowed: true},
			{name: "grace expired", status: "past_due", graceEnd: timePtr(now.Add(-time.Second)), allowed: false},
			{name: "no paid history", status: "past_due", allowed: false},
			{name: "unpaid overrides grace", status: "unpaid", graceEnd: timePtr(now.Add(time.Hour)), allowed: false},
			{name: "canceled overrides grace", status: "canceled", graceEnd: timePtr(now.Add(time.Hour)), allowed: false},
			{name: "trial expired despite future usage period", status: "trialing", trialEnd: timePtr(now.Add(-time.Second)), allowed: false},
			{name: "trial still running", status: "trialing", trialEnd: timePtr(now.Add(time.Hour)), allowed: true},
			{name: "paid recovery", status: "active", graceEnd: timePtr(now.Add(-time.Second)), trialEnd: timePtr(now.Add(-24 * time.Hour)), allowed: true},
		} {
			t.Run(scenario.name, func(t *testing.T) {
				suffix := fmt.Sprintf("grace_%d", i)
				seeded, err := test.SeedApp(ctx, postgresDB, test.SeedAppInput{Suffix: suffix, Plan: "pro", Status: "past_due", LimitBytes: 1024 * 1024, PeriodEnd: now.Add(30 * 24 * time.Hour)})
				if err != nil {
					t.Fatal(err)
				}
				_, err = postgresDB.Pool().Exec(ctx, `INSERT INTO subscription (id, plan, reference_id, status, trial_end, payment_grace_end) VALUES ($1,'pro',$2,$3,$4,$5)`, "sub_"+suffix, seeded.OrganizationID, scenario.status, scenario.trialEnd, scenario.graceEnd)
				if err != nil {
					t.Fatal(err)
				}
				heartbeat, err := test.SeedHeartbeat(ctx, postgresDB, test.SeedHeartbeatInput{Suffix: suffix, AppID: seeded.AppID, Status: "never_received"})
				if err != nil {
					t.Fatal(err)
				}
				expected := 402
				if scenario.allowed {
					expected = 200
				}
				cases := []test.Test{}
				for _, signal := range []struct {
					path string
					body []byte
				}{
					{"logs", mustMarshal(t, buildLogsRequest())},
					{"traces", mustMarshal(t, buildTracesRequest())},
					{"metrics", mustMarshal(t, buildMetricsRequest())},
				} {
					cases = append(cases, test.Test{Name: signal.path, Input: test.HttpRequest{Method: "POST", URL: "/v1/" + signal.path, Body: signal.body, Headers: map[string]string{"Authorization": "Bearer " + seeded.IngestionKey, "Content-Type": "application/x-protobuf"}}, Validators: []test.Validator{test.HttpStatusCodeValidator(expected)}})
				}
				heartbeatExpected := expected
				if heartbeatExpected == 200 {
					heartbeatExpected = 202
				}
				cases = append(cases, test.Test{Name: "heartbeat", Input: test.HttpRequest{Method: "GET", URL: "/v1/heartbeats/" + heartbeat.Token}, Validators: []test.Validator{test.HttpStatusCodeValidator(heartbeatExpected)}})
				test.Run(t, test.RunConfig{Addr: addr, PostgresDB: postgresDB, ClickhouseDB: clickhouseDB, ClickhouseRaw: clickhouseRaw, Tests: cases})
				if !scenario.allowed {
					var used int64
					err = postgresDB.Pool().QueryRow(ctx, `SELECT logs_ingested_bytes+traces_ingested_bytes+metrics_ingested_bytes FROM organization_usage WHERE organization_id=$1`, seeded.OrganizationID).Scan(&used)
					if err != nil {
						t.Fatal(err)
					}
					if used != 0 {
						t.Fatalf("rejected signals consumed %d bytes", used)
					}
				}
			})
		}
	})
}

func timePtr(value time.Time) *time.Time { return &value }
