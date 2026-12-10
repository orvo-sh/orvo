<script lang="ts">
  import { page } from "$app/state";
  import * as Chat from "$lib/chat";
  import { Button } from "@repo/components/ui/button";
  import { IconHistory } from "@tabler/icons-svelte";
  import PageContainer from "../../_components/page-container/page-container.svelte";

  const chat = Chat.useChatState();
</script>

<PageContainer
  title={chat.activeSession?.thread.title ?? "Conversation"}
  back={{ href: `/a/${page.params.app_id}/chat`, title: "Scout" }}
  contentClass="p-0!"
  asideTitle="Conversations"
  asideHeader="mobile"
  bind:asideOpen={chat.conversationsOpen}
>
  {#snippet actions()}
    <Button
      variant="ghost"
      size="icon-sm"
      class={chat.conversationsOpen
        ? "border-muted bg-muted text-foreground dark:bg-muted/50"
        : ""}
      aria-label="Conversations"
      aria-pressed={chat.conversationsOpen}
      onclick={() => (chat.conversationsOpen = !chat.conversationsOpen)}
    >
      <IconHistory data-slot="button-icon" />
    </Button>
  {/snippet}
  {#snippet aside()}
    <Chat.History mode="page" />
  {/snippet}
  <Chat.Shell mode="page" chatId={page.params.chat_id} />
</PageContainer>
