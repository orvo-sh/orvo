import { recordError } from "$lib/instrumentation";
import {
  sumChatUsage,
  type ChatTokenUsage,
  type ChatUsageService,
} from "$lib/server/services/chat-usage";
import { and, asc, eq, type DB } from "@repo/db";
import { chat, chatContext, chatMessage } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { genId } from "@repo/utils";
import {
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  toUIMessageStream,
  type LanguageModel,
  type Tool,
  type UIMessage,
} from "ai";
import { z } from "zod";

import { streamChatInputSchema } from "../schema";
import { createDashboardEditorTools } from "../tools/dashboard-editor";
import { createScoutTelemetry } from "../telemetry";
import { createNextActionsTool } from "../tools/next-actions";
import { createScoutSkillTools } from "../tools/skills";
import { createRuleEditorTools } from "../tools/rule-editor";
import { createChatTools, requiresApproval } from "../tools";
import { createChatHistoryTool } from "../tools/chat-history";
import { createClientChatStream } from "../tools/presentation";
import { hasValidUserParts } from "../user-message";
import { buildSystemPrompt } from "../system-prompt";
import {
  modelKey,
  nativeCompactThreshold,
  nativeCompactionModel,
  prepareModelContext,
  scoutProviderOptions,
  trimToLatestNativeCompaction,
  type ScoutContextPolicy,
} from "../compaction";
import {
  assertChatRunOwner,
  claimChatRun,
  releaseChatRun,
  renewChatRun,
} from "../run-lease";
import { createGenerateChatTitle } from "./generate-chat-title";
import {
  findOwnedChat,
  mergeChatToolApproval,
  mergeChatEditorOutputs,
} from "./shared";

