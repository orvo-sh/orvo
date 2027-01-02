import { recordError } from "$lib/instrumentation";
import { PLANS } from "$lib/constants";
import { timeFilterSchema } from "$lib/core/time-filter";
import type { AppSearchService } from "../../app-search";
import type { DashboardService } from "../../dashboard";
import type { DeploymentService } from "../../deployments";
import type { TracesService } from "../../traces";
import type { DB } from "@repo/db";
import { organizationUsage, scoutNavigation } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, genId, ok } from "@repo/utils";
import { generateText, Output, type LanguageModel } from "ai";
import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { calculateChatCredits, type ChatUsageService } from "../../chat-usage";
import { logSearchBaseAttributes } from "../../logs/methods/shared";
import { traceSearchBaseAttributes } from "../../traces/shared";
import {
  deploymentSearchBaseAttributes,
  navigationOutputSchema,
  resolveScoutNavigationSchema,
  scoutPages,
  scoutRecordRoutes,
} from "../schema";
import { buildDestination, getCurrentView } from "./destination";

const createResolveNavigation =
  ({
    db,
    logger,
    model,
    usage,
    dashboards,
    deployments,
    traces,
    search,
    pages = scoutPages,
  }: {
    db: DB;
    logger: Logger;
    model: LanguageModel | null;
    usage: ChatUsageService;
    dashboards?: Pick<DashboardService, "getDashboards">;
    deployments?: Pick<DeploymentService, "listDeployments">;
    traces?: Pick<TracesService, "getTraces">;
    search?: Pick<AppSearchService, "searchApp">;
    /** The pages this deployment has; all of them by default. */
    pages?: readonly (typeof scoutPages)[number][];
  }) =>
  async (
    input: z.input<typeof resolveScoutNavigationSchema>,
    context: {
      appId: string;
      organizationId: string;
      userId: string;
    },
  ) => {
    const parsed = resolveScoutNavigationSchema.safeParse(input);
    if (!parsed.success) return err("Enter a valid navigation request.");

    const { text, timeZone, currentHref } = parsed.data;
    const { appId, organizationId, userId } = context;
    const current = getCurrentView(currentHref, appId);
    const now = new Date();
    if (!model) return err("Scout navigation is unavailable.");

    const id = genId("nav");
    let step = "reserve request";
    let runId: string | undefined;
    try {
      const allowance = await usage.startRun({ organizationId });
      if (!allowance.success) return err(allowance.error);
      runId = allowance.data.id;

      const reserved = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`scout-navigation:${userId}`}, 0))`,
        );
        const [recent] = await tx
          .select({ count: count() })
          .from(scoutNavigation)
          .where(
            and(
              eq(scoutNavigation.userId, userId),
              gt(scoutNavigation.createdAt, new Date(now.getTime() - 60_000)),
            ),
          );
        if (recent.count >= 10) return false;

        await tx
          .delete(scoutNavigation)
          .where(
            and(
              eq(scoutNavigation.userId, userId),
              lt(
                scoutNavigation.createdAt,
                new Date(now.getTime() - 24 * 60 * 60 * 1000),
              ),
            ),
          );
        await tx
          .insert(scoutNavigation)
          .values({ id, appId, organizationId, userId });
        return true;
      });
      if (!reserved)
        return err("Too many Scout requests. Try again in a minute.");

      step = "resolve destination";
      const result = await generateText({
        model,
        output: Output.object({ schema: navigationOutputSchema }),
        maxOutputTokens: 550,
        providerOptions: { openai: { reasoningEffort: "none" } },
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(12_000),
        system: [
          "Resolve one read-only navigation request in Orvo's current app.",
          "Choose selection page for standalone pages, named for individual saved resources (extract a name), latest for the newest matching trace or deployment, or current to preserve filters and change the time on the current view.",
          `Named destinations: ${scoutRecordRoutes.map(({ path }) => path).join(", ")}. Only traces and deployments support latest. For named traces or deployments use the actual name, version, or ID as name; use filters for additional conditions.`,
          "For a failed trace use trace.status eq error. For a trace detail without an explicit time range, Orvo searches the retained history.",
          "For current, provide only a new time range or sort; leave filters empty. The existing URL state is preserved.",
          "Use only the listed destination paths. Never output a URL. If the user requests an unsupported action, a different app, or an ambiguous destination, return a short clarification question.",
          "Logs, Traces, and Deployments support filters and time ranges here. Preserve every requested condition and ask for clarification when one cannot be translated. Never guess a service name, attribute, or filter value.",
          "Use status for log severity (e.g. error), message for log text, service and environment for log labels, service.name and deployment.environment on Traces, and service, environment, status (in_progress, success, failed, rolled_back) with eq on Deployments. For trace.duration use a value with units, e.g. 500ms. For slowest traces, use duration_desc.",
          "Last week is the previous Monday through Sunday; last_7_days is a rolling week. Use yesterday for the previous calendar day and since_yesterday for yesterday at midnight through now. For explicit dates, produce ISO 8601 timestamps with offsets in the user's time zone.",
          `Local time: ${new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "full", timeStyle: "long" }).format(now)}. Time zone: ${timeZone}.`,
          `Destinations: ${pages.map(({ path, label, aliases }) => `${path} (${[label, ...aliases].join(", ")})`).join("; ")}.`,
          `Current page: ${current?.pathname.slice(`/a/${appId}/`.length) ?? "unknown"}.`,
          `Log filter fields: ${logSearchBaseAttributes.map(({ key }) => key).join(", ")}.`,
          `Trace filter fields: ${traceSearchBaseAttributes.map(({ key }) => key).join(", ")}.`,
          `Deployment filter fields: ${deploymentSearchBaseAttributes.map(({ key }) => key).join(", ")}.`,
        ].join("\n"),
        prompt: text,
      });
      const output = result.output;
      if (
        output.destination &&
        !pages.some(({ path }) => path === output.destination)
      ) {
        return err("That page is not available on this Orvo instance.");
      }
      const destination = buildDestination(output, {
        appId,
        timeZone,
        now,
        current,
      });
      if (!destination.success) return destination;

      let href = destination.data.href;
      let choices: { label: string; href: string }[] | undefined;
      const recordRoute = scoutRecordRoutes.find(
        ({ path }) => path === output.destination,
      );
      if (
        recordRoute?.strategy === "trace" &&
        (output.selection === "latest" || output.selection === "named")
      ) {
        if (!traces) return err("Scout trace lookup is unavailable.");
        const params = new URL(href, "https://app.invalid").searchParams;
        const usageLimits =
          !params.has("start") && !params.has("preset")
            ? await db.query.organizationUsage.findFirst({
                where: eq(organizationUsage.organizationId, organizationId),
                columns: { tracesRetentionDays: true },
              })
            : undefined;
        const retentionDays =
          usageLimits?.tracesRetentionDays ?? PLANS.pro.retentionDays.traces;
        const time = timeFilterSchema.parse(
          params.has("start")
            ? {
                kind: "range",
                start: params.get("start"),
                end: params.get("end"),
              }
            : params.has("preset")
              ? { kind: "preset", preset: params.get("preset") }
              : {
                  kind: "range",
                  start: new Date(
                    now.getTime() - retentionDays * 86_400_000,
                  ).toISOString(),
                  end: now.toISOString(),
                },
        );
        const name = output.name?.trim();
        if (output.selection === "named" && !name)
          return err("Which trace should Scout open?");
        const traceId =
          name && /^[0-9a-f]{32}$/i.test(name) ? name.toLowerCase() : null;
        const conditions = [...output.filters];
        if (name && !traceId && output.selection === "named") {
          conditions.push({
            attribute: "trace.name",
            operator: "contains",
            value: name,
          });
        }
        const found = await traces.getTraces(
          {
            time,
            search: "",
            services: [],
            environments: [],
            scopes: [],
            ingestionKeyIds: [],
            statusCodes: [],
            statuses: [],
            operations: [],
            traceIds: traceId ? [traceId] : [],
            sortBy: "start_time",
            sortOrder: "desc",
            conditions,
            limit: output.selection === "latest" || traceId ? 1 : 5,
          },
          { appId },
        );
        if (!found.success) return err(found.error);
        const matches = found.data.traces.map((trace) => ({
          label: `${trace.display_name} · ${trace.trace_id.slice(-8)}`,
          href: `/a/${appId}/traces/${encodeURIComponent(trace.trace_id)}`,
        }));
        if (!matches.length)
          return err("No traces matched in that time range.");
        href = matches[0].href;
        if (matches.length > 1) choices = matches;
      } else if (
        recordRoute?.strategy === "deployment" &&
        (output.selection === "latest" || output.selection === "named")
      ) {
        if (!deployments) return err("Scout deployment lookup is unavailable.");
        const params = new URL(href, "https://app.invalid").searchParams;
        const time = params.has("start")
          ? timeFilterSchema.parse({
              kind: "range",
              start: params.get("start"),
              end: params.get("end"),
            })
          : params.has("preset")
            ? timeFilterSchema.parse({
                kind: "preset",
                preset: params.get("preset"),
              })
            : undefined;
        const service = params.get("service") || undefined;
        const environment = params.get("environment") || undefined;
        const rawStatus = params.get("status") || undefined;
        const status =
          rawStatus === "in_progress" ||
          rawStatus === "success" ||
          rawStatus === "failed" ||
          rawStatus === "rolled_back"
            ? rawStatus
            : undefined;
        const name = output.name?.trim();
        if (output.selection === "named" && !name) {
          return err("Which deployment should Scout open?");
        }
        const found = await deployments.listDeployments(
          {
            page: 1,
            pageSize: output.selection === "latest" ? 1 : 25,
            service,
            environment,
            status,
            time,
          },
          { appId },
        );
        if (!found.success) return err(found.error);
        let rows = found.data.deployments;
        if (output.selection === "named" && name) {
          const query = name.toLowerCase();
          rows = rows.filter((dep) =>
            [
              dep.id,
              dep.version,
              dep.service,
              dep.commitSha ?? "",
              dep.author ?? "",
            ].some((field) => field.toLowerCase().includes(query)),
          );
          const exact = rows.filter(
            (dep) =>
              dep.version.toLowerCase() === query ||
              dep.id.toLowerCase() === query,
          );
          if (exact.length) rows = exact;
        }
        const matches = rows.slice(0, 5).map((dep) => ({
          label: `${dep.version} · ${dep.service} (${dep.environment})`,
          href: `/a/${appId}/deployments/${encodeURIComponent(dep.id)}`,
        }));
        if (!matches.length) {
          return err("No matching deployments were found.");
        }
        href = matches[0].href;
        if (matches.length > 1) choices = matches;
      } else if (output.selection === "named") {
        const name = output.name?.trim();
        if (!name) return err("Which record should Scout open?");
        if (!recordRoute)
          return err(
            "Scout can open that page, but it does not have searchable detail records.",
          );
        let matches: { id: string; name: string }[];
        if (recordRoute.strategy === "dashboard" && dashboards) {
          const found = await dashboards.getDashboards(context);
          if (!found.success) return err(found.error);
          matches = found.data.dashboards.filter((item) =>
            item.name.toLowerCase().includes(name.toLowerCase()),
          );
        } else if (search) {
          const found = await search.searchApp({ term: name }, context);
          if (!found.success) return err(found.error);
          matches =
            found.data.groups.find(
              (group) => group.route === output.destination,
            )?.items ?? [];
        } else {
          return err("Scout resource lookup is unavailable.");
        }
        const exact = matches.filter(
          (item) => item.name.toLowerCase() === name.toLowerCase(),
        );
        if (exact.length) matches = exact;
        if (!matches.length)
          return err("Scout couldn't find a matching record.");
        const options = matches.slice(0, 5).map((item) => ({
          href: `/a/${appId}/${recordRoute.path}/${encodeURIComponent(item.id)}`,
          label: item.name,
        }));
        href = options[0].href;
        if (options.length > 1) choices = options;
      } else if (output.selection === "latest") {
        return err(
          "Scout can look up the latest matching trace, but not the latest record on that page yet.",
        );
      }

      step = "save receipt";
      await db
        .update(scoutNavigation)
        .set({
          href: choices
            ? choices.map((choice) => choice.href).join("\n")
            : href,
          credits: calculateChatCredits(result.usage),
        })
        .where(eq(scoutNavigation.id, id));
      return ok(
        choices
          ? { kind: "choices" as const, id, choices }
          : { kind: "destination" as const, id, href },
      );
    } catch (error) {
      const failure = new Error(
        `Could not ${step} for app ${appId}, receipt ${id} (${error instanceof Error ? error.name : "unknown"})`,
      );
      recordError(failure);
      logger.error(
        "resolveNavigation: failed to resolve Scout navigation",
        failure,
      );
      return err("Scout couldn’t resolve that request. Try again.");
    } finally {
      if (runId) await usage.finishRun({ id: runId }, { organizationId });
    }
  };

export { createResolveNavigation };
