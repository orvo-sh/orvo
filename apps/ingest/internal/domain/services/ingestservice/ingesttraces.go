package ingestservice

import (
	"context"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/util"
)

func (service *service) IngestTraces(ctx context.Context, input IngestTracesInput) apperr.Error {
	spans := service.transformTraces(input.ResourceSpans)
	if len(spans) == 0 {
		return nil
	}
	policy, appErr := service.billingService.CheckSignalUsage(ctx, billingservice.CheckSignalUsageInput{OrganizationID: input.ResolvedIngestionKey.OrganizationID, AppID: input.ResolvedIngestionKey.AppID, Signal: billingservice.ReservationSignal_Traces, Bytes: int64(input.AcceptedBytes)})
	if appErr != nil {
		return appErr
	}
	meta := withSignalMeta(input.Meta, "traces", input.ResolvedIngestionKey.AppID, input.ResolvedIngestionKey.IngestionKeyID, policy.RetentionDays)
	if meta.ID == "" {
		meta.ID = util.GenerateID("tel")
	}
	return service.publish(ctx, telemetry.Envelope{Version: telemetry.Version, ID: meta.ID, OrganizationID: input.ResolvedIngestionKey.OrganizationID, AppID: meta.AppID, Signal: meta.Signal, AcceptedBytes: int64(input.AcceptedBytes), PeriodStart: policy.PeriodStart, ReceivedAt: meta.ReceivedAt, Traces: &models.TracesMessage{MessageMeta: meta, Spans: spans}})
}
