import { pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { subscription } from './subscription.schema.js';
import { user } from './user.schema.js';

// Delivery receipts also reserve a stable idempotency key before sending.
const billingEmail = pgTable(
  'billing_email',
  {
    id: text('id').primaryKey(),
    subscriptionId: text('subscription_id')
      .notNull()
      .references(() => subscription.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    sentAt: timestamp('sent_at'),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [
    uniqueIndex('billing_email_delivery_uidx').on(
      table.subscriptionId,
      table.userId,
      table.eventKey
    )
  ]
);

export { billingEmail };
