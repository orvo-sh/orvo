<script lang="ts">
  import { cn } from '@repo/components';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import type { Snippet } from 'svelte';

  let {
    href,
    class: className,
    children
  }: { href: string; class?: string; children: Snippet } = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Callers pass site paths. -->
<a
  {href}
  class={cn(
    'text-foreground bg-muted hover:bg-muted/80 focus-visible:ring-ring/40 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-base font-medium transition-colors outline-none focus-visible:ring-3',
    className
  )}
>
  {@render children()}
  <IconArrowRight class="size-4" aria-hidden="true" />
</a>
