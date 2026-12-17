import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  primaryKey,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex
} from 'drizzle-orm/pg-core';

import { app } from './app.schema.js';
import { organization } from './organization.schema.js';
import { user } from './user.schema.js';

const chatContextKind = pgEnum('chat_context_kind', [
  'overview',
  'trace',
  'log',
  'metric',
  'incident',
  'heartbeat',
  'alert_rule',
  'dashboard',
  'deployment'
]);
const chatMessageRole = pgEnum('chat_message_role', ['system', 'user', 'assistant']);

const chat = pgTable(
  'chat',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    appId: text('app_id')
      .notNull()
      .references(() => app.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('New chat'),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull()
  },
  (table) => [
    index('chat_app_id_created_by_updated_at_idx').on(
      table.appId,
      table.createdBy,
      table.updatedAt
    ),
    index('chat_organization_id_idx').on(table.organizationId)
  ]
);

const chatContext = pgTable(
  'chat_context',
  {
    id: text('id').primaryKey(),
    chatId: text('chat_id')
      .notNull()
      .references(() => chat.id, { onDelete: 'cascade' }),
    kind: chatContextKind('kind').notNull(),
    resourceId: text('resource_id').notNull(),
    label: text('label').notNull(),
    metadata: jsonb('metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [
    index('chat_context_chat_id_idx').on(table.chatId),
    uniqueIndex('chat_context_chat_kind_resource_uidx').on(
      table.chatId,
      table.kind,
      table.resourceId
    )
  ]
);

const chatMessage = pgTable(
  'chat_message',
  {
    id: text('id').notNull(),
    chatId: text('chat_id')
      .notNull()
      .references(() => chat.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    role: chatMessageRole('role').notNull(),
    parts: jsonb('parts').$type<Array<Record<string, unknown>>>().notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [
    primaryKey({ columns: [table.chatId, table.id] }),
    uniqueIndex('chat_message_chat_id_position_uidx').on(table.chatId, table.position),
    index('chat_message_chat_id_idx').on(table.chatId)
  ]
);

const chatCompactionStatus = pgEnum('chat_compaction_status', ['pending', 'completed', 'failed']);

// A native provider checkpoint that replaces model input for chat_message rows at or before
// covered_position. Original chat_message rows stay unchanged for the transcript and evidence.
const chatCompaction = pgTable(
  'chat_compaction',
  {
    id: text('id').primaryKey(),
    chatId: text('chat_id')
      .notNull()
      .references(() => chat.id, { onDelete: 'cascade' }),
    status: chatCompactionStatus('status').notNull().default('pending'),
    coveredMessageId: text('covered_message_id').notNull(),
    coveredPosition: integer('covered_position').notNull(),
    format: text('format').notNull(),
    provider: text('provider').notNull(),
    modelId: text('model_id').notNull(),
    // Canonical provider response messages (AI SDK ModelMessage[]), replayed intact.
    messages: jsonb('messages').$type<Array<Record<string, unknown>>>(),
    usage: jsonb('usage').$type<Record<string, unknown>>(),
    error: text('error'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at')
  },
  (table) => [
    index('chat_compaction_chat_id_status_position_idx').on(
      table.chatId,
      table.status,
      table.coveredPosition
    ),
    check(
      'chat_compaction_completed_messages_check',
      sql`${table.status} <> 'completed' OR ${table.messages} IS NOT NULL`
    )
  ]
);

// At most one Scout run may write a chat at a time. The owner renews expires_at while it
// streams and must still hold run_id when it persists.
const chatRunLease = pgTable('chat_run_lease', {
  chatId: text('chat_id')
    .primaryKey()
    .references(() => chat.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull()
});

export {
  chat,
  chatCompaction,
  chatCompactionStatus,
  chatContext,
  chatContextKind,
  chatMessage,
  chatMessageRole,
  chatRunLease
};
