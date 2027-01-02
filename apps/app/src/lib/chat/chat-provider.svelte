<script lang="ts">
  import { onNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import type { Snippet } from "svelte";
  import { onMount } from "svelte";

  import { setChatState } from "./chat-state.svelte";

  let { appId, children }: { appId: string; children: Snippet } = $props();

  const chat = setChatState(appId);
  let handledLink = "";

  onMount(() => {
    void chat.loadHistory();
  });

  const homeRoute = "/(dashboard)/a/[app_id]/home";
  const chatRoute = "/(dashboard)/a/[app_id]/chat/[chat_id]";

  // Move the composer between Home and a conversation as one element. The
  // matching styles are `scout-composer` in app.css.
  onNavigate(({ from, to, complete }) => {
    const chatId = to?.params?.chat_id;
    const opening =
      from?.route.id === homeRoute &&
      to?.route.id === chatRoute &&
      // An unloaded conversation shows a loading state with no composer.
      !!chatId &&
      chat.sessions.has(chatId);
    const returning =
      from?.route.id === chatRoute && to?.route.id === homeRoute;
    const handingOff = opening && chat.handoffChatId === chatId;

    if (
      (!opening && !returning) ||
      !document.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      if (handingOff) chat.composerDraft = "";
      return;
    }

    return new Promise((ready) => {
      const transition = document.startViewTransition(async () => {
        // The sent text is captured leaving Home and must not arrive as a draft.
        if (handingOff) chat.composerDraft = "";
        ready();
        await complete;
      });
      // A skipped animation still navigates, so it isn't an error.
      transition.ready.catch(() => {});
    });
  });

  $effect(() => {
    if (
      chat.railOpen &&
      (page.url.pathname === `/a/${appId}/home` ||
        page.url.pathname.startsWith(`/a/${appId}/chat/`))
    ) {
      chat.closeRail();
    }

    const chatId = page.url.searchParams.get("chat");
    const messageId = page.url.searchParams.get("chat_message");
    const linkKey = `${chatId ?? ""}:${messageId ?? ""}`;
    if (chatId && linkKey !== handledLink) {
      handledLink = linkKey;
      void chat.openChat(chatId, {
        rail: true,
        ...(messageId ? { messageId } : {}),
      });
    }
  });
</script>

{@render children()}
