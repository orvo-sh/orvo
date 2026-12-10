import { command, getRequestEvent } from "$app/server";
import { resolveRequestAppContext } from "$lib/server/request-context";
import {
  completeScoutNavigationSchema,
  resolveScoutNavigationSchema,
} from "$lib/server/services/scout-navigation";
import { err } from "@repo/utils";

const resolveScoutNavigation = command(
  resolveScoutNavigationSchema,
  async (input) => {
    const event = getRequestEvent();
    const context = await resolveRequestAppContext(event);
    if (!context.success) return err(context.error);

    return event.locals.container.scoutNavigationService.resolveNavigation(
      input,
      context.data,
    );
  },
);

const completeScoutNavigation = command(
  completeScoutNavigationSchema,
  async (input) => {
    const event = getRequestEvent();
    const context = await resolveRequestAppContext(event);
    if (!context.success) return err(context.error);

    return event.locals.container.scoutNavigationService.completeNavigation(
      input,
      context.data,
    );
  },
);

export { completeScoutNavigation, resolveScoutNavigation };
