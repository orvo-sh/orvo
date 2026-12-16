package ingest_test

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/nats-io/nats.go"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/test"
	"github.com/testcontainers/testcontainers-go"
)

// This proves durable acceptance through the real HTTP/broker/database boundary:
// two producers, broker restart before any consumer, CH success with failed PG
// accounting, then competing consumers and a lost delivery acknowledgement.
func TestDurableDeliveryAcrossRestartsAndReplicas(t *testing.T) {
	t.Setenv("TESTCONTAINERS_RYUK_DISABLED", "true")
	for _, tc := range []struct {
		signal string
		body   []byte
	}{
		{"logs", mustMarshal(t, buildLogsRequest())},
		{"traces", mustMarshal(t, buildTracesRequest())},
		{"metrics", mustMarshal(t, buildMetricsRequest())},
	} {
		t.Run(tc.signal, func(t *testing.T) {
			test.WithClickhouseHTTPDB(t, func(ch *chclient.Client, raw chdriver.Conn) {
				test.WithPostgresDB(t, func(pg *pgclient.Client) {
					test.WithTelemetryQueue(t, func(q *telemetry.Queue, broker testcontainers.Container, cfg telemetry.QueueConfig) {
						ctx := context.Background()
						l := test.NewLogger(t)
						app, err := test.SeedApp(ctx, pg, test.SeedAppInput{Suffix: "durable", Plan: "pro", Status: "active", LimitBytes: 1 << 30})
						if err != nil {
							t.Fatal(err)
						}
						test.WithIngestAPI(t, pg, q, func(first string) {
							test.WithIngestAPI(t, pg, q, func(second string) {
								body := tc.body
								for _, addr := range []string{first, second} {
									req, _ := http.NewRequest(http.MethodPost, "http://"+addr+"/v1/"+tc.signal, bytes.NewReader(body))
									req.Header.Set("Authorization", "Bearer "+app.IngestionKey)
									req.Header.Set("Content-Type", "application/x-protobuf")
									req.Header.Set("Idempotency-Key", "same-caller-request")
									resp, err := http.DefaultClient.Do(req)
									if err != nil {
										t.Fatal(err)
									}
									resp.Body.Close()
									if resp.StatusCode != 200 {
										t.Fatalf("accept: %d", resp.StatusCode)
									}
								}
								info, err := q.JS.StreamInfo(telemetry.Stream)
								if err != nil || info.State.Msgs != 1 {
									t.Fatalf("durable dedup before delivery: info=%v err=%v", info, err)
								}
								zero := time.Duration(0)
								if err := broker.Stop(ctx, &zero); err != nil {
									t.Fatal(err)
								}
								if err := broker.Start(ctx); err != nil {
									t.Fatal(err)
								}
								await(t, func() bool { return q.Conn.IsConnected() })
								sub, err := q.JS.PullSubscribe(telemetry.Subject, telemetry.Consumer, nats.Bind(telemetry.Stream, telemetry.Consumer))
								if err != nil {
									t.Fatal(err)
								}
								messages, err := sub.Fetch(1, nats.MaxWait(3*time.Second))
								if err != nil {
									t.Fatal(err)
								}
								e, err := telemetry.Decode(messages[0].Data)
								if err != nil {
									t.Fatal(err)
								}
								writer := ingestservice.NewWriter(pg, ch, l)
								if _, err := pg.Pool().Exec(ctx, "ALTER TABLE organization_usage ADD CONSTRAINT simulate_accounting_failure CHECK ("+tc.signal+"_ingested_bytes=0)"); err != nil {
									t.Fatal(err)
								}
								if err := writer.Deliver(ctx, e); err == nil {
									t.Fatal("expected accounting failure after ClickHouse write")
								}
								var rows uint64
								if err := raw.QueryRow(ctx, "SELECT count() FROM "+tc.signal+"_raw WHERE app_id=?", app.AppID).Scan(&rows); err != nil || rows != 1 {
									t.Fatalf("CH write should precede usage: count=%d err=%v", rows, err)
								}
								if _, err := pg.Pool().Exec(ctx, `ALTER TABLE organization_usage DROP CONSTRAINT simulate_accounting_failure`); err != nil {
									t.Fatal(err)
								}
								if err := writer.Deliver(ctx, e); err != nil {
									t.Fatal(err)
								}
								// Deliberately lose the delivery ACK after both databases commit.
								if err := messages[0].Nak(); err != nil {
									t.Fatal(err)
								}
								sub.Unsubscribe()
								workerCtx, cancel := context.WithCancel(ctx)
								defer cancel()
								var wg sync.WaitGroup
								for range 2 {
									replica, err := telemetry.Connect(ctx, cfg)
									if err != nil {
										t.Fatal(err)
									}
									defer replica.Close()
									wg.Add(1)
									go func() {
										defer wg.Done()
										if err := replica.RunWriter(workerCtx, l, writer); err != nil {
											t.Error(err)
										}
									}()
								}
								await(t, func() bool { info, err := q.JS.StreamInfo(telemetry.Stream); return err == nil && info.State.Msgs == 0 })
								cancel()
								wg.Wait()
								var used int64
								if err := pg.Pool().QueryRow(ctx, "SELECT "+tc.signal+"_ingested_bytes FROM organization_usage WHERE organization_id=$1", app.OrganizationID).Scan(&used); err != nil || used != int64(len(body)) {
									t.Fatalf("usage must be counted once: bytes=%d err=%v", used, err)
								}
								if err := raw.QueryRow(ctx, "SELECT count() FROM "+tc.signal+"_raw WHERE app_id=?", app.AppID).Scan(&rows); err != nil || rows != 1 {
									t.Fatalf("delivery must not duplicate rows: count=%d err=%v", rows, err)
								}
							})
						})
					})
				})
			})
		})
	}
}

