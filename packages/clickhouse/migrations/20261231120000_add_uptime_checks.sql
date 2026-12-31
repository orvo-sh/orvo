-- One row per uptime check, written by the telemetry writer from prober batches.
-- `region` is where we asked the check to run, `colo` the data center that ran it.
-- `error` is a category only (timeout, dns, tls, connect, status, keyword, internal).
CREATE TABLE IF NOT EXISTS uptime_checks (
    id String,
    app_id String,
    monitor_id String,
    revision UInt32,
    region LowCardinality(String),
    colo LowCardinality(String),
    prober_version LowCardinality(String),
    scheduled_at DateTime64(3),
    checked_at DateTime64(3),
    ok Bool,
    status_code Nullable(UInt16),
    duration_ms UInt32,
    error LowCardinality(String),
    attempts UInt8,
    redirects UInt8,
    bytes UInt32,
    INDEX idx_uptime_checks_monitor_id monitor_id TYPE bloom_filter(0.001) GRANULARITY 4,
    INDEX idx_delivery_id id TYPE bloom_filter(0.001) GRANULARITY 1
) ENGINE = MergeTree
PARTITION BY toDate(checked_at)
ORDER BY (app_id, monitor_id, checked_at, id)
TTL toDateTime(checked_at) + INTERVAL 90 DAY
SETTINGS non_replicated_deduplication_window = 10000;
