<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Pt } from './geometry';
  import Ribbon from './ribbon.svelte';

  /** A page opening on the neutral background. The ribbon draws its lower edge. */
  let { children }: { children: Snippet } = $props();

  const wide: Pt[] = [
    [-1300, 330],
    [-600, 372],
    [-160, 336],
    [160, 352],
    [480, 372],
    [780, 330],
    [1010, 236],
    [1220, 176],
    [1460, 196],
    [1900, 120],
    [2700, 150]
  ];
  const narrow: Pt[] = [
    [-900, 330],
    [-300, 352],
    [0, 336],
    [190, 346],
    [380, 326],
    [600, 296],
    [830, 266],
    [1200, 280],
    [1800, 250]
  ];
</script>

<section class="bg-background relative isolate overflow-hidden">
  <Ribbon
    reveal
    solid
    w={24}
    seed={12}
    size={[1440, 450]}
    knots={wide}
    ground={wide}
    groundColor="var(--color-background)"
    class="absolute bottom-0 left-1/2 -z-10 -translate-x-1/2 max-lg:hidden"
  />
  <Ribbon
    reveal
    solid
    w={14}
    seed={12}
    size={[820, 400]}
    knots={narrow}
    ground={narrow}
    groundColor="var(--color-background)"
    class="absolute bottom-0 left-1/2 -z-10 -translate-x-1/2 lg:hidden"
  />
  <div class="mx-auto w-full max-w-6xl px-3 pt-24 pb-44 md:px-6 md:pt-28 lg:pb-44">
    {@render children()}
  </div>
</section>
