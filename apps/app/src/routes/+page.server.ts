import { redirectToFirstApp } from "$lib/auth-guards";
import type { PageServerLoad } from "./$types";

export const load = redirectToFirstApp satisfies PageServerLoad;