const createStreamChat =
  ({
    db,
    logger,
    model,
    chatUsageService,
    toolServices,
    toolApprovalSecret,
    cdnBaseUrl,
    contextPolicy,
  }: {
    db: DB;
    logger: Logger;
    model: LanguageModel | null;
    chatUsageService: ChatUsageService;
    toolServices: Parameters<typeof createChatTools>[0];
    toolApprovalSecret: string;
    cdnBaseUrl?: string;
    contextPolicy: ScoutContextPolicy;
  }) =>
  async (
    input: z.input<typeof streamChatInputSchema>,
    context: {
      organizationId: string;
      appId: string;
      userId: string;
      abortSignal?: AbortSignal;
      surface?: "web" | "slack";
    },
  ) => {
    const validated = streamChatInputSchema.safeParse(input);
    if (!validated.success) {
      return new Response(
        validated.error.issues[0]?.message ?? "Invalid chat request.",
        { status: 400 },
      );
    }

    if (!model) {
      return new Response("Chat is not configured.", { status: 503 });
    }

    let releaseRun: (() => Promise<void>) | undefined;
    let activeAllowanceId: string | undefined;
    let settleRun: (() => Promise<void>) | undefined;
    try {
      const ownedChat = await findOwnedChat(
        db,
        validated.data.id,
        context,
        context.surface === "slack",
      );
      if (!ownedChat) return new Response("Chat not found.", { status: 404 });

      const chatUsage = await chatUsageService.canStart({
        organizationId: context.organizationId,
      });
      if (!chatUsage.success) {
        return new Response(chatUsage.error, { status: 402 });
      }

      const contexts = await db
        .select()
        .from(chatContext)
        .where(eq(chatContext.chatId, ownedChat.id))
        .orderBy(asc(chatContext.createdAt));
      const currentContexts = validated.data.pageContext
        ? [
            ...contexts.filter(
              (item) =>
                item.kind !== validated.data.pageContext?.kind ||
                item.resourceId !== validated.data.pageContext.resourceId,
            ),
            validated.data.pageContext,
          ]
        : contexts;
      const appTools = createChatTools(toolServices, {
        appId: context.appId,
        organizationId: context.organizationId,
        userId: context.userId,
      });
      const approvalToolNames = new Set(
        Object.keys(appTools).filter(requiresApproval),
      );
      const baseTools = {
        ...appTools,
        get_chat_history: createChatHistoryTool(db, {
          chatId: ownedChat.id,
          organizationId: context.organizationId,
          appId: context.appId,
        }),
      };
      const editor =
        context.surface !== "slack" ? validated.data.ruleEditor : undefined;
      const dashboardEditor =
        context.surface !== "slack"
          ? validated.data.dashboardEditor
          : undefined;
      if (editor && dashboardEditor)
        return new Response("Only one live editor may be connected.", {
          status: 400,
        });
      if (dashboardEditor) {
        const ownedDashboard = await toolServices.dashboardService.getDashboard(
          { id: dashboardEditor.dashboardId },
          { appId: context.appId },
        );
        if (!ownedDashboard.success)
          return new Response("Dashboard editor not found.", { status: 404 });
      }
      if (editor) {
        const ownedRule = await toolServices.alertRuleService.getAlertRule(
          editor.ruleId,
          { appId: context.appId },
        );
        if (!ownedRule.success)
          return new Response("Rule editor not found.", { status: 404 });
      }
      const latestContext =
        context.surface !== "slack"
          ? (validated.data.pageContext ?? currentContexts.at(-1))
          : undefined;
      const nextActionsContext =
        latestContext &&
        ["heartbeat", "alert_rule"].includes(latestContext.kind)
          ? latestContext
          : undefined;
      const skills = createScoutSkillTools({
        surface: context.surface,
        editor: dashboardEditor ? "dashboard" : editor ? "rule" : undefined,
      });
      const scoutTools = {
        ...baseTools,
        ...skills.tools,
        ...(nextActionsContext
          ? {
              suggest_next_actions: createNextActionsTool({
                kind: nextActionsContext.kind,
                resourceId: nextActionsContext.resourceId,
              }),
            }
          : {}),
        ...(editor ? createRuleEditorTools(editor) : {}),
        ...(dashboardEditor ? createDashboardEditorTools(dashboardEditor) : {}),
      };
      const incomingMessage = validated.data.message as unknown as UIMessage;
      if (
        incomingMessage.role === "user" &&
        !hasValidUserParts(incomingMessage.parts, cdnBaseUrl)
      ) {
        return new Response("Invalid chat attachment.", { status: 400 });
      }

      // Every write below happens under this chat's single run lease. The stream keeps
      // renewing it until persistence finishes, and stops at maxRunMs.
      const runId = await claimChatRun(db, ownedChat.id, contextPolicy.leaseMs);
      if (!runId) {
        return new Response("Scout is already responding in this chat.", {
          status: 409,
        });
      }
      releaseRun = async () => {
        await releaseChatRun(db, ownedChat.id, runId);
      };
      const allowance = await chatUsageService.startRun({
        organizationId: context.organizationId,
      });
      if (!allowance.success) {
        await releaseRun();
        releaseRun = undefined;
        return new Response(allowance.error, { status: 402 });
      }
      activeAllowanceId = allowance.data.id;
      const finishAllowance = async () => {
        if (!activeAllowanceId) return;
        await chatUsageService.finishRun(
          { id: activeAllowanceId },
          { organizationId: context.organizationId },
        );
        activeAllowanceId = undefined;
      };
      const runAbort = new AbortController();
      const abortSignal = context.abortSignal
        ? AbortSignal.any([context.abortSignal, runAbort.signal])
        : runAbort.signal;
      const runStartedAt = Date.now();
      const heartbeat = setInterval(
        async () => {
          if (Date.now() - runStartedAt > contextPolicy.maxRunMs) {
            clearInterval(heartbeat);
            runAbort.abort(new Error("Chat run exceeded its time limit."));
            return;
          }
          const renewed = await renewChatRun(
            db,
            ownedChat.id,
            runId,
            contextPolicy.leaseMs,
          ).catch(() => false);
          if (!renewed) {
            clearInterval(heartbeat);
            runAbort.abort(new Error("Chat run lease was lost."));
          }
        },
        Math.max(1_000, Math.floor(contextPolicy.leaseMs / 3)),
      );
      heartbeat.unref?.();
      let released: Promise<void> | undefined;
      const release = () =>
        (released ??= (async () => {
          clearInterval(heartbeat);
          // Settle both: a lease that fails to release must not also hold the allowance.
          for (const result of await Promise.allSettled([
            releaseChatRun(db, ownedChat.id, runId),
            finishAllowance(),
          ])) {
            if (result.status === "fulfilled") continue;
            recordError(result.reason);
            logger.warn("streamChat: failed to release chat run", {
              chatId: ownedChat.id,
              runId,
            });
          }
        })());
      const startedAt = performance.now();
      const runLogger = logger.child("ChatRun", {
        organizationId: context.organizationId,
        appId: context.appId,
        userId: context.userId,
        chatId: ownedChat.id,
        runId,
        surface: context.surface ?? "web",
        model: typeof model === "string" ? model : model.modelId,
      });
      let toolCallCount = 0;
      let compactionCount = 0;
      const modelCalls = new Map<string, ChatTokenUsage>();
      const recordModelStep = (
        purpose: "conversation" | "title" | "compaction",
        step: Parameters<ReturnType<typeof createScoutTelemetry>>[0],
      ) => {
        const key = `${purpose}:${step.callId}:${step.stepNumber}`;
        if (modelCalls.has(key)) return false;
        modelCalls.set(key, step.usage);
        return true;
      };
      let billing: Promise<void> | undefined;
      const settleUsage = () =>
        (billing ??= (async () => {
          if (!modelCalls.size) return;
          const usage = await chatUsageService.recordUsage(
            Array.from(modelCalls.values()),
            { organizationId: context.organizationId },
          );
          if (!usage.success) {
            streamFailed = true;
            runLogger.error(
              "streamChat: failed to record chat usage",
              new Error(usage.error),
            );
          }
        })());
      let streamFailed = false;
      let summaryLogged = false;
      const logSummary = (
        outcome: "completed" | "cancelled" | "failed",
        finishReason?: string,
      ) => {
        if (summaryLogged) return;
        summaryLogged = true;
        const { inputTokens, outputTokens, totalTokens } = sumChatUsage(
          Array.from(modelCalls.values()),
        );
        runLogger.info("streamChat: chat run ended", {
          outcome,
          finishReason,
          durationMs: Math.round(performance.now() - startedAt),
          stepCount: modelCalls.size,
          toolCallCount,
          inputTokens,
          outputTokens,
          totalTokens,
          compactionCount,
        });
      };
      releaseRun = release;
      // Once ownership is lost or uncertain, no tool may start; approval-gated writes also
      // re-check the lease immediately before their side effect.
      const tools = Object.fromEntries(
        Object.entries(scoutTools).map(([name, item]) => {
          const scoutTool = item as Tool;
          const execute = scoutTool.execute;
          if (!execute) return [name, item];
          return [
            name,
            {
              ...scoutTool,
              execute: async (
                toolInput: unknown,
                options: Parameters<typeof execute>[1],
              ) => {
                const owned =
                  !abortSignal.aborted &&
                  (!approvalToolNames.has(name) ||
                    (await renewChatRun(
                      db,
                      ownedChat.id,
                      runId,
                      contextPolicy.leaseMs,
                    ).catch(() => false)));
                if (!owned) {
                  runAbort.abort(new Error("Chat run lease was lost."));
                  throw new Error("This Scout run no longer owns the chat.");
                }
                return execute(toolInput, options);
              },
            },
          ];
        }),
      ) as typeof scoutTools;
      settleRun = settleUsage;

      const telemetryIdentity = {
        userId: context.userId,
        organizationId: context.organizationId,
        appId: context.appId,
        chatId: ownedChat.id,
      };
      const generateChatTitle = createGenerateChatTitle({
        model,
        logger,
        telemetryIdentity,
        onModelStep: (step) => {
          recordModelStep("title", step);
        },
      });
      const storedMessages = await db
        .select()
        .from(chatMessage)
        .where(eq(chatMessage.chatId, ownedChat.id))
        .orderBy(asc(chatMessage.position));
      const messages = storedMessages.map((message) => ({
        id: message.id,
        role: message.role,
        parts: message.parts,
        ...(message.metadata ? { metadata: message.metadata } : {}),
      })) as UIMessage[];
      const lastStoredPosition = storedMessages.at(-1)?.position ?? -1;

      if (incomingMessage.role === "user") {
        if (messages.some((message) => message.id === incomingMessage.id)) {
          await release();
          return new Response("Message already exists.", { status: 409 });
        }
        await db.transaction(async (tx) => {
          await assertChatRunOwner(
            tx,
            ownedChat.id,
            runId,
            contextPolicy.leaseMs,
          );
          await tx.insert(chatMessage).values({
            id: incomingMessage.id,
            chatId: ownedChat.id,
            position: lastStoredPosition + 1,
            role: "user",
            parts: incomingMessage.parts as Array<Record<string, unknown>>,
          });
        });
        messages.push(incomingMessage);
      } else {
        const lastMessage = messages.at(-1);
        const approvedMessage = lastMessage
          ? (mergeChatToolApproval(lastMessage, incomingMessage) ??
            mergeChatEditorOutputs(lastMessage, incomingMessage))
          : null;
        if (!approvedMessage) {
          await release();
          return new Response("Invalid tool response.", { status: 400 });
        }
        await db.transaction(async (tx) => {
          await assertChatRunOwner(
            tx,
            ownedChat.id,
            runId,
            contextPolicy.leaseMs,
          );
          await tx
            .update(chatMessage)
            .set({
              parts: approvedMessage.parts as Array<Record<string, unknown>>,
            })
            .where(
              and(
                eq(chatMessage.chatId, ownedChat.id),
                eq(chatMessage.id, approvedMessage.id),
              ),
            );
        });
        messages[messages.length - 1] = approvedMessage;
      }
      const system = buildSystemPrompt({
        skillsPrompt: skills.prompt,
        pageContexts: currentContexts,
        suggestNextActions: Boolean(nextActionsContext),
        isSlack: context.surface === "slack",
        hasRuleEditor: Boolean(editor),
        hasDashboardEditor: Boolean(dashboardEditor),
      });
      const recordStep = createScoutTelemetry(
        "conversation",
        telemetryIdentity,
      );
      const recordCompactionStep = createScoutTelemetry(
        "compaction",
        telemetryIdentity,
      );
      const modelContext = await prepareModelContext({
        db,
        chatId: ownedChat.id,
        runId,
        userId: context.userId,
        model,
        system,
        tools,
        rows: messages.map((message, index) => ({
          position: storedMessages[index]?.position ?? lastStoredPosition + 1,
          message,
        })),
        policy: contextPolicy,
        abortSignal,
        onStepEnd: (step) => {
          if (recordModelStep("compaction", step)) recordCompactionStep(step);
        },
      });
      compactionCount = modelContext.compactions;
      if (!modelContext.ok) {
        if ("error" in modelContext && modelContext.status !== 499) {
          // SDK errors can carry the full request, including the conversation. Keep
          // provider payloads out of logs and exception telemetry.
          const failure = new Error("Native Scout compaction failed.");
          recordError(failure);
          runLogger.error(
            "streamChat: failed to compact chat history",
            failure,
          );
        }
        await settleUsage();
        await release();
        logSummary(modelContext.status === 499 ? "cancelled" : "failed");
        return new Response(modelContext.message, {
          status: modelContext.status,
        });
      }
      const compactThreshold = nativeCompactThreshold(contextPolicy);
      const result = streamText({
        model,
        onStepEnd: (step) => {
          if (!recordModelStep("conversation", step)) return;
          recordStep(step);
          toolCallCount += step.toolCalls.length;
        },
        onAbort: async ({ steps }) => {
          for (const step of steps) recordModelStep("conversation", step);
          await settleUsage();
          logSummary("cancelled");
        },
        system,
        messages: modelContext.messages,
        // Within one long tool run the provider compacts natively past the threshold; later
        // steps then continue from that compaction item.
        providerOptions: nativeCompactionModel(model)
          ? {
              openai: {
                ...scoutProviderOptions.openai,
                contextManagement: [{ type: "compaction", compactThreshold }],
              },
            }
          : scoutProviderOptions,
        prepareStep: ({ messages: stepMessages }) => {
          const trimmed = trimToLatestNativeCompaction(stepMessages);
          return trimmed ? { messages: trimmed } : undefined;
        },
        tools,
        activeTools: Object.keys(tools).filter(
          (name) =>
            !editor ||
            ![
              "create_alert_rule",
              "update_alert_rule",
              "delete_alert_rule",
              "set_alert_rule_enabled",
            ].includes(name),
        ) as Array<keyof typeof tools>,
        toolApproval: ({ toolCall }) =>
          approvalToolNames.has(toolCall?.toolName ?? "")
            ? "user-approval"
            : "not-applicable",
        experimental_toolApprovalSecret: toolApprovalSecret,
        stopWhen: [
          stepCountIs(12),
          () =>
            sumChatUsage(Array.from(modelCalls.values())).credits >=
            allowance.data.creditLimit,
        ],
        maxOutputTokens: contextPolicy.outputReserveTokens,
        maxRetries: 5,
        abortSignal,
      });

      const stream = toUIMessageStream({
        stream: result.stream,
        tools,
        originalMessages: messages,
        messageMetadata: ({ part }) => {
          if (part.type === "finish") {
            return {
              usage: part.totalUsage,
              finishReason: part.finishReason,
            };
          }
        },
        generateMessageId: () => genId("chatmsg"),
        onEnd: async ({
          messages: completedMessages,
          isAborted,
          finishReason,
        }) => {
          try {
            const title =
              ownedChat.title === "New chat" &&
              !isAborted &&
              !streamFailed &&
              finishReason !== "error"
                ? await generateChatTitle(completedMessages)
                : ownedChat.title;

            // The step callbacks are the billing source of truth. The SDK's
            // stream aggregate covers those same calls and must not be added.
            await settleUsage();

            await db.transaction(async (tx) => {
              await assertChatRunOwner(
                tx,
                ownedChat.id,
                runId,
                contextPolicy.leaseMs,
              );
              const completed = completedMessages.at(-1);
              // Only a run that ended cleanly may activate a native compaction item it
              // produced; the transcript of any other run is still replayed in full.
              const assistantMessage = completed && {
                ...completed,
                metadata: {
                  ...(completed.metadata as Record<string, unknown>),
                  nativeReplay:
                    !isAborted && !streamFailed && finishReason !== "error"
                      ? modelKey(model)
                      : null,
                },
              };
              if (assistantMessage?.role === "assistant") {
                await tx
                  .insert(chatMessage)
                  .values({
                    id: assistantMessage.id,
                    chatId: ownedChat.id,
                    position: completedMessages.length - 1,
                    role: "assistant",
                    parts: assistantMessage.parts as Array<
                      Record<string, unknown>
                    >,
                    metadata: assistantMessage.metadata as
                      | Record<string, unknown>
                      | undefined,
                  })
                  .onConflictDoUpdate({
                    target: [chatMessage.chatId, chatMessage.id],
                    set: {
                      parts: assistantMessage.parts as Array<
                        Record<string, unknown>
                      >,
                      metadata: assistantMessage.metadata as
                        | Record<string, unknown>
                        | undefined,
                    },
                  });
              }

              await tx
                .update(chat)
                .set({
                  title,
                  updatedBy: context.userId,
                  updatedAt: new Date(),
                })
                .where(eq(chat.id, ownedChat.id));
            });
          } catch (error) {
            recordError(error);
            streamFailed = true;
            runLogger.error(
              "streamChat: failed to persist messages",
              error as Error,
            );
          } finally {
            await release();
            logSummary(
              isAborted
                ? "cancelled"
                : streamFailed || finishReason === "error"
                  ? "failed"
                  : "completed",
              finishReason,
            );
          }
        },
        onError: (error) => {
          recordError(error);
          streamFailed = true;
          runLogger.error(
            "streamChat: failed to stream response",
            error as Error,
          );
          logSummary("failed");
          return "I couldn't complete that response. Please try again.";
        },
      });

      return createUIMessageStreamResponse({
        stream: createClientChatStream(stream),
      });
    } catch (error) {
      try {
        await settleRun?.();
      } finally {
        await releaseRun?.();
        if (activeAllowanceId)
          await chatUsageService.finishRun(
            { id: activeAllowanceId },
            { organizationId: context.organizationId },
          );
      }
      recordError(error);
      logger.error("streamChat: failed to start stream", error as Error);
      return new Response("Failed to start chat.", { status: 500 });
    }
  };

export { createStreamChat };
