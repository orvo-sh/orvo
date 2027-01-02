// Preloaded with `node --import` so NAME_FILE variables are resolved before the app
// reads its environment. A variable set directly wins over its file.
import { readFileSync } from "node:fs";

const fileVariables = [
  "POSTGRES_URL",
  "CLICKHOUSE_URL",
  "ENCRYPTION_SECRET",
  "BETTER_AUTH_SECRET",
  "ORIGIN",
  "INGEST_BASE_URL",
];

for (const name of fileVariables) {
  const path = process.env[`${name}_FILE`];
  if (path && !process.env[name]?.trim()) {
    process.env[name] = readFileSync(path, "utf8").trim();
  }
}
