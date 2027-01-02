<script lang="ts">
  import type { ProductSlug } from '$lib/products';
  import { line, ring, sparkle, through, toPath, wobble, type Pt, type Stroke } from './geometry';
  import Ink from './ink.svelte';

  type Mark = { p: Stroke; color: string; w: number; fill?: boolean };

  const yellow = 'var(--color-crayon-1)';
  const peach = 'var(--color-crayon-2)';
  const sky = 'var(--color-crayon-3)';
  const blue = 'var(--color-crayon-4)';
  const orange = 'var(--color-crayon-orange)';
  const pink = 'var(--color-crayon-pink)';
  const tomato = 'var(--color-crayon-tomato)';
  const green = 'var(--color-crayon-green)';
  const mint = 'var(--color-crayon-mint)';

  const stroke = (a: Pt, b: Pt, color: string, w: number): Mark => ({ p: line(a, b), color, w });
  const dot = (x: number, y: number, r: number, color: string): Mark => ({
    p: ring(x, y, r, r),
    color,
    w: 4,
    fill: true
  });
  const solid = (knots: Pt[], color: string, w = 7): Mark => ({
    p: through(knots, 6),
    color,
    w,
    fill: true
  });
  /** Straight runs that keep their corners. */
  const bent = (...knots: Pt[]): Stroke =>
    knots.slice(1).flatMap((to, i) => line(knots[i]!, to, 5).slice(i ? 1 : 0));

  type Name = ProductSlug | 'demo' | 'pricing' | 'docs' | 'blog';

  /** One mark for each page in the menu on a 100 x 100 square, painted in order. */
  const marks: Record<Name, Mark[]> = {
    'distributed-tracing': [
      stroke([14, 22], [64, 21], blue, 19),
      stroke([38, 50], [87, 51], sky, 19),
      stroke([56, 79], [76, 78], orange, 19)
    ],
    'service-map': [
      stroke([13, 50], [50, 14], sky, 8),
      stroke([13, 50], [50, 86], sky, 8),
      stroke([50, 14], [87, 50], sky, 8),
      stroke([50, 86], [87, 50], sky, 8),
      dot(13, 50, 11, green),
      dot(50, 14, 11, yellow),
      dot(50, 86, 11, mint),
      dot(87, 50, 11, peach)
    ],
    'log-management': [
      stroke([14, 20], [15, 20], orange, 15),
      stroke([40, 20], [87, 20], peach, 14),
      stroke([14, 50], [15, 50], orange, 15),
      stroke([40, 50], [70, 51], peach, 14),
      stroke([14, 80], [15, 80], orange, 15),
      stroke([40, 80], [82, 79], peach, 14)
    ],
    'metrics-monitoring': [
      stroke([16, 86], [16, 64], mint, 17),
      stroke([39, 86], [39, 44], mint, 17),
      stroke([62, 86], [62, 55], mint, 17),
      stroke([85, 86], [85, 15], green, 17)
    ],
    alerting: [
      stroke([42, 88], [58, 88], orange, 12),
      solid(
        [
          [14, 70],
          [25, 56],
          [27, 34],
          [39, 17],
          [50, 13],
          [62, 17],
          [74, 34],
          [76, 56],
          [87, 70],
          [50, 73],
          [14, 70]
        ],
        yellow
      )
    ],
    'heartbeat-monitoring': [
      { p: bent([7, 56], [28, 55], [41, 20], [59, 84], [71, 54], [93, 55]), color: tomato, w: 13 }
    ],
    'deployment-tracking': [
      stroke([22, 78], [12, 89], yellow, 12),
      solid(
        [
          [44, 40],
          [22, 46],
          [16, 60],
          [40, 66],
          [60, 84],
          [70, 62],
          [44, 40]
        ],
        sky
      ),
      solid(
        [
          [88, 12],
          [62, 18],
          [42, 36],
          [32, 56],
          [45, 69],
          [64, 58],
          [82, 38],
          [88, 12]
        ],
        blue
      ),
      dot(63, 37, 7, 'white')
    ],
    'scout-ai': [
      { p: sparkle(43, 56, 37), color: pink, w: 9, fill: true },
      { p: sparkle(83, 19, 13), color: yellow, w: 7, fill: true }
    ],
    'mcp-server': [
      stroke([36, 14], [36, 32], orange, 11),
      stroke([64, 14], [64, 32], orange, 11),
      {
        p: through(
          [
            [50, 62],
            [50, 78],
            [62, 89],
            [86, 88]
          ],
          8
        ),
        color: peach,
        w: 11
      },
      solid(
        [
          [22, 36],
          [50, 35],
          [78, 36],
          [75, 54],
          [63, 67],
          [50, 69],
          [37, 67],
          [25, 54],
          [22, 36]
        ],
        orange
      )
    ],
    demo: [{ p: bent([26, 16], [84, 50], [26, 84], [26, 16]), color: tomato, w: 14, fill: true }],
    pricing: [
      {
        p: bent([48, 14], [84, 16], [86, 52], [50, 87], [13, 50], [48, 14]),
        color: mint,
        w: 12,
        fill: true
      },
      dot(68, 33, 7, 'white')
    ],
    docs: [
      {
        p: bent([47, 28], [30, 19], [10, 20], [10, 75], [30, 74], [47, 83], [47, 28]),
        color: blue,
        w: 9,
        fill: true
      },
      {
        p: bent([56, 28], [72, 19], [91, 20], [91, 75], [72, 74], [56, 83], [56, 28]),
        color: sky,
        w: 9,
        fill: true
      }
    ],
    blog: [
      stroke([34, 66], [70, 30], yellow, 25),
      stroke([77, 23], [80, 20], pink, 25),
      { p: bent([14, 86], [21, 62], [38, 79], [14, 86]), color: orange, w: 7, fill: true }
    ]
  };

  let { name, class: className = '' }: { name: Name; class?: string } = $props();
</script>

<Ink viewBox="0 0 100 100" class="overflow-visible {className}">
  {#each marks[name] as { p, color, w, fill }, i (i)}
    <path
      d={toPath(wobble(p, i + 2, 1.3))}
      stroke={color}
      fill={fill ? color : 'none'}
      stroke-width={w}
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  {/each}
</Ink>
