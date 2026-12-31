<script lang="ts">
  import { toPath, wobble, type Stroke } from './geometry';
  import Ink from './ink.svelte';

  /** The loose ends of a coloured-in band: short slanted strokes that run past its edge. */
  let {
    side,
    seed = 1,
    color = 'var(--color-crayon-grey)'
  }: { side: 'top' | 'bottom'; seed?: number; color?: string } = $props();
  const W = 2880;
  const H = 130;
  const strokes: Stroke = $derived(
    Array.from({ length: 118 }, (_, i) => {
      const x = -60 + i * 26;
      const out = i % 2 === 0;
      return [x + (out ? 34 : 0), out ? 34 + ((i * i * 7 + seed * 5) % 13) * 4 : 160] as const;
    })
  );
</script>

<div
  class="pointer-events-none absolute left-1/2 z-0 h-[130px] w-[2880px] -translate-x-1/2 {side ===
  'top'
    ? 'bottom-[calc(100%-26px)]'
    : 'top-[calc(100%-26px)] -scale-100'}"
>
  <!-- Solid at the root so it joins the band without a seam; only the tips show the crayon. -->
  <Ink viewBox="0 0 {W} {H}" textured={false} class="absolute inset-0 size-full">
    <path
      d={toPath(
        wobble(
          strokes.map(([x, y]) => [x, y + 34] as const),
          seed,
          2
        )
      )}
      stroke={color}
      stroke-width="36"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <rect y={H - 52} width={W} height="60" fill={color} />
  </Ink>
  <Ink viewBox="0 0 {W} {H}" class="size-full">
    <path
      d={toPath(wobble(strokes, seed, 2))}
      stroke={color}
      stroke-width="34"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </Ink>
</div>
