import Empty from './empty.svelte';

const useChatState = () => ({
  railOpen: new URLSearchParams(window.location.search).get('scene') === 'trace',
  context: null as unknown,
  heartbeatPrompts: [] as unknown[],
  threads: [] as unknown[],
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
