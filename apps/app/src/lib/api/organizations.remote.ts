import { command, getRequestEvent } from "$app/server";
import { getActiveOrganizationId } from "$lib/server/request-context";
import { deleteOrganizationInputSchema } from "$lib/server/services/organization";
import { err } from "@repo/utils";

const deleteOrganizationCommand = command(
  deleteOrganizationInputSchema,
  (input) => {
    const event = getRequestEvent();
    const organizationId = getActiveOrganizationId(event);
    if (!organizationId || !event.locals.auth)
      return err("No active organization selected.");
    return event.locals.container.organizationService.deleteOrganization(
      input,
      { organizationId, userId: event.locals.auth.user.id },
    );
  },
);

export { deleteOrganizationCommand };
