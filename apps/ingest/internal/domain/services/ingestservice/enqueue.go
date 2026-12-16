package ingestservice

import (
	"context"
	"errors"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
)

func (s *service) publish(ctx context.Context, e telemetry.Envelope) apperr.Error {
	if s.config.Publisher == nil {
		return errs.ErrQueueUnavailable
	}
	if err := s.config.Publisher.Publish(ctx, e); err != nil {
		if errors.Is(err, telemetry.ErrTooLarge) {
			return errs.ErrPayloadTooLarge
		}
		s.logger.WarnContext(ctx, "publish: telemetry not confirmed", "signal", e.Signal, "receipt_id", e.ID)
		return errs.ErrQueueUnavailable
	}
	return nil
}
func (s *service) enqueueHeartbeatCheckIn(ctx context.Context, checkIn models.HeartbeatCheckIn) error {
	return s.publish(ctx, telemetry.Envelope{Version: telemetry.Version, ID: checkIn.ID, AppID: checkIn.AppID, Signal: "heartbeats", ReceivedAt: checkIn.CheckedInAt, Heartbeat: &checkIn})
}
func (s *service) Close() {}
