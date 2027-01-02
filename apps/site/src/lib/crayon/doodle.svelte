<script lang="ts">
  import { line, sparkle, through, toPath, wobble, type Stroke } from './geometry';
  import Ink from './ink.svelte';

  /** Small marks on a 100 x 100 square. */
  const shapes: Record<string, Stroke[]> = {
    sparkle: [sparkle(50, 50, 46)],
    bars: [
      line([18, 88], [18, 60]),
      line([40, 88], [40, 40]),
      line([62, 88], [62, 52]),
      line([84, 88], [84, 14])
    ],
    calendar: [
      through(
        [
          [12, 24],
          [50, 20],
          [88, 24],
          [90, 56],
          [87, 88],
          [50, 91],
          [13, 88],
          [10, 56],
          [12, 24]
        ],
        6
      ),
      line([12, 44], [88, 43]),
      line([32, 10], [32, 30], 3),
      line([68, 10], [68, 30], 3)
    ],
    infinity: [
      through(
        [
          [50, 50],
          [30, 30],
          [10, 42],
          [10, 60],
          [30, 72],
          [50, 50],
          [70, 30],
          [90, 42],
          [90, 60],
          [70, 72],
          [50, 50]
        ],
        6
      )
    ]
  };
  type Props = {
    name: keyof typeof shapes;
    color: string;
    w?: number;
    fill?: boolean;
    class?: string;
  };
  let { name, color, w = 11, fill = false, class: className = '' }: Props = $props();
</script>

<Ink viewBox="0 0 100 100" class="overflow-visible {className}">
  {#each shapes[name] as s, i (i)}
    <path
      d={toPath(wobble(s, i + 2, 1.3))}
      stroke="var(--color-crayon-{color})"
      fill={fill ? `var(--color-crayon-${color})` : 'none'}
      stroke-width={w}
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  {/each}
</Ink>