func await(t *testing.T, condition func() bool) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		if condition() {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("condition not met before deadline")
}

func TestQueueFullRejectsWithoutEvictingAcceptedTelemetry(t *testing.T) {
	t.Setenv("TESTCONTAINERS_RYUK_DISABLED", "true")
	test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
		ctx := context.Background()
		info, err := q.JS.StreamInfo(telemetry.Stream)
		if err != nil {
			t.Fatal(err)
		}
		config := info.Config
		config.MaxBytes = 1 << 20
		if _, err := q.JS.UpdateStream(&config); err != nil {
			t.Fatal(err)
		}
		accepted := 0
		for i := 0; i < 100; i++ {
			_, err := q.JS.Publish(telemetry.Subject, bytes.Repeat([]byte("x"), 100*1024), nats.MsgId(fmt.Sprint(i)))
			if err != nil {
				break
			}
			accepted++
		}
		if accepted == 0 || accepted == 100 {
			t.Fatalf("expected bounded capacity, accepted=%d", accepted)
		}
		info, err = q.JS.StreamInfo(telemetry.Stream)
		if err != nil {
			t.Fatal(err)
		}
		if info.State.Msgs != uint64(accepted) {
			t.Fatalf("queue evicted accepted work: got=%d accepted=%d", info.State.Msgs, accepted)
		}
		// A full queue must remain non-expiring even with no consumer running.
		if info.Config.MaxAge != 0 || info.Config.Discard != nats.DiscardNew {
			t.Fatal("unsafe retention")
		}
		_ = ctx
	})
}

type deliveryFunc func(context.Context, telemetry.Envelope) error

func (f deliveryFunc) Deliver(ctx context.Context, e telemetry.Envelope) error { return f(ctx, e) }

// SIGTERM's cancelled worker context must stop fetching without aborting the
// admitted delivery or acknowledging it before the delivery finishes.
func TestWriterShutdownFinishesAdmittedDelivery(t *testing.T) {
	test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
		ctx, stop := context.WithCancel(context.Background())
		defer stop()
		now := time.Now().UTC()
		e := telemetry.Envelope{Version: telemetry.Version, ID: "shutdown-receipt", AppID: "shutdown-app", OrganizationID: "shutdown-org", Signal: "logs", PeriodStart: now, ReceivedAt: now, Logs: &models.LogsMessage{MessageMeta: models.MessageMeta{AppID: "shutdown-app"}}}
		if err := q.Publish(ctx, e); err != nil {
			t.Fatal(err)
		}
		started, release, completed := make(chan struct{}), make(chan struct{}), make(chan error, 1)
		defer func() {
			select {
			case <-release:
			default:
				close(release)
			}
		}()
		go func() {
			completed <- q.RunWriter(ctx, slog.Default(), deliveryFunc(func(deliveryCtx context.Context, _ telemetry.Envelope) error {
				close(started)
				select {
				case <-release:
					return deliveryCtx.Err()
				case <-deliveryCtx.Done():
					return deliveryCtx.Err()
				}
			}))
		}()
		select {
		case <-started:
		case <-time.After(5 * time.Second):
			t.Fatal("writer did not start delivery")
		}
		stop()
		info, err := q.JS.StreamInfo(telemetry.Stream)
		if err != nil || info.State.Msgs != 1 {
			t.Fatalf("in-flight delivery lost before completion: info=%v err=%v", info, err)
		}
		close(release)
		select {
		case err := <-completed:
			if err != nil {
				t.Fatal(err)
			}
		case <-time.After(5 * time.Second):
			t.Fatal("writer did not drain")
		}
		info, err = q.JS.StreamInfo(telemetry.Stream)
		if err != nil || info.State.Msgs != 0 {
			t.Fatalf("completed delivery was not acknowledged: info=%v err=%v", info, err)
		}
	})
}

func TestUnresponsiveBrokerReturnsRetryableHTTPFailure(t *testing.T) {
	test.WithPostgresDB(t, func(pg *pgclient.Client) {
		test.WithTelemetryQueue(t, func(q *telemetry.Queue, broker testcontainers.Container, _ telemetry.QueueConfig) {
			ctx := context.Background()
			app, err := test.SeedApp(ctx, pg, test.SeedAppInput{Suffix: "broker-timeout", Plan: "pro", Status: "active", LimitBytes: 1 << 30})
			if err != nil {
				t.Fatal(err)
			}
			test.WithIngestAPI(t, pg, q, func(addr string) {
				docker, err := testcontainers.NewDockerClientWithOpts(ctx)
				if err != nil {
					t.Fatal(err)
				}
				defer docker.Close()
				if err := docker.ContainerPause(ctx, broker.GetContainerID()); err != nil {
					t.Fatal(err)
				}
				defer docker.ContainerUnpause(ctx, broker.GetContainerID())
				request, err := http.NewRequest(http.MethodPost, "http://"+addr+"/v1/logs", bytes.NewReader(mustMarshal(t, buildLogsRequest())))
				if err != nil {
					t.Fatal(err)
				}
				request.Header.Set("Content-Type", "application/x-protobuf")
				request.Header.Set("Authorization", "Bearer "+app.IngestionKey)
				client := http.Client{Timeout: 8 * time.Second}
				response, err := client.Do(request)
				if err != nil {
					t.Fatalf("API must return a bounded retryable response: %v", err)
				}
				defer response.Body.Close()
				if response.StatusCode != http.StatusServiceUnavailable || response.Header.Get("Retry-After") == "" {
					t.Fatalf("expected retryable 503, got %d", response.StatusCode)
				}
			})
		})
	})
}
