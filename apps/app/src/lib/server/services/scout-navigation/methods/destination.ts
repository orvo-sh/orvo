import { timeFilterSchema } from "$lib/core/time-filter";
import {
  fromDate,
  startOfWeek,
  Time,
  toCalendarDate,
  toCalendarDateTime,
} from "@internationalized/date";
import { err, ok } from "@repo/utils";
import { z } from "zod";
import { logSearchBaseAttributes } from "../../logs/methods/shared";
import { traceSearchBaseAttributes } from "../../traces/shared";
import {
  deploymentSearchBaseAttributes,
  navigationOutputSchema,
} from "../schema";

const getCurrentView = (href: string | undefined, appId: string) => {
  if (!href?.startsWith(`/a/${appId}/`)) return undefined;
  const url = new URL(href, "https://app.invalid");
  return url.origin === "https://app.invalid" &&
    url.pathname.startsWith(`/a/${appId}/`)
    ? url
    : undefined;
};

const buildDestination = (
  output: z.infer<typeof navigationOutputSchema>,
  {
    appId,
    timeZone,
    now,
    current,
  }: { appId: string; timeZone: string; now: Date; current?: URL },
) => {
  if (output.clarification) return err(output.clarification.slice(0, 240));
  const activeView = current?.pathname.slice(`/a/${appId}/`.length);
  const destination =
    output.selection === "current" ? activeView : output.destination;
  if (!destination) {
    return err("Which page should Scout open?");
  }

  const { filters, period, sort } = output;
  if (
    output.selection === "current" &&
    destination !== "logs" &&
    destination !== "traces" &&
    destination !== "deployments"
  ) {
    return err(
      "Scout can update the current view on Logs, Traces, and Deployments.",
    );
  }
  const canFilter =
    destination === "logs" ||
    destination === "traces" ||
    destination === "deployments";
  if (
    !canFilter &&
    (period !== "none" || filters.length || sort !== "default")
  ) {
    return err(
      "Scout can apply filters and time ranges on Logs, Traces, and Deployments. Which view should it open?",
    );
  }
  if (destination !== "traces" && sort.startsWith("duration")) {
    return err("Sorting by duration is available on Traces.");
  }

  const params = new URLSearchParams(
    output.selection === "current" ? current?.searchParams : undefined,
  );
  if (output.selection === "current" && filters.length) {
    return err(
      "Try asking Scout to open a new view to replace the current filters.",
    );
  }
  const attributes =
    destination === "logs"
      ? logSearchBaseAttributes
      : destination === "deployments"
        ? deploymentSearchBaseAttributes
        : traceSearchBaseAttributes;
  if (filters.length > 8) return err("Try asking for fewer filters.");
  for (const filter of filters) {
    const definition = attributes.find(({ key }) => key === filter.attribute);
    if (
      !definition?.availableOperators.some(
        (operator) => operator === filter.operator,
      ) ||
      !filter.value.trim() ||
      filter.value.length > 256 ||
      (filter.attribute === "trace.status" &&
        !["ok", "error"].includes(filter.value.toLowerCase())) ||
      (destination === "deployments" &&
        filter.attribute === "status" &&
        !["in_progress", "success", "failed", "rolled_back"].includes(
          filter.value.toLowerCase(),
        )) ||
      (definition.type === "duration" &&
        !/^\d+(?:\.\d+)?\s*(?:ns|us|µs|ms|s|m|h)$/.test(filter.value)) ||
      (definition.type === "number" && !/^\d+$/.test(filter.value))
    ) {
      return err(
        "Scout couldn’t apply one of those filters. Try specifying the field and value.",
      );
    }
    if (destination === "deployments") {
      params.set(
        filter.attribute,
        filter.attribute === "status"
          ? filter.value.trim().toLowerCase()
          : filter.value.trim(),
      );
    } else {
      params.append("filter", JSON.stringify(filter));
    }
  }

  if (sort !== "default" && destination !== "deployments") {
    params.set(
      "sort",
      sort.startsWith("duration")
        ? "duration"
        : destination === "logs"
          ? "timestamp"
          : "start_time",
    );
    params.set(
      "order",
      sort === "oldest" || sort === "duration_asc" ? "asc" : "desc",
    );
  }

  if (period !== "none") {
    params.delete("preset");
    params.delete("start");
    params.delete("end");
    params.delete("live");
    const today = toCalendarDate(fromDate(now, timeZone));
    const week = startOfWeek(today, "en-GB");
    let time: unknown;
    switch (period) {
      case "last_week":
        time = {
          kind: "range",
          start: week.subtract({ weeks: 1 }).toDate(timeZone).toISOString(),
          end: week.toDate(timeZone).toISOString(),
        };
        break;
      case "today":
      case "yesterday":
      case "since_yesterday":
      case "this_morning": {
        const start =
          period === "yesterday" || period === "since_yesterday"
            ? today.subtract({ days: 1 })
            : today;
        const end =
          period === "this_morning"
            ? new Date(
                Math.min(
                  now.getTime(),
                  toCalendarDateTime(today, new Time(12))
                    .toDate(timeZone)
                    .getTime(),
                ),
              )
            : period === "yesterday"
              ? today.toDate(timeZone)
              : now;
        time = {
          kind: "range",
          start: start.toDate(timeZone).toISOString(),
          end: end.toISOString(),
        };
        break;
      }
      case "custom":
        time = { kind: "range", start: output.start, end: output.end };
        break;
      default:
        time = { kind: "preset", preset: period };
    }
    const checked = timeFilterSchema.safeParse(time);
    if (!checked.success)
      return err(
        "Scout couldn’t determine that time range. Try using specific dates.",
      );
    if (checked.data.kind === "preset") {
      params.set("preset", checked.data.preset);
    } else {
      params.set("start", checked.data.start);
      params.set("end", checked.data.end);
    }
  }

  return ok({
    href: `/a/${appId}/${destination}${params.size ? `?${params}` : ""}`,
  });
};

export { buildDestination, getCurrentView };
