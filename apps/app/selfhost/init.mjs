// Runs once before the other self-hosted services: creates any missing secrets and
// writes the settings they share. Safe to run on every start.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { resolveSettings, secretVariables } from "./settings.mjs";

const directory = process.env.ORVO_CONFIG_DIR || "/config";

const readStored = async (file) => {
  try {
    return (await readFile(join(directory, file), "utf8")).trim();
  } catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
};

try {
  await mkdir(directory, { recursive: true });
  const stored = Object.fromEntries(
    await Promise.all(
      Object.keys(secretVariables).map(async (file) => [
        file,
        await readStored(file),
      ]),
    ),
  );
  const settings = resolveSettings(process.env, stored);
  for (const [file, value] of Object.entries(settings)) {
    const path = join(directory, file);
    // Each service runs as its own user, and only these containers mount the volume.
    await writeFile(`${path}.tmp`, `${value}\n`, { mode: 0o444 });
    await rename(`${path}.tmp`, path);
  }
  console.log(`Orvo is configured for ${settings.origin}`);
  console.log(`Send telemetry to ${settings["ingest-base-url"]}`);
} catch (error) {
  console.error(`Orvo could not start: ${error.message}`);
  process.exit(1);
}
