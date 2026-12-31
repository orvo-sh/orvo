<script lang="ts">
  import { Slider } from '@repo/components/ui/slider';
  import * as ToggleGroup from '@repo/components/ui/toggle-group';
  import { clock, minuteByMinute, MINUTES, SHIPPED } from '../../_components/checkout-hour';
  import LineChart from '../../_components/line-chart.svelte';

  const MAX = 4;
  /** The checkout hour, plus a one-minute blip at 14:09 that nobody should be woken up for. */
  const values = minuteByMinute(0.42, 2.38, 0.09, 2).map((value, i) =>
    i === 9 ? 3.1 : i === 10 ? 1.2 : value
  );

  let threshold = $state(2);
  let minutes = $state('5');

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
  const real = $derived(incidents.find(({ to }) => to > SHIPPED));
  const noise = $derived(incidents.filter(({ to }) => to <= SHIPPED).length);
  const open = $derived(incidents.at(-1)?.to === MINUTES - 1);
  const verdict = $derived.by(() => {
    if (!incidents.length) return 'Nobody is told. The line is too high to catch this one.';
    if (open && incidents.length === 1 && incidents[0]!.from < 5)
      return 'Too low. Normal traffic is over the line, so this never stops.';
    if (real && noise)
      return `You’d hear about the release ${real.from - SHIPPED} min after it shipped, but also about a blip that fixed itself.`;
    if (real && incidents.length > 1)
      return 'It catches the release, but normal traffic keeps tripping it too.';
    if (real)
      return `You’d hear about the bad release ${real.from - SHIPPED} min after it shipped, and nothing else.`;
    return 'It fires for a blip that fixed itself, and misses the real problem.';
  });
</script>

<div
  class="border-foreground/20 bg-background overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
>
  <!-- The rule reads as a sentence. -->
  <div
    class="grid gap-x-10 gap-y-5 border-b p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end"
  >
    <div>
      <p id="threshold-label" class="flex items-baseline justify-between gap-4 text-lg">
        <span>Alert when the error rate goes above</span>
        <span class="text-3xl font-medium tracking-tight tabular-nums">{threshold.toFixed(1)}%</span
        >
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
        class="[&_[data-slot=slider-track]]:bg-border mt-1 h-11 [&_[data-slot=slider-thumb]]:size-5 [&_[data-slot=slider-track]]:h-1.5"
      />
    </div>
    <div class="flex items-center gap-3">
      <span class="text-lg" id="window-label">on average over</span>
      <ToggleGroup.Root
        type="single"
        value={minutes}
        onValueChange={(value) => value && (minutes = value)}
        variant="outline"
        aria-labelledby="window-label"
      >
        {#each ['1', '5', '15'] as option (option)}
          <ToggleGroup.Item value={option} class="h-11 px-3.5 tabular-nums"
            >{option} min</ToggleGroup.Item
          >
        {/each}
      </ToggleGroup.Root>
    </div>
  </div>

  <div class="p-4 pt-6 md:p-6">
    <LineChart
      class="h-72"
      label="Checkout error rate from 14:00 to 15:00, with the alert threshold"
      series={[
        {
          name: 'Each minute',
          values,
          color: 'color-mix(in oklab, var(--color-foreground) 28%, transparent)'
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
  <div
    class="bg-muted/60 flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t px-4 py-4 md:px-6"
    aria-live="polite"
  >
    <p class={['text-lg font-medium tabular-nums', incidents.length && 'text-destructive']}>
      {incidents.length === 1 ? '1 incident' : `${incidents.length || 'No'} incidents`}
    </p>
    <p class="text-base leading-relaxed">{verdict}</p>
  </div>
</div>
<p class="text-muted-foreground mt-3 text-sm">
  An example to play with, using the demo store’s checkout. Red marks when an incident would be
  open.
</p>
