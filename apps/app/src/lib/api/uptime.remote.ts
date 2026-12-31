import { command, getRequestEvent, query } from "$app/server";
import { resolveRequestAppContext } from "$lib/server/request-context";
import {
  createUptimeMonitorInputSchema,
  deleteUptimeMonitorInputSchema,
  toggleUptimeMonitorPausedInputSchema,
  updateUptimeMonitorInputSchema,
} from "$lib/server/services/uptime";
import { err } from "@repo/utils";
import { z } from "zod";

export const getUptimeMonitorsQuery = query(z.object({}), async () => {
  const event = getRequestEvent();
  const appContext = await resolveRequestAppContext(event);
  if (!appContext.success) {
    return err(appContext.error);
  }
  return event.locals.container.uptimeService.listUptimeMonitors({
    appId: appContext.data.appId,
  });
});

export const createUptimeMonitorCommand = command(
  createUptimeMonitorInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.uptimeService.createUptimeMonitor(input, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const updateUptimeMonitorCommand = command(
  updateUptimeMonitorInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.uptimeService.updateUptimeMonitor(input, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const deleteUptimeMonitorCommand = command(
  deleteUptimeMonitorInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.uptimeService.deleteUptimeMonitor(input, {
      appId: appContext.data.appId,
    });
  },
);

export const toggleUptimeMonitorPausedCommand = command(
  toggleUptimeMonitorPausedInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.uptimeService.toggleUptimeMonitorPaused(
      input,
      {
        appId: appContext.data.appId,
        userId: event.locals.auth!.user.id,
      },
    );
  },
);
