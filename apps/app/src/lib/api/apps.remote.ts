import { command, getRequestEvent } from "$app/server";

import {
  createAppInputSchema,
  deleteAppInputSchema,
  updateAppInputSchema,
} from "$lib/server/services/app";
import { getActiveOrganizationId } from "$lib/server/request-context";
import { err } from "@repo/utils";

export const createAppCommand = command(createAppInputSchema, (input) => {
  const event = getRequestEvent();
  const organizationId = getActiveOrganizationId(event);

  if (!organizationId) {
    return err("No active organization selected.");
  }

  return event.locals.container
    .billingService!.getOrganizationAccessState({ organizationId })
    .then((accessResult) => {
      if (!accessResult.success || !accessResult.data.hasAccess) {
        return err("Activate billing before creating apps.");
      }

      return event.locals.container.appService.createApp(input, {
        organizationId,
        userId: event.locals.auth!.user.id,
      });
    });
});

export const updateAppCommand = command(updateAppInputSchema, (input) => {
  const event = getRequestEvent();
  const organizationId = getActiveOrganizationId(event);

  if (!organizationId) {
    return err("No active organization selected.");
  }

  return event.locals.container.appService.updateApp(input, {
    organizationId,
    userId: event.locals.auth!.user.id,
  });
});

const deleteAppCommand = command(deleteAppInputSchema, (input) => {
  const event = getRequestEvent();
  const organizationId = getActiveOrganizationId(event);
  if (!organizationId || !event.locals.auth)
    return err("No active organization selected.");
  return event.locals.container.appService.deleteApp(input, {
    organizationId,
    userId: event.locals.auth.user.id,
  });
});

export { deleteAppCommand };
