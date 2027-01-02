<script lang="ts">
  import { beside, evenly, through, toPath, wobble, type Pt } from './geometry';
  import Ink from './ink.svelte';

  type Props = {
    /** The line the stripes follow, in px. */
    knots: Pt[];
    size: [number, number];
    /** Stripe width. */
    w?: number;
    seed?: number;
    /** Keeps the stripes side by side on steep parts instead of stacking them straight down. */
    follow?: boolean;
    /** Gives each of the four stripes a line of its own, for ribbons that split or join. */
    strands?: Pt[][];
    /** Covers what is behind the ribbon instead of letting it show through the crayon. */
    solid?: boolean;
    /** Colours in everything under this line. */
    ground?: Pt[];
    groundColor?: string;
    class?: string;
  };
  let {
    knots,
    size,
    w = 26,
    seed = 3,
    follow = false,
    strands,
    solid = false,
    ground,
    groundColor = 'var(--color-crayon-wash)',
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
          strands
            ? through(evenly(strands[i]!, w * 7), 10)
            : follow
              ? // Lines here may run right to left, so the first stripe is always the upper one.
                beside(
                  through(evenly(knots, w * 7), 10),
                  (i - 1.5) * w * 1.13 * (knots[0]![0] > knots.at(-1)![0] ? -1 : 1)
                )
              : through(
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
  style="width:{size[0]}px;height:{size[1]}px"
  aria-hidden="true"
>
  <Ink {viewBox} textured={false} style={box}>
    {#if ground}
      <path
        d="{toPath(
          wobble(through(follow || strands ? evenly(ground, w * 7) : ground, 10), seed, 1.5)
        )} V{size[1] + 2} H{ground[0]![0]} Z"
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
