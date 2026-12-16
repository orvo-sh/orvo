-- One row per app, metric and (type, unit, monotonic) in each part, so metric
-- definition lookups read a few rows instead of the metric's whole history.
-- It is maintained with the parts, so TTL deletes, mutations and merges keep
-- it exact; parts without it are read from the raw rows.
ALTER TABLE metrics_raw
ADD PROJECTION IF NOT EXISTS metrics_definitions
(
    SELECT
        app_id,
        metric_name,
        metric_type,
        metric_unit,
        is_monotonic,
        any(description)
    GROUP BY app_id, metric_name, metric_type, metric_unit, is_monotonic
);
-- statement-breakpoint
ALTER TABLE metrics_raw MATERIALIZE PROJECTION metrics_definitions;
