package ingest_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	appotel "github.com/orvo-sh/orvo/apps/ingest/internal/otel"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/test"
	"github.com/testcontainers/testcontainers-go"
)

// An insert can time out on the writer and still complete in ClickHouse later.
// The retry may batch that receipt with different receipts, so each receipt
// chunk must keep the same insert dedup token regardless of its batch mates;
// otherwise the late insert lands next to the retry and duplicates rows.
func TestLateInsertAfterRegroupedRetryDoesNotDuplicateRows(t *testing.T) {
	t.Setenv("TESTCONTAINERS_RYUK_DISABLED", "true")
	test.WithClickhouseHTTPDSN(t, func(dsn string, raw chdriver.Conn) {
		test.WithPostgresDB(t, func(pg *pgclient.Client) {
			ctx := context.Background()
			proxy := newHoldingProxy(t, dsn)
			ch, err := chclient.New(ctx, proxy.dsn)
			if err != nil {
				t.Fatal(err)
			}
			defer ch.Close()
			app, err := test.SeedApp(ctx, pg, test.SeedAppInput{Suffix: "regroup", Plan: "pro", Status: "active", LimitBytes: 1 << 30})
			if err != nil {
				t.Fatal(err)
			}
			var periodStart time.Time
			if err := pg.Pool().QueryRow(ctx, `SELECT current_period_start FROM organization_usage WHERE organization_id=$1`, app.OrganizationID).Scan(&periodStart); err != nil {
				t.Fatal(err)
			}
			envelope := func(id string) telemetry.Envelope {
				now := time.Now().UTC()
				records := make([]models.LogRecord, 5)
				for i := range records {
					records[i] = models.LogRecord{Timestamp: now, ObservedTimestamp: now, SeverityText: "INFO", Body: id, ServiceName: "checkout"}
				}
				return telemetry.Envelope{Version: telemetry.Version, ID: id, AppID: app.AppID, OrganizationID: app.OrganizationID, Signal: "logs", AcceptedBytes: 100, PeriodStart: periodStart, ReceivedAt: now,
					Logs: &models.LogsMessage{MessageMeta: models.MessageMeta{ID: id, AppID: app.AppID, IngestionKeyID: app.IngestionKeyID, RetentionDays: 30, ReceivedAt: now}, Records: records}}
			}
			e1, e2, e3 := envelope("regroup-1"), envelope("regroup-2"), envelope("regroup-3")
			writer := ingestservice.NewWriter(pg, ch, test.NewLogger(t)).(telemetry.BatchDeliverer)

			// The first attempt's insert reaches ClickHouse's endpoint but the
			// writer gives up before it is applied, so PostgreSQL rolls back.
			proxy.hold.Store(true)
			attempt, cancel := context.WithTimeout(ctx, 2*time.Second)
			if _, err := writer.DeliverBatch(attempt, []telemetry.Envelope{e1, e2}); err == nil {
				t.Fatal("expected the held insert to fail the first attempt")
			}
			cancel()
			late := <-proxy.held

			// The retry groups the first receipt with a different one.
			proxy.hold.Store(false)
			perErr, err := writer.DeliverBatch(ctx, []telemetry.Envelope{e1, e3})
			if err != nil || slices.ContainsFunc(perErr, func(err error) bool { return err != nil }) {
				t.Fatalf("retry failed: %v %v", perErr, err)
			}
			if status := proxy.forward(late); status != http.StatusOK {
				t.Fatalf("late insert: status %d", status)
			}
			if err := writer.(ingestservice.DeliveryService).Deliver(ctx, e2); err != nil {
				t.Fatal(err)
			}

			for _, e := range []telemetry.Envelope{e1, e2, e3} {
				var rows, ids uint64
				if err := raw.QueryRow(ctx, "SELECT count(), uniqExact(id) FROM logs_raw WHERE app_id=? AND body=?", app.AppID, e.ID).Scan(&rows, &ids); err != nil {
					t.Fatal(err)
				}
				if rows != 5 || ids != 5 {
					t.Fatalf("%s: stored %d rows with %d distinct ids, want 5", e.ID, rows, ids)
				}
			}
			var used int64
			if err := pg.Pool().QueryRow(ctx, `SELECT logs_ingested_bytes FROM organization_usage WHERE organization_id=$1`, app.OrganizationID).Scan(&used); err != nil || used != 300 {
				t.Fatalf("usage must count each receipt once: bytes=%d err=%v", used, err)
			}
		})
	})
}

type heldRequest struct {
	method, uri string
	header      http.Header
	body        []byte
}

// holdingProxy sits between the writer and ClickHouse. While hold is set it
// accepts INSERT requests without answering, so the writer times out, and
// keeps them so the test can apply them to ClickHouse later.
type holdingProxy struct {
	dsn    string
	target string
	hold   atomic.Bool
	held   chan heldRequest
}

