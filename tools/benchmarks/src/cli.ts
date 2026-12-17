import { resolve } from 'node:path';

import { DEFAULT_BASELINE_COMMIT, importBaselines } from './import-baseline';
import { compareRuns } from './report';
import { defaultRunLabel, validateLabel } from './runtime/metrics';
import { SUITES, findSuite } from './suites';
import { runDashboardPanelsSuite, type DashboardPanelsProfile } from './suites/dashboard-panels';
import { runIngestDeliverySuite } from './suites/ingest-delivery';
import { runMetricDefinitionsSuite } from './suites/metric-definitions';
import { runMetricHistorySuite, type MetricHistoryProfile } from './suites/metric-history';
import { runMetricViewLookupsSuite } from './suites/metric-view-lookups';
import { runTracesSuite, type TracesProfile } from './suites/traces';

const USAGE = `Orvo Benchmark CLI (@orvo/benchmarks)

Usage:
  pnpm bench --help
  pnpm bench list
  pnpm bench run <suite> [options]
  pnpm bench compare <suite> <before-label> <after-label> [options]
  pnpm bench import-baseline [options]

Suites:
${SUITES.map((s) => `  ${s.name.padEnd(20)} ${s.description}\n${' '.repeat(22)}profiles: ${s.profiles.join(', ')} (default: ${s.defaultProfile})`).join('\n')}

Run options:
  --label <name>              Run label for output files (default: unique run-YYYYMMDD-HHMMSS-<hex>)
  --overwrite                 Allow overwriting an existing run label (never allows self-comparison)
  --profile <name>            Suite profile (see suite list above)
  --compare <label>           Strict exact output comparison against saved baseline label
  --compare-fixtures <label>  Optional fixtures baseline label (e.g. before-fx)
  --image <docker-image>      ClickHouse image (default: clickhouse/clickhouse-server:latest)
  --only <substring>          Filter perf scenarios by substring (metric-history, traces)
  --debug <substring>         Print SQL for matching correctness scenarios
  --fixed-warm                Disable moving warm windows (moving windows enabled by default)
  --allow-condition-cache     Allow ClickHouse query condition cache (disabled by default)
  --warmup <n>                Warmup iterations (non-negative integer)
  --samples <n>               Warm timed samples (positive integer)
  --cold <n>                  Cold timed samples (non-negative integer)
  --concurrency <n>           Concurrent request workers (positive integer)
  --concurrency-rounds <n>    Concurrent rounds (positive integer)
  --out-dir <path>            Override output directory (default: tools/benchmarks/runs/<suite>)
  --verbose                   Print service warning/error logs
  --ingest-ref <git-ref>      Build the writer from this ref with the current harness (ingest-delivery)

Compare options:
  --fixtures <label>          Optional fixtures baseline label (e.g. before-fx)
  --out <path>                Write Markdown report to file instead of stdout
  --out-dir <path>            Override runs directory
  --metrics-only              Compare perf JSON without requiring .outputs.json

Import-baseline options:
  --commit <sha>              Git commit holding historical baselines (default: ${DEFAULT_BASELINE_COMMIT})
  --suite <name|all>          Suite to import (default: all)
  --out-dir <path>            Override destination runs root
`;

const parseArgs = (argv: string[]) => {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();

  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (token === '--') continue;
    if (!token.startsWith('-')) {
      positionals.push(token);
      continue;
    }
    if (token === '-h' || token === '--help') {
      flags.set('help', true);
      continue;
    }
    if (!token.startsWith('--')) {
      throw new Error(`Unknown short flag '${token}'. Run with --help.`);
    }
    const eqIndex = token.indexOf('=');
    if (eqIndex !== -1) {
      flags.set(token.slice(2, eqIndex), token.slice(eqIndex + 1));
      continue;
    }
    const name = token.slice(2);
    const booleanFlags = new Set([
      'overwrite',
      'fixed-warm',
      'allow-condition-cache',
      'verbose',
      'metrics-only',
      'help'
    ]);
    if (booleanFlags.has(name)) {
      flags.set(name, true);
      continue;
    }
    const knownValueFlags = new Set([
      'label',
      'profile',
      'compare',
      'compare-fixtures',
      'image',
      'only',
      'debug',
      'warmup',
      'samples',
      'cold',
      'concurrency',
      'concurrency-rounds',
      'out-dir',
      'fixtures',
      'out',
      'commit',
      'suite',
      'ingest-ref'
    ]);
    if (!knownValueFlags.has(name)) {
      throw new Error(`Unknown flag '--${name}'. Run with --help.`);
    }
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`Flag '--${name}' requires a value.`);
    }
    flags.set(name, next);
    index++;
  }
  return { positionals, flags };
};

