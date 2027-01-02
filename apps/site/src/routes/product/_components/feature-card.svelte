<script lang="ts">
  import { cn } from '@repo/components';
  import { Card, CardContent } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import type { Snippet } from 'svelte';

  /** A drawing with its caption, laid out like the Scout cards on the homepage. Place inside a grid. */
  let {
    title,
    link,
    class: className,
    flush = false,
    visual,
    children
  }: {
    title: string;
    link?: { href: string; label: string };
    class?: string;
    /** Lets the drawing run to the edges of the card. */
    flush?: boolean;
    visual: Snippet;
    children: Snippet;
  } = $props();
</script>

<Card
  class={cn(
    'border-foreground/20 bg-card row-span-2 grid min-w-0 grid-cols-1 grid-rows-subgrid gap-0 overflow-hidden border p-0 shadow-none ring-0',
    className
  )}
>
  <div class={cn('min-w-0', !flush && 'p-5')}>{@render visual()}</div>
  <CardContent class="p-5 pt-3">
    <h3 class="text-secondary-foreground text-lg font-medium">{title}</h3>
    <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
      {@render children()}
      {#if link}
        <!-- eslint-disable svelte/no-navigation-without-resolve -- Callers pass site paths. -->
        <a
          href={link.href}
          class="text-foreground inline-flex items-center underline underline-offset-4"
        >
          {link.label}
          <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
        </a>
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      {/if}
    </p>
  </CardContent>
</Card>
