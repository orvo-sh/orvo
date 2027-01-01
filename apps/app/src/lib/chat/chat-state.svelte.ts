import { track } from "@repo/analytics";
import { isDashboardEditorTool } from "$lib/dashboards/editor-schema";
import type { createDashboardEditorController } from "$lib/dashboards/editor-controller";
import { isRuleEditorTool } from "$lib/alerts/editor-schema";
import type { createRuleEditorController } from "$lib/alerts/rule-editor-controller";
import { browser } from "$app/environment";
import { goto, invalidateAll } from "$app/navigation";
import { resolve } from "$app/paths";
import { page } from "$app/state";
import {
  createChatCommand,
  createChatAttachmentUploadUrlCommand,
  deleteChatCommand,
  getChatQuery,
  listChatsQuery,
} from "$lib/api/chat.remote";
import { Chat } from "@ai-sdk/svelte";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
  type FileUIPart,
  type UIMessage,
} from "ai";
import { getContext, setContext } from "svelte";
import { SvelteDate, SvelteMap } from "svelte/reactivity";

import type { ChatContextDescriptor, ChatSession, ChatThread } from "./types";
import { prepareChatRequestMessage } from "./request-message";

const contextKey = (context: ChatContextDescriptor) =>
  `${context.kind}:${context.resourceId}`;

class ChatState {
  appId: string;
  activeChatId = $state<string | null>(null);
  // Context descriptors are replaced as a whole. Keep their identity for comparisons.
  context = $state.raw<ChatContextDescriptor | null>(null);
  railOpen = $state(false);
  conversationsOpen = $state(false);
  composerPrompt = $state<string | null>(null);
  composerDraft = $state("");
  composerAttachmentCount = $state(0);
  composerPrefill = $state<{ text: string } | null>(null);
  dashboardEditorPrompts = $state<Array<{ label: string; prompt: string }>>([]);
  dashboardEditor: ReturnType<typeof createDashboardEditorController> | null =
    null;
  heartbeatPrompts = $state<Array<{ label: string; prompt: string }>>([]);
  ruleEditorPrompts = $state<Array<{ label: string; prompt: string }>>([]);
  loading = $state(false);
  historyLoading = $state(false);
  historyError = $state<string | null>(null);
  error = $state<string | null>(null);
  target = $state<{ chatId: string; messageId: string; nonce: number } | null>(
    null,
  );
  threads = $state<ChatThread[]>([]);
  sessions = new SvelteMap<string, ChatSession>();
  sessionAccess = new SvelteMap<string, number>();
  sessionSequence = 0;
  // The conversation Home is handing its message to, while navigating there.
  handoffChatId: string | null = null;
  ruleEditor: ReturnType<typeof createRuleEditorController> | null = null;

  constructor(appId: string) {
    this.appId = appId;
  }

  get activeSession() {
    return this.activeChatId
      ? (this.sessions.get(this.activeChatId) ?? null)
      : null;
  }

  loadHistory = async () => {
    this.historyLoading = true;
    this.historyError = null;
    try {
      await Promise.resolve();
      const result = await listChatsQuery({ limit: 50 }).run();
      if (!result.success) {
        this.historyError = result.error;
        return;
      }
      this.threads = result.data.chats as ChatThread[];
      for (const thread of this.threads) {
        const session = this.sessions.get(thread.id);
        if (session) this.sessions.set(thread.id, { ...session, thread });
      }
    } catch {
      this.historyError = "Failed to load chat history.";
    } finally {
      this.historyLoading = false;
    }
  };

  loadChat = async (id: string) => {
    const existing = this.sessions.get(id);
    if (existing) {
      this.touchSession(id);
      return existing;
    }

    this.loading = true;
    this.error = null;
    try {
      await Promise.resolve();
      const result = await getChatQuery({ id }).run();
      if (!result.success) {
        this.error = result.error;
        return null;
      }

      const session = this.createSession(
        result.data.chat as ChatThread,
        result.data.messages as UIMessage[],
      );
      this.sessions.set(id, session);
      this.touchSession(id);
      this.pruneSessions();
      return session;
    } catch {
      this.error = "Failed to load this chat.";
      return null;
    } finally {
      this.loading = false;
    }
  };

  openChat = async (
    id: string,
    options: { rail?: boolean; messageId?: string } = {},
  ) => {
    this.activeChatId = id;
    if (options.rail) this.railOpen = true;
    const session = await this.loadChat(id);
    if (!session && this.activeChatId === id) this.activeChatId = null;
    if (session) {
      this.touchSession(id);
      this.context = session.thread.contexts[0] ?? null;
      if (options.messageId) {
        this.target = {
          chatId: id,
          messageId: options.messageId,
          nonce: Date.now(),
        };
      }
    }
    return session;
  };

