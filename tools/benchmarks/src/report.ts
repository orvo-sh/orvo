import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { compareExactOutputs, readJson, suiteRunsDir, validateLabel } from './runtime/metrics';

type CompareOptions = {
  suite: string;
  before: string;
  after: string;
  fixtures?: string;
  outDir?: string;
  outFile?: string;
  metricsOnly?: boolean;
};

const formatMb = (bytes: number) => (bytes / 1e6).toFixed(0);
const formatM = (rows: number) => `${(rows / 1e6).toFixed(2)}M`;
const formatX = (before: number, after: number) => `${(before / after).toFixed(1)}×`;

const compareRuns = async (options: CompareOptions) => {
  const beforeLabel = validateLabel(options.before, '<before-label>');
  const afterLabel = validateLabel(options.after, '<after-label>');
  const fixturesLabel = options.fixtures
    ? validateLabel(options.fixtures, '--fixtures')
    : undefined;
  const dir = options.outDir ?? suiteRunsDir(options.suite);
  const beforePath = resolve(dir, `${beforeLabel}.json`);
  const afterPath = resolve(dir, `${afterLabel}.json`);
  if (!existsSync(beforePath)) {
    throw new Error(`Missing baseline run file: ${beforePath}`);
  }
  if (!existsSync(afterPath)) {
    throw new Error(`Missing candidate run file: ${afterPath}`);
  }

  const before = await readJson<Record<string, unknown>>(beforePath);
  const after = await readJson<Record<string, unknown>>(afterPath);

  let comparison: ReturnType<typeof compareExactOutputs> | null = null;
  const beforeOutputsPath = resolve(dir, `${beforeLabel}.outputs.json`);
  const afterOutputsPath = resolve(dir, `${afterLabel}.outputs.json`);
  if (!options.metricsOnly) {
    if (!existsSync(beforeOutputsPath)) {
      throw new Error(
        `Missing baseline outputs: ${beforeOutputsPath} (pass --metrics-only to compare perf-only runs without output snapshots)`
      );
    }
    if (!existsSync(afterOutputsPath)) {
      throw new Error(
        `Missing candidate outputs: ${afterOutputsPath} (pass --metrics-only to compare perf-only runs without output snapshots)`
      );
    }
    const basePrimary = await readJson<Record<string, unknown>>(beforeOutputsPath);
    const baseFixtures = fixturesLabel
      ? await readJson<Record<string, unknown>>(resolve(dir, `${fixturesLabel}.outputs.json`))
      : {};
    const candidateOutputs = await readJson<Record<string, unknown>>(afterOutputsPath);
    comparison = compareExactOutputs({ ...basePrimary, ...baseFixtures }, candidateOutputs);
  }

  const lines: string[] = [];
  if (options.suite === 'metric-history' || options.suite === 'traces') {
    type PerfEntry = {
      queries: number;
      warm: { median: number; p95: number };
      cold: { median: number };
      warmServer?: {
        readRows: number;
        readBytes: number;
        maxQueryMemory: number;
        cpuMs?: number;
      };
      throughput?: {
        failures?: number;
        successfulRequestsPerSecond?: number;
        requestsPerSecond?: number;
      } | null;
    };
    const storage = (
      (options.suite === 'traces' ? after.parts : after.storage) as
        | { rows?: number; compressed?: string }[]
        | undefined
    )?.[0];
    const table = options.suite === 'traces' ? 'traces_raw' : 'metrics_raw';
    lines.push(
      `# ${options.suite === 'traces' ? 'Trace list and chart queries' : 'Metric history queries'}: ${options.before} vs ${options.after}`,
      '',
      `ClickHouse ${after.clickhouse} (disposable testcontainer), Node ${after.node}. ${storage?.rows ?? '?'} rows in ${table} (${storage?.compressed ?? '?'} compressed). Warm: ${after.warmup} warmup + ${after.samples} samples (moving=${Boolean(after.movingWarmWindows)}, conditionCacheDisabled=${Boolean(after.conditionCacheDisabled)}); cold: ${after.coldSamples} samples after dropping ClickHouse caches. Performance failures: ${after.performanceFailures ?? 0}.`,
      ''
    );
    if (comparison) {
      lines.push(
        `Strict full-response comparison: ${comparison.scenarios} scenarios, mismatched: ${comparison.mismatched.length ? comparison.mismatched.join(', ') : 'none'}, missing: ${comparison.missing.length}, extra: ${comparison.extra.length}. Baselines: ${options.before}${options.fixtures ? ` + ${options.fixtures} (fixtures)` : ''}.`,
        ''
      );
    } else {
      lines.push('Output comparison skipped (`--metrics-only` perf comparison).', '');
    }
    lines.push(
      '| Scenario | queries | warm median ms | cold median ms | read rows | read MB | peak query MB | CPU ms |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |'
    );
    const beforePerf = (before.perf ?? {}) as Record<string, PerfEntry>;
    const afterPerf = (after.perf ?? {}) as Record<string, PerfEntry>;
    for (const [name, b] of Object.entries(beforePerf)) {
      const a = afterPerf[name];
      if (!a) continue;
      const bs = b.warmServer;
      const as = a.warmServer;
      const cpu =
        bs?.cpuMs !== undefined && as?.cpuMs !== undefined
          ? `${bs.cpuMs.toFixed(0)}→${as.cpuMs.toFixed(0)}`
          : as?.cpuMs !== undefined
            ? as.cpuMs.toFixed(0)
            : 'n/a';
      lines.push(
        `| ${name} | ${b.queries}→${a.queries} | ${b.warm.median}→${a.warm.median} (${formatX(b.warm.median, a.warm.median)}) | ${b.cold.median}→${a.cold.median} | ${bs && as ? `${formatM(bs.readRows)}→${formatM(as.readRows)}` : 'n/a'} | ${bs && as ? `${formatMb(bs.readBytes)}→${formatMb(as.readBytes)}` : 'n/a'} | ${bs && as ? `${formatMb(bs.maxQueryMemory)}→${formatMb(as.maxQueryMemory)}` : 'n/a'} | ${cpu} |`
      );
    }
  } else if (options.suite === 'metric-view-lookups') {
    type ViewScenario = {
      success: boolean;
      queries: number;
      definitionLookups: number;
      ms: { median: number; p95: number };
    };
    lines.push(
      `# getMetricView lookups: ${options.before} vs ${options.after}`,
      '',
      `ClickHouse ${after.clickhouse} (disposable testcontainer), Node ${after.node}, warmup ${after.warmup}, samples ${after.samples}, bench rows/metric ${after.benchRowsPerMetric}.`,
      ''
    );
    if (comparison) {
      lines.push(
        `Strict full-response comparison: ${comparison.scenarios} scenarios, mismatched: ${comparison.mismatched.length ? comparison.mismatched.join(', ') : 'none'}, missing: ${comparison.missing.length}, extra: ${comparison.extra.length}.`,
        ''
      );
    }
    lines.push(
      '| Scenario | ok | queries b→a | def lookups b→a | median b→a (ms) | Δ median | p95 b→a (ms) |',
      '| --- | --- | --- | --- | --- | --- | --- |'
    );
    const beforeScenarios = (before.scenarios ?? {}) as Record<string, ViewScenario>;
    const afterScenarios = (after.scenarios ?? {}) as Record<string, ViewScenario>;
    for (const [name, b] of Object.entries(beforeScenarios)) {
      const a = afterScenarios[name];
      if (!a) continue;
      const pct = (((a.ms.median - b.ms.median) / b.ms.median) * 100).toFixed(1);
      lines.push(
        `| ${name} | ${b.success ? 'yes' : 'error'} | ${b.queries}→${a.queries} | ${b.definitionLookups}→${a.definitionLookups} | ${b.ms.median}→${a.ms.median} | ${pct}% | ${b.ms.p95}→${a.ms.p95} |`
      );
    }
  } else if (options.suite === 'ingest-delivery') {
    type IngestScenario = {
      mode: string;
      envelopes: number;
      rows: number;
      elapsedMs: number;
      envelopesPerSec: number;
      rowsPerSec: number;
      acceptedToQueryableMs?: { median: number; p95: number; max: number };
      peakQueueLagMsgs: number;
      deliveryErrors: number;
      redeliveries: number;
      clickhouse: { queries: number; partsCreated: number; cpuMs: number; peakMemoryBytes: number };
      postgres: { xactCommit: number; xactRollback: number; deadlocks: number; tupUpdated: number };
      writer: { cpuUserMs: number; cpuSysMs: number; peakHeapInuseBytes: number };
    };
    lines.push(
      `# Ingest telemetry delivery: ${options.before} vs ${options.after}`,
      '',
      `Go ${after.goVersion}, ClickHouse ${after.clickhouse} (HTTP), ${after.postgresImage} (maxConns=${after.postgresMaxConns}), ${after.natsImage} (JetStream file storage, \`sync_interval: always\`), profile \`${after.profile}\`.`,
      ''
    );
    if (comparison) {
      lines.push(
        `Strict exact state comparison (ClickHouse row counts & sorted ID SHA-256 digests, \`trace_metrics_1m\`, \`organization_usage\`, \`telemetry_delivery_receipt\`, \`app.*_first_received_at\`, zero stream residue): ${comparison.scenarios} scenarios, mismatched: ${comparison.mismatched.length ? comparison.mismatched.join(', ') : 'none'}, missing: ${comparison.missing.length}, extra: ${comparison.extra.length}.`,
        ''
      );
    } else {
      lines.push('Output comparison skipped (`--metrics-only` perf comparison).', '');
    }
    lines.push(
      '| Scenario | env/s b→a | rows/s b→a | elapsed ms b→a | a2q p50→p95 ms (b vs a) | CH queries b→a | CH parts b→a | PG deadlocks/errs b→a |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |'
    );
    const beforeScenarios = (before.scenarios ?? {}) as Record<string, IngestScenario>;
    const afterScenarios = (after.scenarios ?? {}) as Record<string, IngestScenario>;
    for (const [name, b] of Object.entries(beforeScenarios)) {
      const a = afterScenarios[name];
      if (!a) continue;
      const speedup = `${(a.envelopesPerSec / Math.max(b.envelopesPerSec, 0.01)).toFixed(2)}×`;
      const bLat = `${b.acceptedToQueryableMs?.median ?? 0}/${b.acceptedToQueryableMs?.p95 ?? 0}`;
      const aLat = `${a.acceptedToQueryableMs?.median ?? 0}/${a.acceptedToQueryableMs?.p95 ?? 0}`;
      lines.push(
        `| ${name} | ${b.envelopesPerSec}→${a.envelopesPerSec} (${speedup}) | ${b.rowsPerSec}→${a.rowsPerSec} | ${b.elapsedMs}→${a.elapsedMs} | ${bLat} → ${aLat} | ${b.clickhouse.queries}→${a.clickhouse.queries} | ${b.clickhouse.partsCreated}→${a.clickhouse.partsCreated} | ${b.postgres.deadlocks}/${b.deliveryErrors}→${a.postgres.deadlocks}/${a.deliveryErrors} |`
      );
    }
  } else if (options.suite === 'dashboard-panels') {
    type PanelPerfEntry = {
      queries: number;
      warm: { median: number; p95: number };
      cold: { median: number };
      warmServer?: {
        readRows: number;
        readBytes: number;
        resultRows: number;
        resultBytes: number;
        maxQueryMemory: number;
        cpuMs?: number;
      };
      throughput?: {
        failures?: number;
        successfulRequestsPerSecond?: number;
        latency?: { median: number; p95: number };
      } | null;
    };
    lines.push(
      `# Dashboard panel queries: ${options.before} vs ${options.after}`,
      '',
      `ClickHouse ${after.clickhouse} (disposable testcontainer), Node ${after.node}. Warm: ${after.warmup} warmup + ${after.samples} samples (moving=${Boolean(after.movingWarmWindows)}, conditionCacheDisabled=${Boolean(after.conditionCacheDisabled)}); cold: ${after.coldSamples} samples. Performance failures: ${after.performanceFailures ?? 0}.`,
      ''
    );
    if (comparison) {
      lines.push(
        `Strict full-response comparison: ${comparison.scenarios} scenarios, mismatched: ${comparison.mismatched.length ? comparison.mismatched.join(', ') : 'none'}, missing: ${comparison.missing.length}, extra: ${comparison.extra.length}.`,
        ''
      );
    } else {
      lines.push('Output comparison skipped (`--metrics-only` perf comparison).', '');
    }
    lines.push(
      '| Scenario | queries | warm median ms | cold median ms | read rows | result rows | peak query MB | CPU ms |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |'
    );
    const beforePerf = (before.perf ?? {}) as Record<string, PanelPerfEntry>;
    const afterPerf = (after.perf ?? {}) as Record<string, PanelPerfEntry>;
    for (const [name, b] of Object.entries(beforePerf)) {
      const a = afterPerf[name];
      if (!a) continue;
      const bs = b.warmServer;
      const as = a.warmServer;
      const cpu =
        bs?.cpuMs !== undefined && as?.cpuMs !== undefined
          ? `${bs.cpuMs.toFixed(0)}→${as.cpuMs.toFixed(0)}`
          : 'n/a';
      lines.push(
        `| ${name} | ${b.queries}→${a.queries} | ${b.warm.median}→${a.warm.median} (${formatX(b.warm.median, a.warm.median)}) | ${b.cold.median}→${a.cold.median} | ${bs && as ? `${formatM(bs.readRows)}→${formatM(as.readRows)}` : 'n/a'} | ${bs && as ? `${bs.resultRows}→${as.resultRows}` : 'n/a'} | ${bs && as ? `${formatMb(bs.maxQueryMemory)}→${formatMb(as.maxQueryMemory)}` : 'n/a'} | ${cpu} |`
      );
    }
  } else {
    throw new Error(`Compare report is not supported for suite '${options.suite}'.`);
  }

  const markdown = `${lines.join('\n')}\n`;
  if (options.outFile) {
    await mkdir(dirname(options.outFile), { recursive: true });
    await writeFile(options.outFile, markdown, 'utf8');
    console.log(`[compare] wrote ${options.outFile}`);
  } else {
    process.stdout.write(markdown);
  }

  const ok = comparison ? comparison.ok : true;
  if (!ok && comparison) {
    console.error(
      `[compare] FAILED strict exact comparison: mismatched=${comparison.mismatched.length}, missing=${comparison.missing.length}, extra=${comparison.extra.length}`
    );
  }
  return { ok, comparison, markdown };
};

export { compareRuns, type CompareOptions };
