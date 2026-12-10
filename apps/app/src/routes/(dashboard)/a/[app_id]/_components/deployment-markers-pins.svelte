<script lang="ts">
  import { resolve } from "$app/paths";
  import {
    clusterDeploymentMarkers,
    type DeploymentMarker,
    type DeploymentMarkerCluster,
    type DeploymentMarkerStatus,
  } from "$lib/deployments/cluster-markers";
  import DeploymentAuthor from "../deployments/_components/deployment-author.svelte";
  import DeploymentStatusBadge from "../deployments/_components/deployment-status-badge.svelte";

  let {
    markers = [],
    appId,
    xScale,
    width,
    height,
    padding,
    highlightDeploymentId = null,
  }: {
    markers?: DeploymentMarker[];
    appId: string;
    xScale?: (value: Date) => number | undefined;
    width: number;
    height: number;
    padding: { top: number; left: number };
    highlightDeploymentId?: string | null;
  } = $props();

  let activeKey = $state<string | null>(null);
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  const openCluster = (key: string) => {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    activeKey = key;
  };

  const scheduleClose = () => {
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      activeKey = null;
      closeTimer = null;
    }, 120);
  };

  const statusColorClass = (status: DeploymentMarkerStatus) => {
    switch (status) {
      case "failed":
        return "bg-destructive border-destructive text-destructive-foreground";
      case "in_progress":
        return "bg-amber-500 border-amber-600 text-white";
      case "rolled_back":
        return "bg-muted-foreground border-muted-foreground text-background";
      default:
        return "bg-primary border-primary text-primary-foreground";
    }
  };

  const formatDeployedAt = (value: Date | string) =>
    new Date(value).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

  const clusters = $derived(clusterDeploymentMarkers(markers, xScale, width));
  const clusterKey = (cluster: DeploymentMarkerCluster) =>
    cluster.deployments.map((d) => d.id).join(",");
</script>

{#if clusters.length > 0 && width > 0 && height > 0}
  <div
    class="pointer-events-none absolute z-20"
    style:left={`${padding.left}px`}
    style:top={`${padding.top}px`}
    style:width={`${width}px`}
    style:height={`${height}px`}
  >
    {#each clusters as cluster (clusterKey(cluster))}
      {@const key = clusterKey(cluster)}
      {@const isHovered = activeKey === key}
      {@const isHighlighted =
        !!highlightDeploymentId &&
        cluster.deployments.some((d) => d.id === highlightDeploymentId)}
      {@const alignRight = cluster.x > width * 0.62}
      <div
        class="pointer-events-auto absolute top-0 h-full -translate-x-1/2"
        style:left={`${cluster.x}px`}
        onmouseenter={() => openCluster(key)}
        onmouseleave={scheduleClose}
        role="group"
        aria-label={`Deployment marker${cluster.deployments.length > 1 ? ` (${cluster.deployments.length})` : `: ${cluster.deployments[0]?.version}`}`}
      >
        <a
          href={resolve(`/a/${appId}/deployments/${cluster.deployments[0].id}`)}
          class="group flex h-full w-3 flex-col items-center focus:outline-none"
          onfocus={() => openCluster(key)}
          onblur={scheduleClose}
          aria-label={`Inspect deployment ${cluster.deployments[0].version}`}
        >
          {#if cluster.deployments.length > 1}
            <span
              class={`-mt-2 flex h-4 min-w-4 items-center justify-center rounded-full border px-1 text-[10px] leading-none font-semibold shadow-xs ${statusColorClass(cluster.primaryStatus)}`}
            >
              {cluster.deployments.length}
            </span>
          {:else}
            <span
              class={`-mt-1.5 size-2.5 rotate-45 rounded-[2px] border shadow-xs transition-transform group-hover:scale-125 ${statusColorClass(cluster.primaryStatus)} ${isHighlighted ? "scale-125 ring-2 ring-primary/30" : ""}`}
            ></span>
          {/if}
        </a>

        {#if isHovered}
          <div
            class={`absolute top-3 z-40 w-68 rounded-lg border bg-popover p-2.5 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10 ${alignRight ? "right-1" : "left-1"}`}
            onmouseenter={() => openCluster(key)}
            onmouseleave={scheduleClose}
            role="region"
            aria-label="Deployment details"
          >
            <div class="divide-y">
              {#each cluster.deployments.slice(0, 4) as dep (dep.id)}
                <a
                  href={resolve(`/a/${appId}/deployments/${dep.id}`)}
                  class="block space-y-1 py-2 first:pt-0 last:pb-0 hover:text-primary"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate font-semibold">{dep.version}</span>
                    <DeploymentStatusBadge status={dep.status} />
                  </div>
                  <div
                    class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"
                  >
                    <span>{dep.service}</span>
                    <span>·</span>
                    <span>{dep.environment}</span>
                  </div>
                  {#if dep.commitMessage}
                    <p class="line-clamp-2 text-[11px] text-muted-foreground">
                      {dep.commitMessage}
                    </p>
                  {/if}
                  <div
                    class="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground"
                  >
                    {#if dep.author || dep.authorAvatarUrl}
                      <DeploymentAuthor
                        author={dep.author}
                        avatarUrl={dep.authorAvatarUrl}
                        size="xs"
                      />
                    {:else}
                      <span></span>
                    {/if}
                    <span class="shrink-0 tabular-nums">
                      {formatDeployedAt(dep.deployedAt)}
                    </span>
                  </div>
                </a>
              {/each}
            </div>
            {#if cluster.deployments.length > 4}
              <a
                href={resolve(`/a/${appId}/deployments`)}
                class="mt-2 block border-t pt-1.5 text-center text-[11px] font-medium text-primary hover:underline"
              >
                +{cluster.deployments.length - 4} more deployments
              </a>
            {/if}
          </div>
        {/if}
      </div>
    {/each}
  </div>
{/if}
