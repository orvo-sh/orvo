package ingestservice

import (
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/chutil"
)

func withSignalMeta(meta models.MessageMeta, signal string, appID string, ingestionKeyID string, retentionDays int) models.MessageMeta {
	meta.Version = "v1"
	meta.Signal = signal
	meta.AppID = appID
	meta.IngestionKeyID = ingestionKeyID
	meta.RetentionDays = retentionDays
	if meta.ReceivedAt.IsZero() {
		meta.ReceivedAt = time.Now().UTC()
	}
	return meta
}

func computeExpiresAt(eventTime time.Time, receivedAt time.Time, retentionDays int) time.Time {
	baseTime := chutil.NormalizeTime(eventTime, receivedAt)
	if retentionDays <= 0 {
		return baseTime
	}
	return baseTime.Add(time.Duration(retentionDays) * 24 * time.Hour)
}
