<script lang="ts">
  import { getHomePageData } from '../fixtures/demo-data';

  // The same error rate Home charts, trimmed to the release.
  const WIDTH = 448;
  const HEIGHT = 112;
  const { traceMetrics, deploymentMarkers } = getHomePageData(
    new URL('https://demo.orvo.sh/a/app_orvo/home')
  );
  const buckets = traceMetrics.buckets.slice(22);
  const times = buckets.map(({ startAtUtc }) => Date.parse(startAtUtc));
  const first = times[0]!;
  const last = times.at(-1)!;
  const peak = Math.max(...buckets.map(({ errorRate }) => errorRate)) * 1.1;
  const x = (time: number) => ((time - first) / (last - first)) * WIDTH;
  const line = buckets
    .map(
      ({ errorRate }, index) =>
        `${index ? 'L' : 'M'}${x(times[index]!).toFixed(1)} ${(HEIGHT - (errorRate / peak) * HEIGHT).toFixed(1)}`
    )
    .join(' ');
  const release = (x(deploymentMarkers[0]!.deployedAt.getTime()) / WIDTH) * 100;
</script>

<figure class="bg-muted/50 relative border-b pt-16">
  <figcaption class="absolute inset-x-6 top-5 flex items-baseline justify-between text-sm">
    <span class="text-muted-foreground">Checkout errors</span>
    <span class="tabular-nums">
      <span class="text-muted-foreground">0.42% to</span>
      <span class="text-destructive font-medium">2.38%</span>
    </span>
  </figcaption>
  <div class="relative">
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      class="text-destructive block h-28 w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="release-chart-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="currentColor" stop-opacity="0.35" />
          <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`} fill="url(#release-chart-fill)" />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        vector-effect="non-scaling-stroke"
      />
    </svg>
    <div
      class="border-primary absolute inset-y-0 border-l border-dashed"
      style:left={`${release}%`}
      aria-hidden="true"
    ></div>
    <span
      class="bg-background text-foreground absolute top-0 -translate-x-full rounded-md border px-1.5 py-0.5 text-xs font-medium"
      style:left={`calc(${release}% - 8px)`}>v2.14.3</span
    >
  </div>
</figure>
