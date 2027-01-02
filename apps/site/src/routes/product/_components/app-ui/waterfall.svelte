<script lang="ts">
  import { cn } from '@repo/components';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PostgresqlIcon } from '@repo/components/icons/postgresql';
  import { StripeIcon } from '@repo/components/icons/stripe';
  import { Label } from '@repo/components/ui/label';
  import { IconChevronDown, IconWorld } from '@tabler/icons-svelte';
  import type { Span } from './spans';

  /** The trace waterfall from the app. Keep in step with `span-waterfall.svelte` there. */
  type Props = {
    spans: Span[];
    /** Length of the whole trace in milliseconds. */
    total: number;
    selected?: string;
    onselect?: (id: string) => void;
    /** Width of the span name column. */
    column?: string;
    class?: string;
  };
  let {
    spans,
    total,
    selected,
    onselect,
    column = 'w-[236px] md:w-[20rem]',
    class: className
  }: Props = $props();

  const icons = { nodejs: NodejsIcon, postgresql: PostgresqlIcon, stripe: StripeIcon };
  const LANE_INSET = 12;
  const duration = (ms: number) =>
    ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
  const ruler = $derived(
    [0, 25, 50, 75, 100].map((x) => ({ x, label: x ? duration((total * x) / 100) : '0' }))
  );
  const hasChildren = (i: number) => (spans[i + 1]?.depth ?? 0) > spans[i]!.depth;
</script>

<div class={cn('w-full overflow-x-auto', className)}>
  <div class="min-w-[36rem] font-mono text-xs">
    <div
      class="text-muted-foreground bg-background sticky top-0 z-20 flex items-center border-b py-2 pr-2 font-sans tracking-wide uppercase"
    >
      <Label class={cn('shrink-0 px-3 text-xs font-normal', column)}>Span</Label>
      <div class="min-w-0 flex-1 pr-2" aria-hidden="true">
        <div class="relative h-full" style="margin-left:{LANE_INSET}px">
          {#each ruler as { x, label } (x)}
            <Label
              class="absolute top-1/2 text-xs font-normal normal-case tabular-nums"
              style="left:{x}%; transform: translateX({x === 0
                ? '0'
                : x === 100
                  ? '-100%'
                  : '-50%'}) translateY(-50%)">{label}</Label
            >
          {/each}
        </div>
      </div>
    </div>

    {#each spans as span, i (span.id)}
      {@const isSelected = span.id === selected}
      <svelte:element
        this={onselect ? 'button' : 'div'}
        type={onselect ? 'button' : undefined}
        role={onselect ? 'button' : undefined}
        aria-pressed={onselect ? isSelected : undefined}
        onclick={() => onselect?.(span.id)}
        class={cn(
          'group flex w-full items-center pr-2 text-left transition-colors outline-none',
          onselect &&
            'focus-visible:ring-ring/50 cursor-pointer focus-visible:ring-2 focus-visible:ring-inset',
          span.error
            ? ['bg-destructive/8 text-destructive', onselect && 'hover:bg-destructive/18']
            : ['text-secondary-foreground', onselect && 'hover:bg-muted'],
          isSelected && (span.error ? 'bg-destructive/18' : 'bg-muted')
        )}
      >
        <span
          class={cn('flex h-9 min-w-0 shrink-0 items-center border-r pr-2', column)}
          style="padding-left:{8 + span.depth * 12}px"
        >
          <span
            class="text-muted-foreground mr-0.5 flex size-4 shrink-0 items-center justify-center"
          >
            {#if hasChildren(i)}<IconChevronDown class="size-3.5" aria-hidden="true" />{/if}
          </span>
          {#if span.icon === 'http'}
            <IconWorld class="text-muted-foreground mr-1.5 size-3.5 shrink-0" aria-hidden="true" />
          {:else if span.icon}
            {@const Icon = icons[span.icon]}
            <Icon class="mr-1.5 size-3.5 shrink-0 rounded-[3px] object-contain" alt="" />
          {/if}
          <span class="min-w-0 truncate leading-normal">{span.name}</span>
        </span>
        <span class="block min-w-0 flex-1 pr-2">
          <span class="relative block h-9" style="margin-left:{LANE_INSET}px">
            {#each [25, 50, 75] as x (x)}
              <span class="bg-border/30 absolute inset-y-0 w-px" style="left:{x}%"></span>
            {/each}
            <span
              class={cn(
                'bar absolute top-1/2 h-4 -translate-y-1/2 rounded-sm bg-linear-to-t',
                span.error ? 'from-destructive to-destructive/65' : 'from-primary to-primary/65',
                isSelected ? 'ring-primary/20 ring-2' : 'opacity-90'
              )}
              style="left:{(span.start / total) * 100}%; width:max({(span.ms / total) * 100}%, 2px)"
            ></span>
          </span>
        </span>
      </svelte:element>
    {/each}
  </div>
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .bar {
      transition:
        left 320ms cubic-bezier(0.23, 1, 0.32, 1),
        width 320ms cubic-bezier(0.23, 1, 0.32, 1);
    }
  }
</style>
