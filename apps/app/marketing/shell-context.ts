import Host from "../src/lib/left-rail/left-rail-host.svelte";
// Shell contexts without chat/network initialization in the capture entrypoint.
const useLeftRail = () => undefined;
const useChatState = () => ({
  railOpen:
    new URLSearchParams(window.location.search).get("scene") === "trace",
  closeRail: () => {},
  openContext: async () => {},
});
const authClient = {
  signOut: async () => {},
  organization: { setActive: async () => {} },
};
const browser = true;
const env: Record<string, string | undefined> = {};
const goto = async (href: string) => window.location.assign(href);
const invalidate = async () => {};
const resolve = (path: string) => path;
export { goto, invalidate, resolve };
export { Host, useLeftRail, useChatState, authClient, browser, env };
