import type { ChatThread } from '@app/lib/chat/types';
import type { UIMessage } from 'ai';
import { DEMO_NOW_MS } from '../stubs/now';
import { getScoutAnswer, type ScoutAnswer } from './answers';

const SIGN_UP_TOOL = 'demo_sign_up';
const storageKey = 'orvo-demo-conversations-v1';

type Conversation = { thread: ChatThread; messages: UIMessage[] };

const answerParts = (answer: ScoutAnswer, id: string): UIMessage['parts'] => [
  ...answer.steps.map(({ tool, intent }, index) => ({
    type: 'dynamic-tool' as const,
    toolName: tool,
    toolCallId: `${id}-${index}`,
    state: 'output-available' as const,
    input: { intent },
    output: {}
  })),
  { type: 'text', text: answer.text }
];

const signUpParts = (id: string): UIMessage['parts'] => [
  {
    type: 'text',
    text: 'This is a demo workspace, so I only have answers to the questions below. In your own workspace you can ask me anything about your logs, traces, metrics and deployments.'
  },
  {
    type: 'dynamic-tool',
    toolName: SIGN_UP_TOOL,
    toolCallId: `${id}-sign-up`,
    state: 'output-available',
    input: {},
    output: {}
  }
];

const replyParts = (answer: ScoutAnswer | null, id: string) =>
  answer ? answerParts(answer, id) : signUpParts(id);

const earlier = (id: string, prompt: string, hoursAgo: number): Conversation => {
  const answer = getScoutAnswer(prompt)!;
  const at = new Date(DEMO_NOW_MS - hoursAgo * 3_600_000).toISOString();
  return {
    thread: {
      id,
      title: answer.title,
      createdAt: at,
      updatedAt: at,
      contexts: []
    },
    messages: [
      { id: `${id}-q`, role: 'user', parts: [{ type: 'text', text: prompt }] },
      { id: `${id}-a`, role: 'assistant', parts: answerParts(answer, id) }
    ]
  };
};

const load = (): Map<string, Conversation> => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    if (Array.isArray(saved)) return new Map(saved);
  } catch {
    // Conversations still work for this page view without storage.
  }
  const seeded = earlier(
    'chat-billing-sync',
    "Review this heartbeat's recent check-in history and incidents.",
    17
  );
  return new Map([[seeded.thread.id, seeded]]);
};

const conversations = load();

const persist = () => {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify([...conversations]));
  } catch {
    // Storage is optional.
  }
};

const createConversation = (contexts: ChatThread['contexts']) => {
  const id = `chat-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  conversations.set(id, {
    thread: { id, title: 'New chat', createdAt: now, updatedAt: now, contexts },
    messages: []
  });
  return id;
};

/** Saved as soon as it is sent, so a reload mid-answer shows the whole reply. */
const saveExchange = (id: string, messages: UIMessage[], reply: UIMessage, title: string) => {
  const conversation = conversations.get(id);
  if (!conversation) return;
  conversations.set(id, {
    thread: {
      ...conversation.thread,
      title: conversation.thread.title === 'New chat' ? title : conversation.thread.title,
      updatedAt: new Date().toISOString()
    },
    messages: [...messages, reply]
  });
  persist();
};

const listConversations = () =>
  [...conversations.values()]
    .filter(({ messages }) => messages.length)
    .map(({ thread }) => thread)
    .toSorted((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

const getConversation = (id: string) => conversations.get(id) ?? null;

const deleteConversation = (id: string) => {
  conversations.delete(id);
  persist();
};

export {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  replyParts,
  saveExchange,
  SIGN_UP_TOOL
};
