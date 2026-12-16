package authservice

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	pgdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
	"github.com/orvo-sh/orvo/apps/ingest/internal/policycache"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/background"
)

const keyTouchInterval = 5 * time.Minute
const maxTrackedKeyTouches = 16_384

type Service interface {
	ResolveIngestionKey(ctx context.Context, rawKey string) (*models.ResolvedIngestionKey, apperr.Error)
}

type ingestionKeyQueries interface {
	GetActiveIngestionKeyByKey(context.Context, string) (pgdb.GetActiveIngestionKeyByKeyRow, error)
	TouchIngestionKeyLastUsed(context.Context, string) error
}

type service struct {
	cache             *policycache.Cache[pgdb.GetActiveIngestionKeyByKeyRow]
	queries           ingestionKeyQueries
	logger            *slog.Logger
	backgroundManager *background.Manager

	touchMu        sync.Mutex
	nextTouchSweep time.Time
	nextTouchByKey map[string]time.Time
}

func New(postgres *postgres.Client, logger *slog.Logger, backgroundManager *background.Manager, cacheTTL ...time.Duration) Service {
	ttl := 5 * time.Second
	if len(cacheTTL) > 0 {
		ttl = cacheTTL[0]
	}
	return &service{
		cache:             policycache.New[pgdb.GetActiveIngestionKeyByKeyRow](ttl, 10000),
		queries:           postgres.Queries(),
		logger:            logger,
		backgroundManager: backgroundManager,
		nextTouchByKey:    make(map[string]time.Time),
	}
}

// shouldTouch throttles last-used writes without caching authorization decisions.
func (service *service) shouldTouch(id string, now time.Time) bool {
	service.touchMu.Lock()
	defer service.touchMu.Unlock()

	if !now.Before(service.nextTouchSweep) {
		for key, next := range service.nextTouchByKey {
			if !now.Before(next) {
				delete(service.nextTouchByKey, key)
			}
		}
		service.nextTouchSweep = now.Add(keyTouchInterval)
	}

	if next, tracked := service.nextTouchByKey[id]; tracked {
		if now.Before(next) {
			return false
		}
	} else if len(service.nextTouchByKey) >= maxTrackedKeyTouches {
		return false
	}

	service.nextTouchByKey[id] = now.Add(keyTouchInterval)
	return true
}
