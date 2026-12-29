package runtime

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strconv"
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
	Deployment                                        string
	PostgresURL, ClickHouseURL, Environment, HTTPAddr string
	PostgresMaxConns                                  int32
	BuildSHA, OTELEndpoint, OTELIngestionKey          string
	Queue                                             telemetry.QueueConfig
	Writer                                            telemetry.WriterOptions
}

// Each delivery holds a PostgreSQL connection through its ClickHouse IO, so one
// connection stays free for /ready. A pool too small for that fails startup
// instead of reporting the writer unhealthy under load.
func writerOptionsFromEnv(postgresMaxConns int32) telemetry.WriterOptions {
	options := telemetry.DefaultWriterOptions()
	limit := min(int(postgresMaxConns)-1, telemetry.MaxWriterConcurrency)
	if limit < 1 {
		panic("POSTGRES_MAX_CONNS must be at least 2 for the writer: one connection is reserved for readiness")
	}
	options.Concurrency = min(options.Concurrency, limit)
	if raw := env.GetString("WRITER_CONCURRENCY", ""); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 || value > limit {
			panic(fmt.Sprintf("WRITER_CONCURRENCY must be between 1 and %d: at most %d and below POSTGRES_MAX_CONNS", limit, telemetry.MaxWriterConcurrency))
		}
		options.Concurrency = value
	}
	if raw := env.GetString("WRITER_BATCH_SIZE", ""); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 || value > telemetry.MaxWriterBatchSize {
			panic(fmt.Sprintf("WRITER_BATCH_SIZE must be between 1 and %d", telemetry.MaxWriterBatchSize))
		}
		options.BatchSize = value
	}
	return options
}

func queueConfigFromEnv() telemetry.QueueConfig {
	return telemetry.QueueConfig{URL: env.MustString("NATS_URL"), User: env.GetString("NATS_USER", ""), Password: env.GetString("NATS_PASSWORD", "")}
}
func WriterConfigFromEnv() WriterConfig {
	maxConns := postgresMaxConnsFromEnv()
	return WriterConfig{
		Deployment:       env.GetString("ORVO_DEPLOYMENT", "cloud"),
		PostgresURL:      env.MustString("POSTGRES_URL"),
		PostgresMaxConns: maxConns,
		ClickHouseURL:    env.MustString("CLICKHOUSE_URL"),
		Environment:      env.GetString("ENVIRONMENT", "development"),
		HTTPAddr:         env.GetString("WRITER_HTTP_ADDR", "0.0.0.0:4319"),
		BuildSHA:         env.GetString("ORVO_BUILD_SHA", ""),
		OTELEndpoint:     env.GetString("OTEL_ENDPOINT", ""),
		OTELIngestionKey: env.GetString("OTEL_INGESTION_KEY", ""),
		Queue:            queueConfigFromEnv(),
		Writer:           writerOptionsFromEnv(maxConns),
	}
}

func RunWriter(ctx context.Context, c WriterConfig) error {
	selfHosted, err := selfHostedDeployment(c.Deployment)
	if err != nil {
		return err
	}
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
	go func() {
		workerErr <- q.RunWriterWithOptions(workerCtx, l, ingestservice.NewWriterWithConfig(pg, ch, l, ingestservice.Config{SelfHosted: selfHosted}), c.Writer)
	}()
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
