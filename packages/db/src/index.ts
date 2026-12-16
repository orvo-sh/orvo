import { drizzle } from 'drizzle-orm/node-postgres';
import { readFileSync } from 'node:fs';
import pg from 'pg';
export { and, asc, count, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';

import * as schema from './schema/index.js';

const createDb = (databaseUrl: string) => drizzle(getDbClient(databaseUrl), { schema });

type Database = ReturnType<typeof createDb>;
export type DB = Database;
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

const clients = new Map<string, pg.Pool>();
const databases = new Map<string, Database>();

const getPostgresConnectionString = (databaseUrl: string) => {
  const url = new URL(databaseUrl);

  url.searchParams.delete('sslrootcert');
  url.searchParams.delete('sslmode');
  url.searchParams.delete('uselibpqcompat');

  return url.toString();
};

const getPostgresSsl = (databaseUrl: string): pg.PoolConfig['ssl'] => {
  const url = new URL(databaseUrl);
  const sslRootCertPath = url.searchParams.get('sslrootcert');

  if (!sslRootCertPath || sslRootCertPath === 'system') {
    return undefined;
  }

  const sslMode = url.searchParams.get('sslmode');

  return {
    ca: readFileSync(sslRootCertPath, 'utf8'),
    rejectUnauthorized: sslMode !== 'require'
  };
};

export const getDbClient = (databaseUrl: string) => {
  let client = clients.get(databaseUrl);

  if (!client) {
    // node-postgres is covered by OpenTelemetry's pg instrumentation, so app queries
    // appear as database spans (and on the service map) without hand-written spans.
    client = new pg.Pool({
      connectionString: getPostgresConnectionString(databaseUrl),
      ssl: getPostgresSsl(databaseUrl)
    });
    // An idle client can fail (e.g. a server restart). Without a listener the pool
    // re-emits it as an unhandled 'error' event and crashes the process; the pool
    // discards that client and opens a new one on the next query.
    client.on('error', (error) => {
      console.error('[db] idle PostgreSQL client error', error.message);
    });
    clients.set(databaseUrl, client);
  }

  return client;
};

export const getDb = (databaseUrl: string) => {
  let database = databases.get(databaseUrl);

  if (!database) {
    database = createDb(databaseUrl);
    databases.set(databaseUrl, database);
  }

  return database;
};

export { schema };
