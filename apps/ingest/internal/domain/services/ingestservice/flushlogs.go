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

func (service *service) flushLogs(ctx context.Context, batch []models.LogsMessage) error {
	total := 0
	for _, message := range batch {
		total += len(message.Records)
	}
	rows := make([]chdb.InsertLogsRawParams, 0, total)

	// One insert group per message (receipt chunk) keeps each chunk's
	// ClickHouse dedup token independent of the rest of the delivery.
	groups := make([][]chdb.InsertLogsRawParams, 0, len(batch))
	now := time.Now().UTC()
	for _, message := range batch {
		first := len(rows)
		receivedAt := chutil.NormalizeTime(message.ReceivedAt, now)
		for index, record := range message.Records {
			timestamp := chutil.NormalizeTime(record.Timestamp, receivedAt)
			observedAt := chutil.NormalizeTime(record.ObservedTimestamp, timestamp)
			expiresAt := computeExpiresAt(timestamp, receivedAt, message.RetentionDays)
			if !expiresAt.After(receivedAt) {
				continue
			}

			rows = append(rows, chdb.InsertLogsRawParams{
				ID:                    telemetry.RecordID(message.ID, "log", index),
				AppID:                 message.AppID,
				IngestionKeyID:        message.IngestionKeyID,
				ReceivedAt:            receivedAt,
				ExpiresAt:             expiresAt,
				Timestamp:             timestamp,
				ObservedTimestamp:     observedAt,
				SeverityNumber:        record.SeverityNumber,
				SeverityText:          record.SeverityText,
				Body:                  record.Body,
				TraceID:               record.TraceID,
				SpanID:                record.SpanID,
				TraceFlags:            record.TraceFlags,
				ResourceAttributes:    chutil.NormalizeStringMap(record.ResourceAttributes),
				ResourceSchemaURL:     record.ResourceSchemaURL,
				ScopeName:             record.ScopeName,
				ScopeVersion:          record.ScopeVersion,
				ScopeAttributes:       chutil.NormalizeStringMap(record.ScopeAttributes),
				ScopeSchemaURL:        record.ScopeSchemaURL,
				LogAttributes:         chutil.NormalizeStringMap(record.LogAttributes),
				ServiceName:           record.ServiceName,
				DeploymentEnvironment: record.DeploymentEnvironment,
			})
		}
		groups = append(groups, rows[first:len(rows):len(rows)])
	}

	if _, ok := ctx.Value(deliveryTxKey{}).(pgx.Tx); ok {
		return service.clickhouse.InsertLogsRaw(ctx, groups...)
	}
	appIDs := make([]string, 0, len(rows))
	for _, row := range rows {
		appIDs = append(appIDs, row.AppID)
	}
	return service.withWritableApps(ctx, writableAppsInput{
		AppIDs: appIDs,
		Write: func(allowed map[string]bool) error {
			writable := make([][]chdb.InsertLogsRawParams, 0, len(groups))
			for _, group := range groups {
				kept := make([]chdb.InsertLogsRawParams, 0, len(group))
				for _, row := range group {
					if allowed[row.AppID] {
						kept = append(kept, row)
					}
				}
				writable = append(writable, kept)
			}
			return service.clickhouse.InsertLogsRaw(ctx, writable...)
		},
	})
}
