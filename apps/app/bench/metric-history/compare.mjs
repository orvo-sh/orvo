// Usage (from apps/app): node bench/metric-history/compare.mjs before v4 [before-fx] > bench/metric-history/results/comparison.md
// Compares perf (latency + system.query_log) and full responses. The optional
// third argument is an original-code fixtures-only run used for fixture scenarios.
import { existsSync, readFileSync } from "node:fs";

const [beforeLabel = "before", afterLabel = "after", fixturesLabel] = process.argv.slice(2);
const load = (name) => JSON.parse(readFileSync(new URL(`./results/${name}.json`, import.meta.url)));
const before = load(beforeLabel);
const after = load(afterLabel);
const baseline = { ...load(`${beforeLabel}.outputs`), ...(fixturesLabel ? load(`${fixturesLabel}.outputs`) : {}) };
const outputs = load(`${afterLabel}.outputs`);
const mismatched = Object.keys(outputs).filter((name) => JSON.stringify(baseline[name]) !== JSON.stringify(outputs[name]));
const missing = Object.keys(outputs).filter((name) => !(name in baseline));
const mb = (bytes) => (bytes / 1e6).toFixed(0);
const m = (rows) => `${(rows / 1e6).toFixed(2)}M`;
const x = (a, b) => `${(a / b).toFixed(1)}×`;
const lines = [
  `# Metric history queries: ${beforeLabel} vs ${afterLabel}`,
  "",
  `ClickHouse ${after.clickhouse} (disposable testcontainer), Node ${after.node}. ${after.storage?.[0]?.rows} rows in metrics_raw (${after.storage?.[0]?.compressed} compressed). Warm: ${after.warmup} warmup + ${after.samples} samples; cold: ${after.coldSamples} samples after dropping ClickHouse mark/uncompressed/query-condition/page caches (OS page cache stays warm). Server metrics are the per-request sum over all queries from system.query_log (median request); memory is the largest single query.`,
  "",
  `Full-response comparison: ${Object.keys(outputs).length} scenarios (adversarial fixtures + large history), mismatched: ${mismatched.length ? mismatched.join(", ") : "none"}${missing.length ? `, without baseline: ${missing.length}` : ""}. Baselines: ${beforeLabel}${fixturesLabel ? ` + ${fixturesLabel} (fixtures)` : ""}.`,
  "",
  "| Scenario | queries | warm median ms | cold median ms | read rows | read MB | peak query MB |",
  "| --- | --- | --- | --- | --- | --- | --- |",
];
for (const [name, b] of Object.entries(before.perf)) {
  const a = after.perf[name];
  if (!a) continue;
  const bs = b.warmServer;
  const as = a.warmServer;
  lines.push(
    `| ${name} | ${b.queries}→${a.queries} | ${b.warm.median}→${a.warm.median} (${x(b.warm.median, a.warm.median)}) | ${b.cold.median}→${a.cold.median} | ${m(bs.readRows)}→${m(as.readRows)} | ${mb(bs.readBytes)}→${mb(as.readBytes)} | ${mb(bs.maxQueryMemory)}→${mb(as.maxQueryMemory)} |`,
  );
}
if (existsSync(new URL("./results/definition.json", import.meta.url))) {
  const definition = load("definition");
  lines.push("", "## Definition lookup variants (results/definition.json)", "", "| Lookup | server ms | read rows |", "| --- | --- | --- |");
  for (const row of definition.log) lines.push(`| ${row.log_comment.replace("def|", "")} | ${row.server_ms} | ${row.read_rows} |`);
}
console.log(lines.join("\n"));
