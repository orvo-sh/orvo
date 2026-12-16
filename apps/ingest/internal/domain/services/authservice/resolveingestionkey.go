package authservice

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"log/slog"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	pgdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/pgutil"
)

func (service *service) ResolveIngestionKey(ctx context.Context, rawKey string) (*models.ResolvedIngestionKey, apperr.Error) {
	// Cache only the fingerprint, never the raw ingestion credential. Revocation
	// propagates within the configured TTL; expired lookups fail closed.
	digest := sha256.Sum256([]byte(rawKey))
	row, err := service.cache.Get(ctx, hex.EncodeToString(digest[:]), func(ctx context.Context) (pgdb.GetActiveIngestionKeyByKeyRow, error) {
		return service.queries.GetActiveIngestionKeyByKey(ctx, rawKey)
	})
	if err != nil {
		if pgutil.IsNoRows(err) {
			return nil, errs.ErrIngestionKeyNotFound
		}
		service.logger.ErrorContext(ctx, "ResolveIngestionKey: failed to get ingestion key", slog.Any("error", err))
		return nil, errs.ErrDependencyUnavailable
	}

	resolved := models.ResolvedIngestionKey{
		OrganizationID: row.OrganizationID,
		AppID:          row.AppID,
		IngestionKeyID: row.IngestionKeyID,
	}

	if service.shouldTouch(row.IngestionKeyID, time.Now()) {
		service.backgroundManager.Run(func(ctx context.Context) {
			if err := service.queries.TouchIngestionKeyLastUsed(ctx, row.IngestionKeyID); err != nil {
				service.logger.Error("ResolveIngestionKey: failed to update last_used_at", "error", err)
			}
		})
	}

	return &resolved, nil
}