func newHoldingProxy(t *testing.T, dsn string) *holdingProxy {
	t.Helper()
	parsed, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	p := &holdingProxy{target: "http://" + parsed.Host, held: make(chan heldRequest, 16)}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		request := heldRequest{method: r.Method, uri: r.URL.RequestURI(), header: r.Header.Clone(), body: body}
		if p.hold.Load() && strings.Contains(strings.ToUpper(r.URL.Query().Get("query")), "INSERT") {
			p.held <- request
			<-r.Context().Done()
			return
		}
		response, err := p.send(request)
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		defer response.Body.Close()
		for key, values := range response.Header {
			w.Header()[key] = values
		}
		w.WriteHeader(response.StatusCode)
		_, _ = io.Copy(w, response.Body)
	}))
	t.Cleanup(server.Close)
	parsed.Host = strings.TrimPrefix(server.URL, "http://")
	p.dsn = parsed.String()
	return p
}

func (p *holdingProxy) send(r heldRequest) (*http.Response, error) {
	request, err := http.NewRequest(r.method, p.target+r.uri, bytes.NewReader(r.body))
	if err != nil {
		return nil, err
	}
	request.Header = r.header
	return http.DefaultClient.Do(request)
}

func (p *holdingProxy) forward(r heldRequest) int {
	response, err := p.send(r)
	if err != nil {
		return 0
	}
	defer response.Body.Close()
	_, _ = io.Copy(io.Discard, response.Body)
	return response.StatusCode
}

// recordingDeliverer stands in for the writer at the worker boundary. It
// records each delivery and can fail or slow down selected receipts.
type recordingDeliverer struct {
	mu      sync.Mutex
	calls   map[string]int
	batches [][]string
	poison  string
	slow    func(ctx context.Context, ids []string)
}

func newRecordingDeliverer() *recordingDeliverer {
	return &recordingDeliverer{calls: map[string]int{}, slow: func(context.Context, []string) {}}
}

func (d *recordingDeliverer) record(envelopes []telemetry.Envelope, batch bool) ([]string, error) {
	ids := make([]string, len(envelopes))
	d.mu.Lock()
	defer d.mu.Unlock()
	for i, e := range envelopes {
		ids[i] = e.ID
		d.calls[e.ID]++
	}
	if batch {
		d.batches = append(d.batches, ids)
	}
	if d.poison != "" && slices.Contains(ids, d.poison) {
		return ids, errors.New("simulated ClickHouse rejection")
	}
	return ids, nil
}

func (d *recordingDeliverer) Deliver(ctx context.Context, e telemetry.Envelope) error {
	ids, err := d.record([]telemetry.Envelope{e}, false)
	d.slow(ctx, ids)
	return err
}

func (d *recordingDeliverer) DeliverBatch(ctx context.Context, envelopes []telemetry.Envelope) ([]error, error) {
	ids, err := d.record(envelopes, true)
	d.slow(ctx, ids)
	if err != nil {
		return nil, err
	}
	return make([]error, len(envelopes)), nil
}

func (d *recordingDeliverer) count(id string) int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.calls[id]
}

func publishLogs(t *testing.T, ctx context.Context, q *telemetry.Queue, ids ...string) {
	t.Helper()
	for _, id := range ids {
		now := time.Now().UTC()
		e := telemetry.Envelope{Version: telemetry.Version, ID: id, AppID: "worker-app", OrganizationID: "worker-org", Signal: "logs", PeriodStart: now, ReceivedAt: now, Logs: &models.LogsMessage{MessageMeta: models.MessageMeta{AppID: "worker-app"}}}
		if err := q.Publish(ctx, e); err != nil {
			t.Fatal(err)
		}
	}
}

func streamMessages(t *testing.T, q *telemetry.Queue) uint64 {
	t.Helper()
	info, err := q.JS.StreamInfo(telemetry.Stream)
	if err != nil {
		t.Fatal(err)
	}
	return info.State.Msgs
}

// A receipt that keeps failing must not keep failing the receipts it was first
// batched with: after one failed batch, each retry is delivered alone, even
// while newer messages are queued behind it.
func TestFailingEnvelopeDoesNotHoldBackBatchMates(t *testing.T) {
	test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
		ctx, stop := context.WithCancel(context.Background())
		defer stop()
		ids := []string{"poison"}
		for i := range 200 {
			ids = append(ids, fmt.Sprintf("mate-%03d", i))
		}
		publishLogs(t, ctx, q, ids...)
		d := newRecordingDeliverer()
		d.poison = "poison"
		// Keep a backlog of first attempts queued when the retries come back.
		d.slow = func(context.Context, []string) { time.Sleep(150 * time.Millisecond) }
		done := make(chan error, 1)
		go func() {
			done <- q.RunWriterWithOptions(ctx, slog.Default(), d, telemetry.WriterOptions{Concurrency: 1, BatchSize: 16})
		}()
		await(t, func() bool { return streamMessages(t, q) == 1 })
		stop()
		if err := <-done; err != nil {
			t.Fatal(err)
		}
		d.mu.Lock()
		defer d.mu.Unlock()
		withPoison := 0
		for _, batch := range d.batches {
			if slices.Contains(batch, "poison") {
				withPoison++
			}
		}
		if withPoison != 1 {
			t.Fatalf("the failing receipt shared %d batches, want only its first attempt", withPoison)
		}
		for _, id := range ids[1:] {
			if d.calls[id] > 2 {
				t.Fatalf("%s delivered %d times, want at most the failed batch plus one retry", id, d.calls[id])
			}
		}
	})
}

