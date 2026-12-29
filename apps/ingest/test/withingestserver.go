package test

import (
	"context"
	"log/slog"
	"net"
	"net/http"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/authservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	ingesthttp "github.com/orvo-sh/orvo/apps/ingest/internal/http"
	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/background"
	"github.com/testcontainers/testcontainers-go"
)

func WithIngestServer(
	t *testing.T,
	postgresDB *pgclient.Client,
	clickhouseDB *chclient.Client,
	_ chdriver.Conn,
	fn func(addr string),
) {
	t.Helper()
	WithQueuedIngestServer(t, postgresDB, clickhouseDB, true, func(addr string, _ *telemetry.Queue) { fn(addr) })
}

// Tests may accept requests without starting a consumer, then restart the broker
// or add competing consumers before verifying persisted telemetry and accounting.
func WithQueuedIngestServer(t *testing.T, postgresDB *pgclient.Client, clickhouseDB *chclient.Client, startWriter bool, fn func(string, *telemetry.Queue)) {
	t.Helper()
	withQueuedIngestServer(t, postgresDB, clickhouseDB, startWriter, false, fn)
}

func WithSelfHostedIngestServer(t *testing.T, pg *pgclient.Client, ch *chclient.Client, fn func(string)) {
	t.Helper()
	withQueuedIngestServer(t, pg, ch, true, true, func(addr string, _ *telemetry.Queue) { fn(addr) })
}

func withQueuedIngestServer(t *testing.T, postgresDB *pgclient.Client, clickhouseDB *chclient.Client, startWriter, selfHosted bool, fn func(string, *telemetry.Queue)) {
	t.Helper()
	WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
		logger := NewLogger(t)
		bg := background.New(logger)
		auth := authservice.New(postgresDB, logger, bg, 0)
		var billing billingservice.Service = billingservice.New(postgresDB, logger, 0)
		if selfHosted {
			billing = billingservice.SelfHosted{RetentionDays: 30}
		}
		svc := ingestservice.New(postgresDB, logger, billing, ingestservice.Config{Publisher: q, SelfHosted: selfHosted})
		server, addr := newServer(t, auth, svc, logger)
		workerCtx, cancel := context.WithCancel(context.Background())
		done := make(chan error, 1)
		if startWriter {
			go func() {
				done <- q.RunWriter(workerCtx, logger, ingestservice.NewWriterWithConfig(postgresDB, clickhouseDB, logger, ingestservice.Config{SelfHosted: selfHosted}))
			}()
		}
		defer func() {
			shutdownServer(t, server)
			cancel()
			if startWriter {
				if err := <-done; err != nil {
					t.Error(err)
				}
			}
			bg.Wait()
		}()
		waitForServer(t, "http://"+addr+"/health")
		fn(addr, q)
	})
}

func WithIngestAPI(t *testing.T, pg *pgclient.Client, publisher telemetry.Publisher, fn func(string)) {
	t.Helper()
	l := NewLogger(t)
	bg := background.New(l)
	svc := ingestservice.New(pg, l, billingservice.New(pg, l, 0), ingestservice.Config{Publisher: publisher})
	server, addr := newServer(t, authservice.New(pg, l, bg, 0), svc, l)
	defer func() { shutdownServer(t, server); bg.Wait() }()
	fn(addr)
}

func newServer(
	t *testing.T,
	authService authservice.Service,
	ingestService ingestservice.Service,
	logger *slog.Logger,
) (*ingesthttp.Server, string) {
	t.Helper()

	port := freePort(t)
	server, err := ingesthttp.New(
		authService,
		ingestService,
		logger,
		ingesthttp.Config{
			Port: port,
		},
	)
	if err != nil {
		t.Fatalf("create ingest http server: %v", err)
	}

	server.Start()
	return server, net.JoinHostPort("127.0.0.1", port)
}

func shutdownServer(t *testing.T, server *ingesthttp.Server) {
	t.Helper()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := server.Shutdown(ctx); err != nil {
		t.Fatalf("shutdown ingest http server: %v", err)
	}
}

func freePort(t *testing.T) string {
	t.Helper()

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("allocate port: %v", err)
	}
	defer listener.Close()

	_, port, err := net.SplitHostPort(listener.Addr().String())
	if err != nil {
		t.Fatalf("split host port: %v", err)
	}

	return port
}

func waitForServer(t *testing.T, url string) {
	t.Helper()

	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		response, err := http.Get(url)
		if err == nil {
			_ = response.Body.Close()
			if response.StatusCode == http.StatusOK {
				return
			}
		}

		time.Sleep(25 * time.Millisecond)
	}

	t.Fatalf("server did not become ready: %s", url)
}
