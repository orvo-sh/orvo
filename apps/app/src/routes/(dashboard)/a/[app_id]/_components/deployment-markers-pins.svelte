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
        return "bg-white border-destructive text-destructive group-hover:border-destructive/60";
      case "in_progress":
        return "bg-white border-amber-600 text-amber-700 group-hover:border-amber-600/60";
      case "rolled_back":
        return "bg-white border-muted-foreground text-muted-foreground group-hover:border-muted-foreground/60";
      default:
        return "bg-white border-primary text-primary group-hover:border-primary/60";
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
        class={`pointer-events-auto absolute top-0 h-full -translate-x-1/2 ${isHovered ? "z-40" : "z-0"}`}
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
          aria-label={cluster.deployments.length > 1
            ? `Inspect ${cluster.deployments.length} deployments`
            : `Inspect deployment ${cluster.deployments[0].version}`}
        >
          <span class="relative -mt-1.5 size-3 shrink-0">
            {#if cluster.deployments.length > 1}
              <span
                class={`absolute -top-0.5 left-0.5 size-3 rounded-full border-2 transition-colors duration-150 ${statusColorClass(cluster.primaryStatus)}`}
              ></span>
            {/if}
            <span
              class={`absolute inset-0 size-3 rounded-full border-2 transition-colors ${statusColorClass(cluster.primaryStatus)} ${isHighlighted ? "ring-2 ring-primary/30" : ""}`}
            ></span>
          </span>
        </a>

        {#if isHovered}
          <div
            class={`absolute top-3 z-40 max-h-[min(24rem,60dvh)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-lg border border-foreground/20 bg-background px-2.5 py-1.5 text-xs text-foreground shadow-xl ${alignRight ? "right-1" : "left-1"}`}
            onmouseenter={() => openCluster(key)}
            onmouseleave={scheduleClose}
            role="region"
            aria-label="Deployment details"
          >
            <div class="divide-y">
              {#each cluster.deployments as dep (dep.id)}
                <a
                  href={resolve(`/a/${appId}/deployments/${dep.id}`)}
                  class="block space-y-1.5 py-2 transition-colors first:pt-0 last:pb-0 hover:bg-muted/50"
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="min-w-0 flex-1 font-medium break-words"
                      >{dep.version}</span
                    >
                    <DeploymentStatusBadge status={dep.status} />
                  </div>
                  <div
                    class="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    <span>{dep.service}</span>
                    <span>·</span>
                    <span>{dep.environment}</span>
                  </div>
                  {#if dep.commitMessage && dep.commitMessage !== dep.version}
                    <p class="line-clamp-2 text-xs text-muted-foreground">
                      {dep.commitMessage}
                    </p>
                  {/if}
                  <div
                    class="flex items-center justify-between gap-2 pt-0.5 text-xs text-muted-foreground"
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
          </div>
        {/if}
      </div>
    {/each}
  </div>
{/if}
