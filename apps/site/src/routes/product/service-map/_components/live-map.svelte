<script lang="ts">
  import { cn } from '@repo/components';
  import { Button } from '@repo/components/ui/button';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import MapIcon from './map-icon.svelte';
  import { column, edges, HEIGHT, NODE, nodes, route, WIDTH, type MapNode } from './map-data';

  /** Nodes and the side panel follow `service-node.svelte` and `service-inspector.svelte` in the app. */
  const byId = new Map(nodes.map((node) => [node.id, node]));

  let picked = $state('payments-service');
  let board = $state<HTMLElement>();
  const node = $derived(byId.get(picked)!);
  const directions = $derived([
    { title: 'Upstream', side: 'from' as const, list: edges.filter(({ to }) => to === picked) },
    { title: 'Downstream', side: 'to' as const, list: edges.filter(({ from }) => from === picked) }
  ]);
  const near = $derived(
    new Set([
      picked,
      ...edges.flatMap(({ from, to }) => (from === picked ? [to] : to === picked ? [from] : []))
    ])
  );

  const number = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const rate = ({ errors, total }: { errors: number; total: number }, digits = 1) => {
    const value = (errors / total) * 100;
    if (!value) return '0%';
    const smallest = 10 ** -digits;
    return value < smallest ? `<${smallest}%` : `${Number(value.toFixed(digits))}%`;
  };
  const failing = ({ errors, total }: { errors: number; total: number }) => errors / total >= 0.01;
  const latency = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);

  const pick = (id: string) => {
    picked = id;
    // On phones the map scrolls, so keep the chosen service in view.
    const x = column(byId.get(id)!);
    board?.scrollTo({ left: x - 90, behavior: 'smooth' });
  };
  const openOnPicked = (element: HTMLElement) => {
    element.scrollLeft = column(byId.get(picked)!) - 90;
  };
  const kinds: Record<MapNode['kind'], string> = {
    service: 'Instrumented service',
    database: 'External database',
    messaging: 'External messaging',
    external: 'External API'
  };
</script>

<div
  class="border-foreground/20 bg-background grid grid-cols-1 overflow-hidden rounded-xl border lg:grid-cols-[minmax(0,1fr)_18rem]"
