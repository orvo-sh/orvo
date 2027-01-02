import { redirect } from "@sveltejs/kit";
import { resolve } from "$app/paths";
import type { PageServerLoad } from "./$types";

export const load = (({ params }) => {
  redirect(
    307,
    resolve("/(dashboard)/a/[app_id]/home", { app_id: params.app_id }),
  );
}) satisfies PageServerLoad;
