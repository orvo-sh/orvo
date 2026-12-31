<script lang="ts">
  import { through, toPath, wobble, type Pt } from './geometry';
  import Ink from './ink.svelte';

  type Props = {
    /** The line the stripes follow, in px. */
    knots: Pt[];
    size: [number, number];
    /** Stripe width. */
    w?: number;
    seed?: number;
    /** Covers what is behind the ribbon instead of letting it show through the crayon. */
    solid?: boolean;
    /** Colours in everything under this line. */
    ground?: Pt[];
    groundColor?: string;
    /** Sweeps in when the page opens. */
    reveal?: boolean;
    class?: string;
  };
  let {
    knots,
    size,
    w = 26,
    seed = 3,
    solid = false,
    ground,
    groundColor = 'var(--color-crayon-wash)',
    reveal = false,
    class: className = ''
  }: Props = $props();

  const BLEED = 1200;
  const TOP = 120;
  const width = $derived(size[0] + BLEED * 2);
  const height = $derived(size[1] + TOP * 2);
  const viewBox = $derived(`${-BLEED} ${-TOP} ${width} ${height}`);
  const box = $derived(
    `position:absolute;max-width:none;left:${-BLEED}px;top:${-TOP}px;width:${width}px;height:${height}px;`
  );

  const stripes = $derived(
    [1, 2, 3, 4].map((n, i) => ({
      color: `var(--color-crayon-${n})`,
      d: toPath(
        wobble(
          through(
            knots.map(([x, y]) => [x, y + (i - 1.5) * w * 1.13] as const),
            10
          ),
          seed + i,
          w * 0.055
        )
      )
    }))
  );
</script>

<div
  class="pointer-events-none {className}"
  class:reveal
  style="width:{size[0]}px;height:{size[1]}px"
  aria-hidden="true"
>
  <Ink {viewBox} textured={false} style={box}>
    {#if ground}
      <path
        d="{toPath(wobble(through(ground, 10), seed, 1.5))} V{size[1] + 2} H{ground[0]![0]} Z"
        fill={groundColor}
      />
    {/if}
    {#if solid}
      <!-- Backs the seams, so nothing behind shows between two stripes. -->
      <path d={toPath(through(knots, 10))} stroke="var(--color-crayon-2)" stroke-width={w * 3} />
      {#each stripes as s (s.color)}
        <path
          d={s.d}
          stroke="color-mix(in oklab, {s.color} 70%, white)"
          stroke-width={w * 1.18}
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      {/each}
    {/if}
  </Ink>
  <Ink {viewBox} style={box}>
    <g>
      {#each stripes as s (s.color)}
        <path
          d={s.d}
          stroke={s.color}
          stroke-width={w}
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      {/each}
    </g>
  </Ink>
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .reveal {
      animation: reveal 1.6s cubic-bezier(0.35, 0.1, 0.25, 1) 0.15s backwards;
    }
  }
  @keyframes reveal {
    from {
      clip-path: inset(-200px -1200px -200px calc(100% + 1200px));
    }
    to {
      clip-path: inset(-200px -1200px -200px -1200px);
    }
  }
</style>
