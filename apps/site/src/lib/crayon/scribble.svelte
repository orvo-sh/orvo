<script lang="ts">
  import { toPath, wobble, type Stroke } from './geometry';
  import Ink from './ink.svelte';

  /** A patch coloured in with one loose back-and-forth stroke, like the inside of the hand. */
  type Props = {
    size: [number, number];
    color: string;
    w?: number;
    gap?: number;
    seed?: number;
    class?: string;
    style?: string;
  };
  let {
    size,
    color,
    w = 40,
    gap = 1.5,
    seed = 1,
    class: className = '',
    style = ''
  }: Props = $props();

  const d = $derived.by(() => {
    const [W, H] = size;
    const jitter = (i: number) => (((i * i * 7 + seed * 3) % 11) / 11 - 0.5) * w * 1.6;
    const step = w * gap;
    const reach = W + H;
    const pts: Stroke = [];
    // Each pass is a diagonal cut across an ellipse, so the patch has soft, uneven ends.
    for (let i = 1; i * step < reach; i++) {
      const c = i * step;
      const u = (c / reach) * 2 - 1;
      const half = Math.sqrt(1 - u * u);
      const mx = (c / reach) * W;
      const my = (c / reach) * H;
      const ends = [
        [mx + half * W * 0.36 + jitter(i), my - half * H * 0.36 + jitter(i + 3)],
        [mx - half * W * 0.36 + jitter(i + 5), my + half * H * 0.36 + jitter(i + 7)]
      ] as const;
      pts.push(ends[i % 2]!, ends[(i + 1) % 2]!);
    }
    return toPath(wobble(pts, seed, 3));
  });
</script>

<Ink viewBox="{-w * 4} {-w * 4} {size[0] + w * 8} {size[1] + w * 8}" class={className} {style}>
  <path {d} stroke={color} stroke-width={w} stroke-linecap="round" stroke-linejoin="round" />
</Ink>
