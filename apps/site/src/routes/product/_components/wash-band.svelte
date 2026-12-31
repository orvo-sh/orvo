<script lang="ts">
  import Fringe from '$lib/crayon/fringe.svelte';
  import type { Snippet } from 'svelte';

  let {
    labelledby,
    seed = 8,
    children
  }: { labelledby: string; seed?: number; children: Snippet } = $props();
</script>

<section
  aria-labelledby={labelledby}
  class="bg-crayon-wash relative mt-6 mb-20 overflow-x-clip py-14 md:mt-10 md:mb-28 md:py-20"
>
  <Fringe side="bottom" {seed} color="var(--color-crayon-wash)" />
  <div class="relative z-10 mx-auto w-full max-w-6xl px-3 md:px-6">
    {@render children()}
  </div>
</section>
