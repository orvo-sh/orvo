<script lang="ts">
  import type { DeploymentMarker } from '$lib/deployments/cluster-markers';
  import DeploymentMarkersLines from '@app/routes/(dashboard)/a/[app_id]/_components/deployment-markers-lines.svelte';
  import DeploymentMarkersPins from '@app/routes/(dashboard)/a/[app_id]/_components/deployment-markers-pins.svelte';
  import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-svelte';

  const {
    lanes,
    markers,
    incident
  }: {
    // Every lane shares one time axis, and higher is worse in all of them.
    lanes: {
      label: string;
      points: { at: number; value: number }[];
      current: number;
      baseline: number;
      format: (value: number) => string;
      alerting: boolean;
    }[];
    markers: DeploymentMarker[];
    incident: { openedAt: Date } | null;
  } = $props();

  const uid = $props.id();
  const laneHeight = 92;
  const laneGap = 20;
  const top = 28;
  const height = $derived(lanes.length * laneHeight + (lanes.length - 1) * laneGap);

  let width = $state(0);
  let hovered = $state<number | null>(null);

  const start = $derived(lanes[0].points[0].at);
  const end = $derived(lanes[0].points[lanes[0].points.length - 1].at);
  const x = (at: number) => ((at - start) / (end - start)) * width;
  const laneTop = (index: number) => index * (laneHeight + laneGap);

  const paths = $derived(
    lanes.map((lane, index) => {
      // Leave room above the baseline so a calm hour doesn't look like a spike.
      const max = Math.max(lane.baseline * 2.5, ...lane.points.map((p) => p.value * 1.12));
      const bottom = laneTop(index) + laneHeight;
      const y = (value: number) => bottom - (value / max) * laneHeight;
      const line = lane.points.map((p) => `${x(p.at)},${y(p.value)}`).join('L');
      return {
        y,
        bottom,
        line: `M${line}`,
        area: `M${x(lane.points[0].at)},${bottom}L${line}L${x(lane.points[lane.points.length - 1].at)},${bottom}Z`
      };
    })
  );

  const ticks = $derived.by(() => {
    const step = 15 * 60_000;
    const first = Math.ceil(start / step) * step;
    return Array.from({ length: 5 }, (_, i) => first + i * step).filter(
      (at) => x(at) > 16 && x(at) < width - 16
    );
  });
  const time = (at: number) =>
    new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  const incidentX = $derived(incident ? Math.max(0, x(incident.openedAt.getTime())) : width);
</script>

