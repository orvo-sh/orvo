<script lang="ts">
  import { Button } from '@repo/components/ui/button';
  import { IconPlayerPlay, IconRotate } from '@tabler/icons-svelte';

  /** The example job runs at 02:00, usually checks in at 02:04, and has 15 minutes of grace. */
  const START = -6;
  const END = 64;
  const DUE = 4;
  const GRACE = 19;
  const FIXED = 41;

  const moments = [
    {
      at: DUE,
      time: '02:04',
      name: 'Due',
      title: 'No ping yet',
      text: 'The job usually checks in about now. It’s marked as running late, and nobody is told.'
    },
    {
      at: GRACE,
      time: '02:19',
      name: 'Missed',
      title: 'Grace runs out',
      text: 'An incident opens. Slack, email, or your webhook hears about it within a minute.'
    },
    {
      at: FIXED,
      time: '02:41',
      name: 'Back',
      title: 'The job runs again',
      text: 'Its ping arrives, the incident closes by itself, and everyone gets the all-clear.'
    }
  ];

  let now = $state(END);
  let playing = $state(false);
  let frame = 0;
  const x = (minute: number) => ((minute - START) / (END - START)) * 100;
  const clock = $derived.by(() => {
    const minute = Math.round(now);
    return minute < 0
      ? `01:${60 + minute}`
      : `0${2 + Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;
  });
  const status = $derived(
    now >= FIXED
      ? { label: 'Healthy', color: 'bg-emerald-600' }
      : now >= GRACE
        ? { label: 'Heartbeat missed', color: 'bg-destructive' }
        : now > DUE
          ? { label: 'Running late', color: 'bg-amber-500' }
          : { label: 'Healthy', color: 'bg-emerald-600' }
  );
  const stretches = $derived([
    { from: START, to: Math.min(now, DUE), color: 'bg-emerald-600' },
    { from: DUE, to: Math.min(now, GRACE), color: 'bg-amber-500' },
    { from: GRACE, to: Math.min(now, FIXED), color: 'bg-destructive' },
    { from: FIXED, to: now, color: 'bg-emerald-600' }
  ]);

  const play = () => {
    cancelAnimationFrame(frame);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      now = END;
      return;
    }
    playing = true;
    const began = performance.now();
    const tick = (time: number) => {
      const progress = Math.min(1, (time - began) / 7000);
      now = START + (END - START) * progress;
      if (progress < 1) frame = requestAnimationFrame(tick);
      else playing = false;
    };
    frame = requestAnimationFrame(tick);
  };
  $effect(() => () => cancelAnimationFrame(frame));
</script>

<div
  class="border-foreground/20 bg-background overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-3 p-4 md:p-6">
    <div>
      <p class="font-medium">Nightly billing sync</p>
      <p class="mt-0.5 flex items-center gap-2">
        <span class="size-2.5 rounded-full {status.color}" aria-hidden="true"></span>{status.label}
      </p>
    </div>
    <p class="ml-auto text-4xl font-medium tracking-tight tabular-nums">{clock}</p>
    <Button variant="outline" size="lg" onclick={play} disabled={playing} class="min-w-32">
      {#if playing}Playing{:else if now === END}<IconRotate data-slot="button-icon" /> Replay{:else}<IconPlayerPlay
          data-slot="button-icon"
        /> Play{/if}
    </Button>
  </div>

  <div class="px-4 pt-2 pb-6 md:px-6 md:pb-8">
    <div
      class="bg-muted relative h-14 overflow-hidden rounded-lg md:h-16"
      role="img"
      aria-label="Healthy until 02:04, running late until 02:19, missed until 02:41, then healthy again"
    >
      {#each stretches as stretch, i (i)}
        {#if stretch.to > stretch.from}
          <span
            class="absolute inset-y-0 {stretch.color}"
            style:left="{x(stretch.from)}%"
            style:width="{x(stretch.to) - x(stretch.from)}%"
          ></span>
        {/if}
      {/each}
    </div>
    <!-- Each note starts under its moment on wide screens and stacks on phones. -->
    <ol class="moments mt-4 grid gap-5 md:mt-0 md:gap-0">
      {#each moments as moment (moment.time)}
        <li
          class={[
            'md:border-foreground/40 grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 transition-opacity md:block md:border-l md:pt-5 md:pr-6 md:pl-4',
            now < moment.at && 'opacity-35'
          ]}
        >
          <p class="text-lg font-medium tabular-nums">{moment.time}</p>
          <div>
            <p class="text-lg font-medium">{moment.title}</p>
            <p class="text-secondary-foreground mt-0.5 text-base leading-relaxed text-pretty">
              {moment.text}
            </p>
          </div>
        </li>
      {/each}
    </ol>
  </div>
</div>

<style>
  @media (width >= 48rem) {
    /* 02:04, 02:19, and 02:41 on the bar above, which runs from 01:54 to 03:04. */
    .moments {
      margin-left: 14.29%;
      grid-template-columns: minmax(0, 15fr) minmax(0, 22fr) minmax(0, 23fr);
    }
  }
</style>
