import { Instrument } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB } from "@repo/db";
import type { Logger } from "@repo/logger";
import type { Storage } from "@repo/storage";
import { z } from "zod";

import { createCloudflareSaas } from "./domains";
import { createAddStatusPagePostUpdate } from "./methods/add-status-page-post-update";
import { createCreateStatusPagePost } from "./methods/create-status-page-post";
import { createDeleteStatusPagePost } from "./methods/delete-status-page-post";
import { createSaveStatusPageComponents } from "./methods/save-status-page-components";
import { createAddStatusPageDomain } from "./methods/add-status-page-domain";
import { createRemoveStatusPageDomain } from "./methods/remove-status-page-domain";
import { createVerifyStatusPageDomain } from "./methods/verify-status-page-domain";
import { createCreateStatusPage } from "./methods/create-status-page";
import { createDeleteStatusPage } from "./methods/delete-status-page";
import { createGetStatusPage } from "./methods/get-status-page";
import { createListStatusPages } from "./methods/list-status-pages";
import { createSetStatusPageVisibility } from "./methods/set-status-page-visibility";
import { createUpdateStatusPage } from "./methods/update-status-page";
import { createPublishStatusPages } from "./methods/publish";
import type {
  addStatusPageDomainInputSchema,
  addStatusPagePostUpdateInputSchema,
  createStatusPageInputSchema,
  createStatusPagePostInputSchema,
  saveStatusPageComponentsInputSchema,
  setStatusPageVisibilityInputSchema,
  statusPageIdSchema,
  updateStatusPageInputSchema,
} from "./schema";

type Context = { appId: string; userId: string };
type IdInput = z.input<typeof statusPageIdSchema>;

@Instrument({ prefix: "statusPage" })
class StatusPageService {
  private methods;

  constructor(
    db: DB,
    clickhouse: ClickHouse,
    logger: Logger,
    storage: Storage | null,
    config: {
      domain: string | null;
      baseUrl: string | null;
      cnameTarget: string | null;
      cloudflare: { zoneId: string; apiToken: string } | null;
    },
  ) {
    const deps = {
      db,
      logger: logger.child("StatusPageService"),
      storage,
      cloudflare: config.cloudflare
        ? createCloudflareSaas(config.cloudflare)
        : null,
      config: { ...config, publishingEnabled: storage !== null },
    };
    const publish = createPublishStatusPages({ ...deps, clickhouse });
    this.methods = {
      list: createListStatusPages(deps),
      get: createGetStatusPage(deps),
      create: createCreateStatusPage(deps),
      update: createUpdateStatusPage(deps),
      setVisibility: createSetStatusPageVisibility({ ...deps, publish }),
      delete: createDeleteStatusPage(deps),
      saveComponents: createSaveStatusPageComponents(deps),
      createPost: createCreateStatusPagePost(deps),
      addPostUpdate: createAddStatusPagePostUpdate(deps),
      deletePost: createDeleteStatusPagePost(deps),
      addDomain: createAddStatusPageDomain(deps),
      verifyDomain: createVerifyStatusPageDomain(deps),
      removeDomain: createRemoveStatusPageDomain(deps),
      publish,
    };
  }

  listStatusPages(context: { appId: string }) {
    return this.methods.list(context);
  }
  getStatusPage(input: IdInput, context: { appId: string }) {
    return this.methods.get(input, context);
  }
  createStatusPage(
    input: z.input<typeof createStatusPageInputSchema>,
    context: Context,
  ) {
    return this.methods.create(input, context);
  }
  updateStatusPage(
    input: z.input<typeof updateStatusPageInputSchema>,
    context: Context,
  ) {
    return this.methods.update(input, context);
  }
  setStatusPageVisibility(
    input: z.input<typeof setStatusPageVisibilityInputSchema>,
    context: Context,
  ) {
    return this.methods.setVisibility(input, context);
  }
  deleteStatusPage(input: IdInput, context: { appId: string }) {
    return this.methods.delete(input, context);
  }
  saveStatusPageComponents(
    input: z.input<typeof saveStatusPageComponentsInputSchema>,
    context: Context,
  ) {
    return this.methods.saveComponents(input, context);
  }
  createStatusPagePost(
    input: z.input<typeof createStatusPagePostInputSchema>,
    context: Context,
  ) {
    return this.methods.createPost(input, context);
  }
  addStatusPagePostUpdate(
    input: z.input<typeof addStatusPagePostUpdateInputSchema>,
    context: Context,
  ) {
    return this.methods.addPostUpdate(input, context);
  }
  deleteStatusPagePost(input: IdInput, context: Context) {
    return this.methods.deletePost(input, context);
  }
  addStatusPageDomain(
    input: z.input<typeof addStatusPageDomainInputSchema>,
    context: Context,
  ) {
    return this.methods.addDomain(input, context);
  }
  verifyStatusPageDomain(input: IdInput, context: { appId: string }) {
    return this.methods.verifyDomain(input, context);
  }
  removeStatusPageDomain(input: IdInput, context: Context) {
    return this.methods.removeDomain(input, context);
  }
  publishStatusPages() {
    return this.methods.publish();
  }
}

export * from "./schema";
export { StatusPageService };
