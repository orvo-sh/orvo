import { index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { app } from './app.schema.js';
import { organization } from './organization.schema.js';
import { user } from './user.schema.js';

const scoutNavigation = pgTable(
  'scout_navigation',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => app.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    href: text('href'),
    credits: integer('credits'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at')
  },
  (table) => [
    index('scout_navigation_user_created_at_idx').on(table.userId, table.createdAt),
    index('scout_navigation_created_at_idx').on(table.createdAt)
  ]
);

export { scoutNavigation };
