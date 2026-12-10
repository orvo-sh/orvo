package authservice

import (
	"context"
	"log/slog"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/pgutil"
)

func (service *service) ResolveIngestionKey(ctx context.Context, rawKey string) (*models.ResolvedIngestionKey, apperr.Error) {
	// Query the active key on every request so revocation is effective across workers.
	row, err := service.queries.GetActiveIngestionKeyByKey(ctx, rawKey)
	if err != nil {
		if pgutil.IsNoRows(err) {
			return nil, errs.ErrIngestionKeyNotFound
		}
		service.logger.ErrorContext(ctx, "ResolveIngestionKey: failed to get ingestion key", slog.Any("error", err))
		return nil, errs.ErrInternal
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
