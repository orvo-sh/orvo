<script lang="ts">
  import { cn } from '@repo/components';
  import { IconAlertTriangle, IconArrowRight } from '@tabler/icons-svelte';

  type Tone = 'healthy' | 'grace' | 'missed';
  type Activity = { title: string; detail?: string; time: string; tone: Tone };

  const received: Activity = {
    title: 'Check-in received',
    time: 'Yesterday, 02:04',
    tone: 'healthy'
  };
  const missed: Activity[] = [
    {
      title: 'Incident opened',
      detail: 'Nightly billing sync missed',
      time: '02:19',
      tone: 'missed'
    },
    {
      title: 'Heartbeat missed',
      detail: 'Nightly billing sync missed',
      time: '02:19',
      tone: 'missed'
    }
  ];

  /** One night, in the three states a monitor goes through. Wording follows the app's heartbeat page. */
  const moments: {
    time: string;
    title: string;
    text: string;
    status: string;
    last: string;
    next: string;
    tone: Tone;
    activity: Activity[];
  }[] = [
    {
      time: '02:04',
      title: 'The check-in is due',
      text: 'The job usually finishes around now. Orvo marks it as running late and waits, because jobs don’t always take the same time.',
      status: 'Running late',
      last: 'Last check-in 1d ago',
      next: 'Grace period ends in 15m',
      tone: 'grace',
      activity: [received]
    },
    {
      time: '02:19',
      title: 'The grace period ends',
      text: 'Still nothing. Orvo opens an incident and notifies your team through Slack, email, or a webhook.',
      status: 'Heartbeat missed',
      last: 'Last check-in 1d ago',
      next: 'Overdue by 20s',
      tone: 'missed',
      activity: [...missed, received]
    },
    {
      time: '02:41',
      title: 'The job runs again',
      text: 'The next check-in resolves the incident, and everyone who was notified hears that it’s back.',
      status: 'Healthy',
      last: 'Last check-in just now',
      next: 'Next check-in expected in 1d',
      tone: 'healthy',
      activity: [
        {
          title: 'Heartbeat recovered',
          detail: 'Nightly billing sync missed',
          time: '02:41',
          tone: 'healthy'
        },
        {
          title: 'Incident resolved',
          detail: 'Nightly billing sync missed',
          time: '02:41',
          tone: 'healthy'
        },
        ...missed
      ]
    }
  ];
  const tones = {
    healthy: { dot: 'bg-emerald-500', bar: 'from-emerald-500/90 to-emerald-500/65' },
    grace: { dot: 'bg-amber-500', bar: 'from-amber-500 to-amber-500/70' },
    missed: { dot: 'bg-destructive', bar: 'from-destructive to-destructive/70' }
  };
  const legend = [
    { label: 'Received', tone: 'healthy' },
    { label: 'Grace period', tone: 'grace' },
    { label: 'Missed', tone: 'missed' }
  ] as const;
  const BARS = 30;
  const LATE = 13;

  let picked = $state(1);
  const now = $derived(moments[picked]!);
  /** Tonight is the last bar until the job comes back, when a new one starts. */
  const bars = $derived<Tone[]>(
    picked === 2
      ? Array.from({ length: BARS }, (_, i) =>
          i === BARS - 2 ? 'missed' : i === LATE - 1 ? 'grace' : 'healthy'
        )
      : Array.from({ length: BARS }, (_, i) =>
          i === BARS - 1 ? now.tone : i === LATE ? 'grace' : 'healthy'
        )
  );
</script>

<div class="grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
  <div class="flex flex-col lg:border-t" role="group" aria-label="Choose a moment">
    {#each moments as moment, i (moment.time)}
      <button
        type="button"
        aria-pressed={i === picked}
        onclick={() => (picked = i)}
        class={cn(
          'focus-visible:ring-ring/40 cursor-pointer border-b py-4 text-left transition-opacity outline-none focus-visible:ring-3 lg:flex-1 lg:py-5',
          i !== picked && 'opacity-50 hover:opacity-80'
        )}
      >
        <span class="flex items-baseline gap-3 text-lg font-medium">
          <span class="tabular-nums">{moment.time}</span>{moment.title}
        </span>
        <span class="text-muted-foreground mt-1.5 block text-base leading-relaxed text-pretty"
          >{moment.text}</span
        >
      </button>
    {/each}
  </div>

  <div class="border-foreground/20 bg-background min-w-0 overflow-hidden rounded-xl border">
    <p class="border-b px-5 py-3 text-sm">
      <span class="text-muted-foreground">Heartbeats</span>
      <span class="text-muted-foreground/60 px-1.5" aria-hidden="true">/</span>
      Nightly billing sync
    </p>
    <div class="space-y-6 p-5 text-sm lg:min-h-[30rem]" aria-live="polite">
      <div class="space-y-2">
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span class="inline-flex items-center gap-2 font-medium">
            <span class="size-2 rounded-full {tones[now.tone].dot}" aria-hidden="true"
            ></span>{now.status}
          </span>
          <span class="text-muted-foreground">{now.last}</span>
        </p>
        <p class="text-muted-foreground tabular-nums">{now.next}</p>
      </div>

      {#if now.tone === 'missed'}
        <p
          class="border-destructive bg-destructive/5 flex flex-wrap items-center gap-3 border-l-2 px-4 py-3"
        >
          <IconAlertTriangle class="text-destructive size-4 shrink-0" aria-hidden="true" />
          <span class="font-medium">1 open incident</span>
          <span class="text-muted-foreground">Opened just now</span>
          <span class="ml-auto inline-flex items-center gap-2"
            >View incident <IconArrowRight class="size-4" aria-hidden="true" /></span
          >
        </p>
      {/if}

      <div>
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p class="font-medium">Check-in history</p>
          <p class="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {#each legend as item (item.label)}
              <span class="inline-flex items-center gap-1.5">
                <span class="size-1.5 rounded-sm {tones[item.tone].dot}" aria-hidden="true"
                ></span>{item.label}
              </span>
            {/each}
          </p>
        </div>
        <div
          class="mt-4 flex h-9 gap-[3px] sm:gap-1"
          role="img"
          aria-label="The last 30 check-ins. The latest is {now.status.toLowerCase()}."
        >
          {#each bars as tone, i (i)}
            <span class="min-w-0 flex-1 rounded-sm bg-linear-to-t {tones[tone].bar}"></span>
          {/each}
        </div>
        <p class="text-muted-foreground mt-2 flex justify-between text-xs">
          <span>30 days ago</span><span>Now</span>
        </p>
      </div>

      <div>
        <p class="font-medium">Recent activity</p>
        <ul class="mt-1 divide-y">
          {#each now.activity as item, i (i)}
            <li class="flex items-start gap-3 py-2.5">
              <span
                class="mt-1.5 size-1.5 shrink-0 rounded-full {tones[item.tone].dot}"
                aria-hidden="true"
              ></span>
              <span class="min-w-0 flex-1">
                <span class={['block', item.detail && 'font-medium']}>{item.title}</span>
                {#if item.detail}<span class="text-muted-foreground block truncate"
                    >{item.detail}</span
                  >{/if}
              </span>
              <span class="text-muted-foreground shrink-0 text-xs tabular-nums">{item.time}</span>
            </li>
          {/each}
        </ul>
      </div>
    </div>
  </div>
</div>
