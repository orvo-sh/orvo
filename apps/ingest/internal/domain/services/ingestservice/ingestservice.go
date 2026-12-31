package ingestservice

import (
	"context"
	"log/slog"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	logspb "go.opentelemetry.io/proto/otlp/logs/v1"
	metricspb "go.opentelemetry.io/proto/otlp/metrics/v1"
	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
)

type Config struct {
	SelfHosted    bool
	Publisher     telemetry.Publisher
	AppBaseURL    string
	IngestBaseURL string
}

type Service interface {
	IngestLogs(ctx context.Context, input IngestLogsInput) apperr.Error
	IngestTraces(ctx context.Context, input IngestTracesInput) apperr.Error
	IngestMetrics(ctx context.Context, input IngestMetricsInput) apperr.Error
	IngestHeartbeatCheckIn(ctx context.Context, token string) (time.Time, apperr.Error)
	IngestDeployment(ctx context.Context, input IngestDeploymentInput) (*IngestDeploymentResult, apperr.Error)
	ListUptimeTargets(ctx context.Context) ([]UptimeTarget, apperr.Error)
	IngestUptimeResults(ctx context.Context, input UptimeResultsInput) (UptimeResultsSummary, apperr.Error)
	Close()
}

type service struct {
	postgres   *postgres.Client
	clickhouse *clickhouse.Client
	logger     *slog.Logger

	billingService billingservice.Service
	config         Config
}

func New(postgres *postgres.Client, logger *slog.Logger, billingService billingservice.Service, config Config) Service {
	svc := &service{
		logger:         logger.With("service", "ingest"),
		postgres:       postgres,
		billingService: billingService,
		config:         config,
	}

	return svc
}

type IngestLogsInput struct {
	ResolvedIngestionKey models.ResolvedIngestionKey
	Meta                 models.MessageMeta
	AcceptedBytes        int
	ResourceLogs         []*logspb.ResourceLogs
}

type IngestTracesInput struct {
	ResolvedIngestionKey models.ResolvedIngestionKey
	Meta                 models.MessageMeta
	AcceptedBytes        int
	ResourceSpans        []*tracepb.ResourceSpans
}

type IngestMetricsInput struct {
	ResolvedIngestionKey models.ResolvedIngestionKey
	Meta                 models.MessageMeta
	AcceptedBytes        int
	ResourceMetrics      []*metricspb.ResourceMetrics
}
