<script lang="ts">
  import MacCursor from '$lib/assets/mac-cursor.svg';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const monitors = [
    { name: 'inventory-sync', missed: 3 },
    { name: 'database-backup', missed: 0 },
    { name: 'stripe-reconciliation', missed: 0 },
    { name: 'daily-reports', missed: 0 }
  ];
</script>

<Card
  class="relative justify-between gap-0 overflow-hidden p-0 shadow-none md:col-span-6"
  data-testid="heartbeats-feature"
>
  <div class="relative p-5 pb-0">
    <h2 class="text-secondary-foreground text-lg font-medium">Heartbeats</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[86%] text-base leading-relaxed">
      Check that scheduled jobs and monitored processes are reporting in, and get notified when they
      miss a check-in.
      <a
        href="/docs/product/heartbeats"
        class="text-foreground bg-highlight/30 hover:bg-highlight/50 inline-flex rounded-md px-2 text-base underline-offset-4 transition-colors"
      >
        Explore heartbeats <IconArrowRight class="mt-1 ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>

  <div class="relative z-10 mt-8 px-5 pb-5">
    <div class="bg-card border-border divide-y rounded-xl border px-5 select-none">
      {#each monitors as monitor (monitor.name)}
        <div class="py-3">
          <div class="flex items-baseline justify-between gap-3">
            <span class="text-foreground min-w-0 truncate text-sm font-medium">{monitor.name}</span>
          </div>
          <div
            class="relative mt-2.5 flex gap-1"
            role="img"
            aria-label={`${monitor.name}: ${24 - monitor.missed} received and ${monitor.missed} missed recent check-in windows`}
          >
            {#each Array.from({ length: 24 }) as _, index (index)}
              <span
                class={`relative h-5 min-w-0 flex-1 rounded-xs ${monitor.name === 'stripe-reconciliation' && (index === 4 || index === 5) ? 'bg-linear-to-t from-orange-500/90 to-orange-500/70' : index < 24 - monitor.missed ? 'bg-linear-to-t from-emerald-500/90 to-emerald-500/70' : 'from-destructive/90 to-destructive/70 bg-linear-to-t'}`}
              >
                {#if monitor.missed > 0 && index === 22}
                  <img
                    src={MacCursor}
                    alt=""
                    width="32"
                    height="32"
                    class="pointer-events-none absolute top-2 left-1/2 z-30 size-8 max-w-none"
                    style="transform: translate(-10px, -7px);"
                  />
                  <span
                    class="border-foreground/25 bg-background pointer-events-none absolute top-8 right-0 z-20 grid w-48 gap-2 rounded-lg border px-2.5 py-2 text-xs shadow-xl"
                  >
                    <span class="flex items-center gap-2 font-medium"
                      ><span class="bg-destructive size-2 rounded-xs"></span>Missed check-in</span
                    >
                    <span class="text-muted-foreground">inventory-sync · 10:35–10:40</span>
                    <span class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                      <span class="text-muted-foreground">Expected every</span><span
                        class="text-foreground font-mono tabular-nums">5 min</span
                      >
                      <span class="text-muted-foreground">Grace period</span><span
                        class="text-foreground font-mono tabular-nums">2 min</span
                      >
                      <span class="text-muted-foreground">Last received</span><span
                        class="text-foreground font-mono tabular-nums">10:30</span
                      >
                    </span>
                  </span>
                {/if}
              </span>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </div>
</Card>