<div class="bg-card rounded-xl border p-4 sm:p-5" data-testid="home-health">
  <div class="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
    <div class="col-span-2 grid grid-cols-2 gap-x-6 sm:col-span-1 sm:block sm:pt-7">
      {#each lanes as lane, index (lane.label)}
        {@const change = lane.current - lane.baseline}
        <div class={['sm:h-23', index > 0 && 'sm:mt-5']}>
          <p class="text-muted-foreground text-xs">{lane.label}</p>
          <p class="mt-1 text-2xl leading-none font-semibold tracking-tight tabular-nums">
            {lane.format(hovered === null ? lane.current : lane.points[hovered].value)}
          </p>
          <p class="text-muted-foreground mt-2 flex items-center gap-1 text-xs tabular-nums">
            {#if hovered !== null}
              at {time(lane.points[hovered].at)}
            {:else if Math.abs(change) / (lane.baseline || 1) < 0.1}
              Steady
            {:else}
              <span
                class={[
                  'inline-flex items-center gap-1',
                  change > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-green-700 dark:text-green-400'
                ]}
              >
                {#if change > 0}<IconTrendingUp class="size-3" />{:else}<IconTrendingDown
                    class="size-3"
                  />{/if}
                {change > 0 ? 'Up' : 'Down'}
              </span>
              from {lane.format(lane.baseline)}
            {/if}
          </p>
        </div>
      {/each}
    </div>

    <div class="relative col-span-2 min-w-0 sm:col-span-1" bind:clientWidth={width}>
      {#if width > 0}
        <svg
          {width}
          height={top + height + 24}
          class="block overflow-visible"
          role="img"
          aria-label={lanes
            .map((l) => `${l.label} ${l.format(l.current)}, previously ${l.format(l.baseline)}`)
            .join('. ')}
          onpointermove={(event) => {
            const at =
              start +
              ((event.clientX - event.currentTarget.getBoundingClientRect().left) / width) *
                (end - start);
            const points = lanes[0].points;
            hovered = points.reduce(
              (best, p, i) => (Math.abs(p.at - at) < Math.abs(points[best].at - at) ? i : best),
              0
            );
          }}
          onpointerleave={() => (hovered = null)}
        >
          <defs>
            <clipPath id={`${uid}-before`}
              ><rect x="0" y="-8" width={incidentX} height={height + 16} /></clipPath
            >
            <clipPath id={`${uid}-during`}
              ><rect
                x={incidentX}
                y="-8"
                width={Math.max(0, width - incidentX) + 2}
                height={height + 16}
              /></clipPath
            >
          </defs>
          <rect {width} height={top + height + 24} fill="transparent" />
          <g transform={`translate(0 ${top})`}>
            {#each lanes as lane, index (lane.label)}
              {@const path = paths[index]}
              {#if incident && lane.alerting}
                <rect
                  x={incidentX}
                  y={laneTop(index)}
                  width={width - incidentX}
                  height={laneHeight}
                  class="fill-red-500/5 dark:fill-red-400/10"
                />
              {/if}
              <line
                x1="0"
                x2={width}
                y1={path.bottom}
                y2={path.bottom}
                stroke="var(--color-border)"
              />
              <line
                x1="0"
                x2={width}
                y1={path.y(lane.baseline)}
                y2={path.y(lane.baseline)}
                stroke="var(--color-muted-foreground)"
                stroke-opacity="0.45"
                stroke-dasharray="2 4"
              />
              {#each ['before', 'during'] as part (part)}
                {@const color =
                  part === 'during' && lane.alerting
                    ? 'var(--color-destructive)'
                    : 'var(--color-primary)'}
                <g clip-path={`url(#${uid}-${part})`}>
                  <path d={path.area} fill={color} fill-opacity="0.08" />
                  <path
                    d={path.line}
                    fill="none"
                    stroke={color}
                    stroke-width="1.75"
                    stroke-linejoin="round"
                  />
                </g>
              {/each}
              <text
                x="0"
                y={laneTop(index) + 10}
                class="fill-muted-foreground text-[11px] sm:hidden">{lane.label}</text
              >
              {#if hovered !== null}
                <circle
                  cx={x(lane.points[hovered].at)}
                  cy={path.y(lane.points[hovered].value)}
                  r="3.5"
                  fill="var(--color-background)"
                  stroke="var(--color-foreground)"
                  stroke-width="1.5"
                />
              {/if}
            {/each}
            {#if hovered !== null}
              <line
                x1={x(lanes[0].points[hovered].at)}
                x2={x(lanes[0].points[hovered].at)}
                y1="0"
                y2={height}
                stroke="var(--color-foreground)"
                stroke-opacity="0.2"
              />
            {/if}
            <DeploymentMarkersLines {markers} xScale={(v) => x(v.getTime())} {width} {height} />
            {#each markers as marker (marker.id)}
              <text
                x={x(new Date(marker.deployedAt).getTime()) - 10}
                y="-12"
                text-anchor="end"
                class="fill-foreground text-xs">{marker.version} deployed</text
              >
            {/each}
            {#if incident}
              <text x={incidentX + 4} y="-12" class="fill-red-700 text-xs dark:fill-red-400"
                >Incident opened</text
              >
            {/if}
            {#each ticks as tick (tick)}
              <text
                x={x(tick)}
                y={height + 18}
                text-anchor="middle"
                class="fill-muted-foreground text-[11px] tabular-nums">{time(tick)}</text
              >
            {/each}
          </g>
        </svg>
        <DeploymentMarkersPins
          {markers}
          appId="app_orvo"
          xScale={(v) => x(v.getTime())}
          {width}
          {height}
          padding={{ top, left: 0 }}
        />
      {/if}
    </div>
  </div>
</div>
