import { and, desc, eq, type DB } from "@repo/db";
import { chatCompaction } from "@repo/db/schema";
import { genId } from "@repo/utils";
import {
  asSchema,
  convertToModelMessages,
  generateText,
  type LanguageModel,
  type ModelMessage,
  type StepResult,
  type ToolSet,
  type UIMessage,
} from "ai";

import { assertChatRunOwner } from "./run-lease";

// Native OpenAI Responses compaction replayed statelessly (store: false). A checkpoint
// produced under another format, provider, or model is never replayed.
const nativeCompactionFormat = "openai.responses.compaction.store-false.v1";

const scoutProviderOptions = {
  openai: {
    store: false,
    reasoningEffort: "medium",
    reasoningSummary: "auto",
  },
} as const;

const settledToolStates = new Set([
  "output-available",
  "output-error",
  "output-denied",
]);

const asRecord = (value: unknown) =>
  value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;

const nativeCompactionMetadata = (value: unknown) => {
  const openai = asRecord(asRecord(value)?.openai);
  return typeof openai?.itemId === "string" &&
    typeof openai.encryptedContent === "string" &&
    openai.encryptedContent.length > 0
    ? openai
    : undefined;
};

const isNativeCompactionUIPart = (part: UIMessage["parts"][number]) =>
  part.type === "custom" &&
  part.kind === "openai.compaction" &&
  !!nativeCompactionMetadata(part.providerMetadata);

const isNativeCompactionModelPart = (part: unknown) => {
  const record = asRecord(part);
  return (
    record?.type === "custom" &&
    record.kind === "openai.compaction" &&
    !!nativeCompactionMetadata(record.providerOptions)
  );
};

const nativeCompactionModel = (model: LanguageModel | null) =>
  model && typeof model !== "string" && model.provider.startsWith("openai.")
    ? { provider: model.provider, modelId: model.modelId }
    : null;

const modelKey = (model: LanguageModel) =>
  typeof model === "string" ? model : `${model.provider}:${model.modelId}`;

// A message is settled when every tool call in it has a final result. Pending approvals and
// live-editor calls are never settled, so they always stay outside a covered prefix.
const isSettledMessage = (message: UIMessage) =>
  message.parts.every(
    (part) =>
      !(part.type.startsWith("tool-") || part.type === "dynamic-tool") ||
      ("state" in part && settledToolStates.has(part.state as string)),
  );

// Replays stored UI messages exactly, except provider state that cannot be replayed with
// store: false. When a run was compacted natively mid-stream (context management), the
// latest compatible compaction item already represents everything before it.
// Only a run that finished without abort or error records `nativeReplay`; a compaction item
// from any other run stays stored but is never activated.
const prepareMessagesForModel = (messages: UIMessage[], key: string) => {
  const conversation = messages.filter((message) => message.role !== "system");
  let anchor: { message: number; part: number } | undefined;
  conversation.forEach((message, messageIndex) => {
    if (asRecord(message.metadata)?.nativeReplay !== key) return;
    message.parts.forEach((part, partIndex) => {
      if (isNativeCompactionUIPart(part))
        anchor = { message: messageIndex, part: partIndex };
    });
  });
  const prepared = conversation
    .slice(anchor?.message ?? 0)
    .map((message, index) => ({
      ...message,
      metadata: undefined,
      parts: (index === 0 && anchor
        ? message.parts.slice(anchor.part)
        : message.parts
      ).filter((part, partIndex) => {
        if (part.type === "custom")
          return !!anchor && index === 0 && partIndex === 0;
        if (part.type === "reasoning")
          return (
            typeof asRecord(asRecord(part.providerMetadata)?.openai)
              ?.reasoningEncryptedContent === "string"
          );
        return true;
      }),
    }))
    .filter((message) => message.parts.length) as UIMessage[];
  return { messages: prepared, anchored: !!anchor };
};

const buildModelWindow = async ({
  checkpoint,
  messages,
  model,
  tools,
}: {
  checkpoint: ModelMessage[] | undefined;
  messages: UIMessage[];
  model: LanguageModel;
  tools: ToolSet;
}) => {
  const prepared = prepareMessagesForModel(messages, modelKey(model));
  const converted = await convertToModelMessages(prepared.messages, { tools });
  return prepared.anchored ? converted : [...(checkpoint ?? []), ...converted];
};

// In a long tool run the provider may emit a compaction item mid-stream. Later steps only
// need that item and what follows it; earlier input is already represented by it.
const trimToLatestNativeCompaction = (messages: ModelMessage[]) => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== "assistant" || typeof message.content === "string")
      continue;
    const partIndex = message.content.findLastIndex(
      isNativeCompactionModelPart,
    );
    if (partIndex === -1) continue;
    if (index === 0 && partIndex === 0) return undefined;
    return [
      { ...message, content: message.content.slice(partIndex) },
      ...messages.slice(index + 1),
    ] as ModelMessage[];
  }
  return undefined;
};

// Deliberately conservative: roughly three characters per token over the serialized
// request, including instructions and tool schemas.
const estimateTokens = (value: unknown) =>
  Math.ceil((JSON.stringify(value)?.length ?? 0) / 3);

