export type ChatContextDescriptor = {
  kind: string;
  resourceId: string;
  label: string;
  metadata?: Record<string, string | number | boolean | null>;
};

let railOpen = $state(false);
let conversationsOpen = $state(false);
let context = $state<ChatContextDescriptor | null>(null);
let dashboardEditor = $state<unknown>(null);
let dashboardEditorPrompts = $state<Array<{ label: string; prompt: string }>>([]);
let ruleEditor = $state<unknown>(null);
let ruleEditorPrompts = $state<Array<{ label: string; prompt: string }>>([]);
let heartbeatPrompts = $state<Array<{ label: string; prompt: string }>>([]);
let composerPrefill = $state<string | null>(null);
let composerDraft = $state("");

const chatState = {
  get railOpen() {
    return railOpen;
  },
  set railOpen(val: boolean) {
    railOpen = val;
  },
  get conversationsOpen() {
    return conversationsOpen;
  },
  set conversationsOpen(val: boolean) {
    conversationsOpen = val;
  },
  get context() {
    return context;
  },
  set context(val: ChatContextDescriptor | null) {
    context = val;
  },
  get dashboardEditor() {
    return dashboardEditor;
  },
  set dashboardEditor(val: unknown) {
    dashboardEditor = val;
  },
  get dashboardEditorPrompts() {
    return dashboardEditorPrompts;
  },
  set dashboardEditorPrompts(val: Array<{ label: string; prompt: string }>) {
    dashboardEditorPrompts = val;
  },
  get ruleEditor() {
    return ruleEditor;
  },
  set ruleEditor(val: unknown) {
    ruleEditor = val;
  },
  get ruleEditorPrompts() {
    return ruleEditorPrompts;
  },
  set ruleEditorPrompts(val: Array<{ label: string; prompt: string }>) {
    ruleEditorPrompts = val;
  },
  get heartbeatPrompts() {
    return heartbeatPrompts;
  },
  set heartbeatPrompts(val: Array<{ label: string; prompt: string }>) {
    heartbeatPrompts = val;
  },
  get composerPrefill() {
    return composerPrefill;
  },
  set composerPrefill(val: string | null) {
    composerPrefill = val;
  },
  get composerDraft() {
    return composerDraft;
  },
  set composerDraft(val: string) {
    composerDraft = val;
  },
  activeChatId: null as string | null,
  activeSession: null as { thread: { title: string } } | null,
  composerAttachmentCount: 0,
  loading: false,
  error: null as string | null,
  closeRail: () => {
    railOpen = false;
  },
  openContext: async (
    nextContext: ChatContextDescriptor,
    opts?: { prefill?: string },
  ) => {
    context = nextContext;
    if (opts?.prefill) composerDraft = opts.prefill;
    railOpen = true;
  },
  newChat: () => {
    context = null;
  },
};

const useChatState = () => chatState;

export { useChatState };
