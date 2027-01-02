<script lang="ts">
  import * as Sheet from "@repo/components/ui/sheet";
  import { onMount } from "svelte";
  import ChatShell from "./chat-shell.svelte";
  import { useChatState } from "./state.svelte";

  const chat = useChatState();
  let isMobile = $state(false);

  onMount(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const sync = () => (isMobile = query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  });
</script>

<aside
  data-testid="chat-rail"
  class="hidden h-full min-h-0 shrink-0 overflow-hidden bg-background transition-[width,border-color] duration-200 ease-out md:block"
  class:w-[400px]={chat.railOpen}
  class:w-0={!chat.railOpen}
  class:border-l={chat.railOpen}
  aria-hidden={!chat.railOpen}
>
  <div class="h-full w-[400px]">
    {#if !isMobile && chat.railOpen}
      <ChatShell mode="rail" />
    {/if}
  </div>
</aside>

{#if isMobile}
  <Sheet.Root
    bind:open={() => chat.railOpen, (open) => !open && chat.closeRail()}
  >
    <Sheet.Content
      side="right"
      class="w-full gap-0 p-0! sm:max-w-none"
      showCloseButton={false}
    >
      {#if chat.railOpen}
        <ChatShell mode="rail" />
      {/if}
    </Sheet.Content>
  </Sheet.Root>
{/if}