const estimateRequestOverhead = async (system: string, tools: ToolSet) =>
  estimateTokens(system) +
  estimateTokens(
    await Promise.all(
      Object.entries(tools).map(async ([name, tool]) => ({
        name,
        description: tool.description,
        schema: await asSchema(tool.inputSchema).jsonSchema,
      })),
    ),
  );

// Generates a native checkpoint with the same instructions and tool definitions as the
// conversation. Tools are declared without executors so nothing can run here.
const generateNativeCompaction = async ({
  model,
  system,
  tools,
  messages,
  abortSignal,
  onStepEnd,
  maxOutputTokens,
}: {
  model: LanguageModel;
  system: string;
  tools: ToolSet;
  messages: ModelMessage[];
  abortSignal?: AbortSignal;
  onStepEnd?: (step: StepResult<ToolSet>) => void;
  maxOutputTokens?: number;
}) => {
  const result = await generateText({
    model,
    system,
    messages,
    maxOutputTokens,
    tools: Object.fromEntries(
      Object.entries(tools).map(([name, tool]) => [
        name,
        { description: tool.description, inputSchema: tool.inputSchema },
      ]),
    ) as ToolSet,
    providerOptions: {
      openai: { ...scoutProviderOptions.openai, compactionTrigger: true },
    },
    maxRetries: 2,
    abortSignal,
    onStepEnd,
  });
  const content = result.response.messages.flatMap((message) =>
    message.role === "assistant" && Array.isArray(message.content)
      ? message.content
      : [],
  );
  if (
    !content.some(isNativeCompactionModelPart) ||
    result.response.messages.some((message) => message.role !== "assistant") ||
    content.some((part) => !["custom", "reasoning", "text"].includes(part.type))
  ) {
    throw new Error(
      "Native compaction did not return a replayable checkpoint.",
    );
  }
  return {
    messages: result.response.messages as ModelMessage[],
    usage: result.usage,
  };
};

type ScoutContextPolicy = {
  // Configured total token budget per request (instructions, tools, history, and output).
  // A deployment setting for the chosen model, not a verified provider limit.
  contextTokens: number;
  // Reserved for, and enforced as the cap on, each request's reasoning and answer.
  outputReserveTokens: number;
  // Compact once the estimated request reaches this share of contextTokens.
  compactAtRatio: number;
  // Run lease length; the owner renews it at a third of this interval.
  leaseMs: number;
  // Hard bound on one run, after which it is aborted and stops renewing its lease.
  maxRunMs: number;
};

const createScoutContextPolicy = (
  policy: Pick<ScoutContextPolicy, "contextTokens" | "outputReserveTokens"> &
    Partial<ScoutContextPolicy>,
): ScoutContextPolicy => {
  const resolved = {
    compactAtRatio: 0.75,
    leaseMs: 60_000,
    maxRunMs: 15 * 60_000,
    ...policy,
  };
  const { contextTokens, outputReserveTokens, compactAtRatio } = resolved;
  if (
    !Number.isSafeInteger(contextTokens) ||
    !Number.isSafeInteger(outputReserveTokens) ||
    outputReserveTokens <= 0 ||
    outputReserveTokens >= contextTokens ||
    !(compactAtRatio > 0 && compactAtRatio <= 1) ||
    outputReserveTokens >= Math.floor(contextTokens * compactAtRatio)
  ) {
    throw new Error(
      "Invalid Scout context budget: require integers with 0 < output reserve < context tokens × compaction ratio.",
    );
  }
  return resolved;
};

// Provider-side compaction threshold for a run. Its input count includes instructions and
// tool schemas, so it stays at or below the budget left after the output reserve.
const nativeCompactThreshold = (policy: ScoutContextPolicy) =>
  Math.min(
    Math.floor(policy.contextTokens * policy.compactAtRatio),
    policy.contextTokens - policy.outputReserveTokens,
  );

