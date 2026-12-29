package ingestservice

import (
	"context"
	"github.com/jackc/pgx/v5"
)

type writableAppsInput struct {
	AppIDs []string
	Write  func(map[string]bool) error
}

// Keep the row locks through the ClickHouse insert. Organization deletion
// takes conflicting locks before cleaning up, so an accepted batch either
// finishes before deletion commits or drops rows whose app no longer exists.
func (service *service) withWritableApps(ctx context.Context, input writableAppsInput) error {
	if _, ok := ctx.Value(deliveryTxKey{}).(pgx.Tx); ok {
		allowed := make(map[string]bool, len(input.AppIDs))
		for _, id := range input.AppIDs {
			allowed[id] = true
		}
		return input.Write(allowed)
	}
	tx, err := service.postgres.Pool().Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	rows, err := tx.Query(ctx, `SELECT id FROM app WHERE id = ANY($1::text[]) AND deletion_requested_at IS NULL ORDER BY id FOR SHARE`, input.AppIDs)
	if err != nil {
		return err
	}
	allowed := make(map[string]bool)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		allowed[id] = true
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if len(allowed) == 0 {
		return nil
	}
	if err := input.Write(allowed); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