// Every fetched message must stay leased until it is settled, including one
// that waits in its slot behind a slow delivery, and shutdown must not start a
// delivery for a message that is still waiting.
func TestWriterLeasesEveryFetchedMessage(t *testing.T) {
	shortAckWait := func(t *testing.T, q *telemetry.Queue) {
		t.Helper()
		info, err := q.JS.ConsumerInfo(telemetry.Stream, telemetry.Consumer)
		if err != nil {
			t.Fatal(err)
		}
		config := info.Config
		config.AckWait = time.Second
		if _, err := q.JS.UpdateConsumer(telemetry.Stream, &config); err != nil {
			t.Fatal(err)
		}
	}
	// Self-telemetry is never batched, so it waits behind the batch in the
	// same slot.
	publishBatchAndWaiter := func(t *testing.T, ctx context.Context, q *telemetry.Queue) {
		t.Helper()
		publishLogs(t, ctx, q, "slow")
		publishLogs(t, appotel.WithSelfTelemetry(ctx), q, "waiting")
	}

	t.Run("waiting message is not redelivered", func(t *testing.T) {
		test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
			shortAckWait(t, q)
			ctx, stop := context.WithCancel(context.Background())
			defer stop()
			publishBatchAndWaiter(t, ctx, q)
			d := newRecordingDeliverer()
			d.slow = func(ctx context.Context, ids []string) {
				if slices.Contains(ids, "slow") {
					time.Sleep(3 * time.Second)
				}
			}
			done := make(chan error, 1)
			go func() {
				done <- q.RunWriterWithOptions(ctx, slog.Default(), d, telemetry.WriterOptions{Concurrency: 2, BatchSize: 16})
			}()
			await(t, func() bool { return streamMessages(t, q) == 0 })
			stop()
			if err := <-done; err != nil {
				t.Fatal(err)
			}
			for _, id := range []string{"slow", "waiting"} {
				if n := d.count(id); n != 1 {
					t.Fatalf("%s delivered %d times: it was redelivered while its slot held it", id, n)
				}
			}
		})
	})

	t.Run("shutdown starts no new delivery", func(t *testing.T) {
		test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
			ctx, stop := context.WithCancel(context.Background())
			defer stop()
			publishBatchAndWaiter(t, ctx, q)
			started, release := make(chan struct{}), make(chan struct{})
			d := newRecordingDeliverer()
			d.slow = func(_ context.Context, ids []string) {
				if slices.Contains(ids, "slow") {
					close(started)
					<-release
				}
			}
			done := make(chan error, 1)
			go func() {
				done <- q.RunWriterWithOptions(ctx, slog.Default(), d, telemetry.WriterOptions{Concurrency: 1, BatchSize: 16})
			}()
			select {
			case <-started:
			case <-time.After(5 * time.Second):
				t.Fatal("writer did not start delivery")
			}
			stop()
			close(release)
			select {
			case err := <-done:
				if err != nil {
					t.Fatal(err)
				}
			case <-time.After(5 * time.Second):
				t.Fatal("writer did not drain")
			}
			if n := d.count("waiting"); n != 0 {
				t.Fatalf("shutdown started %d new deliveries", n)
			}
			if n := streamMessages(t, q); n != 1 {
				t.Fatalf("want only the unstarted message left in the stream, got %d", n)
			}
		})
	})
}

// A writer can be deployed before its broker is reprovisioned. With the
// consumer still at max_batch=1 it must deliver everything one envelope at a
// time instead of failing its batch fetches.
func TestWriterDrainsBrokerProvisionedForSingleFetches(t *testing.T) {
	test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
		info, err := q.JS.ConsumerInfo(telemetry.Stream, telemetry.Consumer)
		if err != nil {
			t.Fatal(err)
		}
		config := info.Config
		config.MaxRequestBatch = 1
		if _, err := q.JS.UpdateConsumer(telemetry.Stream, &config); err != nil {
			t.Fatal(err)
		}
		ctx, stop := context.WithCancel(context.Background())
		defer stop()
		var ids []string
		for i := range 20 {
			ids = append(ids, fmt.Sprintf("single-%02d", i))
		}
		publishLogs(t, ctx, q, ids...)
		d := newRecordingDeliverer()
		done := make(chan error, 1)
		go func() { done <- q.RunWriter(ctx, slog.Default(), d) }()
		await(t, func() bool { return streamMessages(t, q) == 0 })
		stop()
		if err := <-done; err != nil {
			t.Fatal(err)
		}
		d.mu.Lock()
		defer d.mu.Unlock()
		for _, id := range ids {
			if d.calls[id] != 1 {
				t.Fatalf("%s delivered %d times", id, d.calls[id])
			}
		}
	})
}
