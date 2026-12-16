package billingservice

import (
	"context"
	"log/slog"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/policycache"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
)

type ReservationSignal string

const (
	ReservationSignal_Logs    = "logs"
	ReservationSignal_Traces  = "traces"
	ReservationSignal_Metrics = "metrics"
)

type Service interface {
	CheckSignalUsage(ctx context.Context, input CheckSignalUsageInput) (*SignalPolicy, apperr.Error)
}

type service struct {
	cache    *policycache.Cache[policySnapshot]
	postgres *postgres.Client
	logger   *slog.Logger
}

func New(
	postgres *postgres.Client,
	logger *slog.Logger,
	cacheTTL ...time.Duration,
) Service {
	ttl := 5 * time.Second
	if len(cacheTTL) > 0 {
		ttl = cacheTTL[0]
	}
	return &service{
		cache:    policycache.New[policySnapshot](ttl, 10000),
		postgres: postgres,
		logger:   logger,
	}
}
