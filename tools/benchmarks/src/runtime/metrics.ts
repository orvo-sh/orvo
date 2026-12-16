import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const runtimeDir = dirname(fileURLToPath(import.meta.url));
const toolRoot = resolve(runtimeDir, '../..');
const repoRoot = resolve(toolRoot, '../..');
const defaultRunsDir = resolve(toolRoot, 'runs');

const SAFE_LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const validateLabel = (value: string, flagName: string) => {
  if (!SAFE_LABEL_RE.test(value) || value.includes('..')) {
    throw new Error(
      `Invalid ${flagName} '${value}'. Use 1-64 characters matching [A-Za-z0-9._-], starting with a letter or digit, without '..'.`
    );
  }
  return value;
};

const defaultRunLabel = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
  return `run-${stamp}-${randomBytes(2).toString('hex')}`;
};

const assertWritableLabel = (outDir: string, label: string, overwrite = false) => {
  if (overwrite) return;
  const existing = [`${label}.json`, `${label}.outputs.json`, `${label}.output-comparison.json`]
    .map((file) => resolve(outDir, file))
    .filter((path) => existsSync(path));
  if (existing.length) {
    throw new Error(
      `Run label '${label}' already exists (${existing[0]}). Choose a new --label or pass --overwrite.`
    );
  }
};

const assertBaselineOutputsExist = (outDir: string, label: string, flagName: string) => {
  const path = resolve(outDir, `${label}.outputs.json`);
  if (!existsSync(path)) {
    throw new Error(
      `Missing ${flagName} baseline outputs: ${path}. Run 'pnpm bench import-baseline' or record '${label}' first.`
    );
  }
};

const collectProvenance = (info: { clickhouseImage: string; clickhouseVersion: string }) => {
  let gitCommit = 'unknown';
  let gitDirty: boolean | null = null;
  try {
    gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    const status = execFileSync('git', ['status', '--porcelain'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    gitDirty = status.trim().length > 0;
  } catch {
    // Non-git environment; keep unknown provenance fields without failing run.
  }
  const cpuList = cpus();
  return {
    timestamp: new Date().toISOString(),
    gitCommit,
    gitDirty,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpuModel: cpuList[0]?.model ?? 'unknown',
    cpuCount: cpuList.length,
    clickhouseImage: info.clickhouseImage,
    clickhouseVersion: info.clickhouseVersion
  };
};

const suiteRunsDir = (suite: string, baseDir = defaultRunsDir) => resolve(baseDir, suite);

const readJson = async <T = unknown>(path: string): Promise<T> =>
  JSON.parse(await readFile(path, 'utf8')) as T;

const writeJson = async (path: string, value: unknown, compact = false) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, compact ? 1 : 2)}\n`, 'utf8');
};

const stats = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    n: values.length,
    mean: +mean.toFixed(3),
    median: +pick(0.5).toFixed(1),
    p95: +pick(0.95).toFixed(1),
    min: +sorted[0].toFixed(1),
    max: +sorted.at(-1)!.toFixed(1),
    stddev: +Math.sqrt(
      values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
    ).toFixed(3)
  };
};

// Only ordering that comes from unordered ClickHouse GROUP BY output is normalized.
const canonical = (value: unknown): unknown => {
  if (!value || typeof value !== 'object') return value;
  const result = structuredClone(value) as {
    data?: {
      series?: { name: string }[];
      facets?: Record<string, { value: string }[]>;
    };
  };
  result.data?.series?.sort((a, b) => a.name.localeCompare(b.name));
  for (const key of ['services', 'environments']) {
    result.data?.facets?.[key]?.sort((a, b) => a.value.localeCompare(b.value));
  }
  return result;
};

// Strict exact canonical comparison. Reports mismatched, missing, and extra keys.
const compareExactOutputs = (
  baseline: Record<string, unknown>,
  candidate: Record<string, unknown>
) => {
  const mismatched: string[] = [];
  const extra: string[] = [];
  for (const name of Object.keys(candidate)) {
    if (!(name in baseline)) {
      extra.push(name);
      continue;
    }
    if (JSON.stringify(baseline[name]) !== JSON.stringify(candidate[name])) {
      mismatched.push(name);
    }
  }
  const missing = Object.keys(baseline).filter((name) => !(name in candidate));
  return {
    scenarios: Object.keys(candidate).length,
    mismatched,
    missing,
    extra,
    ok: mismatched.length === 0 && missing.length === 0 && extra.length === 0
  };
};

export {
  assertBaselineOutputsExist,
  assertWritableLabel,
  canonical,
  collectProvenance,
  compareExactOutputs,
  defaultRunLabel,
  defaultRunsDir,
  readJson,
  stats,
  suiteRunsDir,
  toolRoot,
  validateLabel,
  writeJson
};
