package clickhouse

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	chdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse/db"
)

type insertTokenKey struct{}

// Writers serialize a receipt in PostgreSQL. Stable record IDs additionally
// recognize an earlier successful insert even after CH's dedup window expires.
// The insert token protects an ambiguous in-flight retry within that window.
func distinctRows[T any](ctx context.Context, c *Client, table, timeColumn string, rows []T, key func(T) (string, string, time.Time), write func(context.Context, []T) error) error {
	if len(rows) == 0 {
		return nil
	}
	ids := make([]string, 0, len(rows))
	app := ""
	var earliest, latest int64
	for _, r := range rows {
		id, a, stamp := key(r)
		millis := stamp.UnixMilli()
		if len(ids) == 0 || millis < earliest {
			earliest = millis
		}
		if len(ids) == 0 || millis > latest {
			latest = millis
		}
		ids = append(ids, id)
		app = a
	}
	found := make(map[string]bool)
	if c.httpURL == "" {
		result, err := c.conn.Query(ctx, "SELECT id FROM "+table+" WHERE app_id = ? AND "+timeColumn+" >= fromUnixTimestamp64Milli(?) AND "+timeColumn+" <= fromUnixTimestamp64Milli(?) AND id IN (?)", app, earliest, latest, ids)
		if err != nil {
			return err
		}
		for result.Next() {
			var id string
			if err := result.Scan(&id); err != nil {
				result.Close()
				return err
			}
			found[id] = true
		}
		err = result.Err()
		result.Close()
		if err != nil {
			return err
		}
	} else {
		quote := func(s string) string {
			return "'" + strings.ReplaceAll(strings.ReplaceAll(s, "\\", "\\\\"), "'", "\\'") + "'"
		}
		values := make([]string, len(ids))
		for i, id := range ids {
			values[i] = quote(id)
		}
		query := "SELECT id FROM " + table + " WHERE app_id=" + quote(app) + " AND " + timeColumn + " >= fromUnixTimestamp64Milli(" + strconv.FormatInt(earliest, 10) + ") AND " + timeColumn + " <= fromUnixTimestamp64Milli(" + strconv.FormatInt(latest, 10) + ") AND id IN (" + strings.Join(values, ",") + ") FORMAT TSV"
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.httpURL, strings.NewReader(query))
		if err != nil {
			return err
		}
		resp, err := c.httpClient.Do(req)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			return fmt.Errorf("clickhouse dedup lookup failed: status %d", resp.StatusCode)
		}
		b, err := io.ReadAll(io.LimitReader(resp.Body, 1024*1024))
		if err != nil {
			return err
		}
		for _, id := range strings.Fields(string(b)) {
			found[id] = true
		}
	}
	missing := make([]T, 0, len(rows))
	h := sha256.New()
	for _, r := range rows {
		id, _, _ := key(r)
		if !found[id] {
			missing = append(missing, r)
			h.Write([]byte(id))
			h.Write([]byte{0})
		}
	}
	if len(missing) == 0 {
		return nil
	}
	token := hex.EncodeToString(h.Sum(nil))
	ctx = context.WithValue(ctx, insertTokenKey{}, token)
	ctx = ch.Context(ctx, ch.WithSettings(ch.Settings{"insert_deduplicate": 1, "insert_deduplication_token": token}))
	return write(ctx, missing)
}

func (c *Client) InsertLogsRaw(ctx context.Context, rows []chdb.InsertLogsRawParams) error {
	return distinctRows(ctx, c, "logs_raw", "timestamp", rows, func(r chdb.InsertLogsRawParams) (string, string, time.Time) { return r.ID, r.AppID, r.Timestamp }, c.insertLogsRaw)
}
func (c *Client) InsertTracesRaw(ctx context.Context, rows []chdb.InsertTracesRawParams) error {
	return distinctRows(ctx, c, "traces_raw", "start_time", rows, func(r chdb.InsertTracesRawParams) (string, string, time.Time) { return r.ID, r.AppID, r.StartTime }, c.insertTracesRaw)
}
func (c *Client) InsertMetricsRaw(ctx context.Context, rows []chdb.InsertMetricsRawParams) error {
	return distinctRows(ctx, c, "metrics_raw", "time", rows, func(r chdb.InsertMetricsRawParams) (string, string, time.Time) { return r.ID, r.AppID, r.Time }, c.insertMetricsRaw)
}
func (c *Client) InsertHeartbeatCheckIns(ctx context.Context, rows []chdb.InsertHeartbeatCheckInsParams) error {
	return distinctRows(ctx, c, "heartbeat_checkins", "checked_in_at", rows, func(r chdb.InsertHeartbeatCheckInsParams) (string, string, time.Time) {
		return r.ID, r.AppID, r.CheckedInAt
	}, c.insertHeartbeatCheckIns)
}
