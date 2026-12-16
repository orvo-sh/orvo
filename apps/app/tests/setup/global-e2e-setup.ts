import type { FullConfig } from "@playwright/test";
import { startIngestServer } from "../helpers/ingest-server";
import {
  applyClickHouseMigrations,
  ensureTestBucket,
  getClickHouseTestClient,
  startAppServer,
  startClickHouseContainer,
  startMinioContainer,
  startPostgresContainer,
  applyPostgresMigrations,
  TEST_APP_ORIGIN,
  TEST_BUCKET,
} from "../helpers";
import { getDb } from "@repo/db";

type GlobalTestContainers = {
  postgres: Awaited<ReturnType<typeof startPostgresContainer>>;
  clickhouse: Awaited<ReturnType<typeof startClickHouseContainer>>;
  minio: Awaited<ReturnType<typeof startMinioContainer>>;
  appServer: Awaited<ReturnType<typeof startAppServer>>;
  ingest: Awaited<ReturnType<typeof startIngestServer>>;
};

const globalSetup = async (_config: FullConfig) => {
  // Keep the suites isolated even on a developer machine with provider credentials.
  process.env.OPENAI_API_KEY = "";
  process.env.STRIPE_SECRET_KEY = "";
  const postgresContainer = await startPostgresContainer();
  process.env.NODE_ENV = "test";
  process.env.MODE = "test";
  process.env.POSTGRES_URL = postgresContainer.getConnectionUri();

  const db = getDb(postgresContainer.getConnectionUri());
  await applyPostgresMigrations(db);

  const clickhouseContainer = await startClickHouseContainer();
  const clickhouseClient = getClickHouseTestClient(clickhouseContainer);
  await applyClickHouseMigrations(clickhouseClient);
  await clickhouseClient.close();
  process.env.CLICKHOUSE_URL = clickhouseContainer.getConnectionUrl();
  const nativeClickhouse = new URL(process.env.CLICKHOUSE_URL);
  nativeClickhouse.port = String(clickhouseContainer.getPort());
  process.env.ORVO_TEST_CLICKHOUSE_NATIVE_URL = nativeClickhouse
    .toString()
    .replace(/^http:/, "clickhouse:");

  process.env.ORIGIN = TEST_APP_ORIGIN;
  process.env.ENCRYPTION_SECRET =
    process.env.ENCRYPTION_SECRET ?? crypto.randomUUID();

  const minioContainer = await startMinioContainer();
  process.env.S3_ACCESS_KEY_ID = minioContainer.getUsername();
  process.env.S3_SECRET_ACCESS_KEY = minioContainer.getPassword();
  process.env.S3_ENDPOINT = minioContainer.getConnectionUrl();
  process.env.S3_REGION = "us-east-1";
  process.env.S3_BUCKET_NAME = TEST_BUCKET;
  process.env.CDN_BASE_URL = minioContainer.getConnectionUrl();
  await ensureTestBucket(minioContainer);

  // Docker bridge/veth changes can cancel Chromium module downloads with
  // ERR_NETWORK_CHANGED. Start every container before browser contexts exist.
  const ingest = await startIngestServer();
  process.env.ORVO_TEST_INGEST_URL = ingest.origin;
  const appServer = await startAppServer();

  (
    global as typeof globalThis & { __TESTCONTAINER__?: GlobalTestContainers }
  ).__TESTCONTAINER__ = {
    postgres: postgresContainer,
    clickhouse: clickhouseContainer,
    minio: minioContainer,
    appServer,
    ingest,
  };
};

export default globalSetup;
