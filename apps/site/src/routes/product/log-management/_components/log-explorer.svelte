<script lang="ts">
  import { cn } from '@repo/components';
  import { Badge } from '@repo/components/ui/badge';
  import { Label } from '@repo/components/ui/label';
  import DetailCard from '../../_components/app-ui/detail-card.svelte';
  import LogFilter from './log-filter.svelte';
  import { logs, matches, type Filter } from './log-records';

  /** Colours and spacing follow `log-table-row.svelte` and `severity-cell.svelte` in the app. */
  const tones = {
    error: {
      text: 'text-destructive/75',
      row: 'bg-destructive/8 hover:bg-destructive/18',
      open: 'bg-destructive/18'
    },
    warn: {
      text: 'text-amber-600/80',
      row: 'bg-amber-500/8 hover:bg-amber-500/18',
      open: 'bg-amber-500/18'
    },
    info: { text: 'text-primary/80', row: 'hover:bg-muted', open: 'bg-muted' },
    debug: { text: 'text-muted-foreground/85', row: 'hover:bg-muted', open: 'bg-muted' }
  } as const;

  let filters = $state<Filter[]>([{ attribute: 'status', operator: 'neq', value: 'DEBUG' }]);
  let selectedId = $state('pool-timeout');
  const visible = $derived(logs.filter((log) => filters.every((filter) => matches(log, filter))));
  const selected = $derived(logs.find(({ id }) => id === selectedId)!);

  /** Quiet for most of the window, then warnings and errors climb. [debug, info, warn, error]. */
  const volume = Array.from({ length: 56 }, (_, i) => {
    const climb = Math.max(0, i - 42);
    const sway = (i * i * 7) % 13;
    return [3 + (sway % 4), 24 + sway, 1 + (i % 3) + climb * 0.4, (i % 11 ? 0 : 1) + climb * 0.9];
  });
  const levels = [
    'color-mix(in oklab, var(--color-muted-foreground) 25%, transparent)',
    'color-mix(in oklab, var(--color-muted-foreground) 62%, transparent)',
    '#f59e0b',
    'var(--color-destructive)'
  ];
  const order = ['debug', 'info', 'warn', 'error'] as const;
  const shown = $derived(new Set(visible.map(({ severity }) => severity)));
  const bars = $derived(
    volume.map((bucket) => bucket.map((count, i) => (shown.has(order[i]!) ? count : 0)))
  );
  const total = (bucket: number[]) => bucket.reduce((sum, count) => sum + count, 0);
  const tallest = $derived(Math.max(1, ...bars.map(total)));
</script>

<div class="border-foreground/20 bg-background overflow-hidden rounded-xl border">
  <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_21rem]">
    <div class="min-w-0">
      <div class="p-3"><LogFilter bind:filters /></div>
      <div class="flex h-9 items-end gap-0.5 border-b px-3" aria-hidden="true">
        {#each bars as bucket, i (i)}
          <div
            class="from-foreground/30 flex min-w-0 flex-1 flex-col overflow-hidden rounded-t-[2px] bg-linear-to-t to-transparent opacity-85 motion-safe:transition-[height] motion-safe:duration-300"
            style="height:{(total(bucket) / tallest) * 100}%"
          >
            {#each bucket as count, level (level)}
              {#if count}
                <div
                  class="min-h-px w-full"
                  style="flex:{count} 0 0; background:{levels[level]}"
                ></div>
              {/if}
            {/each}
          </div>
        {/each}
      </div>

      <div class="overflow-x-auto">
        <div class="min-w-[36rem]">
          <div
            class="text-muted-foreground flex items-center border-b px-3 py-2 tracking-wide uppercase"
          >
            <Label class="w-20 shrink-0 text-xs font-normal">Time</Label>
            <Label class="w-20 shrink-0 text-xs font-normal">Severity</Label>
            <Label class="w-36 shrink-0 text-xs font-normal">Service</Label>
            <Label class="flex-1 text-xs font-normal">Message</Label>
          </div>
          <div class="divide-y lg:min-h-[30.5rem]">
            {#each visible as log (log.id)}
              {@const tone = tones[log.severity]}
              <button
                type="button"
                aria-pressed={log.id === selectedId}
                onclick={() => (selectedId = log.id)}
                class={cn(
                  'focus-visible:ring-ring/50 flex w-full cursor-pointer items-start px-3 py-1.5 text-left font-mono text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset',
                  log.id === selectedId ? tone.open : tone.row
                )}
              >
                <span class="text-secondary-foreground mt-0.5 w-20 shrink-0 tabular-nums"
                  >{log.time}</span
                >
                <span
                  class={cn(
                    'mt-0.5 flex w-20 shrink-0 items-center gap-1.5 font-sans uppercase',
                    tone.text
                  )}
                >
                  <span class="size-2 shrink-0 rounded-full bg-current"></span>{log.severity}
                </span>
                <span class="text-secondary-foreground mt-0.5 w-36 shrink-0 truncate pr-3"
                  >{log.service}</span
                >
                <span class="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <span class="text-secondary-foreground leading-relaxed">{log.message}</span>
                  <span class="flex flex-wrap gap-1">
                    {#each Object.entries(log.attributes).slice(0, 3) as [name, value] (name)}
                      <Badge
                        variant="outline"
                        class="border-foreground/10 from-secondary h-auto max-w-full gap-0.5 rounded-md bg-linear-to-t to-transparent px-1.5 py-[1px] font-sans text-[11px] font-normal inset-shadow-[0px_1px_--theme(--color-white)]"
                      >
                        <span class="text-muted-foreground truncate">{name}:</span>
                        <span class="text-foreground truncate">{value}</span>
                      </Badge>
                    {/each}
                  </span>
                </span>
              </button>
            {:else}
              <p class="text-muted-foreground py-10 text-center text-sm">No logs to display.</p>
            {/each}
          </div>
        </div>
      </div>
    </div>

    <div
      class="border-t lg:relative lg:border-t-0 lg:border-l"
      role="region"
      aria-label="Selected log"
      aria-live="polite"
    >
      <!-- As tall as the table on wide screens, with the rest a scroll away, as in the app. -->
      <div class="flex flex-col gap-3 p-3 pt-1 lg:absolute lg:inset-0 lg:overflow-y-auto">
        <DetailCard title="Message" text={selected.message} />
        <DetailCard
          title="Meta"
          fields={[
            { label: 'Severity', value: selected.severity.toUpperCase() },
            { label: 'Environment', value: 'production' },
            ...(selected.scope ? [{ label: 'Scope', value: selected.scope }] : []),
            { label: 'Trace', value: 'cartlane-checkout', href: '#trace' }
          ]}
        />
        <DetailCard
          title="Log attributes"
          fields={Object.entries(selected.attributes).map(([label, value]) => ({ label, value }))}
        />
        <DetailCard
          title="Resource attributes"
          fields={[
            { label: 'service.name', value: selected.service },
            { label: 'cloud.region', value: 'eu-central-1' }
          ]}
        />
      </div>
    </div>
  </div>
</div>
