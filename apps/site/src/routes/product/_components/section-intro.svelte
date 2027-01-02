<script lang="ts">
  import type { Snippet } from 'svelte';

  let { id, title, children }: { id: string; title: string; children?: Snippet } = $props();
</script>

<h2 {id} class="max-w-2xl text-3xl font-medium tracking-tight text-balance lg:text-4xl">
  {title}
</h2>
{#if children}
  <p class="text-secondary-foreground mt-3 max-w-150 text-lg leading-relaxed text-pretty">
    {@render children()}
  </p>
{/if}
