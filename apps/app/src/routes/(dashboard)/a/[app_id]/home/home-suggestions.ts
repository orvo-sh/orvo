type Summary = { total: number; errorRate: number; p95LatencyMs: number };

type HomeSignals = {
  now: Date;
  incidents: { title: string; openedAt: Date }[];
  deployments: {
    service: string;
    version: string;
    deployedAt: Date | string;
  }[];
  metrics: {
    buckets: { startAtUtc: string; total: number; errors: number }[];
    summary: Summary;
    baselineSummary: Summary;
  };
  services: ({ name: string } & Summary)[];
};

const MINUTE = 60_000;
// Below this many traces a rate or p95 is mostly noise.
const MIN_TRACES = 20;

const formatPercent = (ratio: number) => {
  const percent = ratio * 100;
  return `${percent < 10 ? Number(percent.toFixed(1)) : Math.round(percent)}%`;
};

const formatLatency = (ms: number) =>
  ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;

const formatAge = (ms: number) => {
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
};

const findErrorSpike = ({ buckets, summary }: HomeSignals["metrics"]) => {
  const peak = buckets.reduce<(typeof buckets)[number] | null>(
    (best, bucket) => (bucket.errors > (best?.errors ?? 0) ? bucket : best),
    null,
  );
  if (!peak || peak.errors < 5) return null;
  const average = (summary.errorRate * summary.total) / buckets.length;
  return peak.errors >= average * 4 ? peak : null;
};

/**
 * Questions worth asking right now, most urgent first. Each one names something
 * visible in the data; correlation stays a question, never a claim of cause.
 */
const getHomeSuggestions = ({
  now,
  incidents,
  deployments,
  metrics,
  services,
}: HomeSignals) => {
  const { summary, baselineSummary: baseline } = metrics;
  const prompts: string[] = [];
  const covered = new Set<string>();
  const age = (at: Date | string) => now.getTime() - new Date(at).getTime();

  const incident = incidents[0];
  const latestDeploy = deployments.toSorted(
    (a, b) => age(a.deployedAt) - age(b.deployedAt),
  )[0];
  if (incident) {
    const suspect = deployments.find((deployment) => {
      const lead = age(deployment.deployedAt) - age(incident.openedAt);
      return lead >= 0 && lead <= 15 * MINUTE;
    });
    const title = incident.title.toLowerCase();
    prompts.push(
      suspect
        ? `Did ${suspect.service} ${suspect.version} cause the ${title}?`
        : `What is behind the ${title}?`,
    );
  }

  const measured = services.filter((service) => service.total >= MIN_TRACES);
  const failing = measured
    .filter((service) => service.errorRate >= 0.01)
    .toSorted((a, b) => b.errorRate - a.errorRate)[0];
  if (failing) {
    covered.add(failing.name);
    prompts.push(
      `Why is ${failing.name} failing ${formatPercent(failing.errorRate)} of the time?`,
    );
  }

  const spike = findErrorSpike(metrics);
  if (spike)
    prompts.push(
      `What caused the error spike ${formatAge(age(spike.startAtUtc))} ago?`,
    );

  const comparable =
    summary.total >= MIN_TRACES && baseline.total >= MIN_TRACES;
  if (comparable && summary.p95LatencyMs >= baseline.p95LatencyMs * 1.25)
    prompts.push(
      `Why did p95 latency go from ${formatLatency(baseline.p95LatencyMs)} to ${formatLatency(summary.p95LatencyMs)}?`,
    );
  if (comparable && summary.total <= baseline.total * 0.5)
    prompts.push(
      `Why did traffic drop ${formatPercent(1 - summary.total / baseline.total)}?`,
    );

  if (latestDeploy && !incident)
    prompts.push(
      `Is ${latestDeploy.service} ${latestDeploy.version} healthy since it shipped ${formatAge(age(latestDeploy.deployedAt))} ago?`,
    );

  const slowest = measured
    .filter((service) => !covered.has(service.name))
    .toSorted((a, b) => b.p95LatencyMs - a.p95LatencyMs)[0];
  if (slowest && slowest.p95LatencyMs > 0)
    prompts.push(
      `What makes ${slowest.name} take ${formatLatency(slowest.p95LatencyMs)} at p95?`,
    );

  prompts.push("What changed in the last 24 hours?");
  return prompts.slice(0, 3);
};

export { getHomeSuggestions };
