package runtime

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/logger"
	appotel "github.com/orvo-sh/orvo/apps/ingest/internal/otel"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/env"
)

type WriterConfig struct {
	PostgresURL, ClickHouseURL, Environment, HTTPAddr string
	PostgresMaxConns                                  int32
	BuildSHA, OTELEndpoint, OTELIngestionKey          string
	Queue                                             telemetry.QueueConfig
}

func queueConfigFromEnv() telemetry.QueueConfig {
	return telemetry.QueueConfig{URL: env.MustString("NATS_URL"), User: env.GetString("NATS_USER", ""), Password: env.GetString("NATS_PASSWORD", "")}
}
func WriterConfigFromEnv() WriterConfig {
	return WriterConfig{PostgresURL: env.MustString("POSTGRES_URL"), PostgresMaxConns: postgresMaxConnsFromEnv(), ClickHouseURL: env.MustString("CLICKHOUSE_URL"), Environment: env.GetString("ENVIRONMENT", "development"), HTTPAddr: env.GetString("WRITER_HTTP_ADDR", "0.0.0.0:4319"), BuildSHA: env.GetString("ORVO_BUILD_SHA", ""), OTELEndpoint: env.GetString("OTEL_ENDPOINT", ""), OTELIngestionKey: env.GetString("OTEL_INGESTION_KEY", ""), Queue: queueConfigFromEnv()}
}

func RunWriter(ctx context.Context, c WriterConfig) error {
	l := logger.New(logger.Config{ServiceName: "orvo-telemetry-writer", Environment: c.Environment})
	// Without this the writer's spans go to the no-op tracer and, in production,
	// its logs go nowhere: the production logger only writes through OTel.
	shutdownOTEL, err := appotel.Init(ctx, appotel.Config{
		ServiceName:  "orvo-telemetry-writer",
		Environment:  c.Environment,
		Version:      c.BuildSHA,
		Endpoint:     c.OTELEndpoint,
		IngestionKey: c.OTELIngestionKey,
	})
	if err != nil {
		return fmt.Errorf("writer: initialize telemetry: %w", err)
	}
	defer func() {
		flush, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = shutdownOTEL(flush)
	}()
	startup, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	pg, err := postgres.New(startup, postgres.Config{URL: c.PostgresURL, MaxConns: c.PostgresMaxConns})
	if err != nil {
		return errors.New("writer: PostgreSQL initialization failed")
	}
	defer pg.Close()
	ch, err := clickhouse.New(startup, c.ClickHouseURL)
	if err != nil {
		return errors.New("writer: ClickHouse initialization failed")
	}
	defer ch.Close()
	q, err := telemetry.Connect(startup, c.Queue)
	if err != nil {
		return err
	}
	defer q.Close()
	if err = q.CheckDependencies(startup); err != nil {
		return err
	}
	var stopping atomic.Bool
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	mux.HandleFunc("/ready", func(w http.ResponseWriter, r *http.Request) {
		check, cancel := context.WithTimeout(r.Context(), time.Second)
		defer cancel()
		if stopping.Load() || q.CheckDependencies(check) != nil || pg.Ping(check) != nil || ch.Ping(check) != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	listener, err := net.Listen("tcp", c.HTTPAddr)
	if err != nil {
		return err
	}
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	workerCtx, stop := context.WithCancel(ctx)
	defer stop()
	serverErr := make(chan error, 1)
	go func() { serverErr <- server.Serve(listener) }()
	workerErr := make(chan error, 1)
	go func() { workerErr <- q.RunWriter(workerCtx, l, ingestservice.NewWriter(pg, ch, l)) }()
	l.Info("RunWriter: started")
	var result error
	workerFinished := false
	select {
	case <-ctx.Done():
	case result = <-serverErr:
	case result = <-workerErr:
		workerFinished = true
	}
	stopping.Store(true)
	stop()
	shutdown, finish := context.WithTimeout(context.Background(), 55*time.Second)
	defer finish()
	_ = server.Shutdown(shutdown)
	// If the worker was the event above it is already done; otherwise wait for
	// its admitted delivery, which has its own 45-second timeout.
	if !workerFinished {
		select {
		case result = <-workerErr:
			workerFinished = true
		case <-shutdown.Done():
			result = shutdown.Err()
		}
	}
	if errors.Is(result, http.ErrServerClosed) {
		return nil
	}
	return result
}
