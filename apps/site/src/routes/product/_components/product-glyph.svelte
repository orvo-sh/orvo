<script lang="ts">
  import { ClaudeIcon } from '@repo/components/icons/claude';
  import { CodexIcon } from '@repo/components/icons/codex';
  import { CursorIcon } from '@repo/components/icons/cursor';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { PostgresqlIcon } from '@repo/components/icons/postgresql';
  import { StripeIcon } from '@repo/components/icons/stripe';
  import { IconArrowUp, IconCircleFilled } from '@tabler/icons-svelte';
  import type { ProductSlug } from '$lib/products';

  /** A small piece of each product, for links between the pages. */
  let { slug }: { slug: ProductSlug } = $props();
  const uid = $props.id();

  const spans = [
    { left: 0, width: 100, error: true },
    { left: 4, width: 92, error: true },
    { left: 6, width: 40 },
    { left: 8, width: 54 },
    { left: 62, width: 22 }
  ];
  const logs = [
    { text: 'Loaded 3 line items', color: 'text-primary/80' },
    { text: 'Pool saturated: 20 active, 0 idle', color: 'text-amber-500' },
    { text: 'Connection acquisition timed out', color: 'text-destructive/80' }
  ];
  const lines: Partial<Record<ProductSlug, string>> = {
    'metrics-monitoring':
      'M0 62 L20 58 L40 63 L60 52 L80 56 L100 44 L120 49 L140 38 L160 42 L180 28 L200 33 L220 22 L240 26',
    alerting:
      'M0 68 L20 64 L40 69 L60 63 L80 67 L100 62 L118 58 L134 26 L150 18 L166 22 L182 16 L198 52 L216 64 L240 61',
    'deployment-tracking':
      'M0 66 L20 62 L40 67 L60 61 L80 65 L100 62 L120 64 L134 28 L152 22 L172 29 L192 20 L214 26 L240 21'
  };
  const line = $derived(lines[slug]);
  const color = $derived(slug === 'metrics-monitoring' ? 'primary' : 'destructive');
</script>

<div class="flex h-32 items-center overflow-hidden px-5 select-none" aria-hidden="true">
  {#if slug === 'distributed-tracing'}
    <div class="w-full space-y-1.5">
      {#each spans as span, i (i)}
        <div class="relative h-3.5">
          <span
            class={[
              'absolute inset-y-0 rounded-sm bg-linear-to-t',
              span.error ? 'from-destructive to-destructive/65' : 'from-primary to-primary/65'
            ]}
            style="left:{span.left}%;width:{span.width}%"
          ></span>
        </div>
      {/each}
    </div>
  {:else if slug === 'service-map'}
    <div class="relative mx-auto h-24 w-full max-w-64">
      <svg viewBox="0 0 256 96" class="absolute inset-0 size-full" fill="none">
        <path
          d="M104 48 H118 Q128 48 128 38 V28 Q128 18 138 18 H152 M104 48 H118 Q128 48 128 58 V68 Q128 78 138 78 H152"
          stroke="var(--color-muted-foreground)"
          stroke-width="1.2"
        />
      </svg>
      {#each [{ name: 'checkout', icon: NodejsIcon, at: 'top-1/2 left-0 -translate-y-1/2' }, { name: 'postgres', icon: PostgresqlIcon, at: 'top-0 right-0' }, { name: 'stripe', icon: StripeIcon, at: 'right-0 bottom-0' }] as node (node.name)}
        <span
          class="bg-card ring-foreground/10 absolute flex h-9 w-26 items-center gap-2 rounded-lg px-2.5 text-sm font-medium shadow-xs ring-1 {node.at}"
        >
          <node.icon class="size-4 rounded-[3px]" alt="" />{node.name}
        </span>
      {/each}
    </div>
  {:else if slug === 'log-management'}
    <ul class="w-full divide-y font-mono text-[0.8rem]">
      {#each logs as log (log.text)}
        <li class="flex items-center gap-2.5 py-2">
          <IconCircleFilled class="size-2 shrink-0 {log.color}" />
          <span class="truncate">{log.text}</span>
        </li>
      {/each}
    </ul>
  {:else if line}
    <div class="relative h-24 w-full">
      <svg
        viewBox="0 0 240 80"
        preserveAspectRatio="none"
        class="size-full overflow-visible"
        fill="none"
      >
        <linearGradient id="{uid}-area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="var(--color-{color})" stop-opacity="0.3" />
          <stop offset="1" stop-color="var(--color-{color})" stop-opacity="0" />
        </linearGradient>
        <path d="{line} L240 80 L0 80 Z" fill="url(#{uid}-area)" />
        <path
          d={line}
          stroke="var(--color-{color})"
          stroke-width="2"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      {#if slug === 'alerting'}
        <span class="border-foreground/50 absolute inset-x-0 top-1/2 border-t border-dashed"></span>
      {:else if slug === 'deployment-tracking'}
        <span class="border-primary/80 absolute inset-y-0 left-1/2 border-l border-dashed">
          <span
            class="border-primary bg-background absolute top-0 left-0 size-3 -translate-1/2 rounded-full border-2"
          ></span>
        </span>
      {/if}
    </div>
  {:else if slug === 'heartbeat-monitoring'}
    <div class="flex w-full gap-1">
      {#each { length: 16 }, i (i)}
        <span
          class={[
            'h-9 min-w-0 flex-1 rounded-[3px] bg-linear-to-t',
            i === 12
              ? 'from-destructive to-destructive/70'
              : 'from-emerald-500/90 to-emerald-500/65'
          ]}
        ></span>
      {/each}
    </div>
  {:else if slug === 'scout-ai'}
    <div class="bg-card outline-border w-full rounded-2xl border p-2.5 outline outline-offset-4">
      <p class="px-1 text-sm">Why is checkout slow?</p>
      <span
        class="bg-primary text-primary-foreground mt-2 ml-auto grid size-7 place-items-center rounded-xl"
      >
        <IconArrowUp class="size-4" />
      </span>
    </div>
  {:else}
    <div class="mx-auto flex items-center gap-3">
      {#each [ClaudeIcon, CodexIcon, CursorIcon] as Icon, i (i)}
        <span class="bg-card grid size-11 place-items-center rounded-xl border">
          <Icon class="size-5" alt="" />
        </span>
      {/each}
      <span class="border-foreground/30 w-8 border-t border-dashed"></span>
      <span class="bg-card grid size-11 place-items-center rounded-xl border">
        <OrvoLogo class="size-7" alt="" />
      </span>
    </div>
  {/if}
</div>
