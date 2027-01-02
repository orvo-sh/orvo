import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp
} from 'drizzle-orm/pg-core';

import { relations } from 'drizzle-orm/relations';
import { app } from './app.schema.js';
import { notificationDestination } from './notification-destination.schema.js';
import { user } from './user.schema.js';

const uptimeMonitorStatus = pgEnum('uptime_monitor_status', ['pending', 'up', 'degraded', 'down']);
const uptimeHttpMethod = pgEnum('uptime_http_method', ['GET', 'HEAD', 'POST']);
const uptimeKeywordMode = pgEnum('uptime_keyword_mode', ['contains', 'absent']);

const uptimeMonitor = pgTable(
  'uptime_monitor',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => app.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    url: text('url').notNull(),
    method: uptimeHttpMethod('method').notNull().default('GET'),
    followRedirects: boolean('follow_redirects').notNull().default(true),
    /** Status codes or inclusive ranges that count as success, e.g. {'200-299'}. */
    expectedStatus: text('expected_status')
      .array()
      .notNull()
      .default(sql`ARRAY['200-299']::text[]`),
    keyword: text('keyword'),
    keywordMode: uptimeKeywordMode('keyword_mode').notNull().default('contains'),
    intervalSeconds: integer('interval_seconds').notNull().default(60),
    timeoutMs: integer('timeout_ms').notNull().default(10_000),
    degradedAfterMs: integer('degraded_after_ms'),
    failuresToDown: integer('failures_to_down').notNull().default(2),
    successesToUp: integer('successes_to_up').notNull().default(2),
    status: uptimeMonitorStatus('status').notNull().default('pending'),
    statusChangedAt: timestamp('status_changed_at'),
    /** Newest result ingest has stored for any region; the uptime worker re-decides monitors past their last decision. */
    lastCheckedAt: timestamp('last_checked_at'),
    lastEvaluatedAt: timestamp('last_evaluated_at'),
    /** Bumped on every edit; probers drop results for older revisions. */
    revision: integer('revision').notNull().default(1),
    pausedAt: timestamp('paused_at'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull()
  },
  (table) => [
    index('uptime_monitor_app_id_idx').on(table.appId),
    index('uptime_monitor_app_status_idx').on(table.appId, table.status),
    check(
      'uptime_monitor_interval_check',
      sql`${table.intervalSeconds} IN (30, 60, 300, 600, 1800, 3600)`
    ),
    check('uptime_monitor_timeout_check', sql`${table.timeoutMs} BETWEEN 1000 AND 30000`),
    check(
      'uptime_monitor_streaks_check',
      sql`${table.failuresToDown} BETWEEN 1 AND 10 AND ${table.successesToUp} BETWEEN 1 AND 10`
    )
  ]
);

/** Each region's latest result and streaks, written by ingest; the uptime worker decides status from these. */
const uptimeMonitorRegion = pgTable(
  'uptime_monitor_region',
  {
    monitorId: text('monitor_id')
      .notNull()
      .references(() => uptimeMonitor.id, { onDelete: 'cascade' }),
    region: text('region').notNull(),
    revision: integer('revision').notNull(),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    consecutiveSuccesses: integer('consecutive_successes').notNull().default(0),
    lastCheckedAt: timestamp('last_checked_at').notNull(),
    lastOk: boolean('last_ok').notNull(),
    lastStatusCode: integer('last_status_code'),
    lastDurationMs: integer('last_duration_ms').notNull(),
    lastError: text('last_error'),
    colo: text('colo').notNull(),
    proberVersion: text('prober_version').notNull()
  },
  (table) => [
    primaryKey({ columns: [table.monitorId, table.region], name: 'uptime_monitor_region_pk' })
  ]
);

const uptimeMonitorDestination = pgTable(
  'uptime_monitor_destination',
  {
    uptimeMonitorId: text('uptime_monitor_id')
      .notNull()
      .references(() => uptimeMonitor.id, { onDelete: 'cascade' }),
    destinationId: text('destination_id')
      .notNull()
      .references(() => notificationDestination.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [
    primaryKey({
      columns: [table.uptimeMonitorId, table.destinationId],
      name: 'uptime_monitor_destination_pk'
    }),
    index('uptime_monitor_destination_destination_id_idx').on(table.destinationId)
  ]
);

const uptimeMonitorRelations = relations(uptimeMonitor, ({ many }) => ({
  destinations: many(uptimeMonitorDestination),
  regions: many(uptimeMonitorRegion)
}));

const uptimeMonitorRegionRelations = relations(uptimeMonitorRegion, ({ one }) => ({
  monitor: one(uptimeMonitor, {
    fields: [uptimeMonitorRegion.monitorId],
    references: [uptimeMonitor.id]
  })
}));

const uptimeMonitorDestinationRelations = relations(uptimeMonitorDestination, ({ one }) => ({
  monitor: one(uptimeMonitor, {
    fields: [uptimeMonitorDestination.uptimeMonitorId],
    references: [uptimeMonitor.id]
  }),
  destination: one(notificationDestination, {
    fields: [uptimeMonitorDestination.destinationId],
    references: [notificationDestination.id]
  })
}));

export {
  uptimeHttpMethod,
  uptimeKeywordMode,
  uptimeMonitor,
  uptimeMonitorDestination,
  uptimeMonitorDestinationRelations,
  uptimeMonitorRegion,
  uptimeMonitorRegionRelations,
  uptimeMonitorRelations,
  uptimeMonitorStatus
};
