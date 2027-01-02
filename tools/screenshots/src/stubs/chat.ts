import Empty from './empty.svelte';

const scene = new URLSearchParams(window.location.search).get('scene');

const useChatState = () => ({
  railOpen: scene === 'trace',
  context: null as unknown,
  heartbeatPrompts: [] as unknown[],
  threads:
    scene === 'home'
      ? [
          {
            id: 'chat_1',
            title: 'Slow cart page after v1.8.4',
            contexts: [],
            updatedAt: '2026-11-25'
          },
          { id: 'chat_2', title: 'Missed billing sync', contexts: [], updatedAt: '2026-11-24' }
        ]
      : ([] as unknown[]),
  conversationsOpen: false,
  historyLoading: false,
  historyError: null as string | null,
  error: null as string | null,
  newChat: () => {},
  loadHistory: async () => {},
  send: async () => false,
  closeRail: () => {},
  openContext: async () => {}
});

export { Empty as History, useChatState };
export type ChatContextDescriptor = {
  kind: string;
  resourceId: string;
  label: string;
  metadata?: Record<string, string | number | boolean | null>;
};
