<script lang="ts">
  import { Badge } from '@repo/components/ui/badge';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight, IconCircleDot, IconCircleCheckFilled } from '@tabler/icons-svelte';
</script>

<Card
  class="border-foreground/20 relative flex-1 gap-0 overflow-hidden p-0 shadow-none border ring-0"
  data-testid="incidents-feature"
>
  <figure aria-label="Example open incident" class="relative min-h-76 flex-1 overflow-hidden">
    <div class="bg-background text-sm select-none" aria-hidden="true" inert>
      <div class="border-border flex gap-5 border-b px-5">
        {#each [{ label: 'All', count: 3 }, { label: 'Open', count: 1 }, { label: 'Resolved', count: 2 }] as tab (tab.label)}
          <div
            class={`relative flex items-center gap-1.5 py-3 ${tab.label === 'All' ? 'text-foreground font-medium' : 'text-muted-foreground'}`}
          >
            {tab.label}
            <span
              class="bg-muted text-muted-foreground rounded-sm px-1 font-mono text-xs tabular-nums"
              >{tab.count}</span
            >
            {#if tab.label === 'All'}
              <span class="bg-foreground absolute inset-x-0 -bottom-px h-0.5"></span>
            {/if}
          </div>
        {/each}
      </div>
      <div class="divide-border divide-y">
        {#each [{ title: 'High CPU usage', source: 'prod-worker-01', type: 'Alert', time: '2m ago', status: 'Open', severity: 'Critical' }, { title: 'Missed check-in', source: 'inventory-sync', type: 'Heartbeat', time: '18m ago', status: 'Resolved', severity: 'Warning' }, { title: 'Elevated error rate', source: 'api-gateway', type: 'Alert', time: '1h ago', status: 'Resolved', severity: 'Critical' }] as incident (incident.title)}
          <div class="space-y-2.5 px-5 py-4">
            <div class="flex items-baseline justify-between gap-3">
              <p class="text-foreground font-medium">{incident.title}</p>
              <span class="text-muted-foreground shrink-0 text-xs tabular-nums">{incident.time}</span>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="text-muted-foreground mr-1">{incident.source}</span>
              <Badge
                variant="secondary"
                class="bg-muted/70 text-secondary-foreground h-6 gap-1.5 rounded-md border-0 px-1.5 text-xs font-normal"
              >
                <svg
                  viewBox="0 0 12 12"
                  fill="currentColor"
                  class="text-muted-foreground"
                  aria-hidden="true"
                >
                  <rect x="1" y="7" width="2.5" height="4" rx="0.75" />
                  <rect x="4.75" y="4" width="2.5" height="7" rx="0.75" />
                  <rect
                    x="8.5"
                    y="1"
                    width="2.5"
                    height="10"
                    rx="0.75"
                    opacity={incident.severity === 'Critical' ? 1 : 0.25}
                  />
                </svg>
                {incident.severity}
              </Badge>
              <Badge
                variant="secondary"
                class="bg-muted/70 text-secondary-foreground h-6 gap-1.5 rounded-md border-0 px-1.5 text-xs font-normal"
              >
                {#if incident.status === 'Open'}
                  <IconCircleDot class="text-destructive" stroke={2} />
                {:else}
                  <IconCircleCheckFilled class="text-muted-foreground" />
                {/if}
                {incident.status}
              </Badge>
            </div>
          </div>
        {/each}
      </div>
    </div>

    <div class="bg-card/75 pointer-events-none absolute inset-0" aria-hidden="true"></div>

    <div
      class="border-foreground/15 bg-card absolute inset-x-5 top-18 rounded-xl border p-5 text-sm leading-snug sm:inset-x-8"
    >
      <p class="text-foreground font-semibold">High CPU usage</p>
      <p class="text-muted-foreground mt-2">
        CPU stayed above 80% on <span class="font-mono">prod-worker-01</span>.
      </p>
      <div class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="bg-destructive/10 text-destructive inline-flex items-center gap-1 rounded-md px-2 py-0.5">
          <IconCircleDot class="size-3.5" aria-hidden="true" />
          Open
        </span>
        <span class="text-muted-foreground" aria-hidden="true">·</span>
        <span class="text-muted-foreground">Opened 2 minutes ago</span>
      </div>
    </div>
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
