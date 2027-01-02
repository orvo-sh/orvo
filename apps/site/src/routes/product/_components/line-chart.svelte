<script lang="ts">
  /** The chart from the app, drawn so it renders on the server. Values sit in a 0-100 box and stretch to fit. */
  type Series = { name: string; values: number[]; color: string; fill?: boolean };
  type Props = {
    label: string;
    series: Series[];
    max: number;
    ticks: number[];
    format: (value: number) => string;
    /** Labels spread evenly along the bottom. */
    times: string[];
    /** Where a release went out, from 0 to 1. Name it to show its details beside the pin. */
    marker?: { at: number; version?: string; service?: string } | null;
    threshold?: number | null;
    /** Stretches to colour in, from 0 to 1. */
    spans?: { from: number; to: number }[];
    /** Names the moment under the pointer. */
    timeAt?: (index: number) => string;
    class?: string;
  };
  let {
    label,
    series,
    max,
    ticks,
    format,
    times,
    marker = null,
    threshold = null,
    spans = [],
    timeAt,
    class: className = 'h-64'
  }: Props = $props();

  const uid = $props.id();
  let hovered = $state<number | null>(null);
  const count = $derived(series[0]?.values.length ?? 0);
  const y = (value: number) => 100 - (Math.min(value, max) / max) * 100;
  const path = (values: number[]) =>
    values
      .map(
        (value, i) =>
          `${i ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(2)} ${y(value).toFixed(2)}`
      )
      .join('');
  const move = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width;
    hovered = Math.max(0, Math.min(count - 1, Math.round(at * (count - 1))));
  };
</script>

<figure
  class="grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-3 {className}"
  aria-label={label}
>
  <div class="text-foreground/80 relative w-11 text-xs font-medium tabular-nums" aria-hidden="true">
    {#each ticks as tick (tick)}
      <span class="absolute left-0 -translate-y-1/2" style:top="{y(tick)}%">{format(tick)}</span>
    {/each}
  </div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="relative min-h-0 touch-pan-y"
    onpointermove={move}
    onpointerleave={() => (hovered = null)}
  >
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      class="absolute inset-0 size-full overflow-visible"
      aria-hidden="true"
    >
      {#each ticks as tick (tick)}
        <line
          x1="0"
          x2="100"
          y1={y(tick)}
          y2={y(tick)}
          stroke="var(--color-border)"
          vector-effect="non-scaling-stroke"
        />
      {/each}
      {#each spans as span, i (i)}
        <rect
          x={span.from * 100}
          width={(span.to - span.from) * 100}
          y="0"
          height="100"
          fill="var(--color-destructive)"
          opacity="0.1"
        />
      {/each}
      {#each series as line, i (line.name)}
        {#if line.fill}
          <linearGradient id="{uid}-{i}" x1="0" x2="0" y1="0" y2="1">
            <stop
              offset="0"
              stop-color={line.color}
              stop-opacity={series.length === 1 ? 0.44 : 0.2}
            />
            <stop offset="1" stop-color={line.color} stop-opacity="0" />
          </linearGradient>
          <path d="{path(line.values)}L100 100L0 100Z" fill="url(#{uid}-{i})" />
        {/if}
        <path
          d={path(line.values)}
          fill="none"
          stroke={line.color}
          stroke-width="2"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
        />
      {/each}
      {#if threshold !== null}
        <line
          x1="0"
          x2="100"
          y1={y(threshold)}
          y2={y(threshold)}
          stroke="var(--color-foreground)"
          stroke-width="1.5"
          stroke-dasharray="5 4"
          vector-effect="non-scaling-stroke"
        />
      {/if}
    </svg>

    {#if marker}
      <div
        class="border-primary/80 pointer-events-none absolute inset-y-0 border-l border-dashed"
        style:left="{marker.at * 100}%"
      >
        <span
          class="border-primary bg-background absolute top-0 left-0 size-3 -translate-1/2 rounded-full border-2"
        ></span>
        {#if marker.version}
          <div
            class="border-foreground/25 bg-background absolute top-3 z-20 hidden w-max gap-1 rounded-lg border px-2.5 py-2 text-sm shadow-xl sm:grid {marker.at >
            0.3
              ? 'right-2.5'
              : 'left-2.5'}"
          >
            <p class="flex items-center gap-1.5 font-medium">
              <span class="bg-primary size-2 shrink-0 rounded-xs"></span>{marker.version}
            </p>
            <p class="text-muted-foreground leading-snug">{marker.service}</p>
          </div>
        {/if}
      </div>
    {/if}

    {#if hovered !== null && timeAt}
      {@const at = hovered / (count - 1)}
      <div
        class="border-foreground/40 pointer-events-none absolute inset-y-0 z-10 border-l"
        style:left="{at * 100}%"
      >
        <div
          class="border-foreground/25 bg-background absolute top-10 z-30 grid w-max min-w-36 gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl {at >
          0.5
            ? 'right-3'
            : 'left-3'}"
        >
          <span class="font-medium tabular-nums">{timeAt(hovered)}</span>
          {#each series as line (line.name)}
            <span class="flex items-center gap-2">
              <span class="size-2 rounded-xs" style:background={line.color}></span>
              <span class="text-muted-foreground">{line.name}</span>
              <span class="ml-auto pl-3 font-mono font-medium tabular-nums"
                >{format(line.values[hovered]!)}</span
              >
            </span>
          {/each}
        </div>
      </div>
    {/if}
  </div>
  <div
    class="text-foreground/80 col-start-2 mt-2 flex justify-between text-xs font-medium tabular-nums"
    aria-hidden="true"
  >
    {#each times as time (time)}<span>{time}</span>{/each}
  </div>
</figure>
