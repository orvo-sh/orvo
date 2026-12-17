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

func (service *service) flushMetrics(ctx context.Context, batch []models.MetricsMessage) error {
	total := 0
	for _, message := range batch {
		total += len(message.Points)
	}
	rows := make([]chdb.InsertMetricsRawParams, 0, total)

	// One insert group per message (receipt chunk) keeps each chunk's
	// ClickHouse dedup token independent of the rest of the delivery.
	groups := make([][]chdb.InsertMetricsRawParams, 0, len(batch))
	now := time.Now().UTC()
	for _, message := range batch {
		first := len(rows)
		receivedAt := chutil.NormalizeTime(message.ReceivedAt, now)
		for index, point := range message.Points {
			pointTime := chutil.NormalizeTime(point.Time, receivedAt)
			startTime := chutil.NormalizeTime(point.StartTime, pointTime)
			expiresAt := computeExpiresAt(pointTime, receivedAt, message.RetentionDays)
			if !expiresAt.After(receivedAt) {
				continue
			}

			identity := resolveMetricIdentity(point)

			rows = append(rows, chdb.InsertMetricsRawParams{
				ID:                      telemetry.RecordID(message.ID, "met", index),
				AppID:                   message.AppID,
				IngestionKeyID:          message.IngestionKeyID,
				ReceivedAt:              receivedAt,
				ExpiresAt:               expiresAt,
				EntityKind:              identity.EntityKind,
				HostID:                  identity.HostID,
				HostName:                identity.HostName,
				HostArch:                identity.HostArch,
				OSType:                  identity.OSType,
				ContainerID:             identity.ContainerID,
				ContainerName:           identity.ContainerName,
				ContainerImageName:      identity.ContainerImageName,
				MetricName:              point.MetricName,
				MetricType:              point.MetricType,
				MetricUnit:              point.MetricUnit,
				Description:             point.Description,
				ServiceName:             point.ServiceName,
				DeploymentEnvironment:   point.DeploymentEnvironment,
				ResourceAttributes:      chutil.NormalizeStringMap(point.ResourceAttributes),
				ScopeName:               point.ScopeName,
				ScopeVersion:            point.ScopeVersion,
				Attributes:              chutil.NormalizeStringMap(point.Attributes),
				StartTime:               startTime,
				Time:                    pointTime,
				ValueInt:                point.ValueInt,
				ValueDouble:             point.ValueDouble,
				AggregationTemporality:  point.AggregationTemporality,
				IsMonotonic:             point.IsMonotonic,
				HistogramCount:          point.HistogramCount,
				HistogramSum:            point.HistogramSum,
				HistogramMin:            point.HistogramMin,
				HistogramMax:            point.HistogramMax,
				HistogramBucketCounts:   point.HistogramBucketCounts,
				HistogramExplicitBounds: point.HistogramExplicitBounds,
				ExemplarsJSON:           chutil.MarshalJSON(point.Exemplars, "[]"),
				Flags:                   point.Flags,
			})
		}
		groups = append(groups, rows[first:len(rows):len(rows)])
	}

	if _, ok := ctx.Value(deliveryTxKey{}).(pgx.Tx); ok {
		return service.clickhouse.InsertMetricsRaw(ctx, groups...)
	}
	appIDs := make([]string, 0, len(rows))
	for _, row := range rows {
		appIDs = append(appIDs, row.AppID)
	}
	return service.withWritableApps(ctx, writableAppsInput{
		AppIDs: appIDs,
		Write: func(allowed map[string]bool) error {
			writable := make([][]chdb.InsertMetricsRawParams, 0, len(groups))
			for _, group := range groups {
				kept := make([]chdb.InsertMetricsRawParams, 0, len(group))
				for _, row := range group {
					if allowed[row.AppID] {
						kept = append(kept, row)
					}
				}
				writable = append(writable, kept)
			}
			return service.clickhouse.InsertMetricsRaw(ctx, writable...)
		},
	})
}
