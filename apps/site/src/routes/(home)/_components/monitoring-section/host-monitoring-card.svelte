<script lang="ts">
  import MacCursor from '$lib/assets/mac-cursor.svg';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const chartId = $props.id();
  const cpuHistory = [
    18, 22, 28, 26, 33, 38, 35, 39, 46, 52, 49, 57, 61, 58, 69, 72, 70, 76, 83, 89, 91, 88, 92, 96
  ];
</script>

<Card
  class="relative justify-between gap-0 overflow-hidden p-0 shadow-none md:col-span-6"
  data-testid="host-monitoring-feature"
>
  <div class="relative p-5 pb-0">
    <h2 class="text-secondary-foreground text-lg font-medium">Host monitoring</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[86%] text-base leading-relaxed">
      Keep track of CPU, memory, disk, and load to see how your hosts are holding up.
      <a
        href="/docs/product/hosts"
        class="text-foreground bg-highlight/30 hover:bg-highlight/50 inline-flex rounded-md px-2 text-base underline-offset-4 transition-colors"
      >
        Explore hosts <IconArrowRight class="mt-1 ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>

  <div class="relative z-10 mt-8 px-5 pb-5">
    <div class="relative h-72 pl-10 select-none">
      <div class="pointer-events-none absolute inset-y-0 -right-5 -left-5" aria-hidden="true">
        {#each [20, 40, 60, 80, 90, 100] as value (value)}
          <div
            class={`absolute inset-x-0 border-t border-dashed ${value === 80 ? 'border-orange-500/60' : value === 90 ? 'border-destructive/50' : 'border-border/50'}`}
            style={`top: ${((244 - value * 2.28) / 260) * 100}%`}
          ></div>
        {/each}
      </div>
      {#each [20, 40, 60, 80, 100] as value (value)}
        <span
          class="text-muted-foreground bg-card absolute left-0 z-10 -translate-y-1/2 pr-1.5 font-mono text-xs"
          style={`top: ${((244 - value * 2.28) / 260) * 100}%`}>{value}%</span
        >
      {/each}
      <span
        class="absolute left-12 rounded-md bg-orange-500/10 px-1.5 py-0.5 text-xs font-medium text-orange-600"
        style={`top: calc(${((244 - 80 * 2.28) / 260) * 100}% + 6px);`}>Warning · 80%</span
      >
      <svg
        viewBox="0 0 468 260"
        class="h-full w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label="Host CPU usage crosses the 80 percent threshold, triggering a high CPU alert at 91 percent"
      >
        <defs>
          <linearGradient
            id={`${chartId}-area`}
            x1="0"
            y1="16"
            x2="0"
            y2="244"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stop-color="var(--destructive)" stop-opacity="0.2" />
            <stop offset="14%" stop-color="var(--color-orange-500)" stop-opacity="0.15" />
            <stop offset="30%" stop-color="var(--primary)" stop-opacity="0.1" />
            <stop offset="100%" stop-color="var(--primary)" stop-opacity="0" />
          </linearGradient>
          <clipPath id={`${chartId}-normal`}
            ><rect x="0" y="61.6" width="468" height="198.4" /></clipPath
          >
          <clipPath id={`${chartId}-warning`}
            ><rect x="0" y="38.8" width="468" height="22.8" /></clipPath
          >
          <clipPath id={`${chartId}-error`}><rect x="0" y="0" width="468" height="38.8" /></clipPath
          >
        </defs>
        <polygon
          points={`0,244 ${cpuHistory.map((value, index) => `${(index * 467) / 23},${244 - value * 2.28}`).join(' ')} 467,244`}
          fill={`url(#${chartId}-area)`}
        />
        {#each [{ key: 'normal', stroke: 'stroke-primary' }, { key: 'warning', stroke: 'stroke-orange-500' }, { key: 'error', stroke: 'stroke-destructive' }] as band (band.key)}
          <g clip-path={`url(#${chartId}-${band.key})`}>
            <polyline
              points={cpuHistory
                .map((value, index) => `${(index * 467) / 23},${244 - value * 2.28}`)
                .join(' ')}
              fill="none"
              class={band.stroke}
              stroke-width="2"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />
          </g>
        {/each}
        <line
          x1={(20 * 467) / 23}
          x2={(20 * 467) / 23}
          y1={244 - 91 * 2.28}
          y2="244"
          class="stroke-muted-foreground/30"
          stroke-dasharray="3 3"
          vector-effect="non-scaling-stroke"
        />
        <circle
          cx={(20 * 467) / 23}
          cy={244 - 91 * 2.28}
          r="5"
          class="fill-destructive stroke-card"
          stroke-width="3"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <div class="pointer-events-none absolute inset-y-0 right-0 left-10">
        <img
          src={MacCursor}
          alt=""
          width="32"
          height="32"
          class="absolute z-10 size-8"
          style={`left: ${(20 / 23) * 100}%; top: ${((244 - 91 * 2.28) / 260) * 100}%; transform: translate(-9px, -2px);`}
          aria-hidden="true"
        />
        <div
          class="border-foreground/25 bg-background absolute grid min-w-36 gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl"
          style={`right: ${(1 - 20 / 23) * 100}%; top: ${((244 - 91 * 2.28) / 260) * 100}%; transform: translate(-10px, 10px);`}
        >
          <p class="font-medium">prod-worker-01</p>
          <div class="flex items-center gap-2">
            <span class="bg-destructive size-2 rounded-xs"></span><span
              class="text-muted-foreground">CPU utilisation</span
            ><span class="ml-auto font-mono text-sm font-medium">91%</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</Card>
