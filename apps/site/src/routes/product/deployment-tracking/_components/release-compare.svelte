<script lang="ts">
  import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-svelte';
  import { cn } from '@repo/components';
  import { Card } from '@repo/components/ui/card';
  import LineChart from '../../_components/line-chart.svelte';

  type Pair = [before: number, after: number];
  type Release = {
    version: string;
    service: string;
    author: string;
    initials: string;
    ago: string;
    message: string;
    shippedAt: number;
    errors: Pair;
    latency: Pair;
    traffic: Pair;
  };
  const releases: Release[] = [
    {
      version: 'v2.14.3',
      service: 'payments-service',
      author: 'Alex Rivera',
      initials: 'AR',
      ago: '6m ago',
      message: 'feat: tighten pg-pool checkout acquisition timeout to 1800ms',
      shippedAt: 14 * 60 + 24,
      errors: [0.42, 2.38],
      latency: [192, 418],
      traffic: [442, 428]
    },
    {
      version: 'v2.14.2',
      service: 'checkout-api',
      author: 'Maria Gomez',
      initials: 'MG',
      ago: '2h ago',
      message: 'chore: upgrade stripe sdk and retry backoff jitter',
      shippedAt: 12 * 60 + 30,
      errors: [0.44, 0.42],
      latency: [198, 194],
      traffic: [418, 431]
    },
    {
      version: 'v1.8.4',
      service: 'cart-service',
      author: 'Jordan Lee',
      initials: 'JL',
      ago: '1d ago',
      message: 'perf: cache regional tax lookup per currency',
      shippedAt: 14 * 60 + 30,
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
      color: 'var(--color-chart-2)',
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

{#snippet avatar(initials: string)}
  <span
    class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium"
    aria-hidden="true">{initials}</span
  >
{/snippet}

<div
  class="border-foreground/20 bg-background grid grid-cols-1 overflow-hidden rounded-xl border lg:grid-cols-[18rem_minmax(0,1fr)]"
>
  <div class="border-b lg:border-r lg:border-b-0" role="group" aria-label="Choose a deployment">
    <p class="text-muted-foreground border-b px-4 py-3 text-sm max-lg:hidden">Deployments</p>
    <div class="divide-y">
      {#each releases as item (item.version)}
        <button
          type="button"
          aria-pressed={item.version === picked}
          onclick={() => (picked = item.version)}
          class={cn(
            'hover:bg-muted/40 focus-visible:ring-ring/50 flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset lg:border-b',
            item.version === picked && 'bg-muted/70'
          )}
        >
          {@render avatar(item.initials)}
          <span class="min-w-0 flex-1">
            <span class="block font-medium">{item.version}</span>
            <span class="text-muted-foreground block truncate">{item.service}</span>
          </span>
          <span class="text-muted-foreground shrink-0">{item.ago}</span>
        </button>
      {/each}
    </div>
  </div>

  <div class="min-w-0 space-y-5 p-4 md:p-5">
    <div class="flex items-start gap-3 text-sm">
      {@render avatar(release.initials)}
      <div class="min-w-0 space-y-1">
        <p class="flex flex-wrap items-center gap-2 font-medium">
          {release.version}
          <span
            class="inline-flex items-center gap-1.5 rounded-md border border-emerald-600/20 bg-emerald-600/8 px-1.5 py-0.5 text-xs font-medium text-emerald-700"
          >
            <span class="size-1.5 rounded-full bg-emerald-600" aria-hidden="true"></span>Success
          </span>
        </p>
        <p class="text-muted-foreground">
          <span class="text-secondary-foreground font-medium">{release.author}</span> deployed
          <span class="text-secondary-foreground font-medium">{release.service}</span> to
          <span class="text-secondary-foreground font-medium">production {release.ago}</span>.
        </p>
        <p class="text-muted-foreground font-mono text-xs leading-relaxed break-words">
          {release.message}
        </p>
      </div>
    </div>

    <div>
      <p class="text-sm font-medium">Performance comparison</p>
      <p class="text-muted-foreground text-sm">15m before and after deployment.</p>
    </div>
    <div class="grid grid-cols-1 gap-3 xl:grid-cols-3" aria-live="polite">
      {#each charts as chart, i (chart.key)}
        {@const pair = release[chart.key]}
        {@const delta = change(pair)}
        {@const flat = Math.abs(delta) < 12}
        {@const worse = !flat && chart.lowerIsBetter && delta > 0}
        <Card class="min-w-0 gap-0 p-4 shadow-xs">
          <div class="flex items-start justify-between gap-3 text-sm">
            <span class="font-medium">{chart.name}</span>
            <span class="text-right">
              <span class="text-muted-foreground block">After</span>
              <span class="block font-semibold tabular-nums">{chart.show(pair[1])}</span>
            </span>
          </div>
          <div
            class="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-xs tabular-nums"
          >
            <span class="text-muted-foreground">Before {chart.show(pair[0])}</span>
            <span
              class={[
                'flex items-center gap-1',
                worse ? 'text-destructive' : flat ? 'text-muted-foreground' : 'text-green-600'
              ]}
            >
              {#if delta > 0}<IconTrendingUp
                  class="size-3"
                  aria-hidden="true"
                />{:else}<IconTrendingDown class="size-3" aria-hidden="true" />{/if}
              {delta > 0 ? '+' : ''}{delta.toFixed(1)}%
            </span>
          </div>
          <LineChart
            class="mt-5 h-40"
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
            marker={{ at: 0.5 }}
          />
        </Card>
      {/each}
    </div>
  </div>
</div>
