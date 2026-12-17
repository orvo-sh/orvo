import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  assertBaselineOutputsExist,
  assertWritableLabel,
  collectProvenance,
  compareExactOutputs,
  readJson,
  suiteRunsDir,
  toolRoot,
  validateLabel,
  writeJson
} from '../runtime/metrics';

type IngestDeliveryOptions = {
  label: string;
  profile: 'full' | 'smoke';
  overwrite?: boolean;
  compare?: string;
  image?: string;
  only?: string;
  outDir?: string;
  verbose?: boolean;
  // Build the writer from this Git ref (with the current harness) to record a
  // baseline that is comparable with a candidate run on the same machine.
  ingestRef?: string;
};

type RawGoBenchReport = {
  profile: string;
  postgresImage: string;
  clickhouseImage: string;
  clickhouseVersion: string;
  natsImage: string;
  goVersion: string;
  postgresMaxConns: number;
  scenarios: Record<string, unknown>;
  outputs: Record<string, unknown>;
};

const runCommand = (
  cmd: string,
  args: string[],
  cwd: string,
  forwardStderr: boolean
): Promise<void> =>
  new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: ['ignore', 'pipe', forwardStderr ? 'inherit' : 'pipe']
    });
    let stderr = '';
    if (!forwardStderr && child.stderr) {
      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stderr += text;
        if (text.includes('[ingest-bench]')) process.stderr.write(text);
      });
    }
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${cmd} ${args.join(' ')} exited with code ${code}\n${stderr}`));
    });
  });

const captureCommand = (cmd: string, args: string[], cwd: string): Promise<string> =>
  new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (code === 0) resolvePromise(stdout.trim());
      else rejectPromise(new Error(`${cmd} ${args.join(' ')} exited with code ${code}\n${stderr}`));
    });
  });

// Export the ref's ingest app and migrations, then overlay the current harness.
const exportIngestRef = async (repoRoot: string, ref: string, tempDir: string) => {
  const commit = await captureCommand(
    'git',
    ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`],
    repoRoot
  );
  const srcDir = join(tempDir, 'src');
  await mkdir(srcDir);
  const archive = join(tempDir, 'ingest-ref.tar');
  await runCommand(
    'git',
    ['archive', '--output', archive, commit, 'apps/ingest', 'packages/db', 'packages/clickhouse'],
    repoRoot,
    false
  );
  await runCommand('tar', ['-xf', archive, '-C', srcDir], repoRoot, false);
  const harness = join(srcDir, 'apps/ingest/test/bench');
  await rm(harness, { recursive: true, force: true });
  await cp(resolve(repoRoot, 'apps/ingest/test/bench'), harness, { recursive: true });
  return { commit, ingestDir: join(srcDir, 'apps/ingest') };
};

const runIngestDeliverySuite = async (options: IngestDeliveryOptions) => {
  const label = validateLabel(options.label, '--label');
  const compareLabel = options.compare ? validateLabel(options.compare, '--compare') : undefined;
  if (compareLabel && compareLabel === label) {
    throw new Error(`Refusing self-comparison: --label and --compare are both '${label}'.`);
  }

  const outDir = options.outDir ?? suiteRunsDir('ingest-delivery');
  assertWritableLabel(outDir, label, options.overwrite);
  if (compareLabel) {
    assertBaselineOutputsExist(outDir, compareLabel, '--compare');
  }

  const repoRoot = resolve(toolRoot, '../..');
  const tempDir = await mkdtemp(join(tmpdir(), 'orvo-ingest-bench-'));
  let ingestDir = resolve(repoRoot, 'apps/ingest');
  let ingestCommit: string | undefined;
  const rawOutPath = join(tempDir, 'raw.json');
  const binPath = join(tempDir, 'ingest-bench');

  try {
    if (options.ingestRef) {
      ({ ingestDir, commit: ingestCommit } = await exportIngestRef(
        repoRoot,
        options.ingestRef,
        tempDir
      ));
      console.log(`[ingest-delivery] writer built from ${ingestCommit} with the current harness`);
    }
    await runCommand(
      'go',
      ['build', '-o', binPath, './test/bench'],
      ingestDir,
      Boolean(options.verbose)
    );
    const args = ['--profile', options.profile, '--out', rawOutPath];
    if (options.image) args.push('--clickhouse-image', options.image);
    if (options.only) args.push('--only', options.only);
    if (options.verbose) args.push('--verbose');

    await runCommand(binPath, args, ingestDir, Boolean(options.verbose));
    const raw = await readJson<RawGoBenchReport>(rawOutPath);

    const provenance = collectProvenance({
      clickhouseImage: raw.clickhouseImage,
      clickhouseVersion: raw.clickhouseVersion
    });

    const summary = {
      suite: 'ingest-delivery',
      label,
      profile: raw.profile,
      provenance,
      ...(ingestCommit ? { ingestCommit } : {}),
      clickhouse: raw.clickhouseVersion,
      postgresImage: raw.postgresImage,
      natsImage: raw.natsImage,
      goVersion: raw.goVersion,
      postgresMaxConns: raw.postgresMaxConns,
      scenarios: raw.scenarios
    };

    const runPath = resolve(outDir, `${label}.json`);
    const outputsPath = resolve(outDir, `${label}.outputs.json`);
    await writeJson(runPath, summary);
    await writeJson(outputsPath, raw.outputs, true);

    let ok = true;
    if (compareLabel) {
      const baselineOutputs = await readJson<Record<string, unknown>>(
        resolve(outDir, `${compareLabel}.outputs.json`)
      );
      const comparison = compareExactOutputs(baselineOutputs, raw.outputs);
      await writeJson(resolve(outDir, `${label}.output-comparison.json`), {
        baseline: compareLabel,
        candidate: label,
        ...comparison
      });
      ok = comparison.ok;
      console.log(
        `[ingest-delivery] exact state comparison vs ${compareLabel}: scenarios=${comparison.scenarios} mismatched=${comparison.mismatched.length} missing=${comparison.missing.length} extra=${comparison.extra.length}`
      );
      if (!ok) {
        console.error(
          `[ingest-delivery] FAILED exact state comparison: mismatched=${comparison.mismatched.join(', ')}`
        );
      }
    }

    console.log(`[ingest-delivery] wrote ${runPath}`);
    return { ok, runPath, outputsPath };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
};

export { runIngestDeliverySuite, type IngestDeliveryOptions };
