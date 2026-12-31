<script lang="ts">
  import { Badge } from '@repo/components/ui/badge';
  import {
    IconArrowUpRight,
    IconCircleFilled,
    IconPlus,
    IconSearch,
    IconX
  } from '@tabler/icons-svelte';

  /** The same failed checkout the hero screenshot shows. */
  const logs = [
    {
      id: 1,
      time: '14:29:49',
      severity: 'error',
      service: 'checkout-api',
      message: 'POST /v1/checkout failed: payment confirmation timed out',
      attributes: { 'event.name': 'checkout.failed', 'http.route': '/v1/checkout' }
    },
    {
      id: 2,
      time: '14:29:49',
      severity: 'info',
      service: 'inventory-service',
      message: 'Released inventory reservation after checkout failure',
      attributes: { 'event.name': 'request.completed' }
    },
    {
      id: 3,
      time: '14:29:49',
      severity: 'error',
      service: 'payments-service',
      message: 'PostgreSQL connection acquisition timed out after 1800 ms',
      attributes: {
        'error.type': 'PoolAcquireTimeout',
        'db.system.name': 'postgresql',
        'db.pool.active': '20',
        'db.pool.idle': '0',
        'db.pool.wait_ms': '1800'
      }
    },
    {
      id: 4,
      time: '14:29:48',
      severity: 'debug',
      service: 'cart-service',
      message: 'Loaded 3 line items from shopping cart',
      attributes: { 'event.name': 'request.completed' }
    },
    {
      id: 5,
      time: '14:29:46',
      severity: 'error',
      service: 'payments-service',
      message: 'Payment provider returned 502',
      attributes: { 'event.name': 'provider.failed', 'http.response.status_code': '502' }
    },
    {
      id: 6,
      time: '14:29:44',
      severity: 'warn',
      service: 'payments-service',
      message: 'PostgreSQL pool saturated: 20 active connections, 0 idle',
      attributes: { 'db.system.name': 'postgresql', 'db.pool.active': '20' }
    },
    {
      id: 7,
      time: '14:29:41',
      severity: 'info',
      service: 'inventory-service',
      message: 'Reserved stock for 3 line items',
      attributes: { 'event.name': 'request.completed' }
    }
  ] as {
    id: number;
    time: string;
    severity: string;
    service: string;
    message: string;
    attributes: Record<string, string>;
  }[];

  /** `keep` is the share of [debug, info, warn, error] volume left once the filter applies. */
  const filters = [
    {
      key: 'status',
      operator: '=',
      value: 'ERROR',
      keep: [0, 0, 0, 1],
      test: (log: (typeof logs)[number]) => log.severity === 'error'
    },
    {
      key: 'service',
      operator: '=',
      value: 'payments-service',
      keep: [0.2, 0.25, 0.8, 0.7],
      test: (log: (typeof logs)[number]) => log.service === 'payments-service'
    },
    {
      key: 'message',
      operator: 'contains',
      value: 'timed out',
      keep: [0, 0, 0.3, 0.6],
      test: (log: (typeof logs)[number]) => log.message.includes('timed out')
    },
    {
      key: 'attribute.db.system.name',
      operator: '=',
      value: 'postgresql',
      keep: [0.1, 0.15, 0.6, 0.6],
      test: (log: (typeof logs)[number]) => log.attributes['db.system.name'] === 'postgresql'
    }
  ];

  const levels = [
    'color-mix(in oklab, var(--color-muted-foreground) 25%, transparent)',
    'color-mix(in oklab, var(--color-muted-foreground) 62%, transparent)',
    '#f59e0b',
    'var(--color-destructive)'
  ];
  const severities: Record<string, { text: string; row: string; active: string }> = {
    error: { text: 'text-destructive', row: 'bg-destructive/7', active: 'bg-destructive/18' },
    warn: { text: 'text-amber-700', row: 'bg-amber-500/8', active: 'bg-amber-500/18' },
    info: { text: 'text-primary', row: '', active: 'bg-muted' },
    debug: { text: 'text-muted-foreground', row: '', active: 'bg-muted' }
  };

  /** Quiet for most of the window, then warnings and errors climb. */
  const volume = Array.from({ length: 48 }, (_, i) => {
    const climb = Math.max(0, i - 35);
    const sway = (i * i * 7) % 13;
    return [3 + (sway % 4), 24 + sway, 1 + (i % 3) + climb * 0.4, (i % 11 ? 0 : 1) + climb * 0.9];
  });

  let active = $state<string[]>([]);
  let selectedId = $state(3);

  const applied = $derived(filters.filter(({ key }) => active.includes(key)));
  const visible = $derived(logs.filter((log) => applied.every(({ test }) => test(log))));
  // Every filter combination keeps the pool timeout, so there is always a record to open.
  const selected = $derived(visible.find(({ id }) => id === selectedId) ?? visible[0]!);
  const bars = $derived(
    volume.map((bucket) =>
      bucket.map((count, level) => applied.reduce((n, { keep }) => n * keep[level]!, count))
    )
  );
  const total = (bucket: number[]) => bucket.reduce((sum, count) => sum + count, 0);
  const tallest = $derived(Math.max(...bars.map(total)));

  const toggle = (key: string) => {
    active = active.includes(key) ? active.filter((item) => item !== key) : [...active, key];
  };
