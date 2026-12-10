import { index, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

import { app } from './app.schema.js';

const deploymentStatus = pgEnum('deployment_status', [
  'in_progress',
  'success',
  'failed',
  'rolled_back',
]);

const deployment = pgTable(
  'deployment',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => app.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    service: text('service').notNull(),
    environment: text('environment').notNull(),
    version: text('version').notNull(),
    commitSha: text('commit_sha'),
    commitMessage: text('commit_message'),
    repositoryUrl: text('repository_url'),
    author: text('author'),
    authorAvatarUrl: text('author_avatar_url'),
    status: deploymentStatus('status').notNull().default('success'),
    deployedAt: timestamp('deployed_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('deployment_app_idempotency_uidx').on(
      table.appId,
      table.idempotencyKey,
    ),
    index('deployment_app_deployed_at_idx').on(
      table.appId,
      table.deployedAt,
      table.id,
    ),
    index('deployment_app_service_env_deployed_at_idx').on(
      table.appId,
      table.service,
      table.environment,
      table.deployedAt,
    ),
  ],
);

export { deployment, deploymentStatus };
