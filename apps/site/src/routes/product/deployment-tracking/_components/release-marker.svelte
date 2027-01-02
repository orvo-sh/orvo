<script lang="ts">
  import Portrait from '$lib/crayon/portrait.svelte';
  import { Card } from '@repo/components/ui/card';
  import { clock, minuteByMinute, SHIPPED } from '../../_components/checkout-hour';
  import LineChart from '../../_components/line-chart.svelte';

  const LAST = 34;
  const values = minuteByMinute(0.42, 2.38, 0.09, 2).slice(0, LAST + 1);
</script>

<!-- The pin and its details, as they look on a chart in the app. -->
<Card class="relative gap-0 p-4 shadow-xs">
  <div class="flex items-start justify-between text-sm">
    <span class="font-medium">Error rate</span>
    <span class="font-semibold tabular-nums">2.38%</span>
  </div>
  <LineChart
    class="mt-5 h-64"
    label="Checkout error rate, rising when v2.14.3 was deployed at 14:24"
    series={[{ name: 'Error rate', values, color: 'var(--color-destructive)', fill: true }]}
    max={3}
    ticks={[0, 1, 2, 3]}
    format={(value) => `${value.toFixed(value % 1 ? 1 : 0)}%`}
    times={['14:00', '14:17', '14:34']}
    timeAt={clock}
    marker={{ at: SHIPPED / LAST }}
  />
  <div
    class="border-foreground/20 bg-background absolute top-16 right-[calc(30%+0.75rem)] w-64 max-w-[58%] space-y-1.5 rounded-lg border px-3 py-2 text-xs shadow-xl"
  >
    <p class="flex flex-wrap items-center justify-between gap-2 font-medium">
      v2.14.3
      <span class="inline-flex items-center gap-1.5 text-emerald-700">
        <span class="size-1.5 rounded-full bg-emerald-600" aria-hidden="true"></span>Success
      </span>
    </p>
    <p class="text-muted-foreground">payments-service · production</p>
    <p class="text-muted-foreground">
      feat: tighten pg-pool checkout acquisition timeout to 1800ms
    </p>
    <p class="text-muted-foreground flex items-center justify-between gap-2">
      <span class="flex items-center gap-1.5"
        ><Portrait name="alex" class="size-5" />Alex Rivera</span
      ><span class="tabular-nums">Nov 26, 2:24 PM</span>
    </p>
  </div>
</Card>
