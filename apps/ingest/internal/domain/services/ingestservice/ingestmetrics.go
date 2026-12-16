package ingestservice

import (
	"context"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/util"
)

func (service *service) IngestMetrics(ctx context.Context, input IngestMetricsInput) apperr.Error {
	points := service.transformMetrics(input.ResourceMetrics)
	if len(points) == 0 {
		return nil
	}
	policy, appErr := service.billingService.CheckSignalUsage(ctx, billingservice.CheckSignalUsageInput{OrganizationID: input.ResolvedIngestionKey.OrganizationID, AppID: input.ResolvedIngestionKey.AppID, Signal: billingservice.ReservationSignal_Metrics, Bytes: int64(input.AcceptedBytes)})
	if appErr != nil {
		return appErr
	}
	meta := withSignalMeta(input.Meta, "metrics", input.ResolvedIngestionKey.AppID, input.ResolvedIngestionKey.IngestionKeyID, policy.RetentionDays)
	if meta.ID == "" {
		meta.ID = util.GenerateID("tel")
	}
	return service.publish(ctx, telemetry.Envelope{Version: telemetry.Version, ID: meta.ID, OrganizationID: input.ResolvedIngestionKey.OrganizationID, AppID: meta.AppID, Signal: meta.Signal, AcceptedBytes: int64(input.AcceptedBytes), PeriodStart: policy.PeriodStart, ReceivedAt: meta.ReceivedAt, Metrics: &models.MetricsMessage{MessageMeta: meta, Points: points}})
}
