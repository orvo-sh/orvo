<script lang="ts">
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const metrics = [
    {
      title: 'CPU utilisation',
      value: '61%',
      range: [35, 90],
      history: [54, 59, 52, 62, 55, 66, 57, 77, 60, 53, 58, 65, 56, 62, 69, 61, 83, 64, 57, 62, 70, 59, 54, 62, 57, 68, 56, 64, 58, 66, 61]
    },
    {
      title: 'Memory usage',
      value: '62%',
      range: [44, 86],
      history: [58, 61, 57, 60, 62, 59, 76, 62, 56, 61, 58, 63, 59, 61, 66, 58, 61, 60, 80, 63, 61, 58, 62, 60, 63, 67, 60, 57, 61, 59, 62]
    },
    {
      title: 'System load',
      value: '1.42',
      range: [0.5, 2.6],
      history: [0.95, 1.08, 0.91, 1.04, 1.12, 1.38, 1.24, 1.3, 1.64, 1.39, 1.12, 1.05, 1.24, 1.1, 1.3, 1.51, 1.78, 1.68, 2.05, 1.82, 1.56, 1.41, 1.27, 1.11, 1.22, 1.29, 1.13, 1.48, 1.32, 1.49, 1.42]
    }
  ];

  const diskHistory = [42, 42, 42, 42, 44, 44, 44, 44, 44, 46, 46, 46, 49, 49, 49, 49, 49, 50, 50, 50, 53, 53, 53, 54, 54, 54];

  function chartPoints(history: number[], [min, max]: number[], height: number, stepped = false) {
    const heights = history.map((value) => (1 - (value - min) / (max - min)) * height);
    return heights
      .flatMap((y, index) => {
        const x = (index * 120) / (heights.length - 1);
        return stepped && index > 0 && heights[index - 1] !== y
          ? [`${x},${heights[index - 1]}`, `${x},${y}`]
          : [`${x},${y}`];
      })
      .join(' ');
  }
</script>

{#snippet sparkline(history: number[], range: number[])}
  {@const points = chartPoints(history, range, 56)}
  <svg
    viewBox="0 0 120 56"
    preserveAspectRatio="none"
    class="text-primary/45 pointer-events-none absolute inset-x-0 bottom-0 h-3/4 w-full"
    aria-hidden="true"
  >
    <polygon points={`0,56 ${points} 120,56`} fill="currentColor" opacity="0.24" />
    <polyline
      {points}
      fill="none"
      stroke="currentColor"
      stroke-width="1.25"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
{/snippet}

<Card
  class="border-foreground/20 relative flex-1 gap-0 overflow-hidden p-0 shadow-none border ring-0"
  data-testid="host-monitoring-feature"
>
  <div class="flex flex-1 flex-col gap-2.5 p-5">
    <dl class="grid grid-cols-3 gap-2">
      {#each metrics as { title, value, history, range } (title)}
        <div class="border-foreground/10 bg-card from-card to-background relative flex min-h-36 flex-col overflow-hidden rounded-lg border bg-linear-to-b p-2.5 shadow-xs sm:min-h-40 sm:p-3">
          <dt class="text-secondary-foreground relative z-10 text-xs leading-4 font-medium">
            {title}
          </dt>
          <dd class="text-primary relative z-10 grid flex-1 place-items-center text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
            {value}
          </dd>
          {@render sparkline(history, range)}
        </div>
      {/each}
    </dl>

    <figure class="flex min-h-32 flex-1 flex-col gap-2 px-1 pt-2">
      <figcaption class="text-secondary-foreground flex items-baseline justify-between text-xs font-medium">
        Disk usage
        <span class="text-muted-foreground font-mono font-normal">54%</span>
      </figcaption>
      <div class="flex min-h-16 flex-1 gap-2">
        <div aria-hidden="true" class="text-muted-foreground flex flex-col justify-between font-mono text-xs leading-4">
          <span>60%</span>
          <span>50%</span>
          <span>40%</span>
        </div>
        <div class="relative my-2 flex-1">
          <div aria-hidden="true" class="pointer-events-none absolute inset-0 flex flex-col justify-between">
            <span class="border-border/80 border-t"></span>
            <span class="border-border/80 border-t"></span>
            <span class="border-border/80 border-t"></span>
          </div>
          <svg
            viewBox="0 0 120 40"
            preserveAspectRatio="none"
            class="text-primary/55 relative block h-full w-full"
            role="img"
            aria-label="Disk usage rose in steps from 42 to 54 percent over the last hour"
          >
            <polyline
              points={chartPoints(diskHistory, [40, 60], 40, true)}
              fill="none"
              stroke="currentColor"
              stroke-width="1.35"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />
          </svg>
        </div>
      </div>
    </figure>
  </div>

  <div class="relative px-5 pt-0 pb-5">
    <h2 class="text-secondary-foreground text-lg font-medium">Host monitoring</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[86%] text-base leading-relaxed">
      Keep track of CPU, memory, disk, and load to see how your hosts are holding up.
      <a
        href="/docs/product/hosts"
        class="text-foreground inline-flex items-center text-base underline underline-offset-4"
      >
        Explore hosts <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>
</Card>
