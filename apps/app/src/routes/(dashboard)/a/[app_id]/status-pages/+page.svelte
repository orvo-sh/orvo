<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { cn } from "@repo/components";
  import { Badge } from "@repo/components/ui/badge";
  import { buttonVariants } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import { IconExternalLink, IconPlus } from "@tabler/icons-svelte";

  import PageContainer from "../_components/page-container/page-container.svelte";
  import CreateStatusPage from "./_components/create-status-page.svelte";

  let { data } = $props();

  const stateTone = {
    live: "border-green-600/20 bg-green-600/7 text-green-700",
    publishing: "border-amber-600/20 bg-amber-600/7 text-amber-800",
    draft:
      "border-muted-foreground/20 bg-muted-foreground/7 text-muted-foreground",
  };
  const stateLabel = { live: "Live", publishing: "Publishing", draft: "Draft" };
</script>

<PageContainer title="Status pages" contentClass="p-3 gap-3">
  {#snippet actions()}
    <CreateStatusPage domain={data.domain} class={buttonVariants()}>
      <IconPlus />
      Create status page
    </CreateStatusPage>
  {/snippet}

  {#if !data.publishingEnabled}
    <p
      class="rounded-lg border border-amber-600/30 bg-amber-600/5 px-4 py-3 text-sm text-amber-900"
    >
      Publishing is off on this deployment: set <code class="font-mono"
        >STATUS_PAGES_BUCKET</code
      > so pages can go live. You can still set pages up now.
    </p>
  {/if}

  <Card.Root
    data-empty={data.pages.length === 0 ? "true" : undefined}
    class="gap-0 divide-y rounded-xl p-0 shadow-xs data-empty:bg-transparent data-empty:shadow-none data-empty:ring-0"
  >
    {#each data.pages as statusPage (statusPage.id)}
      <div
        class="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
      >
        <a
          class="flex min-w-0 flex-1 flex-col gap-1"
          href={resolve(
            `/a/${page.params.app_id}/status-pages/${statusPage.id}`,
          )}
        >
          <span class="flex flex-wrap items-center gap-2 text-sm font-medium">
            {statusPage.title}
            <Badge
              variant="outline"
              class={cn("h-5", stateTone[statusPage.publishState])}
            >
              {stateLabel[statusPage.publishState]}
            </Badge>
          </span>
          <span class="text-[0.8rem] text-muted-foreground">
            {statusPage.componentCount} component{statusPage.componentCount ===
            1
              ? ""
              : "s"}
            {#if statusPage.url}· <span class="font-mono"
                >{statusPage.url.replace(/^https?:\/\//u, "")}</span
              >{/if}
          </span>
        </a>
        {#if statusPage.url && statusPage.publishState !== "draft"}
          <!-- eslint-disable svelte/no-navigation-without-resolve -->
          <a
            href={statusPage.url}
            target="_blank"
            rel="noopener noreferrer"
            class={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            aria-label={`Open ${statusPage.title}`}
          >
            <IconExternalLink />
          </a>
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
        {/if}
      </div>
    {:else}
      <div
        class="flex flex-col items-center gap-1 pt-[5%] text-center text-muted-foreground"
      >
        <p>No status pages yet.</p>
        <p class="text-sm">
          Show your customers what's up, built from your uptime monitors.
        </p>
      </div>
    {/each}
  </Card.Root>
</PageContainer>