// Builds the model input for one run: the latest compatible checkpoint plus every message
// after its boundary, compacting natively (repeatedly, for large older chats) when the
// conservative estimate crosses the policy. History is never cut by count or characters.
const prepareModelContext = async ({
  db,
  chatId,
  runId,
  userId,
  model,
  system,
  tools,
  rows,
  policy,
  abortSignal,
  onStepEnd,
}: {
  db: DB;
  chatId: string;
  runId: string;
  userId: string;
  model: LanguageModel;
  system: string;
  tools: ToolSet;
  rows: Array<{ position: number; message: UIMessage }>;
  policy: ScoutContextPolicy;
  abortSignal?: AbortSignal;
  onStepEnd?: (step: StepResult<ToolSet>) => void;
}) => {
  const identity = nativeCompactionModel(model);
  const triggerTokens = Math.floor(
    policy.contextTokens * policy.compactAtRatio,
  );
  const overhead = await estimateRequestOverhead(system, tools);
  const active = rows.at(-1);
  const checkpoints =
    identity && active
      ? await db
          .select({
            id: chatCompaction.id,
            coveredMessageId: chatCompaction.coveredMessageId,
            coveredPosition: chatCompaction.coveredPosition,
            messages: chatCompaction.messages,
          })
          .from(chatCompaction)
          .where(
            and(
              eq(chatCompaction.chatId, chatId),
              eq(chatCompaction.status, "completed"),
              eq(chatCompaction.format, nativeCompactionFormat),
              eq(chatCompaction.provider, identity.provider),
              eq(chatCompaction.modelId, identity.modelId),
            ),
          )
          .orderBy(
            desc(chatCompaction.coveredPosition),
            desc(chatCompaction.createdAt),
          )
      : [];
  const valid = checkpoints.find(
    (item) =>
      item.messages &&
      item.coveredPosition < active!.position &&
      rows.find((row) => row.position === item.coveredPosition)?.message.id ===
        item.coveredMessageId,
  );
  let checkpoint = valid
    ? {
        coveredPosition: valid.coveredPosition,
        messages: valid.messages as unknown as ModelMessage[],
      }
    : undefined;
  let after = rows.filter(
    (row) => row.position > (checkpoint?.coveredPosition ?? -1),
  );
  let compactions = 0;

  for (;;) {
    const window = await buildModelWindow({
      checkpoint: checkpoint?.messages,
      messages: after.map((row) => row.message),
      model,
      tools,
    });
    const estimate =
      overhead + estimateTokens(window) + policy.outputReserveTokens;
    if (estimate <= triggerTokens)
      return { ok: true as const, messages: window, compactions };

    // Only a settled prefix may be covered; the active message and anything from the first
    // pending approval or live-editor call onward are replayed exactly.
    let settled = 0;
    while (
      settled < after.length - 1 &&
      isSettledMessage(after[settled]!.message)
    )
      settled += 1;
    if (!identity || settled === 0) {
      return estimate <= policy.contextTokens
        ? { ok: true as const, messages: window, compactions }
        : {
            ok: false as const,
            status: 413,
            message:
              "This conversation is too large for Scout to continue. Start a new chat.",
            compactions,
          };
    }

    // Recovery for chats larger than one context: cover the largest settled prefix that
    // fits in a single compaction request, then repeat from the new checkpoint.
    let size =
      overhead +
      estimateTokens(checkpoint?.messages ?? []) +
      policy.outputReserveTokens;
    let count = 0;
    while (count < settled) {
      const next = estimateTokens(after[count]!.message.parts);
      if (size + next > policy.contextTokens) break;
      size += next;
      count += 1;
    }
    if (count === 0) {
      return {
        ok: false as const,
        status: 413,
        message:
          "A message in this conversation is too large for Scout to continue. Start a new chat.",
        compactions,
      };
    }

    const covered = after[count - 1]!;
    const id = genId("chatcmp");
    await db.insert(chatCompaction).values({
      id,
      chatId,
      status: "pending",
      coveredMessageId: covered.message.id,
      coveredPosition: covered.position,
      format: nativeCompactionFormat,
      provider: identity.provider,
      modelId: identity.modelId,
      createdBy: userId,
    });
    try {
      const result = await generateNativeCompaction({
        model,
        system,
        tools,
        messages: await buildModelWindow({
          checkpoint: checkpoint?.messages,
          messages: after.slice(0, count).map((row) => row.message),
          model,
          tools,
        }),
        abortSignal,
        onStepEnd,
        maxOutputTokens: policy.outputReserveTokens,
      });
      await db.transaction(async (tx) => {
        await assertChatRunOwner(tx, chatId, runId, policy.leaseMs);
        abortSignal?.throwIfAborted();
        await tx
          .update(chatCompaction)
          .set({
            status: "completed",
            messages: result.messages as unknown as Array<
              Record<string, unknown>
            >,
            usage: result.usage as unknown as Record<string, unknown>,
            completedAt: new Date(),
          })
          .where(eq(chatCompaction.id, id));
      });
      checkpoint = {
        coveredPosition: covered.position,
        messages: result.messages,
      };
      after = after.slice(count);
      compactions += 1;
    } catch (error) {
      const cancelled = abortSignal?.aborted === true;
      await db
        .update(chatCompaction)
        .set({
          status: "failed",
          error: cancelled ? "cancelled" : "provider_or_persistence_failure",
          completedAt: new Date(),
        })
        .where(
          and(eq(chatCompaction.id, id), eq(chatCompaction.status, "pending")),
        );
      return {
        ok: false as const,
        status: cancelled ? 499 : 502,
        message: cancelled
          ? "Chat request cancelled."
          : "Scout couldn't compact this conversation safely. Please try again.",
        error,
        compactions,
      };
    }
  }
};

export {
  buildModelWindow,
  createScoutContextPolicy,
  nativeCompactThreshold,
  estimateRequestOverhead,
  estimateTokens,
  generateNativeCompaction,
  isNativeCompactionUIPart,
  isSettledMessage,
  modelKey,
  nativeCompactionFormat,
  nativeCompactionModel,
  prepareMessagesForModel,
  prepareModelContext,
  scoutProviderOptions,
  type ScoutContextPolicy,
  trimToLatestNativeCompaction,
};
