import { redirect } from "@sveltejs/kit";
import { resolve } from "$app/paths";
import type { PageServerLoad } from "./$types";

// Home used to live here; keep links from emails, Slack and bookmarks working.
export const load = (({ params, url }) => {
  redirect(
    307,
    resolve("/(dashboard)/a/[app_id]/home", { app_id: params.app_id }) +
      url.search,
  );
}) satisfies PageServerLoad;
