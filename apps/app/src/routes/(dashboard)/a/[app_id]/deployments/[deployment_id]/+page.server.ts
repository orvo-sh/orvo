import {
  deploymentComparisonWindowSchema,
} from "$lib/server/services/deployments";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params, url }) => {
  const parsedWindow = deploymentComparisonWindowSchema.safeParse(
    url.searchParams.get("window") ?? "1h",
  );
  const window = parsedWindow.success ? parsedWindow.data : "1h";

  const [deploymentRes, comparisonRes] = await Promise.all([
    locals.container.deploymentsService.getDeployment(
      { id: params.deployment_id },
      { appId: params.app_id },
    ),
    locals.container.deploymentsService.getDeploymentComparison(
      { id: params.deployment_id, window },
      { appId: params.app_id },
    ),
  ]);

  if (!deploymentRes.success) {
    error(
      deploymentRes.error === "Deployment not found." ? 404 : 500,
      deploymentRes.error,
    );
  }

  return {
    deployment: deploymentRes.data.deployment,
    relatedIncidents: deploymentRes.data.relatedIncidents,
    comparison: comparisonRes.success ? comparisonRes.data : null,
    comparisonError: comparisonRes.success ? null : comparisonRes.error,
    window,
  };
}) satisfies PageServerLoad;
