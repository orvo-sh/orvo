import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { stopAppServer, waitForServer } from "./app-server";

const findPort = async () =>
  new Promise<number>((resolve, reject) => {
    const listener = createServer().once("error", reject);
    listener.listen(0, "127.0.0.1", () => {
      const address = listener.address();
      listener.close((error) => {
        if (error) reject(error);
        else if (address && typeof address !== "string") resolve(address.port);
        else
          reject(new Error("Could not allocate a loopback port for Go ingest"));
      });
    });
  });

const startIngestServer = async () => {
  const postgres = process.env.POSTGRES_URL;
  const clickhouse = process.env.ORVO_TEST_CLICKHOUSE_NATIVE_URL;
  if (!postgres || !clickhouse)
    throw new Error(
      "Go ingest tests require disposable containers from Playwright global setup",
    );

  const scratch = await mkdtemp(join(tmpdir(), "orvo-e2e-ingest-"));
  const binary = join(
    scratch,
    process.platform === "win32" ? "ingest.exe" : "ingest",
  );
  const port = await findPort();
  const origin = `http://127.0.0.1:${port}`;
  try {
    await promisify(execFile)("go", ["build", "-o", binary, "./cmd/ingest"], {
      cwd: fileURLToPath(new URL("../../../ingest", import.meta.url)),
      timeout: 90_000,
    });
  } catch (error) {
    await rm(scratch, { recursive: true, force: true });
    throw error;
  }

  const child = spawn(binary, [], {
    env: {
      ...process.env,
      POSTGRES_URL: postgres,
      CLICKHOUSE_URL: clickhouse,
      ENVIRONMENT: "test",
      INGEST_HTTP_HOST: "127.0.0.1",
      INGEST_HTTP_PORT: String(port),
      INGEST_WORKER_LOGS_BATCH_SIZE: "1",
      INGEST_WORKER_FLUSH_INTERVAL: "50ms",
      OTEL_ENDPOINT: "",
      OTEL_INGESTION_KEY: "",
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  child.stderr?.on("data", (chunk) => process.stderr.write(chunk));
  const stop = async () => {
    await stopAppServer(child);
    await rm(scratch, { recursive: true, force: true });
  };

  try {
    await Promise.race([
      waitForServer(`${origin}/health`, child),
      new Promise<never>((_, reject) => child.once("error", reject)),
    ]);
    return { origin, stop };
  } catch (error) {
    await stop();
    throw error;
  }
};

export { startIngestServer };
