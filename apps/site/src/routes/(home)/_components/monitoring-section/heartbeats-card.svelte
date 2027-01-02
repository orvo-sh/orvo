<script lang="ts">
  import MacCursor from '$lib/assets/mac-cursor.svg';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const CHECK_INS = 14;
  const jobs = [
    { name: 'inventory-sync', missed: 3 },
    { name: 'database-backup', missed: 0 },
    { name: 'stripe-payouts', missed: 0 },
    { name: 'daily-reports', missed: 0 }
  ];
</script>

<Card
  class="border-foreground/20 relative flex-1 justify-between gap-0 overflow-hidden p-0 shadow-none border ring-0"
  data-testid="heartbeats-feature"
>
  <div class="relative p-5 pb-0">
    <h2 class="text-secondary-foreground text-lg font-medium">Heartbeats</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[86%] text-base leading-relaxed">
      Check that scheduled jobs and monitored processes are reporting in, and get notified when they
      miss a check-in.
      <a
        href="/product/heartbeat-monitoring"
        class="text-foreground inline-flex items-center text-base underline underline-offset-4"
      >
        Explore heartbeats <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>

  <ul class="mt-6 flex flex-1 flex-col divide-y border-t select-none">
    {#each jobs as job (job.name)}
      <li class="flex min-h-16 flex-1 items-center justify-between gap-4 px-5">
        <span class="text-foreground shrink-0 text-base font-medium">{job.name}</span>
        <span
          class="flex w-[44%] shrink-0 gap-[3px] sm:w-[56%] sm:gap-1"
          role="img"
          aria-label={job.missed
            ? `Missed the last ${job.missed} check-ins`
            : 'Every check-in received'}
        >
          {#each { length: CHECK_INS } as _, i (i)}
            <span
              class={[
                'relative h-6 min-w-0 flex-1 rounded-[3px] bg-linear-to-t',
                // Healthy jobs stay in the background; the one that went quiet leads.
                i >= CHECK_INS - job.missed
                  ? 'from-destructive to-destructive/70'
                  : job.missed
                    ? 'from-emerald-500/90 to-emerald-500/65'
                    : 'from-emerald-500/45 to-emerald-500/30'
              ]}
            >
              {#if job.missed && i === CHECK_INS - job.missed}
                <img
                  src={MacCursor}
                  alt=""
                  width="32"
                  height="32"
                  class="pointer-events-none absolute top-3 left-1/2 z-20 size-8 max-w-none"
                  style="transform: translate(-10px, -7px);"
                />
                <span
                  class="border-foreground/25 bg-background absolute top-8 right-0 z-10 rounded-lg border px-3 py-2 text-sm font-medium whitespace-nowrap shadow-xl"
                  >Missed check-in</span
                >
              {/if}
            </span>
          {/each}
        </span>
      </li>
    {/each}
  </ul>
</Card>