const assertAllowedFlags = (flags: Map<string, string | boolean>, allowed: string[]) => {
  const allowedSet = new Set(allowed);
  for (const key of flags.keys()) {
    if (!allowedSet.has(key)) {
      throw new Error(`Unknown flag '--${key}'. Run with --help.`);
    }
  }
};

const getString = (flags: Map<string, string | boolean>, name: string) => {
  const value = flags.get(name);
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Flag '--${name}' must be a non-empty string.`);
  }
  return value;
};

const resolveUserPath = (value: string | undefined) =>
  value ? resolve(process.env.INIT_CWD ?? process.cwd(), value) : undefined;

const getInt = (flags: Map<string, string | boolean>, name: string, min: number) => {
  const raw = getString(flags, name);
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Flag '--${name}' must be an integer >= ${min}.`);
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < min) {
    throw new Error(`Flag '--${name}' must be an integer >= ${min}.`);
  }
  return parsed;
};

const main = async () => {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const command = positionals[0];

  if (flags.has('help') || !command || command === 'help') {
    process.stdout.write(USAGE);
    return;
  }

  if (command === 'list') {
    assertAllowedFlags(flags, []);
    if (positionals.length > 1) {
      throw new Error(`Unexpected argument '${positionals[1]}' for 'list'.`);
    }
    for (const suite of SUITES) {
      console.log(`${suite.name}  [profiles: ${suite.profiles.join(', ')}]  ${suite.description}`);
    }
    return;
  }

  if (command === 'import-baseline') {
    assertAllowedFlags(flags, ['commit', 'suite', 'out-dir']);
    if (positionals.length > 1) {
      throw new Error(`Unexpected argument '${positionals[1]}' for 'import-baseline'.`);
    }
    await importBaselines({
      commit: getString(flags, 'commit'),
      suite: getString(flags, 'suite'),
      outDir: resolveUserPath(getString(flags, 'out-dir'))
    });
    return;
  }

  if (command === 'compare') {
    assertAllowedFlags(flags, ['fixtures', 'out', 'out-dir', 'metrics-only']);
    const [, suiteName, before, after, extraArg] = positionals;
    if (!suiteName || !before || !after || extraArg) {
      throw new Error(
        'Usage: pnpm bench compare <suite> <before-label> <after-label> [--fixtures <label>] [--out <path>]'
      );
    }
    if (!findSuite(suiteName)) {
      throw new Error(
        `Unknown suite '${suiteName}'. Run 'pnpm bench list' to see available suites.`
      );
    }
    const result = await compareRuns({
      suite: suiteName,
      before: validateLabel(before, '<before-label>'),
      after: validateLabel(after, '<after-label>'),
      fixtures: getString(flags, 'fixtures')
        ? validateLabel(getString(flags, 'fixtures')!, '--fixtures')
        : undefined,
      outFile: resolveUserPath(getString(flags, 'out')),
      outDir: resolveUserPath(getString(flags, 'out-dir')),
      metricsOnly: flags.get('metrics-only') === true
    });
    if (!result.ok) process.exit(1);
    return;
  }

  if (command === 'run') {
    assertAllowedFlags(flags, [
      'label',
      'overwrite',
      'profile',
      'compare',
      'compare-fixtures',
      'image',
      'only',
      'debug',
      'fixed-warm',
      'allow-condition-cache',
      'warmup',
      'samples',
      'cold',
      'concurrency',
      'concurrency-rounds',
      'out-dir',
      'verbose',
      'ingest-ref'
    ]);
    const [, suiteName, extraArg] = positionals;
    if (!suiteName || extraArg) {
      throw new Error('Usage: pnpm bench run <suite> [options]');
    }
    const suite = findSuite(suiteName);
    if (!suite) {
      throw new Error(
        `Unknown suite '${suiteName}'. Run 'pnpm bench list' to see available suites.`
      );
    }
    if (flags.has('ingest-ref') && suite.name !== 'ingest-delivery') {
      throw new Error(`--ingest-ref is only supported for suite 'ingest-delivery'.`);
    }
    const profile = getString(flags, 'profile') ?? suite.defaultProfile;
    if (!suite.profiles.includes(profile)) {
      throw new Error(
        `Invalid profile '${profile}' for suite '${suite.name}'. Allowed: ${suite.profiles.join(', ')}`
      );
    }
    const rawLabel = getString(flags, 'label');
    const label = rawLabel ? validateLabel(rawLabel, '--label') : defaultRunLabel();
    const compare = getString(flags, 'compare')
      ? validateLabel(getString(flags, 'compare')!, '--compare')
      : undefined;
    const compareFixtures = getString(flags, 'compare-fixtures')
      ? validateLabel(getString(flags, 'compare-fixtures')!, '--compare-fixtures')
      : undefined;
    const overwrite = flags.get('overwrite') === true;
    const noConditionCache = flags.get('allow-condition-cache') !== true;

    let ok = false;
    if (suite.name === 'metric-history') {
      ({ ok } = await runMetricHistorySuite({
        label,
        profile: profile as MetricHistoryProfile,
        overwrite,
        compare,
        compareFixtures,
        image: getString(flags, 'image'),
        only: getString(flags, 'only'),
        debug: getString(flags, 'debug'),
        fixedWarm: flags.get('fixed-warm') === true,
        noConditionCache,
        warmup: getInt(flags, 'warmup', 0),
        samples: getInt(flags, 'samples', 1),
        coldSamples: getInt(flags, 'cold', 0),
        concurrency: getInt(flags, 'concurrency', 1),
        concurrencyRounds: getInt(flags, 'concurrency-rounds', 1),
        outDir: resolveUserPath(getString(flags, 'out-dir')),
        verbose: flags.get('verbose') === true
      }));
    } else if (suite.name === 'metric-definitions') {
      if (compare || compareFixtures) {
        throw new Error(`--compare is not supported for suite '${suite.name}'.`);
      }
      ({ ok } = await runMetricDefinitionsSuite({
        label,
        profile: profile as 'full' | 'smoke',
        overwrite,
        image: getString(flags, 'image'),
        samples: getInt(flags, 'samples', 1),
        noConditionCache,
        outDir: resolveUserPath(getString(flags, 'out-dir'))
      }));
    } else if (suite.name === 'traces') {
      if (compareFixtures) {
        throw new Error(`--compare-fixtures is only supported for suite 'metric-history'.`);
      }
      ({ ok } = await runTracesSuite({
        label,
        profile: profile as TracesProfile,
        overwrite,
        compare,
        image: getString(flags, 'image'),
        only: getString(flags, 'only'),
        fixedWarm: flags.get('fixed-warm') === true,
        noConditionCache,
        warmup: getInt(flags, 'warmup', 0),
        samples: getInt(flags, 'samples', 1),
        coldSamples: getInt(flags, 'cold', 0),
        concurrency: getInt(flags, 'concurrency', 1),
        concurrencyRounds: getInt(flags, 'concurrency-rounds', 1),
        outDir: resolveUserPath(getString(flags, 'out-dir')),
        verbose: flags.get('verbose') === true
      }));
    } else if (suite.name === 'ingest-delivery') {
      if (compareFixtures) {
        throw new Error(`--compare-fixtures is only supported for suite 'metric-history'.`);
      }
      ({ ok } = await runIngestDeliverySuite({
        label,
        profile: profile as 'full' | 'smoke',
        overwrite,
        compare,
        image: getString(flags, 'image'),
        only: getString(flags, 'only'),
        outDir: resolveUserPath(getString(flags, 'out-dir')),
        verbose: flags.get('verbose') === true,
        ingestRef: getString(flags, 'ingest-ref')
      }));
    } else if (suite.name === 'dashboard-panels') {
      if (compareFixtures) {
        throw new Error(`--compare-fixtures is only supported for suite 'metric-history'.`);
      }
      ({ ok } = await runDashboardPanelsSuite({
        label,
        profile: profile as DashboardPanelsProfile,
        overwrite,
        compare,
        image: getString(flags, 'image'),
        only: getString(flags, 'only'),
        debug: getString(flags, 'debug'),
        fixedWarm: flags.get('fixed-warm') === true,
        noConditionCache,
        warmup: getInt(flags, 'warmup', 0),
        samples: getInt(flags, 'samples', 1),
        coldSamples: getInt(flags, 'cold', 0),
        concurrency: getInt(flags, 'concurrency', 1),
        concurrencyRounds: getInt(flags, 'concurrency-rounds', 1),
        outDir: resolveUserPath(getString(flags, 'out-dir')),
        verbose: flags.get('verbose') === true
      }));
    } else {
      if (compareFixtures) {
        throw new Error(`--compare-fixtures is only supported for suite 'metric-history'.`);
      }
      ({ ok } = await runMetricViewLookupsSuite({
        label,
        profile: profile as 'full' | 'smoke',
        overwrite,
        compare,
        image: getString(flags, 'image'),
        warmup: getInt(flags, 'warmup', 0),
        samples: getInt(flags, 'samples', 1),
        noConditionCache,
        outDir: resolveUserPath(getString(flags, 'out-dir')),
        verbose: flags.get('verbose') === true
      }));
    }
    if (!ok) process.exit(1);
    return;
  }

  throw new Error(`Unknown command '${command}'. Run with --help.`);
};

main().catch((error: unknown) => {
  console.error(`[bench] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
