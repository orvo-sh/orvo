import { AsyncLocalStorage } from 'node:async_hooks';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getClickHouseClient, type ClickHouse } from '@repo/clickhouse';
import { ClickHouseContainer } from '@testcontainers/clickhouse';

const runtimeDir = dirname(fileURLToPath(import.meta.url));
const clickhouseMigrationsDir = resolve(runtimeDir, '../../../../packages/clickhouse/migrations');

const DEFAULT_CLICKHOUSE_IMAGE = 'clickhouse/clickhouse-server:latest';

type RequestTrace = {
  tag: string;
  calls: number;
  queries: string[];
};

const requestStorage = new AsyncLocalStorage<RequestTrace>();

const splitStatements = (sql: string) =>
  sql
    .split(/^-- statement-breakpoint\s*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean);

const applyClickHouseMigrations = async (client: ClickHouse) => {
  await client.command({
    query: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version String,
        name String,
        applied_at DateTime DEFAULT now()
      )
      ENGINE = MergeTree
      ORDER BY version
    `
  });
  const appliedRows = await (
    await client.query({
      query: 'SELECT version FROM schema_migrations ORDER BY version',
      format: 'JSONEachRow'
    })
  ).json<{ version: string }>();
  const applied = new Set(appliedRows.map((row) => row.version));
  const files = (await readdir(clickhouseMigrationsDir))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) continue;
    const sql = await readFile(resolve(clickhouseMigrationsDir, file), 'utf8');
    for (const statement of splitStatements(sql)) {
      await client.command({ query: statement });
    }
    await client.insert({
      table: 'schema_migrations',
      values: [{ version, name: file }],
      format: 'JSONEachRow'
    });
  }
};

const dropClickHouseCaches = async (client: ClickHouse) => {
  for (const query of [
    'SYSTEM DROP MARK CACHE',
    'SYSTEM DROP UNCOMPRESSED CACHE',
    'SYSTEM DROP QUERY CONDITION CACHE',
    'SYSTEM DROP PRIMARY INDEX CACHE',
    'SYSTEM DROP QUERY CACHE',
    'SYSTEM DROP PAGE CACHE'
  ]) {
    await client.command({ query }).catch(() => undefined);
  }
};

const createTaggedClient = (
  client: ClickHouse,
  options: {
    noConditionCache?: boolean;
    debugFilter?: string;
    isInterrupted?: () => boolean;
  } = {}
): ClickHouse =>
  new Proxy(client, {
    get(target, property) {
      if (property === 'query') {
        return (params: { query: string; clickhouse_settings?: Record<string, unknown> }) => {
          if (options.isInterrupted?.()) {
            return new Promise(() => {});
          }
          const trace = requestStorage.getStore();
          if (trace) {
            trace.calls++;
            trace.queries.push(params.query);
          }
          const tag = trace?.tag ?? '';
          if (options.debugFilter && tag.includes(options.debugFilter)) {
            console.log(`SQL ${tag}\n${params.query}`);
          }
          return target.query({
            ...params,
            clickhouse_settings: {
              ...params.clickhouse_settings,
              ...(options.noConditionCache ? { use_query_condition_cache: 0 } : {}),
              ...(tag ? { log_comment: tag } : {})
            }
          } as never);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });

const traceRequest = <T>(
  tag: string,
  fn: () => Promise<T>
): Promise<{ value: T; calls: number; queries: string[] }> => {
  const trace: RequestTrace = { tag, calls: 0, queries: [] };
  return requestStorage.run(trace, async () => {
    const value = await fn();
    return { value, calls: trace.calls, queries: trace.queries };
  });
};

// Always starts an isolated disposable container; never uses configured DB URLs.
const withDisposableClickHouse = async <T>(
  options: { image?: string; noConditionCache?: boolean; debugFilter?: string },
  fn: (ctx: {
    client: ClickHouse;
    tagged: ClickHouse;
    version: string;
    image: string;
  }) => Promise<T>
): Promise<T> => {
  const image = options.image || DEFAULT_CLICKHOUSE_IMAGE;
  let container: Awaited<ReturnType<ClickHouseContainer['start']>> | null = null;
  let client: ClickHouse | null = null;
  let interruptedSignal: NodeJS.Signals | null = null;
  let stopPromise: Promise<void> | null = null;

  const stopResources = (bestEffort: boolean) => {
    if (stopPromise) return stopPromise;
    stopPromise = (async () => {
      const errors: string[] = [];
      if (client) {
        try {
          await client.close();
        } catch (error) {
          errors.push(`client close: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (container) {
        try {
          await container.stop();
        } catch (error) {
          errors.push(`container stop: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (errors.length) {
        const message = `[clickhouse] cleanup failed: ${errors.join('; ')}`;
        console.error(message);
        if (!bestEffort) throw new Error(message);
      }
    })();
    return stopPromise;
  };

  const onSignal = (signal: NodeJS.Signals) => {
    interruptedSignal = signal;
    if (container || client) {
      void stopResources(true).finally(() => {
        process.exit(signal === 'SIGINT' ? 130 : 143);
      });
    }
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  let bodyFailed = false;
  try {
    container = await new ClickHouseContainer(image)
      .withDatabase('orvo')
      .withUsername('default')
      .withPassword('password')
      .start();
    if (interruptedSignal) {
      const exitCode = interruptedSignal === 'SIGINT' ? 130 : 143;
      await stopResources(true);
      process.exit(exitCode);
    }
    client = getClickHouseClient({ url: container.getConnectionUrl() });
    await applyClickHouseMigrations(client);
    const versionRows = await (
      await client.query({
        query: 'SELECT version() AS v',
        format: 'JSONEachRow'
      })
    ).json<{ v: string }>();
    const tagged = createTaggedClient(client, {
      noConditionCache: options.noConditionCache,
      debugFilter: options.debugFilter,
      isInterrupted: () => interruptedSignal !== null
    });
    return await fn({
      client,
      tagged,
      version: versionRows[0]?.v ?? 'unknown',
      image
    });
  } catch (error) {
    bodyFailed = true;
    throw error;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    if (container || client) {
      await stopResources(bodyFailed || interruptedSignal !== null);
    }
  }
};

export {
  DEFAULT_CLICKHOUSE_IMAGE,
  applyClickHouseMigrations,
  clickhouseMigrationsDir,
  createTaggedClient,
  dropClickHouseCaches,
  traceRequest,
  withDisposableClickHouse
};
