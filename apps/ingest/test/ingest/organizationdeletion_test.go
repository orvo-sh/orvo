package ingest_test

import (
	"context"
	"testing"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/test"
)

func TestDeletionDropsBufferedTelemetry(t *testing.T) {
	for _, scope := range []string{"app", "app-soft-deleted", "organization"} {
		t.Run(scope, func(t *testing.T) {
			t.Setenv("TESTCONTAINERS_RYUK_DISABLED", "true")
			test.WithClickhouseDB(t, func(clickhouseDB *chclient.Client, raw chdriver.Conn) {
				test.WithPostgresDB(t, func(postgresDB *pgclient.Client) {
					ctx := context.Background()
					logger := test.NewLogger(t)
					// Hold accepted envelopes until the application has been deleted.
					var envelopes []telemetry.Envelope
					svc := ingestservice.New(postgresDB, logger, billingservice.New(postgresDB, logger), ingestservice.Config{
						Publisher: capturePublisher{&envelopes},
					})
					defer svc.Close()
					apps := make([]*test.SeededApp, 0, 2)
					for _, suffix := range []string{"deleted-buffer", "retained-buffer"} {
						app, err := test.SeedApp(ctx, postgresDB, test.SeedAppInput{Suffix: suffix, Plan: "pro", Status: "active", LimitBytes: 1 << 20})
						if err != nil {
							t.Fatal(err)
						}
						apps = append(apps, app)
						key := models.ResolvedIngestionKey{OrganizationID: app.OrganizationID, AppID: app.AppID, IngestionKeyID: app.IngestionKeyID}
						if err := svc.IngestLogs(ctx, ingestservice.IngestLogsInput{ResolvedIngestionKey: key, AcceptedBytes: 1, ResourceLogs: buildLogsRequest().ResourceLogs}); err != nil {
							t.Fatal(err)
						}
						if err := svc.IngestTraces(ctx, ingestservice.IngestTracesInput{ResolvedIngestionKey: key, AcceptedBytes: 1, ResourceSpans: buildTracesRequest().ResourceSpans}); err != nil {
							t.Fatal(err)
						}
						if err := svc.IngestMetrics(ctx, ingestservice.IngestMetricsInput{ResolvedIngestionKey: key, AcceptedBytes: 1, ResourceMetrics: buildMetricsRequest().ResourceMetrics}); err != nil {
							t.Fatal(err)
						}
						heartbeat, err := test.SeedHeartbeat(ctx, postgresDB, test.SeedHeartbeatInput{Suffix: suffix, AppID: app.AppID, Status: "healthy"})
						if err != nil {
							t.Fatal(err)
						}
						if _, err := svc.IngestHeartbeatCheckIn(ctx, heartbeat.Token); err != nil {
							t.Fatal(err)
						}
					}
					if scope == "app-soft-deleted" {
						if _, err := postgresDB.Pool().Exec(ctx, "UPDATE app SET deletion_requested_at = NOW() WHERE id = $1", apps[0].AppID); err != nil {
							t.Fatal(err)
						}
					} else {
						deletedID := apps[0].OrganizationID
						if scope == "app" {
							deletedID = apps[0].AppID
						}
						if _, err := postgresDB.Pool().Exec(ctx, "DELETE FROM "+scope+" WHERE id = $1", deletedID); err != nil {
							t.Fatal(err)
						}
					}
					writer := ingestservice.NewWriter(postgresDB, clickhouseDB, logger)
					for _, envelope := range envelopes {
						if err := writer.Deliver(ctx, envelope); err != nil {
							t.Fatal(err)
						}
					}
					if scope == "app-soft-deleted" {
						// Redelivering envelopes exercises receipt conflict checks while
						// ensuring soft-deleted app telemetry remains discarded.
						for _, envelope := range envelopes {
							if err := writer.Deliver(ctx, envelope); err != nil {
								t.Fatal(err)
							}
						}
					}
					for _, table := range []string{"logs_raw", "traces_raw", "metrics_raw", "heartbeat_checkins"} {
						var removed, kept uint64
						if err := raw.QueryRow(ctx, "SELECT countIf(app_id = ?), countIf(app_id = ?) FROM "+table, apps[0].AppID, apps[1].AppID).Scan(&removed, &kept); err != nil {
							t.Fatal(err)
						}
						if removed != 0 || kept != 1 {
							t.Fatalf("%s: deleted app rows=%d, retained app rows=%d", table, removed, kept)
						}
					}
				})
			})
		})
	}
}

type capturePublisher struct{ envelopes *[]telemetry.Envelope }

func (p capturePublisher) Publish(ctx context.Context, e telemetry.Envelope) error {
	*p.envelopes = append(*p.envelopes, e)
	return nil
}
