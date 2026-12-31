import { command, getRequestEvent } from "$app/server";
import { resolveRequestAppContext } from "$lib/server/request-context";
import {
  addStatusPageDomainInputSchema,
  addStatusPagePostUpdateInputSchema,
  createStatusPageInputSchema,
  createStatusPagePostInputSchema,
  saveStatusPageComponentsInputSchema,
  setStatusPageVisibilityInputSchema,
  statusPageIdSchema,
  updateStatusPageInputSchema,
} from "$lib/server/services/status-page";
import { err } from "@repo/utils";

export const createStatusPageCommand = command(
  createStatusPageInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.createStatusPage(input, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const updateStatusPageCommand = command(
  updateStatusPageInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.updateStatusPage(input, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const setStatusPageVisibilityCommand = command(
  setStatusPageVisibilityInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.setStatusPageVisibility(
      input,
      {
        appId: appContext.data.appId,
        userId: event.locals.auth!.user.id,
      },
    );
  },
);

export const deleteStatusPageCommand = command(
  statusPageIdSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.deleteStatusPage(input, {
      appId: appContext.data.appId,
    });
  },
);

export const saveStatusPageComponentsCommand = command(
  saveStatusPageComponentsInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.saveStatusPageComponents(
      input,
      {
        appId: appContext.data.appId,
        userId: event.locals.auth!.user.id,
      },
    );
  },
);

export const createStatusPagePostCommand = command(
  createStatusPagePostInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.createStatusPagePost(
      input,
      {
        appId: appContext.data.appId,
        userId: event.locals.auth!.user.id,
      },
    );
  },
);

export const addStatusPagePostUpdateCommand = command(
  addStatusPagePostUpdateInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.addStatusPagePostUpdate(
      input,
      {
        appId: appContext.data.appId,
        userId: event.locals.auth!.user.id,
      },
    );
  },
);

export const deleteStatusPagePostCommand = command(
  statusPageIdSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.deleteStatusPagePost(
      input,
      {
        appId: appContext.data.appId,
        userId: event.locals.auth!.user.id,
      },
    );
  },
);

export const addStatusPageDomainCommand = command(
  addStatusPageDomainInputSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.addStatusPageDomain(input, {
      appId: appContext.data.appId,
      userId: event.locals.auth!.user.id,
    });
  },
);

export const verifyStatusPageDomainCommand = command(
  statusPageIdSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.verifyStatusPageDomain(
      input,
      { appId: appContext.data.appId },
    );
  },
);

export const removeStatusPageDomainCommand = command(
  statusPageIdSchema,
  async (input) => {
    const event = getRequestEvent();
    const appContext = await resolveRequestAppContext(event);
    if (!appContext.success) {
      return err(appContext.error);
    }
    return event.locals.container.statusPageService.removeStatusPageDomain(
      input,
      {
        appId: appContext.data.appId,
        userId: event.locals.auth!.user.id,
      },
    );
  },
);
