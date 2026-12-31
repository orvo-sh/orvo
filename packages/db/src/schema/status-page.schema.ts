import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex
} from 'drizzle-orm/pg-core';

import { relations } from 'drizzle-orm/relations';
import { app } from './app.schema.js';
import { uptimeMonitor } from './uptime-monitor.schema.js';
import { user } from './user.schema.js';

const statusPageVisibility = pgEnum('status_page_visibility', ['draft', 'public']);
const statusPageTheme = pgEnum('status_page_theme', ['auto', 'light', 'dark']);
const statusPageComponentStatus = pgEnum('status_page_component_status', [
  'operational',
  'degraded',
  'partial_outage',
  'major_outage',
  'maintenance'
]);
const statusPagePostKind = pgEnum('status_page_post_kind', ['incident', 'maintenance']);
const statusPagePostStatus = pgEnum('status_page_post_status', [
  'investigating',
  'identified',
  'monitoring',
  'resolved',
  'scheduled',
  'in_progress',
  'completed'
]);
const statusPagePostImpact = pgEnum('status_page_post_impact', [
  'none',
  'minor',
  'major',
  'critical',
  'maintenance'
]);
const statusPageDomainStatus = pgEnum('status_page_domain_status', [
  'pending_verification',
  'pending_ssl',
  'active',
  'failed',
  'expired'
]);

const statusPage = pgTable(
  'status_page',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => app.id, { onDelete: 'cascade' }),
    /** Subdomain under the pages domain; unique across all of Orvo. */
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    logoUrl: text('logo_url'),
    websiteUrl: text('website_url'),
    theme: statusPageTheme('theme').notNull().default('auto'),
    accentColor: text('accent_color'),
    historyDays: integer('history_days').notNull().default(90),
    visibility: statusPageVisibility('visibility').notNull().default('draft'),
    /** Bumped on every change that affects the public page. */
    revision: integer('revision').notNull().default(1),
    publishedRevision: integer('published_revision').notNull().default(0),
    publishedAt: timestamp('published_at'),
    /** The slug the last publish wrote, so a rename can tombstone the old address. */
    publishedSlug: text('published_slug'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull()
  },
  (table) => [
    uniqueIndex('status_page_slug_idx').on(table.slug),
    index('status_page_app_id_idx').on(table.appId),
    check('status_page_history_days_check', sql`${table.historyDays} BETWEEN 7 AND 90`)
  ]
);

const statusPageComponent = pgTable(
  'status_page_component',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id')
      .notNull()
      .references(() => statusPage.id, { onDelete: 'cascade' }),
    /** Random key shown publicly instead of the id. */
    publicKey: text('public_key').notNull(),
    displayName: text('display_name').notNull(),
    description: text('description'),
    groupName: text('group_name'),
    /** Null for a manual component, whose status comes from manual_status. */
    monitorId: text('monitor_id').references(() => uptimeMonitor.id, { onDelete: 'set null' }),
    manualStatus: statusPageComponentStatus('manual_status').notNull().default('operational'),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [
    index('status_page_component_page_id_idx').on(table.pageId),
    index('status_page_component_monitor_id_idx').on(table.monitorId)
  ]
);

const statusPagePost = pgTable(
  'status_page_post',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id')
      .notNull()
      .references(() => statusPage.id, { onDelete: 'cascade' }),
    publicKey: text('public_key').notNull(),
    kind: statusPagePostKind('kind').notNull(),
    title: text('title').notNull(),
    status: statusPagePostStatus('status').notNull(),
    impact: statusPagePostImpact('impact').notNull().default('minor'),
    /** status_page_component ids this post affects. */
    componentIds: text('component_ids')
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    startsAt: timestamp('starts_at'),
    endsAt: timestamp('ends_at'),
    resolvedAt: timestamp('resolved_at'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull()
  },
  (table) => [index('status_page_post_page_id_idx').on(table.pageId, table.createdAt)]
);

const statusPagePostUpdate = pgTable(
  'status_page_post_update',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => statusPagePost.id, { onDelete: 'cascade' }),
    status: statusPagePostStatus('status').notNull(),
    /** Markdown, rendered escaped on the public page. */
    body: text('body').notNull(),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [index('status_page_post_update_post_id_idx').on(table.postId, table.createdAt)]
);

const statusPageDomain = pgTable(
  'status_page_domain',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id')
      .notNull()
      .references(() => statusPage.id, { onDelete: 'cascade' }),
    hostname: text('hostname').notNull(),
    /** Expected value of the _orvo-challenge TXT record. */
    verificationToken: text('verification_token').notNull(),
    status: statusPageDomainStatus('status').notNull().default('pending_verification'),
    statusDetail: text('status_detail'),
    cloudflareHostnameId: text('cloudflare_hostname_id'),
    verifiedAt: timestamp('verified_at'),
    activatedAt: timestamp('activated_at'),
    lastCheckedAt: timestamp('last_checked_at'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [
    uniqueIndex('status_page_domain_hostname_idx').on(table.hostname),
    index('status_page_domain_page_id_idx').on(table.pageId),
    index('status_page_domain_status_idx').on(table.status)
  ]
);

const statusPageRelations = relations(statusPage, ({ many, one }) => ({
  app: one(app, { fields: [statusPage.appId], references: [app.id] }),
  components: many(statusPageComponent),
  posts: many(statusPagePost),
  domains: many(statusPageDomain)
}));

const statusPageComponentRelations = relations(statusPageComponent, ({ one }) => ({
  page: one(statusPage, { fields: [statusPageComponent.pageId], references: [statusPage.id] }),
  monitor: one(uptimeMonitor, {
    fields: [statusPageComponent.monitorId],
    references: [uptimeMonitor.id]
  })
}));

const statusPagePostRelations = relations(statusPagePost, ({ one, many }) => ({
  page: one(statusPage, { fields: [statusPagePost.pageId], references: [statusPage.id] }),
  updates: many(statusPagePostUpdate)
}));

const statusPagePostUpdateRelations = relations(statusPagePostUpdate, ({ one }) => ({
  post: one(statusPagePost, {
    fields: [statusPagePostUpdate.postId],
    references: [statusPagePost.id]
  })
}));

const statusPageDomainRelations = relations(statusPageDomain, ({ one }) => ({
  page: one(statusPage, { fields: [statusPageDomain.pageId], references: [statusPage.id] })
}));

export {
  statusPage,
  statusPageComponent,
  statusPageComponentRelations,
  statusPageComponentStatus,
  statusPageDomain,
  statusPageDomainRelations,
  statusPageDomainStatus,
  statusPagePost,
  statusPagePostImpact,
  statusPagePostKind,
  statusPagePostRelations,
  statusPagePostStatus,
  statusPagePostUpdate,
  statusPagePostUpdateRelations,
  statusPageRelations,
  statusPageTheme,
  statusPageVisibility
};