  openContext = async (
    context: ChatContextDescriptor,
    options: { prefill?: string } = {},
  ) => {
    this.context = context;
    this.railOpen = true;
    if (!this.threads.length) await this.loadHistory();
    if (
      !this.railOpen ||
      !this.context ||
      contextKey(this.context) !== contextKey(context)
    )
      return;
    const matching = this.threads.find((thread) =>
      thread.contexts.some((item) => contextKey(item) === contextKey(context)),
    );

    if (matching) {
      await this.openChat(matching.id, { rail: true });
      this.context = context;
    } else {
      this.activeChatId = null;
    }
    if (
      options.prefill &&
      this.railOpen &&
      this.context &&
      contextKey(this.context) === contextKey(context)
    ) {
      this.composerPrefill = { text: options.prefill };
    }
  };

  newChat = (context: ChatContextDescriptor | null = null) => {
    this.activeChatId = null;
    this.context = context;
    this.error = null;
  };

  send = async (text: string, files: File[] = []) => {
    const cleanText = text.trim();
    if (!cleanText && !files.length) return false;

    this.error = null;
    let attachments: FileUIPart[];
    try {
      attachments = await Promise.all(
        files.map(async (file) => {
          const uploadUrl = await createChatAttachmentUploadUrlCommand({
            contentType: file.type,
            fileSizeBytes: file.size,
          });
          if (!uploadUrl.success) throw new Error(uploadUrl.error);

          const upload = await fetch(uploadUrl.data.presignedUrl, {
            method: "PUT",
            body: file,
            headers: { "Content-Type": file.type },
          });
          if (!upload.ok) {
            throw new Error(`Attachment upload failed (${upload.status}).`);
          }

          return {
            type: "file" as const,
            filename: file.name,
            mediaType: file.type,
            url: uploadUrl.data.url,
          };
        }),
      );
    } catch (error) {
      this.error =
        error instanceof Error ? error.message : "Failed to upload attachment.";
      return false;
    }

    let session = this.activeSession;
    const isNew = !session;
    if (!session) {
      const result = await createChatCommand({
        ...(this.context ? { context: this.context } : {}),
      });
      if (!result.success) {
        this.error = result.error;
        return false;
      }

      const now = new SvelteDate().toISOString();
      const thread: ChatThread = {
        id: result.data.id,
        title: "New chat",
        createdAt: now,
        updatedAt: now,
        contexts: this.context
          ? [{ ...this.context, id: "pending", chatId: result.data.id }]
          : [],
      };
      session = this.createSession(thread, []);
      this.sessions.set(thread.id, session);
      this.touchSession(thread.id);
      this.pruneSessions();
      this.threads = [thread, ...this.threads];
      this.activeChatId = thread.id;
    }

    this.touchSession(session.thread.id);
    void session.client
      .sendMessage({ text: cleanText, files: attachments })
      .catch((error) => {
        this.error =
          error instanceof Error ? error.message : "Failed to send message.";
      });

    // Navigate once the message is in the conversation, so the page opens on it
    // rather than on the empty state.
    if (isNew && browser && page.url.pathname.endsWith("/home")) {
      this.handoffChatId = session.thread.id;
      try {
        await goto(
          resolve("/(dashboard)/a/[app_id]/chat/[chat_id]", {
            app_id: this.appId,
            chat_id: session.thread.id,
          }),
        );
      } finally {
        this.handoffChatId = null;
      }
    }
    return true;
  };

  deleteChat = async (id: string) => {
    const session = this.sessions.get(id);
    if (session && ["submitted", "streaming"].includes(session.client.status)) {
      await session.client.stop();
    }
    const result = await deleteChatCommand({ id });
    if (!result.success) {
      this.error = result.error;
      return false;
    }
    this.sessions.delete(id);
    this.sessionAccess.delete(id);
    this.threads = this.threads.filter((thread) => thread.id !== id);
    if (this.activeChatId === id) this.newChat(this.context);
    return true;
  };

  closeRail = () => {
    this.railOpen = false;
  };

  touchSession = (id: string) => {
    this.sessionAccess.set(id, ++this.sessionSequence);
  };

  pruneSessions = (limit = 3) => {
    if (this.sessions.size <= limit) return;
    const removable = [...this.sessions.entries()]
      .filter(
        ([id, session]) =>
          id !== this.activeChatId &&
          session.client.status !== "submitted" &&
          session.client.status !== "streaming",
      )
      .sort(
        ([left], [right]) =>
          (this.sessionAccess.get(left) ?? 0) -
          (this.sessionAccess.get(right) ?? 0),
      );

    for (const [id] of removable) {
      if (this.sessions.size <= limit) break;
      this.sessions.delete(id);
      this.sessionAccess.delete(id);
    }
  };

