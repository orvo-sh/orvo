import {
  deploymentMarkersCookieName,
  resolveDeploymentMarkers,
} from "$lib/preferences/deployment-markers";
import { resolveThemeMode, themeModeCookieName } from "$lib/theme/theme";
import type { LayoutServerLoad } from "./$types";

export const load = (({ cookies, locals }) => {
  return {
    capabilities: locals.container.capabilities,
    deployment: locals.container.deployment,
    showDeploymentMarkers: resolveDeploymentMarkers(
      cookies.get(deploymentMarkersCookieName),
    ),
    themeMode: resolveThemeMode(cookies.get(themeModeCookieName)),
  };
}) satisfies LayoutServerLoad;
