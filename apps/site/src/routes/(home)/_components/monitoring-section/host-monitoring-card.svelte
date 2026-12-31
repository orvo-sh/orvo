<script lang="ts">
  import MacCursor from '$lib/assets/mac-cursor.svg';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const uid = $props.id();

  // CPU in percent over the same window. The busy one is the host behind the alert and incident.
  const POINTS = 72;
  /** Uneven, repeatable jitter, so the lines read as samples rather than a pattern. */
  const jitter = (i: number, seed: number) => {
    const at = (n: number) => {
      const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
      return x - Math.floor(x) - 0.5;
    };
    return at(i) * 0.55 + at(Math.floor(i / 3) + 97) * 0.9 + at(Math.floor(i / 9) + 211) * 1.1;
  };
  const samples = (level: (t: number) => number, spread: number, seed: number) =>
    Array.from({ length: POINTS }, (_, i) => level(i / (POINTS - 1)) + jitter(i, seed) * spread);
  const climb = (t: number) => 39 + 50 / (1 + Math.exp(-(t - 0.43) * 24));

  const HOVERED = 42;
  const busy = samples(climb, 4, 3);
  // Round the samples off into a peak under the cursor.
  [87.4, 89.2, 90.4, 91, 90.6, 89.8, 89.4].forEach((value, i) => (busy[HOVERED - 3 + i] = value));
  const quiet = [samples(() => 27, 4, 8), samples(() => 14, 3, 5)];

  const line = (values: number[]) =>
    values
      .map(
        (value, i) => `${((i * 300) / (values.length - 1)).toFixed(1)},${(100 - value).toFixed(1)}`
      )
      .join(' ');
  const dot = { x: (HOVERED * 100) / (POINTS - 1), y: 100 - busy[HOVERED] };
</script>

<Card
  class="border-foreground/20 relative flex-1 gap-0 overflow-hidden border p-0 shadow-none ring-0"
  data-testid="host-monitoring-feature"
>
  <div
    class="flex min-h-72 flex-1 gap-3 p-5 pb-6 select-none"
    role="img"
    aria-label="CPU across three hosts: two stay steady while prod-worker-01 climbs to 91 percent"
  >
    <div
      class="text-muted-foreground flex w-10 flex-col justify-between text-sm leading-4 font-medium tabular-nums"
    >
      <span>100%</span>
      <span>50%</span>
      <span>0%</span>
    </div>
    <div class="relative my-2 flex-1">
      <div class="absolute inset-0 flex flex-col justify-between">
        <span class="border-border/70 border-t"></span>
        <span class="border-border/70 border-t"></span>
        <span class="border-border/70 border-t"></span>
      </div>
      <svg
        viewBox="0 0 300 100"
        preserveAspectRatio="none"
        class="absolute inset-0 size-full overflow-visible"
        fill="none"
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
      >
        <linearGradient id="{uid}-cpu" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--color-primary)" stop-opacity="0.3" />
          <stop offset="78%" stop-color="var(--color-primary)" stop-opacity="0" />
        </linearGradient>
        <polygon points="0,100 {line(busy)} 300,100" fill="url(#{uid}-cpu)" />
        {#each quiet as values, i (i)}
          <polyline
            points={line(values)}
            class="stroke-foreground/20"
            vector-effect="non-scaling-stroke"
          />
        {/each}
        <polyline points={line(busy)} class="stroke-primary" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="absolute" style="left:{dot.x}%; top:{dot.y}%">
        <span class="border-primary bg-card absolute size-3 -translate-1/2 rounded-full border-2"
        ></span>
        <img
          src={MacCursor}
          alt=""
          width="32"
          height="32"
          class="absolute z-10 size-8 max-w-none"
          style="transform: translate(-10px, -7px);"
        />
        <div
          class="border-foreground/25 bg-background absolute top-7 -left-10 rounded-lg sm:top-5 sm:left-3.5 border px-3 py-2 text-sm whitespace-nowrap shadow-xl"
        >
          <p class="font-medium">prod-worker-01</p>
          <p class="text-muted-foreground mt-0.5">
            CPU <span class="text-foreground font-medium tabular-nums">{busy[HOVERED]}%</span>
          </p>
        </div>
      </div>
    </div>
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
