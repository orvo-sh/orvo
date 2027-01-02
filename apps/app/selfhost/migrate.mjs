// Applies every pending Postgres and ClickHouse migration, then exits. The image build
// copies both migration histories next to this file.
import { fileURLToPath } from "node:url";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.POSTGRES_URL,
  max: 1,
});
try {
  await migrate(drizzle(pool), {
    migrationsFolder: fileURLToPath(new URL("./postgres", import.meta.url)),
  });
  console.log("Postgres is up to date");
} finally {
  await pool.end();
}

await import("./clickhouse/scripts/db-migrate.mjs");
console.log("ClickHouse is up to date");
