<script lang="ts">
  import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-svelte';
  import LineChart from '../../_components/line-chart.svelte';

  type Pair = [before: number, after: number];
  type Release = {
    version: string;
    service: string;
    author: string;
    ago: string;
    message: string;
    shippedAt: number;
    verdict: string;
    errors: Pair;
    latency: Pair;
    traffic: Pair;
  };
  const releases: Release[] = [
    {
      version: 'v2.14.3',
      service: 'payments-service',
      author: 'Alex Rivera',
      ago: '6m ago',
      message: 'feat: tighten pg-pool checkout acquisition timeout to 1800ms',
      shippedAt: 14 * 60 + 24,
      verdict:
        'Errors and latency both jumped the moment this went out, on the same traffic. Roll it back.',
      errors: [0.42, 2.38],
      latency: [192, 418],
      traffic: [442, 428]
    },
    {
      version: 'v2.14.2',
      service: 'checkout-api',
      author: 'Maria Gomez',
      ago: '2h ago',
      message: 'chore: upgrade stripe sdk and retry backoff jitter',
      shippedAt: 12 * 60 + 30,
      verdict: 'Nothing moved. This one is safe to forget about.',
      errors: [0.44, 0.42],
      latency: [198, 194],
      traffic: [418, 431]
    },
    {
      version: 'v1.8.4',
      service: 'cart-service',
      author: 'Jordan Lee',
      ago: '1d ago',
      message: 'perf: cache regional tax lookup per currency',
      shippedAt: 14 * 60 + 30,
      verdict: 'The cache worked. The cart answers in less than half the time.',
      errors: [0.11, 0.1],
      latency: [171, 76],
      traffic: [309, 318]
    }
  ];

  const charts = [
    {
      key: 'errors',
      name: 'Error rate',
      color: 'var(--color-destructive)',
      max: () => 3,
      format: (n: number) => `${n.toFixed(n % 1 ? 1 : 0)}%`,
      show: (n: number) => `${n.toFixed(2)}%`,
      lowerIsBetter: true
    },
    {
      key: 'latency',
      name: 'p95 latency',
      color: 'var(--color-primary)',
      max: () => 480,
      format: (n: number) => `${Math.round(n)}ms`,
      show: (n: number) => `${n} ms`,
      lowerIsBetter: true
    },
    {
      key: 'traffic',
      name: 'Throughput',
      color: 'color-mix(in oklab, var(--color-foreground) 60%, transparent)',
      max: () => 600,
      format: (n: number) => `${Math.round(n)}`,
      show: (n: number) => `${n}/min`,
      lowerIsBetter: false
    }
  ] as const;

  let picked = $state('v2.14.3');
  const release = $derived(releases.find(({ version }) => version === picked)!);

  const line = ([before, after]: Pair, seed: number) =>
    Array.from({ length: 40 }, (_, i) => {
      const step = Math.min(1, Math.max(0, (i - 19) / 2));
      const wave = Math.sin(i * 1.7 + seed) * 0.6 + Math.sin(i * 0.8 + seed * 2) * 0.4;
      return (before + (after - before) * step) * (1 + wave * 0.055);
    });
  const clock = (minute: number) =>
    `${Math.floor(minute / 60)}:${String(Math.round(minute) % 60).padStart(2, '0')}`;
  const change = ([before, after]: Pair) => ((after - before) / before) * 100;
</script>

<div
  class="border-foreground/20 bg-background overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
>
  <div class="grid md:grid-cols-3" role="group" aria-label="Choose a release">
    {#each releases as item (item.version)}
      <button
        type="button"
        aria-pressed={item.version === picked}
        onclick={() => (picked = item.version)}
        class={[
          'focus-visible:ring-ring/40 cursor-pointer border-b px-4 py-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-inset md:px-5 md:not-first:border-l',
          item.version === picked ? 'bg-foreground text-background' : 'hover:bg-muted'
        ]}
      >
        <span class="flex items-baseline justify-between gap-3">
          <span class="text-lg font-medium">{item.version}</span>
          <span
            class={['text-sm', item.version === picked ? 'opacity-75' : 'text-muted-foreground']}
            >{item.ago}</span
          >
        </span>
        <span
          class={[
            'block text-base',
            item.version === picked ? 'opacity-85' : 'text-muted-foreground'
          ]}
        >
          {item.service}
        </span>
      </button>
    {/each}
  </div>

  <div class="p-4 md:p-6">
    <p class="text-base">
      <span class="font-medium">{release.author}</span>
      <span class="text-muted-foreground">shipped</span>
      <span class="font-mono text-sm break-words">{release.message}</span>
    </p>
    <div class="mt-6 grid gap-x-8 gap-y-9 lg:grid-cols-3">
      {#each charts as chart, i (chart.key)}
        {@const pair = release[chart.key]}
        {@const delta = change(pair)}
        {@const flat = Math.abs(delta) < 12}
        {@const worse = !flat && chart.lowerIsBetter && delta > 0}
        <div class="min-w-0">
          <p class="flex items-baseline justify-between gap-3">
            <span class="font-medium">{chart.name}</span>
            <span class="text-2xl font-medium tracking-tight tabular-nums"
              >{chart.show(pair[1])}</span
            >
          </p>
          <p class="flex items-center justify-between gap-3 text-sm tabular-nums">
            <span class="text-muted-foreground">Before {chart.show(pair[0])}</span>
            <span
              class={[
                'flex items-center gap-1',
                worse
                  ? 'text-destructive font-medium'
                  : flat
                    ? 'text-muted-foreground'
                    : 'font-medium text-emerald-700'
              ]}
            >
              {#if delta > 0}<IconTrendingUp
                  class="size-4"
                  aria-hidden="true"
                />{:else}<IconTrendingDown class="size-4" aria-hidden="true" />{/if}
              {delta > 0 ? '+' : ''}{delta.toFixed(0)}%
            </span>
          </p>
          <LineChart
            class="mt-4 h-44"
            label="{chart.name} for 15 minutes before and after {release.version}"
            series={[
              { name: chart.name, values: line(pair, i + 1), color: chart.color, fill: true }
            ]}
            max={chart.max()}
            ticks={[0, chart.max() / 3, (chart.max() * 2) / 3, chart.max()]}
            format={chart.format}
            times={[
              clock(release.shippedAt - 15),
              clock(release.shippedAt),
              clock(release.shippedAt + 15)
            ]}
            timeAt={(index) => clock(release.shippedAt - 15 + (index / 39) * 30)}
            marker={{ at: 0.5, label: '' }}
          />
        </div>
      {/each}
    </div>
  </div>
  <p class="bg-muted/60 border-t px-4 py-4 text-lg leading-relaxed md:px-6" aria-live="polite">
    {release.verdict}
  </p>
</div>
<p class="text-muted-foreground mt-3 text-sm">
  Example data, 15 minutes either side of each release.
</p>
