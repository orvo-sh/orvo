<script lang="ts">
  import { page } from "$app/state";
  import { getDashboardRequirements } from "$lib/dashboards/requirements";
  import type { DashboardPanel } from "$lib/dashboards/schema";
  import AgentSetupButton from "@repo/components/ui/agent-setup-button";

  let {
    appId,
    name,
    panels,
  }: { appId: string; name: string; panels: DashboardPanel[] } = $props();
  const requirements = $derived(
    getDashboardRequirements({
      appId,
      ingestBaseUrl: page.data.deployment.ingestBaseUrl,
      name,
      panels,
    }),
  );
</script>

<div
  class="grid min-h-0 flex-1 content-start gap-6 overflow-y-auto p-4"
  data-testid="dashboard-requirements"
>
  <section class="min-w-0">
    <h2 class="text-sm font-medium">Required telemetry</h2>
    {#if requirements.items.length === 0}
      <p class="mt-3 text-sm text-muted-foreground">
        Add a data panel to see what this dashboard needs.
      </p>
    {:else}
      <ul class="mt-1 divide-y">
        {#each requirements.items as item (item.id)}
          <li class="space-y-1 py-3">
            <h3 class="text-sm font-medium break-words">{item.title}</h3>
            <p
              class="text-sm leading-relaxed break-words text-muted-foreground"
            >
              {item.details.join(" ")}
            </p>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
  {#if requirements.items.length > 0}
    <section class="space-y-3 self-start rounded-lg border bg-card p-4">
      <h2 class="text-sm font-medium">Set up this dashboard</h2>
      <p class="text-sm leading-relaxed text-muted-foreground">
        Copy setup instructions for your coding agent, tailored to these panels
        and their filters.
      </p>
      <AgentSetupButton prompt={requirements.prompt} size="default" />
    </section>
  {/if}
</div>
