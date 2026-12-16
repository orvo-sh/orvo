// Usage (from this directory): node compare.mjs > results/comparison.md
import { readFileSync } from "node:fs";
const load = (name) => JSON.parse(readFileSync(new URL(`./results/${name}.json`, import.meta.url)));
const before = load("before");
const after = load("after");
const outputs = load("output-comparison");
const lines = [
  `# getMetricView definition lookups: before vs after`,
  ``,
  `ClickHouse ${after.clickhouse} (disposable testcontainer), Node ${after.node}, warmup ${after.warmup} rounds, ${after.samples} samples per scenario (round-robin), latency of MetricsService.getMetricsExplorer in ms. Bench app: ${after.benchRowsPerMetric} rows per metric over 2 days, querying the last hour.`,
  ``,
  `Full-response comparison: ${outputs.scenarios} scenarios, mismatched: ${outputs.mismatched.length ? outputs.mismatched.join(", ") : "none"}.`,
  ``,
  `| Scenario | ok | queries b→a | def lookups b→a | median b→a (ms) | Δ median | p95 b→a (ms) |`,
  `| --- | --- | --- | --- | --- | --- | --- |`,
];
for (const [name, b] of Object.entries(before.scenarios)) {
  const a = after.scenarios[name];
  const delta = ((a.ms.median - b.ms.median) / b.ms.median) * 100;
  lines.push(
    `| ${name} | ${a.success ? "yes" : "error"} | ${b.queries}→${a.queries} | ${b.definitionLookups}→${a.definitionLookups} | ${b.ms.median}→${a.ms.median} | ${delta.toFixed(1)}% | ${b.ms.p95}→${a.ms.p95} |`,
  );
}
console.log(lines.join("\n"));
