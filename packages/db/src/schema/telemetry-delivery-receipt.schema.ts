import { sql } from 'drizzle-orm';
import { bigint, check, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { app } from './app.schema.js';

// Receipts are retained for replay deduplication. No telemetry payloads here.
const telemetryDeliveryReceipt = pgTable(
  'telemetry_delivery_receipt',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => app.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id'),
    signal: text('signal').notNull(),
    acceptedBytes: bigint('accepted_bytes', { mode: 'number' }).notNull(),
    periodStart: timestamp('period_start'),
    receivedAt: timestamp('received_at').notNull(),
    deliveredAt: timestamp('delivered_at'),
    accountingState: text('accounting_state').notNull().default('pending')
  },
  (table) => [
    index('telemetry_delivery_receipt_period_idx').on(table.organizationId, table.periodStart),
    check(
      'telemetry_delivery_signal_check',
      sql`${table.signal} IN ('logs','traces','metrics','heartbeats','uptime')`
    ),
    check('telemetry_delivery_bytes_check', sql`${table.acceptedBytes} >= 0`),
    check(
      'telemetry_delivery_accounting_check',
      sql`${table.accountingState} IN ('pending','current_period','closed_period','unmetered')`
    )
  ]
);

export { telemetryDeliveryReceipt };
