import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { GenericContainer } from "testcontainers";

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
  const writerPort = await findPort();
  const origin = `http://127.0.0.1:${port}`;
  try {
    await promisify(execFile)(
      "go",
      ["build", "-o", scratch + "/", "./cmd/ingest", "./cmd/telemetry-writer"],
      {
        cwd: fileURLToPath(new URL("../../../ingest", import.meta.url)),
        timeout: 90_000,
      },
    );
  } catch (error) {
    await rm(scratch, { recursive: true, force: true });
    throw error;
  }

  const broker = await new GenericContainer("nats:2.12.15-alpine")
    .withExposedPorts(4222)
    .withCommand(["-js", "-sd", "/data"])
    .start();
  const env = {
    ...process.env,
    POSTGRES_URL: postgres,
    CLICKHOUSE_URL: clickhouse,
    ENVIRONMENT: "test",
    INGEST_HTTP_HOST: "127.0.0.1",
    INGEST_HTTP_PORT: String(port),
    NATS_URL: `nats://${broker.getHost()}:${broker.getMappedPort(4222)}`,
    WRITER_HTTP_ADDR: `127.0.0.1:${writerPort}`,
    OTEL_ENDPOINT: "",
    OTEL_INGESTION_KEY: "",
  };
  const writerBinary = join(
    scratch,
    process.platform === "win32" ? "telemetry-writer.exe" : "telemetry-writer",
  );
  try {
    await promisify(execFile)(
      writerBinary,
      [
        "provision",
        fileURLToPath(
          new URL(
            "../../../ingest/config/telemetry.local.json",
            import.meta.url,
          ),
        ),
      ],
      { env, timeout: 60_000 },
    );
  } catch (error) {
    await broker.stop();
    await rm(scratch, { recursive: true, force: true });
    throw error;
  }
  const writer = spawn(
    join(
      scratch,
      process.platform === "win32"
        ? "telemetry-writer.exe"
        : "telemetry-writer",
    ),
    [],
    {
      env,
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  writer.stderr?.on("data", (chunk) => process.stderr.write(chunk));
  const child = spawn(binary, [], {
    env,
    stdio: ["ignore", "ignore", "pipe"],
  });
  child.stderr?.on("data", (chunk) => process.stderr.write(chunk));
  const stop = async () => {
    await stopAppServer(child);
    await stopAppServer(writer);
    await broker.stop();
    await rm(scratch, { recursive: true, force: true });
  };

  try {
    await Promise.race([
      waitForServer(`http://127.0.0.1:${writerPort}/ready`, writer),
      new Promise<never>((_, reject) => writer.once("error", reject)),
    ]);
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
