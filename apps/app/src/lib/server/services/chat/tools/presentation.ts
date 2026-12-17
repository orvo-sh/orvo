import { nextActionsOutputSchema } from "$lib/chat/suggestions";
import type { UIMessage, UIMessageChunk } from "ai";

const clientToolOutput = (output: unknown, isSuggestion = false) => {
  if (isSuggestion) {
    const parsed = nextActionsOutputSchema.safeParse(output);
    if (parsed.success) return parsed.data;
  }
  return output &&
    typeof output === "object" &&
    "error" in output &&
    typeof output.error === "string"
    ? { error: output.error.slice(0, 500) }
    : { success: true };
};

const clientMetadata = (metadata: unknown) =>
  metadata &&
  typeof metadata === "object" &&
  "finishReason" in metadata &&
  typeof metadata.finishReason === "string"
    ? { finishReason: metadata.finishReason }
    : undefined;

// Provider metadata carries replay state such as encrypted reasoning and native compaction
// items. It stays in the database for model replay and never reaches the browser.
const providerMetadataKeys = new Set([
  "providerMetadata",
  "callProviderMetadata",
  "resultProviderMetadata",
]);

const withoutProviderMetadata = <T extends object>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([key]) => !providerMetadataKeys.has(key)),
  ) as T;

const sanitizeChatMessagesForClient = (messages: UIMessage[]) =>
  messages.map((message) => ({
    ...message,
    metadata: clientMetadata(message.metadata),
    parts: message.parts
      .filter((part) => part.type !== "custom")
      .map((part) =>
        withoutProviderMetadata(
          "output" in part &&
            "state" in part &&
            part.state === "output-available"
            ? {
                ...part,
                output: clientToolOutput(
                  part.output,
                  part.type === "tool-suggest_next_actions" ||
                    (part.type === "dynamic-tool" &&
                      part.toolName === "suggest_next_actions"),
                ),
              }
            : part,
        ),
      ),
  }));

const createClientChatStream = (stream: ReadableStream<UIMessageChunk>) => {
  const suggestionCalls = new Set<string>();
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform: (chunk, controller) => {
        if (
          (chunk.type === "tool-input-start" ||
            chunk.type === "tool-input-available") &&
          chunk.toolName === "suggest_next_actions"
        )
          suggestionCalls.add(chunk.toolCallId);
        if (
          chunk.type === "custom" ||
          (chunk.type === "message-metadata" &&
            !clientMetadata(chunk.messageMetadata))
        )
          return;
        const sanitized = withoutProviderMetadata(
          chunk.type === "tool-output-available"
            ? {
                ...chunk,
                output: clientToolOutput(
                  chunk.output,
                  suggestionCalls.has(chunk.toolCallId),
                ),
              }
            : chunk,
        );
        controller.enqueue(
          "messageMetadata" in sanitized
            ? ({
                ...sanitized,
                messageMetadata: clientMetadata(sanitized.messageMetadata),
              } as UIMessageChunk)
            : sanitized,
        );
      },
    }),
  );
};

export { createClientChatStream, sanitizeChatMessagesForClient };
