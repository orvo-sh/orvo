<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import type { Snippet } from "svelte";
  import { Streamdown } from "svelte-streamdown";
  import Code from "svelte-streamdown/code";
  import { mode } from "mode-watcher";

  import { useChatState } from "./chat-state.svelte";
  import { createMermaidConfig } from "./mermaid-theme";
  import ChatMermaid from "./chat-mermaid.svelte";

  let {
    content,
    streaming = false,
    chatId,
    messageId,
  }: {
    content: string;
    streaming?: boolean;
    chatId: string;
    messageId: string;
  } = $props();

  const chat = useChatState();
  const components = { code: Code, mermaid: ChatMermaid };
  const allowedLinkPrefixes = ["https://", "http://", "orvo://"];
  const controls = {
    code: true,
    table: true,
    mermaid: { enabled: true, mouseWheelZoom: false },
  };
  let mermaidConfig = $state<ReturnType<typeof createMermaidConfig>>();

  $effect(() => {
    const darkMode = mode.current === "dark";
    // ModeWatcher applies the root class in an animation frame. Read the CSS
    // tokens after that update so diagrams use the newly selected palette.
    const frame = requestAnimationFrame(() => {
      mermaidConfig = createMermaidConfig(darkMode);
    });
    return () => cancelAnimationFrame(frame);
  });
  const streamingAnimation = {
    enabled: true,
    animateOnMount: false,
    type: "fade" as const,
    duration: 140,
    timingFunction: "ease-out" as const,
    tokenize: "word" as const,
  };

  const openTrace = async (href: string) => {
    const traceId = href.slice("orvo://trace/".length);
    if (!traceId) return;
    await goto(
      resolve(
        `/(dashboard)/a/[app_id]/traces/[trace_id]?chat=${encodeURIComponent(chatId)}&chat_message=${encodeURIComponent(messageId)}`,
        {
          app_id: chat.appId,
          trace_id: traceId,
        },
      ),
    );
  };

  const openDeployment = async (href: string) => {
    const deploymentId = href.slice("orvo://deployment/".length);
    if (!deploymentId) return;
    await goto(
      resolve(
        `/(dashboard)/a/[app_id]/deployments/[deployment_id]?chat=${encodeURIComponent(chatId)}&chat_message=${encodeURIComponent(messageId)}`,
        {
          app_id: chat.appId,
          deployment_id: deploymentId,
        },
      ),
    );
  };

  const openExternal = (href: string) => {
    window.open(href, "_blank", "noopener,noreferrer");
  };
</script>

{#snippet link({
  children,
  token,
}: {
  children: Snippet;
  token: { href: string };
})}
  {#if token.href.startsWith("orvo://trace/")}
    <button
      type="button"
      class="font-medium text-primary underline decoration-primary/35 underline-offset-3 transition-colors hover:decoration-primary"
      onclick={() => openTrace(token.href)}
    >
      {@render children()}
    </button>
  {:else if token.href.startsWith("orvo://deployment/")}
    <button
      type="button"
      class="font-medium text-primary underline decoration-primary/35 underline-offset-3 transition-colors hover:decoration-primary"
      onclick={() => openDeployment(token.href)}
    >
      {@render children()}
    </button>
  {:else}
    <button
      type="button"
      class="font-medium text-primary underline decoration-primary/35 underline-offset-3 transition-colors hover:decoration-primary"
      onclick={() => openExternal(token.href)}
    >
      {@render children()}
    </button>
  {/if}
{/snippet}

<Streamdown
  {content}
  {link}
  static={!streaming}
  parseIncompleteMarkdown={true}
  baseTheme="shadcn"
  {components}
  {allowedLinkPrefixes}
  {controls}
  {mermaidConfig}
  animation={streaming ? streamingAnimation : undefined}
  class="chat-markdown"
/>
