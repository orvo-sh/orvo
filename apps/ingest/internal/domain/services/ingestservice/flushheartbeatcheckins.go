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

func (service *service) flushHeartbeatCheckIns(ctx context.Context, batch []models.HeartbeatCheckIn) error {
	rows := make([]chdb.InsertHeartbeatCheckInsParams, 0, len(batch))

	groups := make([][]chdb.InsertHeartbeatCheckInsParams, 0, len(batch))
	now := time.Now().UTC()
	for _, checkIn := range batch {
		rows = append(rows, chdb.InsertHeartbeatCheckInsParams{
			ID:                 telemetry.RecordID(checkIn.ID, "hchk", 0),
			AppID:              checkIn.AppID,
			HeartbeatMonitorID: checkIn.HeartbeatMonitorID,
			CheckedInAt:        chutil.NormalizeTime(checkIn.CheckedInAt, now),
		})
		groups = append(groups, rows[len(rows)-1:len(rows):len(rows)])
	}

	if _, ok := ctx.Value(deliveryTxKey{}).(pgx.Tx); ok {
		return service.clickhouse.InsertHeartbeatCheckIns(ctx, groups...)
	}
	appIDs := make([]string, 0, len(rows))
	for _, row := range rows {
		appIDs = append(appIDs, row.AppID)
	}
	return service.withWritableApps(ctx, writableAppsInput{
		AppIDs: appIDs,
		Write: func(allowed map[string]bool) error {
			writable := make([][]chdb.InsertHeartbeatCheckInsParams, 0, len(groups))
			for _, group := range groups {
				kept := make([]chdb.InsertHeartbeatCheckInsParams, 0, len(group))
				for _, row := range group {
					if allowed[row.AppID] {
						kept = append(kept, row)
					}
				}
				writable = append(writable, kept)
			}
			return service.clickhouse.InsertHeartbeatCheckIns(ctx, writable...)
		},
	})
}
