package ingest_test

import (
	"bytes"
	"context"
	"net/http"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/test"
)

func TestSelfHostedIngestWithoutSubscription(t *testing.T) {
	test.WithClickhouseDB(t, func(ch *chclient.Client, raw chdriver.Conn) {
		test.WithPostgresDB(t, func(pg *pgclient.Client) {
			ctx := context.Background()
			app, err := test.SeedApp(ctx, pg, test.SeedAppInput{Suffix: "selfhost", Plan: "starter", Status: "active", LimitBytes: 0})
			if err != nil {
				t.Fatal(err)
			}
			// Match an organization created by ordinary onboarding: no billing or usage row.
			if _, err := pg.Pool().Exec(ctx, "UPDATE organization SET billing_plan=NULL, billing_status=NULL WHERE id=$1", app.OrganizationID); err != nil {
				t.Fatal(err)
			}
			if _, err := pg.Pool().Exec(ctx, "DELETE FROM organization_usage WHERE organization_id=$1", app.OrganizationID); err != nil {
				t.Fatal(err)
			}
			heartbeat, err := test.SeedHeartbeat(ctx, pg, test.SeedHeartbeatInput{Suffix: "selfhost", AppID: app.AppID, Status: "never_received"})
			if err != nil {
				t.Fatal(err)
			}
			test.WithSelfHostedIngestServer(t, pg, ch, func(addr string) {
				signals := []struct {
					path, table string
					body        []byte
				}{
					{"logs", "logs_raw", mustMarshal(t, buildLogsRequest())},
					{"traces", "traces_raw", mustMarshal(t, buildTracesRequest())},
					{"metrics", "metrics_raw", mustMarshal(t, buildMetricsRequest())},
				}
				for _, signal := range signals {
					req, _ := http.NewRequest("POST", "http://"+addr+"/v1/"+signal.path, bytes.NewReader(signal.body))
					req.Header.Set("Content-Type", "application/x-protobuf")
					req.Header.Set("Authorization", "Bearer "+app.IngestionKey)
					response, err := http.DefaultClient.Do(req)
					if err != nil {
						t.Fatal(err)
					}
					response.Body.Close()
					if response.StatusCode != 200 {
						t.Fatalf("%s status: %d", signal.path, response.StatusCode)
					}
					deadline := time.Now().Add(5 * time.Second)
					for {
						var count uint64
						err := raw.QueryRow(ctx, "SELECT count() FROM "+signal.table+" WHERE app_id = ? AND expires_at > now() + INTERVAL 29 DAY", app.AppID).Scan(&count)
						if err != nil {
							t.Fatal(err)
						}
						if count > 0 {
							break
						}
						if time.Now().After(deadline) {
							t.Fatalf("%s not persisted with retention", signal.path)
						}
						time.Sleep(10 * time.Millisecond)
					}
				}
				response, err := http.Get("http://" + addr + "/v1/heartbeats/" + heartbeat.Token)
				if err != nil {
					t.Fatal(err)
				}
				response.Body.Close()
				if response.StatusCode != 202 {
					t.Fatalf("heartbeat status: %d", response.StatusCode)
				}
				// Keys remain required even though there is no subscription requirement.
				req, _ := http.NewRequest("POST", "http://"+addr+"/v1/logs", bytes.NewReader(signals[0].body))
				req.Header.Set("Content-Type", "application/x-protobuf")
				response, err = http.DefaultClient.Do(req)
				if err != nil {
					t.Fatal(err)
				}
				response.Body.Close()
				if response.StatusCode != 401 {
					t.Fatalf("unauthenticated status: %d", response.StatusCode)
				}
			})
		})
	})
}
