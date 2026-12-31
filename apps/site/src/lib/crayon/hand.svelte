<script lang="ts">
  import { through, toPath, wobble, type Pt, type Stroke } from './geometry';
  import Ink from './ink.svelte';

  type Pose = {
    viewBox: string;
    fingers: { w: number; p: Pt[] }[];
    palm: Pt[];
    wrist: Pt[];
    /** Ink lines inside the hand. */
    lines: Pt[][];
    marks: [r: number, from: number, to: number][];
  };
  /** `wave` says hi. */
  let { pose = 'wave', class: className = '' }: { pose?: 'wave'; class?: string } = $props();
  const EDGE = 26;
  const ink = '#0b0b0b';
  const uid = $props.id();

  const poses: Record<'wave', Pose> = {
    wave: {
      viewBox: '-680 -440 1400 1160',
      fingers: [
        {
          w: 80,
          p: [
            [-70, 90],
            [-124, -78],
            [-184, -262]
          ]
        },
        {
          w: 84,
          p: [
            [-22, 70],
            [-36, -130],
            [-54, -346]
          ]
        },
        {
          w: 82,
          p: [
            [34, 74],
            [62, -110],
            [96, -314]
          ]
        },
        {
          w: 72,
          p: [
            [80, 110],
            [142, -26],
            [222, -184]
          ]
        },
        {
          w: 86,
          p: [
            [-30, 250],
            [-138, 172],
            [-222, 92],
            [-296, 8]
          ]
        }
      ],
      palm: [
        [-104, 70],
        [-40, 44],
        [40, 46],
        [104, 84],
        [122, 170],
        [104, 264],
        [76, 330],
        [-54, 330],
        [-92, 262],
        [-112, 160],
        [-104, 70]
      ],
      wrist: [
        [12, 250],
        [10, 400],
        [-6, 560],
        [-30, 740]
      ],
      lines: [
        [
          [-58, 128],
          [2, 168],
          [22, 236],
          [-4, 318]
        ]
      ],
      marks: [
        [545, -46, -25],
        [647, -49, -23],
        [520, -158, -137],
        [622, -160, -134]
      ]
    }
  };
  const { viewBox, fingers, palm: palmKnots, wrist, lines, marks } = $derived(poses[pose]);
  const palm = $derived(through(palmKnots, 8));
  const arc = (r: number, a0: number, a1: number): Pt[] =>
    Array.from({ length: 7 }, (_, i) => {
      const a = ((a0 + ((a1 - a0) * i) / 6) * Math.PI) / 180;
      return [Math.cos(a) * r, 160 + Math.sin(a) * r] as const;
    });
  /** One loose diagonal stroke over the whole hand, leaving pale slivers. */
  const scribble: Stroke = Array.from({ length: 50 }, (_, i) => {
    const up = i % 2 ? 1 : -1;
    const y = -640 + i * 29;
    return [up * 300 + 10, y - up * 210 + ((i * 7) % 5) * 7] as const;
  });
  const stroke = (p: Pt[], seed: number) => toPath(wobble(through(p, 10), seed, 2.4));
</script>

{#snippet shape(grow: number, paint: string, seed: number, rough: number)}
  <g stroke={paint} stroke-linecap="round" stroke-linejoin="round">
    <path
      d={toPath(wobble(through(wrist, 8), seed + 9, rough))}
      stroke-width={156 + grow * 2}
      stroke-linecap="butt"
    />
    <path
      d="{toPath(wobble(palm, seed, rough))} Z"
      stroke-width={Math.max(0.1, grow * 2)}
      fill={paint}
    />
    {#each fingers as { w, p }, i (i)}
      <path d={toPath(wobble(through(p, 8), seed + i * 5, rough))} stroke-width={w + grow * 2} />
    {/each}
  </g>
{/snippet}

<div class={className} aria-hidden="true">
  <Ink {viewBox} class="absolute inset-0 size-full">
    {#each marks.map(([r, a, b]) => arc(r, a, b)) as p, i (i)}
      <path d={stroke(p, 53 + i * 4)} stroke={ink} stroke-width="27" stroke-linecap="round" />
    {/each}
  </Ink>
  <div class="{pose} absolute inset-0">
    <Ink {viewBox} class="absolute inset-0 size-full">
      {@render shape(EDGE, ink, 2, 2)}
      {@render shape(EDGE - 1, ink, 31, 9)}
    </Ink>
    <Ink {viewBox} textured={false} class="absolute inset-0 size-full"
      >{@render shape(0, '#f1f0ee', 2, 2)}</Ink
    >
    <Ink {viewBox} class="absolute inset-0 size-full">
      <mask id="{uid}-hand" maskUnits="userSpaceOnUse" x="-700" y="-700" width="4800" height="1700"
        >{@render shape(1, '#fff', 2, 2)}</mask
      >
      <path
        mask="url(#{uid}-hand)"
        d={toPath(wobble(scribble, 5, 7))}
        stroke="var(--color-crayon-yellow)"
        stroke-width="26"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      {#each lines as l, i (i)}<path
          d={stroke(l, 41 + i)}
          stroke={ink}
          stroke-width="18"
          stroke-linecap="round"
        />{/each}
    </Ink>
  </div>
</div>

<style>
  .wave {
    clip-path: inset(0 0 13% 0);
    transform-origin: 48% 96%;
  }
  @media (prefers-reduced-motion: no-preference) {
    .wave {
      animation: wave 4.6s ease-in-out infinite;
    }
  }
  @keyframes wave {
    0%,
    38%,
    100% {
      transform: rotate(0deg);
    }
    7%,
    21% {
      transform: rotate(-7deg);
    }
    14%,
    28% {
      transform: rotate(6deg);
    }
  }
</style>
