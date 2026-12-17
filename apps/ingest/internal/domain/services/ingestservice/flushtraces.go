package ingestservice

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	chdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse/db"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/chutil"
)

func (service *service) flushTraces(ctx context.Context, batch []models.TracesMessage) error {
	total := 0
	for _, message := range batch {
		total += len(message.Spans)
	}
	rows := make([]chdb.InsertTracesRawParams, 0, total)

	// One insert group per message (receipt chunk) keeps each chunk's
	// ClickHouse dedup token independent of the rest of the delivery.
	groups := make([][]chdb.InsertTracesRawParams, 0, len(batch))
	now := time.Now().UTC()
	for _, message := range batch {
		first := len(rows)
		receivedAt := chutil.NormalizeTime(message.ReceivedAt, now)
		for index, span := range message.Spans {
			startTime := chutil.NormalizeTime(span.StartTime, receivedAt)
			endTime := chutil.NormalizeTime(span.EndTime, startTime)
			expiresAt := computeExpiresAt(startTime, receivedAt, message.RetentionDays)
			if !expiresAt.After(receivedAt) {
				continue
			}

			rows = append(rows, chdb.InsertTracesRawParams{
				ID:                    telemetry.RecordID(message.ID, "trc", index),
				AppID:                 message.AppID,
				IngestionKeyID:        message.IngestionKeyID,
				ReceivedAt:            receivedAt,
				ExpiresAt:             expiresAt,
				TraceID:               span.TraceID,
				SpanID:                span.SpanID,
				ParentSpanID:          span.ParentSpanID,
				TraceState:            span.TraceState,
				Name:                  span.Name,
				Kind:                  span.Kind,
				StartTime:             startTime,
				EndTime:               endTime,
				DurationNs:            span.DurationNs,
				StatusCode:            span.StatusCode,
				StatusMessage:         span.StatusMessage,
				ResourceAttributes:    chutil.NormalizeStringMap(span.ResourceAttributes),
				ScopeAttributes:       chutil.NormalizeStringMap(span.ScopeAttributes),
				SpanAttributes:        chutil.NormalizeStringMap(span.SpanAttributes),
				ResourceSchemaURL:     span.ResourceSchemaURL,
				ScopeName:             span.ScopeName,
				ScopeVersion:          span.ScopeVersion,
				ScopeSchemaURL:        span.ScopeSchemaURL,
				EventsJSON:            chutil.MarshalJSON(span.Events, "[]"),
				LinksJSON:             chutil.MarshalJSON(span.Links, "[]"),
				ServiceName:           span.ServiceName,
				DeploymentEnvironment: span.DeploymentEnvironment,
			})
		}
		groups = append(groups, rows[first:len(rows):len(rows)])
	}

	if _, ok := ctx.Value(deliveryTxKey{}).(pgx.Tx); ok {
		return service.clickhouse.InsertTracesRaw(ctx, groups...)
	}
	appIDs := make([]string, 0, len(rows))
	for _, row := range rows {
		appIDs = append(appIDs, row.AppID)
	}
	return service.withWritableApps(ctx, writableAppsInput{
		AppIDs: appIDs,
		Write: func(allowed map[string]bool) error {
			writable := make([][]chdb.InsertTracesRawParams, 0, len(groups))
			for _, group := range groups {
				kept := make([]chdb.InsertTracesRawParams, 0, len(group))
				for _, row := range group {
					if allowed[row.AppID] {
						kept = append(kept, row)
					}
				}
				writable = append(writable, kept)
			}
			return service.clickhouse.InsertTracesRaw(ctx, writable...)
		},
	})
}
