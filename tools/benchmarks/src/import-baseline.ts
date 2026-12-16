import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { suiteRunsDir, toolRoot } from './runtime/metrics';

const DEFAULT_BASELINE_COMMIT = '1c159c8';
const repoRoot = resolve(toolRoot, '../..');

const BASELINE_FILES: Record<string, { gitPath: string; localPath: string }[]> = {
  'metric-history': [
    {
      gitPath: 'apps/app/bench/metric-history/results/before-rerun.json',
      localPath: 'before-rerun.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/before-rerun.outputs.json',
      localPath: 'before-rerun.outputs.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/before-fx.outputs.json',
      localPath: 'before-fx.outputs.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/before-moving.json',
      localPath: 'before-moving.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/before-253.outputs.json',
      localPath: 'before-253.outputs.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/v5-nocache.json',
      localPath: 'v5-nocache.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/v7-final-nocache.json',
      localPath: 'v7-final-nocache.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/v7-final-nocache.outputs.json',
      localPath: 'v7-final-nocache.outputs.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/results/v7-253.json',
      localPath: 'v7-253.json'
    },
    {
      gitPath: 'apps/app/bench/metric-history/baseline/metric-query.before.ts.txt',
      localPath: 'baseline/metric-query.before.ts.txt'
    }
  ],
  'metric-definitions': [
    {
      gitPath: 'apps/app/bench/metric-history/results/definition.json',
      localPath: 'definition.json'
    }
  ],
  'metric-view-lookups': [
    {
      gitPath: 'apps/app/bench/metric-view-lookups/results/before.json',
      localPath: 'before.json'
    },
    {
      gitPath: 'apps/app/bench/metric-view-lookups/results/before.outputs.json',
      localPath: 'before.outputs.json'
    },
    {
      gitPath: 'apps/app/bench/metric-view-lookups/results/after.json',
      localPath: 'after.json'
    },
    {
      gitPath: 'apps/app/bench/metric-view-lookups/results/after.outputs.json',
      localPath: 'after.outputs.json'
    }
  ]
};

const importBaselines = async (options: { commit?: string; suite?: string; outDir?: string }) => {
  const commit = options.commit ?? DEFAULT_BASELINE_COMMIT;
  const targetSuites =
    !options.suite || options.suite === 'all' ? Object.keys(BASELINE_FILES) : [options.suite];

  for (const suite of targetSuites) {
    if (!(suite in BASELINE_FILES)) {
      throw new Error(
        `Unknown baseline suite '${suite}'. Available: all, ${Object.keys(BASELINE_FILES).join(', ')}`
      );
    }
  }

  try {
    execFileSync('git', ['cat-file', '-e', `${commit}^{commit}`], {
      cwd: repoRoot,
      stdio: 'pipe'
    });
  } catch {
    throw new Error(
      `Git commit '${commit}' is not available in this checkout. Fetch full git history to import historical baselines.`
    );
  }

  let imported = 0;
  for (const suite of targetSuites) {
    const baseDir = options.outDir ? resolve(options.outDir, suite) : suiteRunsDir(suite);
    for (const file of BASELINE_FILES[suite]) {
      const content = execFileSync('git', ['show', `${commit}:${file.gitPath}`], {
        cwd: repoRoot,
        maxBuffer: 64 * 1024 * 1024
      });
      const dest = resolve(baseDir, file.localPath);
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, content);
      imported++;
    }
  }
  console.log(
    `[import-baseline] imported ${imported} baseline files from commit ${commit} into ${options.outDir ?? 'tools/benchmarks/runs/'}`
  );
};

export { DEFAULT_BASELINE_COMMIT, importBaselines };