  createSession = (thread: ChatThread, messages: UIMessage[]) => {
    let requestEditor: typeof this.ruleEditor | typeof this.dashboardEditor =
      null;
    const handledCalls = new SvelteMap<string, Promise<unknown>>();
    let editorQueue = Promise.resolve();
    const client = new Chat<UIMessage>({
      id: thread.id,
      messages,
      transport: new DefaultChatTransport({
        api: "/api/chat",
        body: () => {
          requestEditor = this.dashboardEditor ?? this.ruleEditor;
          return {
            appId: this.appId,
            ...(this.context ? { pageContext: this.context } : {}),
            ...(requestEditor
              ? {
                  ...("dashboardId" in requestEditor
                    ? {
                        dashboardEditor: {
                          editorId: requestEditor.editorId,
                          dashboardId: requestEditor.dashboardId,
                        },
                      }
                    : {
                        ruleEditor: {
                          editorId: requestEditor.editorId,
                          ruleId: requestEditor.ruleId,
                        },
                      }),
                }
              : {}),
          };
        },
        prepareSendMessagesRequest: ({ body, id, messages }) => ({
          body: {
            ...body,
            id,
            message: messages.length
              ? prepareChatRequestMessage(messages[messages.length - 1]!)
              : undefined,
          },
        }),
      }),
      sendAutomaticallyWhen: (state) => {
        if (lastAssistantMessageIsCompleteWithApprovalResponses(state))
          return true;
        const parts = state.messages.at(-1)?.parts ?? [];
        const step = parts.reduce(
          (index, part, current) =>
            part.type === "step-start" ? current : index,
          -1,
        );
        return (
          parts.slice(step + 1).some((part) => {
            const name =
              part.type === "dynamic-tool"
                ? part.toolName
                : part.type.replace(/^tool-/, "");
            return (
              (isRuleEditorTool(name) || isDashboardEditorTool(name)) &&
              "state" in part &&
              part.state === "output-available"
            );
          }) && lastAssistantMessageIsCompleteWithToolCalls(state)
        );
      },
      onToolCall: ({ toolCall }) => {
        if (
          !isRuleEditorTool(toolCall.toolName) &&
          !isDashboardEditorTool(toolCall.toolName)
        )
          return;
        const editor = requestEditor;
        let action = handledCalls.get(toolCall.toolCallId);
        if (!action) {
          action = editorQueue
            .then(async () => {
              if (
                !editor ||
                (isDashboardEditorTool(toolCall.toolName)
                  ? this.dashboardEditor !== editor
                  : this.ruleEditor !== editor) ||
                this.activeChatId !== thread.id
              )
                return {
                  error:
                    "The target editor is no longer active. Stop editing this page.",
                };
              return editor.execute(toolCall.toolName, toolCall.input);
            })
            .catch((error) => ({
              error:
                error instanceof Error
                  ? error.message
                  : "Editor action failed.",
            }));
          handledCalls.set(toolCall.toolCallId, action);
          editorQueue = action.then(() => {});
        }
        void action.then((output) => {
          void client.addToolOutput({
            tool: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
            output,
          });
        });
      },
      onFinish: ({ message, finishReason, isAbort, isDisconnect, isError }) => {
        if (!isAbort && !isDisconnect && !isError && finishReason === "stop") {
          track("scout_completed", { surface: "chat" });
        }
        const changedHeartbeat = message.parts.some((part) => {
          const name =
            part.type === "dynamic-tool"
              ? part.toolName
              : part.type.replace(/^tool-/, "");
          return (
            [
              "create_heartbeat_monitor",
              "update_heartbeat_monitor",
              "toggle_heartbeat_monitor_paused",
              "regenerate_heartbeat_monitor_secret",
            ].includes(name) &&
            "state" in part &&
            part.state === "output-available" &&
            "output" in part &&
            part.output &&
            typeof part.output === "object" &&
            !("error" in part.output)
          );
        });
        if (changedHeartbeat) void invalidateAll().catch(() => {});
        void this.loadHistory();
        this.pruneSessions();
      },
      onError: (error) => {
        this.error = error.message || "The response stopped unexpectedly.";
      },
    });
    return { thread, client };
  };
}

const CHAT_CONTEXT_KEY = Symbol("app-chat");
const setChatState = (appId: string) =>
  setContext(CHAT_CONTEXT_KEY, new ChatState(appId));
const useChatState = () => {
  const state = getContext<ChatState>(CHAT_CONTEXT_KEY);
  if (!state) throw new Error("Chat state is not available.");
  return state;
};

export { ChatState, setChatState, useChatState };
