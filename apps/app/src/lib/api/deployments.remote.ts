import { getRequestEvent, query } from "$app/server";
import { resolveRequestAppContext } from "$lib/server/request-context";
import {
  getDeploymentComparisonInputSchema,
  getDeploymentMarkersInputSchema,
} from "$lib/server/services/deployments";
import { err } from "@repo/utils";

export const getDeploymentComparisonQuery = query(
  getDeploymentComparisonInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);

    if (!appContext.success) {
      return err(appContext.error);
    }

    return event.locals.container.deploymentsService.getDeploymentComparison(
      input,
      {
        appId: appContext.data.appId,
      },
    );
  },
);

export const getDeploymentMarkersQuery = query(
  getDeploymentMarkersInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);

    if (!appContext.success) {
      return err(appContext.error);
    }

    return event.locals.container.deploymentsService.getDeploymentMarkers(
      input,
      {
        appId: appContext.data.appId,
      },
    );
  },
);
