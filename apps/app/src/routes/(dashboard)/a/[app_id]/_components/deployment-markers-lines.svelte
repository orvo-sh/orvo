<script lang="ts">
  import {
    clusterDeploymentMarkers,
    type DeploymentMarker,
    type DeploymentMarkerStatus,
  } from "$lib/deployments/cluster-markers";

  let {
    markers = [],
    xScale,
    width,
    height,
    highlightDeploymentId = null,
  }: {
    markers?: DeploymentMarker[];
    xScale?: (value: Date) => number | undefined;
    width: number;
    height: number;
    highlightDeploymentId?: string | null;
  } = $props();

  const statusStroke = (status: DeploymentMarkerStatus) => {
    switch (status) {
      case "failed":
        return "var(--color-destructive)";
      case "in_progress":
        return "#d97706";
      case "rolled_back":
        return "var(--color-muted-foreground)";
      default:
        return "var(--color-primary)";
    }
  };

  const clusters = $derived(clusterDeploymentMarkers(markers, xScale, width));
</script>

{#if clusters.length > 0 && height > 0}
  <g class="pointer-events-none" aria-hidden="true">
    {#each clusters as cluster (cluster.deployments[0]?.id ?? cluster.x)}
      {@const isHighlighted =
        !!highlightDeploymentId &&
        cluster.deployments.some((d) => d.id === highlightDeploymentId)}
      <line
        x1={cluster.x}
        x2={cluster.x}
        y1={0}
        y2={height}
        stroke={statusStroke(cluster.primaryStatus)}
        stroke-width={isHighlighted ? 2 : 1.25}
        stroke-dasharray={isHighlighted ? "4 2" : "3 3"}
        stroke-opacity={isHighlighted ? 0.95 : 0.7}
      />
    {/each}
  </g>
{/if}
