<script lang="ts">
  import { Button } from "@repo/components/ui/button";
  import { IconX } from "@tabler/icons-svelte";
  import { useChatState } from "./state.svelte";

  let { mode = "page" }: { mode?: "page" | "rail"; chatId?: string } = $props();

  const chat = useChatState();
</script>

<div
  data-testid={`chat-shell-${mode}`}
  class="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background"
>
  {#if mode === "rail"}
    <div class="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-3">
      <span class="truncate text-sm font-medium text-foreground">Scout</span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Close Scout"
        onclick={chat.closeRail}
      >
        <IconX data-slot="button-icon" />
      </Button>
    </div>
  {/if}

  <div class="flex flex-1 items-center justify-center p-6 text-center">
    <p class="text-sm text-muted-foreground">Not available in this demo</p>
  </div>
</div>
