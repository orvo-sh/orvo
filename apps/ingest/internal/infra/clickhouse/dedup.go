package clickhouse

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	chdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse/db"
)

type insertTokenKey struct{}

// Keep each dedup SELECT IN(...) (~195 KiB at 5,000 IDs) safely under
// ClickHouse's default 256 KiB max_query_size.
const dedupLookupChunkSize = 5000

// Writers serialize a receipt in PostgreSQL. Stable record IDs additionally
// recognize an earlier successful insert even after CH's dedup window expires.
// The insert token protects an ambiguous in-flight retry within that window.
//
// Each group is one receipt chunk ("<receipt>/<start>") and gets its own insert
// and token. A chunk's rows are always the same, so its token never depends on
// which other receipts share the delivery: a retry that regroups receipts still
// reuses the token of an earlier insert that may complete late. Groups share
// one existence lookup.
func distinctRowGroups[T any](ctx context.Context, c *Client, table, timeColumn string, groups [][]T, key func(T) (string, string, time.Time), write func(context.Context, []T) error) error {
	ids := make([]string, 0, len(groups))
	appSet := make(map[string]struct{}, 1)
	var earliest, latest int64
	for _, rows := range groups {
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
			appSet[a] = struct{}{}
		}
	}
	if len(ids) == 0 {
		return nil
	}
	apps := make([]string, 0, len(appSet))
	for a := range appSet {
		apps = append(apps, a)
	}
	slices.Sort(apps)

	found := make(map[string]bool)
	for start := 0; start < len(ids); start += dedupLookupChunkSize {
		chunkIDs := ids[start:min(start+dedupLookupChunkSize, len(ids))]
		if err := queryExistingIDs(ctx, c, table, timeColumn, apps, earliest, latest, chunkIDs, found); err != nil {
			return err
		}
	}

	for _, rows := range groups {
		missing := make([]T, 0, len(rows))
		h := sha256.New()
		for _, r := range rows {
			id, appID, _ := key(r)
			if !found[appID+"\x00"+id] {
				missing = append(missing, r)
				h.Write([]byte(id))
				h.Write([]byte{0})
			}
		}
		if len(missing) == 0 {
			continue
		}
		token := hex.EncodeToString(h.Sum(nil))
		insertCtx := context.WithValue(ctx, insertTokenKey{}, token)
		insertCtx = ch.Context(insertCtx, ch.WithSettings(ch.Settings{"insert_deduplicate": 1, "insert_deduplication_token": token}))
		if err := write(insertCtx, missing); err != nil {
			return err
		}
	}
	return nil
}

func queryExistingIDs(ctx context.Context, c *Client, table, timeColumn string, apps []string, earliest, latest int64, ids []string, found map[string]bool) error {
	if c.httpURL == "" {
		var (
			result interface {
				Next() bool
				Scan(dest ...any) error
				Err() error
				Close() error
			}
			err error
		)
		if len(apps) == 1 {
			result, err = c.conn.Query(ctx, "SELECT app_id, id FROM "+table+" WHERE app_id = ? AND "+timeColumn+" >= fromUnixTimestamp64Milli(?) AND "+timeColumn+" <= fromUnixTimestamp64Milli(?) AND id IN (?)", apps[0], earliest, latest, ids)
		} else {
			result, err = c.conn.Query(ctx, "SELECT app_id, id FROM "+table+" WHERE app_id IN (?) AND "+timeColumn+" >= fromUnixTimestamp64Milli(?) AND "+timeColumn+" <= fromUnixTimestamp64Milli(?) AND id IN (?)", apps, earliest, latest, ids)
		}
		if err != nil {
			return err
		}
		for result.Next() {
			var appID, id string
			if err := result.Scan(&appID, &id); err != nil {
				_ = result.Close()
				return err
			}
			found[appID+"\x00"+id] = true
		}
		err = result.Err()
		_ = result.Close()
		return err
	}

	quote := func(s string) string {
		return "'" + strings.ReplaceAll(strings.ReplaceAll(s, "\\", "\\\\"), "'", "\\'") + "'"
	}
	quotedIDs := make([]string, len(ids))
	for i, id := range ids {
		quotedIDs[i] = quote(id)
	}
	var appFilter string
	if len(apps) == 1 {
		appFilter = "app_id=" + quote(apps[0])
	} else {
		quotedApps := make([]string, len(apps))
		for i, appID := range apps {
			quotedApps[i] = quote(appID)
		}
		appFilter = "app_id IN (" + strings.Join(quotedApps, ",") + ")"
	}
	query := "SELECT app_id, id FROM " + table + " WHERE " + appFilter + " AND " + timeColumn + " >= fromUnixTimestamp64Milli(" + strconv.FormatInt(earliest, 10) + ") AND " + timeColumn + " <= fromUnixTimestamp64Milli(" + strconv.FormatInt(latest, 10) + ") AND id IN (" + strings.Join(quotedIDs, ",") + ") FORMAT TSV"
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
	b, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if err != nil {
		return err
	}
	for _, line := range strings.Split(string(b), "\n") {
		if line == "" {
			continue
		}
		appID, id, ok := strings.Cut(line, "\t")
		if ok {
			found[appID+"\x00"+id] = true
		}
	}
	return nil
}

func (c *Client) InsertLogsRaw(ctx context.Context, groups ...[]chdb.InsertLogsRawParams) error {
	return distinctRowGroups(ctx, c, "logs_raw", "timestamp", groups, func(r chdb.InsertLogsRawParams) (string, string, time.Time) { return r.ID, r.AppID, r.Timestamp }, c.insertLogsRaw)
}
func (c *Client) InsertTracesRaw(ctx context.Context, groups ...[]chdb.InsertTracesRawParams) error {
	return distinctRowGroups(ctx, c, "traces_raw", "start_time", groups, func(r chdb.InsertTracesRawParams) (string, string, time.Time) { return r.ID, r.AppID, r.StartTime }, c.insertTracesRaw)
}
func (c *Client) InsertMetricsRaw(ctx context.Context, groups ...[]chdb.InsertMetricsRawParams) error {
	return distinctRowGroups(ctx, c, "metrics_raw", "time", groups, func(r chdb.InsertMetricsRawParams) (string, string, time.Time) { return r.ID, r.AppID, r.Time }, c.insertMetricsRaw)
}
func (c *Client) InsertHeartbeatCheckIns(ctx context.Context, groups ...[]chdb.InsertHeartbeatCheckInsParams) error {
	return distinctRowGroups(ctx, c, "heartbeat_checkins", "checked_in_at", groups, func(r chdb.InsertHeartbeatCheckInsParams) (string, string, time.Time) {
		return r.ID, r.AppID, r.CheckedInAt
	}, c.insertHeartbeatCheckIns)
}
func (c *Client) InsertUptimeChecks(ctx context.Context, groups ...[]chdb.InsertUptimeChecksParams) error {
	return distinctRowGroups(ctx, c, "uptime_checks", "checked_at", groups, func(r chdb.InsertUptimeChecksParams) (string, string, time.Time) {
		return r.ID, r.AppID, r.CheckedAt
	}, c.insertUptimeChecks)
}
