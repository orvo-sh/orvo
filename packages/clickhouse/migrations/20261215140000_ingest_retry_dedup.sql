ALTER TABLE logs_raw MODIFY SETTING non_replicated_deduplication_window = 10000;
-- statement-breakpoint
ALTER TABLE traces_raw MODIFY SETTING non_replicated_deduplication_window = 10000;
-- statement-breakpoint
ALTER TABLE metrics_raw MODIFY SETTING non_replicated_deduplication_window = 10000;
-- statement-breakpoint
ALTER TABLE heartbeat_checkins MODIFY SETTING non_replicated_deduplication_window = 10000;

-- statement-breakpoint
ALTER TABLE logs_raw ADD INDEX IF NOT EXISTS idx_delivery_id id TYPE bloom_filter(0.001) GRANULARITY 1;

-- statement-breakpoint
ALTER TABLE traces_raw ADD INDEX IF NOT EXISTS idx_delivery_id id TYPE bloom_filter(0.001) GRANULARITY 1;

-- statement-breakpoint
ALTER TABLE metrics_raw ADD INDEX IF NOT EXISTS idx_delivery_id id TYPE bloom_filter(0.001) GRANULARITY 1;

-- statement-breakpoint
ALTER TABLE heartbeat_checkins ADD INDEX IF NOT EXISTS idx_delivery_id id TYPE bloom_filter(0.001) GRANULARITY 1;
