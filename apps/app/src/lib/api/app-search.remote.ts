import { getRequestEvent, query } from "$app/server";
import { resolveRequestAppContext } from "$lib/server/request-context";
import { searchAppInputSchema } from "$lib/server/services/app-search";
import { err } from "@repo/utils";

const searchAppQuery = query(searchAppInputSchema, async (input) => {
  const event = getRequestEvent();
  const context = await resolveRequestAppContext(event);
  if (!context.success) return err(context.error);

  return event.locals.container.appSearchService.searchApp(input, context.data);
});

export { searchAppQuery };
