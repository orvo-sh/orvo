import { recordError } from "$lib/instrumentation";
import {
  statusPageComponent,
  statusPagePost,
  statusPagePostUpdate,
  uptimeMonitor,
} from "@repo/db/schema";
import { err, genId, ok } from "@repo/utils";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";

import {
  addStatusPagePostUpdateInputSchema,
  createStatusPagePostInputSchema,
  saveStatusPageComponentsInputSchema,
  statusPageIdSchema,
} from "../schema";
import { bumpStatusPage, loadOwnedPage, newPublicKey } from "../shared";
import type { StatusPageDeps } from "./pages";

const closedStatuses = new Set(["resolved", "completed"]);

/** Replaces the page's component list in the given order, keeping each kept component's public key. */
const createSaveStatusPageComponents =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof saveStatusPageComponentsInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = saveStatusPageComponentsInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Check the components.");
    const { pageId, components } = validated.data;
    try {
      const page = await loadOwnedPage(db, pageId, context.appId);
      if (!page) return err("Status page not found.");

      const monitorIds = [
        ...new Set(
          components.map((item) => item.monitorId).filter((id) => id !== null),
        ),
      ];
      if (monitorIds.length > 0) {
        const owned = await db
          .select({ id: uptimeMonitor.id })
          .from(uptimeMonitor)
          .where(
            and(
              eq(uptimeMonitor.appId, context.appId),
              inArray(uptimeMonitor.id, monitorIds),
            ),
          );
        if (owned.length !== monitorIds.length)
          return err("One of the monitors no longer exists.");
      }

      await db.transaction(async (tx) => {
        const existing = await tx
          .select({ id: statusPageComponent.id })
          .from(statusPageComponent)
          .where(eq(statusPageComponent.pageId, pageId));
        const existingIds = new Set(existing.map((row) => row.id));
        const keptIds = components
          .map((item) => item.id)
          .filter((id): id is string => Boolean(id && existingIds.has(id)));

        await tx
          .delete(statusPageComponent)
          .where(
            keptIds.length > 0
              ? and(
                  eq(statusPageComponent.pageId, pageId),
                  notInArray(statusPageComponent.id, keptIds),
                )
              : eq(statusPageComponent.pageId, pageId),
          );

        for (const [position, item] of components.entries()) {
          const fields = {
            displayName: item.displayName,
            description: item.description,
            groupName: item.groupName,
            monitorId: item.monitorId,
            manualStatus: item.manualStatus,
            position,
          };
          if (item.id && existingIds.has(item.id)) {
            await tx
              .update(statusPageComponent)
              .set(fields)
              .where(eq(statusPageComponent.id, item.id));
          } else {
            await tx.insert(statusPageComponent).values({
              ...fields,
              id: genId("spc"),
              pageId,
              publicKey: newPublicKey(),
            });
          }
        }
        await bumpStatusPage(tx, pageId, context.userId);
      });
      return ok({ count: components.length });
    } catch (error) {
      recordError(error);
      logger.error("Failed to save status page components", error as Error);
      return err("Failed to save components.");
    }
  };

const createCreateStatusPagePost =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof createStatusPagePostInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = createStatusPagePostInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Check the post.");
    const { pageId, body, componentIds, ...fields } = validated.data;
    try {
      const page = await loadOwnedPage(db, pageId, context.appId);
      if (!page) return err("Status page not found.");
      if (componentIds.length > 0) {
        const found = await db
          .select({ id: statusPageComponent.id })
          .from(statusPageComponent)
          .where(
            and(
              eq(statusPageComponent.pageId, pageId),
              inArray(statusPageComponent.id, componentIds),
            ),
          );
        if (found.length !== new Set(componentIds).size)
          return err("One of the components no longer exists.");
      }

      const id = genId("spp");
      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.insert(statusPagePost).values({
          ...fields,
          id,
          pageId,
          publicKey: newPublicKey(),
          componentIds: [...new Set(componentIds)],
          startsAt: fields.startsAt ?? null,
          endsAt: fields.endsAt ?? null,
          resolvedAt: closedStatuses.has(fields.status) ? now : null,
          createdBy: context.userId,
        });
        await tx.insert(statusPagePostUpdate).values({
          id: genId("spu"),
          postId: id,
          status: fields.status,
          body,
          createdBy: context.userId,
        });
        await bumpStatusPage(tx, pageId, context.userId);
      });
      logger.info("createStatusPagePost: post created", {
        pageId,
        postId: id,
        kind: fields.kind,
      });
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error("Failed to create status page post", error as Error);
      return err("Failed to create the post.");
    }
  };

const loadOwnedPost = async (
  db: StatusPageDeps["db"],
  postId: string,
  appId: string,
) => {
  const post = await db.query.statusPagePost.findFirst({
    where: eq(statusPagePost.id, postId),
    with: { page: { columns: { id: true, appId: true } } },
  });
  return post && post.page.appId === appId ? post : null;
};

const createAddStatusPagePostUpdate =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof addStatusPagePostUpdateInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = addStatusPagePostUpdateInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Check the update.");
    try {
      const post = await loadOwnedPost(
        db,
        validated.data.postId,
        context.appId,
      );
      if (!post) return err("Post not found.");
      const incident = [
        "investigating",
        "identified",
        "monitoring",
        "resolved",
      ].includes(validated.data.status);
      if (incident !== (post.kind === "incident"))
        return err("That status doesn't fit this kind of post.");

      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.insert(statusPagePostUpdate).values({
          id: genId("spu"),
          postId: post.id,
          status: validated.data.status,
          body: validated.data.body,
          createdBy: context.userId,
        });
        await tx
          .update(statusPagePost)
          .set({
            status: validated.data.status,
            resolvedAt: closedStatuses.has(validated.data.status)
              ? (post.resolvedAt ?? now)
              : null,
          })
          .where(eq(statusPagePost.id, post.id));
        await bumpStatusPage(tx, post.pageId, context.userId);
      });
      return ok({ id: post.id });
    } catch (error) {
      recordError(error);
      logger.error("Failed to add status page post update", error as Error);
      return err("Failed to add the update.");
    }
  };

const createDeleteStatusPagePost =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof statusPageIdSchema>,
    context: { appId: string; userId: string },
  ) => {
    const id = statusPageIdSchema.safeParse(input);
    if (!id.success) return err(id.error.message);
    try {
      const post = await loadOwnedPost(db, id.data, context.appId);
      if (!post) return err("Post not found.");
      await db.transaction(async (tx) => {
        await tx.delete(statusPagePost).where(eq(statusPagePost.id, post.id));
        await bumpStatusPage(tx, post.pageId, context.userId);
      });
      return ok({ id: post.id });
    } catch (error) {
      recordError(error);
      logger.error("Failed to delete status page post", error as Error);
      return err("Failed to delete the post.");
    }
  };

export {
  createAddStatusPagePostUpdate,
  createCreateStatusPagePost,
  createDeleteStatusPagePost,
  createSaveStatusPageComponents,
};
