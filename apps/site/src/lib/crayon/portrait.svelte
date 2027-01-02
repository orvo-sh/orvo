<script lang="ts">
  import { line, ring, through, toPath, wobble, type Pt, type Stroke } from './geometry';
  import Ink from './ink.svelte';

  type Person = {
    backdrop: string;
    shirt: string;
    hair: string;
    /** Hair behind the head, then the fringe in front of it. */
    back: Pt[];
    fringe: Pt[];
    glasses?: boolean;
  };
  const people = {
    alex: {
      backdrop: 'var(--color-crayon-wash)',
      shirt: 'var(--color-crayon-4)',
      hair: 'var(--color-crayon-orange)',
      back: [
        [26, 50],
        [22, 32],
        [34, 15],
        [52, 11],
        [70, 17],
        [78, 34],
        [74, 50],
        [26, 50]
      ],
      fringe: [
        [27, 41],
        [33, 23],
        [52, 17],
        [72, 26],
        [74, 41],
        [60, 31],
        [46, 36],
        [27, 41]
      ]
    },
    maria: {
      backdrop: 'color-mix(in oklab, var(--color-crayon-1) 42%, white)',
      shirt: 'var(--color-crayon-tomato)',
      hair: '#3b3a3d',
      back: [
        [20, 76],
        [18, 44],
        [28, 20],
        [50, 11],
        [72, 20],
        [82, 44],
        [80, 76],
        [50, 80],
        [20, 76]
      ],
      fringe: [
        [26, 46],
        [30, 24],
        [50, 16],
        [70, 24],
        [75, 46],
        [62, 36],
        [51, 21],
        [40, 36],
        [26, 46]
      ]
    },
    jordan: {
      backdrop: 'color-mix(in oklab, var(--color-crayon-mint) 48%, white)',
      shirt: 'var(--color-crayon-1)',
      hair: 'var(--color-crayon-green)',
      back: [
        [25, 40],
        [26, 20],
        [42, 9],
        [62, 9],
        [76, 21],
        [76, 40],
        [25, 40]
      ],
      fringe: [
        [26, 36],
        [30, 21],
        [50, 15],
        [71, 21],
        [75, 36],
        [50, 30],
        [26, 36]
      ],
      glasses: true
    }
  } satisfies Record<string, Person>;

  /** A small drawn face for a person in a product illustration. */
  let { name, class: className = '' }: { name: keyof typeof people; class?: string } = $props();
  const person: Person = $derived(people[name]);
  const INK = '#0b0b0b';
  const face = ring(50, 47, 24, 27, 1, -1.6);
  const draw = (p: Stroke, seed: number) => toPath(wobble(p, seed, 1));
</script>

<span
  class="relative block shrink-0 overflow-hidden rounded-full {className}"
  style:background={person.backdrop}
  aria-hidden="true"
>
  <Ink viewBox="7 3 86 86" class="absolute inset-0 size-full">
    <path
      d={draw(through(person.back, 6), 3)}
      fill={person.hair}
      stroke={person.hair}
      stroke-width="5"
    />
    <path
      d={draw(
        through(
          [
            [8, 112],
            [16, 90],
            [38, 80],
            [62, 80],
            [84, 90],
            [92, 112]
          ],
          6
        ),
        5
      )}
      fill={person.shirt}
      stroke={person.shirt}
      stroke-width="6"
    />
  </Ink>
  <Ink viewBox="7 3 86 86" textured={false} class="absolute inset-0 size-full">
    <path
      d={draw(line([50, 66], [50, 80]), 4)}
      stroke="#f1f0ee"
      stroke-width="17"
      stroke-linecap="round"
    />
    <path d={draw(face, 7)} fill="#f1f0ee" stroke={INK} stroke-width="3.5" />
  </Ink>
  <Ink viewBox="7 3 86 86" class="absolute inset-0 size-full">
    <path
      d={draw(through(person.fringe, 6), 6)}
      fill={person.hair}
      stroke={person.hair}
      stroke-width="5"
      stroke-linejoin="round"
    />
  </Ink>
  <Ink viewBox="7 3 86 86" textured={false} class="absolute inset-0 size-full">
    <g stroke={INK} stroke-linecap="round">
      <path d="M41 48.5v1.5M59 48.5v1.5" stroke-width="6" />
      <path
        d={draw(
          through(
            [
              [42, 60],
              [50, 65],
              [58, 60]
            ],
            5
          ),
          8
        )}
        stroke-width="3.5"
      />
      {#if person.glasses}
        <path d={draw(ring(40, 49, 8.5, 8, 1.02), 9)} stroke-width="3" />
        <path d={draw(ring(60, 49, 8.5, 8, 1.02), 12)} stroke-width="3" />
      {/if}
    </g>
  </Ink>
</span>