>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    bind:this={board}
    use:openOnPicked
    class="board overflow-x-auto"
    tabindex="0"
    role="group"
    aria-label="Service map"
  >
    <div class="relative mx-auto" style="width:{WIDTH}px;height:{HEIGHT}px">
      <svg
        viewBox="0 0 {WIDTH} {HEIGHT}"
        class="absolute inset-0 size-full"
        fill="none"
        stroke="var(--color-muted-foreground)"
        aria-hidden="true"
      >
        <defs>
          <marker
            id="map-arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M1 1 L7 4 L1 7" stroke-width="1.2" />
          </marker>
        </defs>
        {#each edges as edge (`${edge.from}-${edge.to}`)}
          <path
            d={route(byId.get(edge.from)!, byId.get(edge.to)!)}
            stroke-width="1.2"
            marker-end="url(#map-arrow)"
            class="motion-safe:transition-opacity"
            opacity={edge.from === picked || edge.to === picked ? 1 : 0.2}
          />
        {/each}
      </svg>
      {#each nodes as item (item.id)}
        <button
          type="button"
          aria-pressed={item.id === picked}
          onclick={() => pick(item.id)}
          style="left:{column(item)}px;top:{item.y}px;width:{NODE.width}px;height:{NODE.height}px"
          class={cn(
            'bg-card ring-foreground/10 hover:ring-foreground/20 focus-visible:ring-ring absolute flex cursor-pointer flex-col justify-between rounded-lg p-3 text-left shadow-xs ring-1 transition-[box-shadow,opacity] duration-150 outline-none focus-visible:ring-2',
            failing(item) && 'ring-destructive/25',
            item.id === picked && 'ring-primary/70',
            !near.has(item.id) && 'opacity-45 hover:opacity-100'
          )}
        >
          <span class="flex w-full min-w-0 items-center gap-2">
            <MapIcon icon={item.icon} />
            <span class="truncate text-sm font-medium">{item.id}</span>
          </span>
          <span class="text-muted-foreground flex w-full justify-between text-xs tabular-nums">
            <span>{number.format(item.total)} {item.kind === 'service' ? 'spans' : 'calls'}</span>
            {#if item.kind !== 'service'}<span>External</span>{/if}
          </span>
          <span class="text-muted-foreground flex w-full justify-between text-xs tabular-nums">
            <span class={failing(item) ? 'text-destructive' : ''}>{rate(item)} errors</span>
            <span>p95 {latency(item.p95)}</span>
          </span>
        </button>
      {/each}
    </div>
  </div>

  <div
    class="border-t lg:relative lg:border-t-0 lg:border-l"
    role="region"
    aria-label="Selected service"
    aria-live="polite"
  >
    <div class="flex flex-col lg:absolute lg:inset-0">
      <div class="flex items-center gap-3 px-4 py-4">
        <MapIcon icon={node.icon} class="size-5" />
        <div class="min-w-0">
          <p class="truncate text-sm font-medium">{node.id}</p>
          <p class="text-muted-foreground mt-0.5 text-xs">{kinds[node.kind]}</p>
        </div>
      </div>
      <dl class="grid grid-cols-2 gap-x-5 gap-y-4 border-t px-4 pt-4 pb-5 text-xs tabular-nums">
        {#each [{ name: node.kind === 'service' ? 'Spans' : 'Calls', value: node.total.toLocaleString('en-US') }, { name: 'p95 latency', value: latency(node.p95) }, { name: 'Errors', value: node.errors.toLocaleString('en-US'), bad: node.errors > 0 }, { name: 'Error rate', value: rate(node, 2), bad: failing(node) }] as item (item.name)}
          <div>
            <dt class="text-muted-foreground">{item.name}</dt>
            <dd class={cn('mt-1 text-base font-medium', item.bad && 'text-destructive')}>
              {item.value}
            </dd>
          </div>
        {/each}
      </dl>
      <div class="min-h-0 flex-1 lg:overflow-y-auto">
        {#each directions as { title, side, list } (title)}
          {#if list.length}
            <section class="border-t py-3" aria-label={title}>
              <h3 class="text-muted-foreground mb-1 px-4 text-xs font-medium">
                {title}<span class="ml-1.5 font-normal tabular-nums">{list.length}</span>
              </h3>
              {#each list as edge (edge[side])}
                {@const other = byId.get(edge[side])!}
                <Button
                  variant="ghost"
                  class="mx-1.5 h-auto min-h-11 w-[calc(100%-0.75rem)] justify-between gap-3 px-2.5 py-1.5 text-sm font-normal"
                  onclick={() => pick(other.id)}
                >
                  <span class="flex min-w-0 items-center gap-2.5">
                    <MapIcon icon={other.icon} />
                    <span class="truncate">{other.id}</span>
                  </span>
                  <span class="text-muted-foreground shrink-0 text-right text-xs tabular-nums">
                    <span class="block">{number.format(edge.total)} calls</span>
                    <span class={cn('block', failing(edge) && 'text-destructive')}
                      >{rate(edge, 2)} errors</span
                    >
                  </span>
                </Button>
              {/each}
            </section>
          {/if}
        {/each}
      </div>
      <div class="border-t p-3">
        <Button href="/product/distributed-tracing" size="sm" class="w-full">
          View traces <IconArrowRight data-slot="button-icon" />
        </Button>
      </div>
    </div>
  </div>
</div>

<style>
  .board {
    background-image: radial-gradient(
      color-mix(in oklab, var(--color-foreground) 12%, transparent) 1px,
      transparent 1px
    );
    background-size: 20px 20px;
  }
</style>
