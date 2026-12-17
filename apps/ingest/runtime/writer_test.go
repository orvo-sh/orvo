package runtime_test

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/runtime"
	"github.com/orvo-sh/orvo/apps/ingest/test"
	"github.com/testcontainers/testcontainers-go"
)

// Each delivery holds a PostgreSQL connection through its ClickHouse IO, and
// /ready (the container healthcheck) needs one too. A writer whose every slot
// is busy must still report ready, or it is restarted mid-delivery.
func TestWriterStaysReadyWhileEveryDeliverySlotIsBusy(t *testing.T) {
	t.Run("rejects concurrency that would use the whole pool", func(t *testing.T) {
		t.Setenv("POSTGRES_URL", "postgres://unused")
		t.Setenv("CLICKHOUSE_URL", "http://unused")
		t.Setenv("NATS_URL", "nats://unused")
		t.Setenv("POSTGRES_MAX_CONNS", "4")
		t.Setenv("WRITER_CONCURRENCY", "4")
		defer func() {
			if recover() == nil {
				t.Fatal("WRITER_CONCURRENCY equal to POSTGRES_MAX_CONNS was accepted")
			}
		}()
		runtime.WriterConfigFromEnv()
	})

	t.Run("ready with every slot waiting", func(t *testing.T) {
		t.Setenv("TESTCONTAINERS_RYUK_DISABLED", "true")
		test.WithClickhouseHTTPDSN(t, func(dsn string, _ chdriver.Conn) {
			test.WithPostgresDB(t, func(pg *postgres.Client) {
				test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, cfg telemetry.QueueConfig) {
					ctx := context.Background()
					app, err := test.SeedApp(ctx, pg, test.SeedAppInput{Suffix: "ready", Plan: "pro", Status: "active", LimitBytes: 1 << 30})
					if err != nil {
						t.Fatal(err)
					}
					var periodStart time.Time
					if err := pg.Pool().QueryRow(ctx, `SELECT current_period_start FROM organization_usage WHERE organization_id=$1`, app.OrganizationID).Scan(&periodStart); err != nil {
						t.Fatal(err)
					}
					// Enough backlog for every slot to take a full batch.
					for i := range 4 * telemetry.DefaultWriterBatchSize {
						now := time.Now().UTC()
						id := fmt.Sprintf("ready-%d", i)
						e := telemetry.Envelope{Version: telemetry.Version, ID: id, AppID: app.AppID, OrganizationID: app.OrganizationID, Signal: "logs", AcceptedBytes: 10, PeriodStart: periodStart, ReceivedAt: now,
							Logs: &models.LogsMessage{MessageMeta: models.MessageMeta{ID: id, AppID: app.AppID, IngestionKeyID: app.IngestionKeyID, RetentionDays: 30, ReceivedAt: now}, Records: []models.LogRecord{{Timestamp: now, Body: id}}}}
						if err := q.Publish(ctx, e); err != nil {
							t.Fatal(err)
						}
					}
					// An app lock held elsewhere (as app deletion does) parks each
					// delivery on its PostgreSQL connection.
					lock, err := pg.Pool().Begin(ctx)
					if err != nil {
						t.Fatal(err)
					}
					defer lock.Rollback(ctx)
					if _, err := lock.Exec(ctx, `SELECT 1 FROM app WHERE id=$1 FOR UPDATE`, app.AppID); err != nil {
						t.Fatal(err)
					}

					listener, err := net.Listen("tcp", "127.0.0.1:0")
					if err != nil {
						t.Fatal(err)
					}
					addr := listener.Addr().String()
					listener.Close()
					t.Setenv("POSTGRES_URL", pg.Pool().Config().ConnString())
					t.Setenv("CLICKHOUSE_URL", dsn)
					t.Setenv("NATS_URL", cfg.URL)
					t.Setenv("POSTGRES_MAX_CONNS", "4")
					t.Setenv("WRITER_HTTP_ADDR", addr)
					writerCtx, stop := context.WithCancel(ctx)
					defer stop()
					done := make(chan error, 1)
					go func() { done <- runtime.RunWriter(writerCtx, runtime.WriterConfigFromEnv()) }()

					// Wait until every slot is blocked on the app lock.
					waiting := func() int {
						var n int
						if err := pg.Pool().QueryRow(ctx, `SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FOR KEY SHARE%'`).Scan(&n); err != nil {
							t.Fatal(err)
						}
						return n
					}
					deadline := time.Now().Add(15 * time.Second)
					for waiting() < telemetry.DefaultWriterConcurrency {
						if time.Now().After(deadline) {
							t.Fatalf("only %d deliveries waiting", waiting())
						}
						time.Sleep(50 * time.Millisecond)
					}
					// Give a further slot, if one exists, time to take a connection.
					time.Sleep(500 * time.Millisecond)
					response, err := http.Get("http://" + addr + "/ready")
					if err != nil {
						t.Fatal(err)
					}
					response.Body.Close()
					if response.StatusCode != http.StatusOK {
						t.Fatalf("/ready with every slot busy: %d", response.StatusCode)
					}

					if err := lock.Rollback(ctx); err != nil {
						t.Fatal(err)
					}
					deadline = time.Now().Add(30 * time.Second)
					for {
						info, err := q.JS.StreamInfo(telemetry.Stream)
						if err == nil && info.State.Msgs == 0 {
							break
						}
						if time.Now().After(deadline) {
							t.Fatal("writer did not drain after the lock was released")
						}
						time.Sleep(50 * time.Millisecond)
					}
					stop()
					if err := <-done; err != nil {
						t.Fatal(err)
					}
				})
			})
		})
	})
}