</script>

{#snippet chip(filter: (typeof filters)[number])}
  <span class="text-muted-foreground">{filter.key}</span>
  <span class="text-muted-foreground">{filter.operator}</span>
  <span class="text-primary">"{filter.value}"</span>
{/snippet}

{#snippet field(name: string, value: string)}
  <div class="flex gap-3 px-3 py-2">
    <dt class="text-muted-foreground w-26 shrink-0 truncate" title={name}>{name}</dt>
    <dd class="min-w-0 font-mono text-[0.8rem] leading-5 break-words">{value}</dd>
  </div>
{/snippet}

<div>
  <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Try a filter">
    {#each filters as filter (filter.key)}
      {@const on = active.includes(filter.key)}
      <button
        type="button"
        aria-pressed={on}
        onclick={() => toggle(filter.key)}
        class={[
          'focus-visible:ring-ring/40 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left font-mono text-[0.8rem] transition-colors outline-none focus-visible:ring-3',
          on
            ? 'border-foreground bg-background'
            : 'border-foreground/20 bg-background hover:border-foreground/45'
        ]}
      >
        {#if on}
          <IconX class="size-3.5 shrink-0" aria-hidden="true" />
        {:else}
          <IconPlus class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
        {/if}
        <span>{@render chip(filter)}</span>
      </button>
    {/each}
  </div>

  <div
    class="border-foreground/20 bg-background mt-4 overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
  >
    <div class="grid lg:grid-cols-[minmax(0,1fr)_20.25rem]">
      <div class="min-w-0 lg:min-h-[35.5rem]">
        <div class="p-3">
          <div
            class="border-input flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm"
          >
            <IconSearch class="text-muted-foreground mr-1 size-4 shrink-0" aria-hidden="true" />
            {#each applied as filter (filter.key)}
              <span class="bg-muted rounded-md px-2 py-0.5 font-mono text-[0.8rem]">
                {@render chip(filter)}
              </span>
            {:else}
              <span class="text-muted-foreground">Filter and search logs</span>
            {/each}
          </div>
        </div>

        <div class="flex h-12 items-end gap-0.5 border-b px-3" aria-hidden="true">
          {#each bars as bucket, i (i)}
            <div
              class="volume-bar flex min-w-0 flex-1 flex-col overflow-hidden rounded-t-[2px]"
              style="height:{(total(bucket) / tallest) * 100}%"
            >
              {#each bucket as count, level (level)}
                {#if count}
                  <div class="w-full" style="flex:{count} 0 0;background:{levels[level]}"></div>
                {/if}
              {/each}
            </div>
          {/each}
        </div>
        <ul>
          {#each visible as log (log.id)}
            {@const tone = severities[log.severity]!}
            <li class="border-b">
              <button
                type="button"
                aria-pressed={log.id === selected.id}
                onclick={() => (selectedId = log.id)}
                class={[
                  'focus-visible:ring-ring/40 hover:bg-muted flex w-full cursor-pointer flex-col gap-x-4 gap-y-1 px-3 py-2.5 text-left font-mono text-[0.8rem] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-inset sm:flex-row sm:items-start',
                  log.id === selected.id ? tone.active : tone.row
                ]}
              >
                <span class="flex shrink-0 items-center gap-3">
                  <span class="w-16 tabular-nums">{log.time}</span>
                  <span class={['inline-flex w-16 items-center gap-1.5 uppercase', tone.text]}>
                    <IconCircleFilled class="size-2 shrink-0" aria-hidden="true" />
                    {log.severity}
                  </span>
                  <span class="w-34 truncate">{log.service}</span>
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block leading-5 break-words">{log.message}</span>
                  <span class="mt-1.5 flex flex-wrap gap-1">
                    {#each Object.entries(log.attributes).slice(0, 2) as [name, value] (name)}
                      <Badge
                        variant="outline"
                        class="border-foreground/10 bg-background h-6 max-w-full gap-0.5 rounded-md px-1.5 py-[1px] font-sans text-[11px] font-normal"
                      >
                        <span class="text-muted-foreground truncate">{name}:</span>
                        <span class="text-foreground truncate">{value}</span>
                      </Badge>
                    {/each}
                  </span>
                </span>
              </button>
            </li>
          {/each}
        </ul>
      </div>

      <div
        class="bg-secondary/40 border-foreground/15 space-y-3 border-t p-3 text-sm max-lg:border-t-0 lg:border-t-0 lg:border-l"
        aria-label="Selected log"
        role="region"
      >
        <div class="bg-background overflow-hidden rounded-lg border">
          <h3 class="bg-muted text-secondary-foreground border-b px-3 py-1.5 font-medium">
            Message
          </h3>
          <p class="px-3 py-2.5 font-mono text-[0.8rem] leading-5 break-words lg:min-h-15">
            {selected.message}
          </p>
        </div>
        <div class="bg-background overflow-hidden rounded-lg border">
          <h3 class="bg-muted text-secondary-foreground border-b px-3 py-1.5 font-medium">Meta</h3>
          <dl class="divide-y">
            {@render field('Severity', selected.severity.toUpperCase())}
            {@render field('Service', selected.service)}
            {@render field('Environment', 'production')}
            <div class="flex gap-3 px-3 py-2">
              <dt class="text-muted-foreground w-26 shrink-0">Trace</dt>
              <dd>
                <a
                  href="#trace"
                  class="inline-flex items-center gap-1 font-mono text-[0.8rem] leading-5 underline underline-offset-4"
                >
                  cartlane-checkout <IconArrowUpRight class="size-3.5" aria-hidden="true" />
                </a>
              </dd>
            </div>
          </dl>
        </div>
        <div class="bg-background overflow-hidden rounded-lg border">
          <h3 class="bg-muted text-secondary-foreground border-b px-3 py-1.5 font-medium">
            Log attributes
          </h3>
          <dl class="divide-y">
            {#each Object.entries(selected.attributes) as [name, value] (name)}
              {@render field(name, value)}
            {/each}
          </dl>
        </div>
      </div>
    </div>
  </div>
  <p class="text-muted-foreground mt-3 text-sm">
    <span aria-live="polite">Showing {visible.length} of {logs.length} example logs.</span>
  </p>
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .volume-bar {
      transition: height 260ms cubic-bezier(0.23, 1, 0.32, 1);
    }
  }
</style>
