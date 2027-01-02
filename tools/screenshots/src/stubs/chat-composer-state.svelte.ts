/** What the chat composer reads from a live session, with the draft taken from `?draft=`. */
const state = $state({
  composerDraft: new URLSearchParams(window.location.search).get('draft') ?? '',
  composerPrompt: null as string | null,
  composerPrefill: null as { text: string } | null,
  composerAttachmentCount: 0,
  railOpen: false
});

const useChatState = () => state;

export { useChatState };
