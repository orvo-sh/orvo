-- The next migration drops this projection. Skip backfilling existing parts.
ALTER TABLE traces_raw
ADD PROJECTION IF NOT EXISTS traces_by_app_trace
(
    SELECT *
    ORDER BY (app_id, trace_id, start_time, span_id)
);
