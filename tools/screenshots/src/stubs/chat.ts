const useChatState = () => ({
  railOpen: new URLSearchParams(window.location.search).get("scene") === "trace",
  context: null as unknown,
  heartbeatPrompts: [] as unknown[],
  closeRail: () => {},
  openContext: async () => {},
});

export { useChatState };
export type ChatContextDescriptor = {
  kind: string;
  resourceId: string;
  label: string;
  metadata?: Record<string, string | number | boolean | null>;
};
