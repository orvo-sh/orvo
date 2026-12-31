package runtime

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/authservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	ingesthttp "github.com/orvo-sh/orvo/apps/ingest/internal/http"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/logger"
	appotel "github.com/orvo-sh/orvo/apps/ingest/internal/otel"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/background"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/env"
)

type Config struct {
	Deployment       string
	RetentionDays    int
	Queue            telemetry.QueueConfig
	PolicyCacheTTL   time.Duration
	PostgresURL      string
	PostgresMaxConns int32
	Environment      string
	BuildSHA         string
	OTELEndpoint     string
	OTELIngestionKey string
	HTTPHost         string
	HTTPPort         string
	AppBaseURL       string
	IngestBaseURL    string
	// UptimeProberToken is accepted on /v1/uptime/*; empty disables them.
	UptimeProberToken string
}

func ConfigFromEnv() Config {
	retentionDays, _ := strconv.Atoi(env.GetString("SELF_HOSTED_RETENTION_DAYS", "30"))
	return Config{
		Deployment:        env.GetString("ORVO_DEPLOYMENT", "cloud"),
		RetentionDays:     retentionDays,
		Queue:             queueConfigFromEnv(),
		PolicyCacheTTL:    env.GetDuration("INGEST_POLICY_CACHE_TTL", 5*time.Second),
		PostgresURL:       env.MustString("POSTGRES_URL"),
		PostgresMaxConns:  postgresMaxConnsFromEnv(),
		Environment:       env.GetString("ENVIRONMENT", "development"),
		BuildSHA:          env.GetString("ORVO_BUILD_SHA", ""),
		OTELEndpoint:      env.GetString("OTEL_ENDPOINT", ""),
		OTELIngestionKey:  env.GetString("OTEL_INGESTION_KEY", ""),
		HTTPHost:          env.GetString("INGEST_HTTP_HOST", "0.0.0.0"),
		HTTPPort:          env.GetString("INGEST_HTTP_PORT", "4318"),
		AppBaseURL:        env.GetString("ORIGIN", "http://localhost:5173"),
		IngestBaseURL:     env.GetString("INGEST_BASE_URL", "http://localhost:4318"),
		UptimeProberToken: env.GetString("UPTIME_PROBER_TOKEN", ""),
	}
}

func Run(ctx context.Context, config Config) error {
	selfHosted, err := selfHostedDeployment(config.Deployment)
	if err != nil {
		return err
	}
	if selfHosted && (config.RetentionDays < 1 || config.RetentionDays > 3650) {
		return fmt.Errorf("SELF_HOSTED_RETENTION_DAYS must be between 1 and 3650")
	}

	appLogger := logger.New(logger.Config{
		ServiceName: "orvo-ingest",
		Environment: config.Environment,
	})

	shutdownOTEL, err := appotel.Init(ctx, appotel.Config{
		ServiceName:  "orvo-ingest",
		Environment:  config.Environment,
		Version:      config.BuildSHA,
		Endpoint:     config.OTELEndpoint,
		IngestionKey: config.OTELIngestionKey,
	})
	if err != nil {
		return fmt.Errorf("ingest runtime: initialize telemetry: %w", err)
	}
	defer shutdownOTEL(context.Background())

	startup, startupDone := context.WithTimeout(ctx, 15*time.Second)
	defer startupDone()
	postgresClient, err := postgres.New(startup, postgres.Config{URL: config.PostgresURL, MaxConns: config.PostgresMaxConns})
	if err != nil {
		return fmt.Errorf("ingest runtime: initialize postgres: %w", err)
	}
	defer postgresClient.Close()

	queue, err := telemetry.Connect(startup, config.Queue)
	if err != nil {
		return err
	}
	defer queue.Close()
	if err := queue.CheckDependencies(startup); err != nil {
		return err
	}

	backgroundManager := background.New(appLogger)
	authService := authservice.New(postgresClient, appLogger, backgroundManager, config.PolicyCacheTTL)
	var billingService billingservice.Service = billingservice.New(postgresClient, appLogger, config.PolicyCacheTTL)
	if selfHosted {
		billingService = billingservice.SelfHosted{RetentionDays: config.RetentionDays}
	}
	ingestService := ingestservice.New(
		postgresClient,
		appLogger,
		billingService,
		ingestservice.Config{
			SelfHosted:    selfHosted,
			Publisher:     queue,
			AppBaseURL:    config.AppBaseURL,
			IngestBaseURL: config.IngestBaseURL,
		},
	)
	defer ingestService.Close()

	server, err := ingesthttp.New(authService, ingestService, appLogger, ingesthttp.Config{
		Ready: func(ctx context.Context) error {
			if err := queue.Ready(ctx); err != nil {
				return err
			}
			return postgresClient.Ping(ctx)
		},
		Host:              config.HTTPHost,
		Port:              config.HTTPPort,
		UptimeProberToken: config.UptimeProberToken,
	})
	if err != nil {
		return fmt.Errorf("ingest runtime: initialize HTTP server: %w", err)
	}

	server.Start()
	appLogger.Info("Run: ingest service started",
		slog.String("environment", config.Environment),
		slog.String("http_addr", config.HTTPHost+":"+config.HTTPPort),
	)

	var serverErr error
	select {
	case <-ctx.Done():
	case serverErr = <-server.Errors():
	}
	appLogger.Info("Run: stopping ingest service")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		appLogger.Warn("Run: failed to shutdown HTTP server", slog.Any("error", err))
	}

	backgroundManager.Wait()
	appLogger.Info("Run: ingest service stopped")
	return serverErr
}
