<script lang="ts">
  import { Slider } from '@repo/components/ui/slider';
  import { IconAlertTriangle } from '@tabler/icons-svelte';
  import Segmented from '../../_components/app-ui/segmented.svelte';
  import { clock, minuteByMinute, MINUTES } from '../../_components/checkout-hour';
  import LineChart from '../../_components/line-chart.svelte';

  const MAX = 4;
  const MAX_ROWS = 2;
  /** The checkout hour, plus a one-minute blip at 14:09 that nobody should be woken up for. */
  const values = minuteByMinute(0.42, 2.38, 0.09, 2).map((value, i) =>
    i === 9 ? 3.1 : i === 10 ? 1.2 : value
  );
  const windows = [
    { value: '1', label: '1 min' },
    { value: '5', label: '5 min' },
    { value: '15', label: '15 min' }
  ] as const;

  let threshold = $state(2);
  let minutes = $state<'1' | '5' | '15'>('5');

  /** What the rule compares with the threshold: the average over the last few minutes. */
  const averages = $derived(
    values.map((_, i) => {
      const window = values.slice(Math.max(0, i - Number(minutes) + 1), i + 1);
      return window.reduce((sum, value) => sum + value, 0) / window.length;
    })
  );
  const incidents = $derived.by(() => {
    const found: { from: number; to: number }[] = [];
    averages.forEach((average, i) => {
      if (average <= threshold) return;
      const last = found.at(-1);
      if (last && last.to === i - 1) last.to = i;
      else found.push({ from: i, to: i });
    });
    return found;
  });
</script>

<div class="border-foreground/20 bg-background overflow-hidden rounded-xl border">
  <div
    class="grid grid-cols-1 gap-x-12 gap-y-5 border-b p-4 md:p-5 lg:grid-cols-[minmax(0,1fr)_auto]"
  >
    <div>
      <p id="threshold-label" class="flex items-baseline justify-between gap-4 text-sm">
        <span class="font-medium">Error rate greater than</span>
        <span class="text-base font-semibold tabular-nums">{threshold.toFixed(1)}%</span>
      </p>
      <Slider
        type="single"
        min={0.2}
        max={3.6}
        step={0.1}
        bind:value={threshold}
        getThumbAriaProps={() => ({
          'aria-labelledby': 'threshold-label',
          'aria-valuetext': `${threshold.toFixed(1)} percent`
        })}
        class="[&_[data-slot=slider-track]]:bg-border mt-1 h-9 [&_[data-slot=slider-thumb]]:size-5 [&_[data-slot=slider-track]]:h-1.5"
      />
    </div>
    <div>
      <p class="text-sm font-medium">Averaged over</p>
      <div class="mt-2"><Segmented options={windows} bind:value={minutes} label="Window" /></div>
    </div>
  </div>

  <div class="p-4 pt-6 md:p-5 md:pt-6">
    <LineChart
      class="h-64"
      label="Checkout error rate from 14:00 to 15:00, with the alert threshold"
      series={[
        {
          name: 'Each minute',
          values,
          color: 'color-mix(in oklab, var(--color-foreground) 22%, transparent)'
        },
        {
          name: `${minutes} min average`,
          values: averages,
          color: 'var(--color-primary)',
          fill: true
        }
      ]}
      max={MAX}
      ticks={[0, 1, 2, 3, 4]}
      format={(value) => `${value.toFixed(value % 1 ? 1 : 0)}%`}
      times={['14:00', '14:15', '14:30', '14:45', '15:00']}
      timeAt={clock}
      {threshold}
      spans={incidents.map(({ from, to }) => ({
        from: Math.max(0, from - 0.5) / (MINUTES - 1),
        to: Math.min(MINUTES - 1, to + 0.5) / (MINUTES - 1)
      }))}
    />
  </div>

  <!-- Fixed height, so the page doesn't move while the threshold does. -->
  <div class="min-h-32 border-t px-4 py-3 text-sm md:px-5" aria-live="polite">
    <p class="text-muted-foreground flex items-center gap-2 font-medium">
      Incidents
      <span class="bg-muted rounded-full px-2 tabular-nums">{incidents.length}</span>
    </p>
    <ul class="mt-1 divide-y">
      {#each incidents.slice(0, MAX_ROWS) as incident (incident.from)}
        {@const open = incident.to === MINUTES - 1}
        <li class="flex min-h-10 flex-wrap items-center gap-x-3">
          <IconAlertTriangle class="text-destructive size-4 shrink-0" aria-hidden="true" />
          <span class="font-medium">High checkout error rate</span>
          <span class="text-muted-foreground tabular-nums sm:ml-auto">
            Opened {clock(incident.from)}{open ? '' : ` · Resolved ${clock(incident.to + 1)}`}
          </span>
        </li>
      {:else}
        <li class="text-muted-foreground flex min-h-10 items-center">
          No incidents at this threshold
        </li>
      {/each}
      {#if incidents.length > MAX_ROWS}
        <li class="text-muted-foreground flex min-h-10 items-center">
          {incidents.length - MAX_ROWS} more
        </li>
      {/if}
    </ul>
  </div>
</div>
