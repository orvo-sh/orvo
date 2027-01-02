<script lang="ts">
  import type { Pt } from './geometry';
  import Ribbon from './ribbon.svelte';

  /** A slim ribbon that eases reading pages into the footer, for pages without the closing section. */
  const knots: Pt[] = [
    [-1300, 74],
    [-820, 96],
    [-420, 70],
    [-60, 92],
    [280, 104],
    [600, 84],
    [900, 62],
    [1180, 74],
    [1500, 98],
    [1900, 72],
    [2700, 90]
  ];
</script>

<div
  class="relative -mb-px h-[150px] overflow-hidden"
  aria-hidden="true"
  data-testid="page-end-ribbon"
>
  <Ribbon
    solid
    seed={17}
    w={16}
    size={[1440, 150]}
    {knots}
    ground={knots}
    class="absolute bottom-0 left-1/2 -translate-x-1/2"
  />
</div>
