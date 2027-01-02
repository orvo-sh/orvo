import { command, getRequestEvent } from "$app/server";
import {
  deleteAlertRuleInputSchema,
  getAlertRuleInputSchema,
  setAlertRuleEnabledInputSchema,
  updateAlertRuleInputSchema,
} from "$lib/server/services/alert-rule";
import { resolveRequestAppContext } from "$lib/server/request-context";
import { err } from "@repo/utils";

export const updateAlertRuleCommand = command(
  updateAlertRuleInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);

    if (!appContext.success) {
      return err(appContext.error);
    }

    return event.locals.container.alertRuleService.updateAlertRule(input, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const setAlertRuleEnabledCommand = command(
  setAlertRuleEnabledInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);

    if (!appContext.success) {
      return err(appContext.error);
    }

    return event.locals.container.alertRuleService.setAlertRuleEnabled(input, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const deleteAlertRuleCommand = command(
  deleteAlertRuleInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);

    if (!appContext.success) {
      return err(appContext.error);
    }

    return event.locals.container.alertRuleService.deleteAlertRule(input, {
      appId: appContext.data.appId,
    });
  },
);

export const createAlertRuleDraftCommand = command(async () => {
  const event = getRequestEvent();
  const appContext = await resolveRequestAppContext(event);
  if (!appContext.success) return err(appContext.error);
  return event.locals.container.alertRuleService.createAlertRuleDraft({
    appId: appContext.data.appId,
    userId: event.locals.auth!.user.id,
  });
});

export const discardAlertRuleDraftCommand = command(
  getAlertRuleInputSchema,
  async (id) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) return err(appContext.error);
    return event.locals.container.alertRuleService.discardAlertRuleDraft(id, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const touchAlertRuleDraftCommand = command(
  getAlertRuleInputSchema,
  async (id) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) return err(appContext.error);
    return event.locals.container.alertRuleService.touchAlertRuleDraft(id, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);
