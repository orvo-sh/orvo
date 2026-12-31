<script lang="ts">
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight, IconCircleCheckFilled, IconCircleDot } from '@tabler/icons-svelte';

  const incidents = [
    { title: 'High CPU usage', detail: 'prod-worker-01 is at 91%', open: true },
    { title: 'Missed check-in', detail: 'inventory-sync has gone quiet', open: true },
    { title: 'Elevated error rate', detail: 'checkout-api has recovered', open: false }
  ];
</script>

<Card
  class="border-foreground/20 relative flex-1 gap-0 overflow-hidden p-0 shadow-none border ring-0"
  data-testid="incidents-feature"
>
  <figure
    aria-label="Example incidents: two open, one resolved"
    class="divide-border flex flex-1 flex-col divide-y border-b text-base select-none"
  >
    {#each incidents as incident, i (incident.title)}
      <div class="flex min-h-22 flex-1 items-center justify-between gap-4 px-5 py-4">
        <div class="flex min-w-0 gap-3">
          {#if incident.open}
            <IconCircleDot class="text-destructive mt-0.5 size-5 shrink-0" aria-label="Open" />
          {:else}
            <IconCircleCheckFilled
              class="mt-0.5 size-5 shrink-0 text-emerald-500"
              aria-label="Resolved"
            />
          {/if}
          <div class="min-w-0">
            <p class={['font-medium', !incident.open && 'text-muted-foreground']}>
              {incident.title}
            </p>
            <p class="text-muted-foreground">{incident.detail}</p>
          </div>
        </div>
        {#if i === 0}
          <span
            class="from-primary to-primary/85 text-primary-foreground inline-flex h-8 shrink-0 items-center rounded-md bg-linear-to-t px-3 text-sm font-medium"
            aria-hidden="true">Resolve</span
          >
        {/if}
      </div>
    {/each}
  </figure>

  <div class="relative p-5">
    <h2 class="text-secondary-foreground text-lg font-medium">Incidents</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[86%] text-base leading-relaxed">
      Track open production issues, investigate the related telemetry, and resolve or dismiss them.
      <a
        href="/docs/product/incidents"
        class="text-foreground inline-flex items-center text-base underline underline-offset-4"
      >
        Explore incidents <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>
</Card>
