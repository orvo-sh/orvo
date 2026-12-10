type DeploymentMarkerStatus =
  | "in_progress"
  | "success"
  | "failed"
  | "rolled_back";

type DeploymentMarker = {
  id: string;
  service: string;
  environment: string;
  version: string;
  commitSha: string | null;
  commitMessage: string | null;
  repositoryUrl: string | null;
  author: string | null;
  authorAvatarUrl: string | null;
  status: DeploymentMarkerStatus;
  deployedAt: Date | string;
  commitUrl: string | null;
};

type DeploymentMarkerCluster = {
  x: number;
  deployments: DeploymentMarker[];
  primaryStatus: DeploymentMarkerStatus;
};

const statusPriority: Record<DeploymentMarkerStatus, number> = {
  failed: 4,
  rolled_back: 3,
  in_progress: 2,
  success: 1,
};

const pickPrimaryStatus = (
  deployments: DeploymentMarker[],
): DeploymentMarkerStatus => {
  let current: DeploymentMarkerStatus = "success";
  let best = 0;

  for (const deployment of deployments) {
    const score = statusPriority[deployment.status] ?? 0;
    if (score > best) {
      best = score;
      current = deployment.status;
    }
  }

  return current;
};

const clusterDeploymentMarkers = (
  markers: DeploymentMarker[],
  xScale: ((value: Date) => number | undefined) | undefined,
  chartWidth: number,
  minGapPx = 12,
): DeploymentMarkerCluster[] => {
  if (!xScale || !markers.length || !Number.isFinite(chartWidth) || chartWidth <= 0) {
    return [];
  }

  const positioned: Array<{ x: number; marker: DeploymentMarker }> = [];

  for (const marker of markers) {
    const date =
      marker.deployedAt instanceof Date
        ? marker.deployedAt
        : new Date(marker.deployedAt);
    if (Number.isNaN(date.getTime())) continue;
    const rawX = xScale(date);
    if (rawX === undefined || !Number.isFinite(rawX)) continue;
    if (rawX < -2 || rawX > chartWidth + 2) continue;
    positioned.push({
      x: Math.max(0, Math.min(chartWidth, rawX)),
      marker,
    });
  }

  positioned.sort((left, right) => left.x - right.x);

  const clusters: Array<{ x: number; deployments: DeploymentMarker[] }> = [];
  for (const item of positioned) {
    const last = clusters[clusters.length - 1];
    if (last && item.x - last.x <= minGapPx) {
      last.deployments.push(item.marker);
    } else {
      clusters.push({ x: item.x, deployments: [item.marker] });
    }
  }

  return clusters.map((cluster) => ({
    x: cluster.x,
    deployments: cluster.deployments,
    primaryStatus: pickPrimaryStatus(cluster.deployments),
  }));
};

export {
  clusterDeploymentMarkers,
  type DeploymentMarker,
  type DeploymentMarkerCluster,
  type DeploymentMarkerStatus,
};
