<script lang="ts">
  import { Button } from "@repo/components/ui/button";
  import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
  } from "@repo/components/ui/dialog";
  import {
    IconArrowsMaximize,
    IconCode,
    IconDownload,
    IconFocusCentered,
    IconMinus,
    IconPlus,
  } from "@tabler/icons-svelte";
  import { useStreamdown } from "svelte-streamdown";
  import { renderMermaid } from "./mermaid-renderer";

  let { token }: { token: { text: string } } = $props();
  const streamdown = useStreamdown();
  let svg = $state("");
  let naturalWidth = $state(0);
  let failed = $state(false);
  let showSource = $state(false);
  let expanded = $state(false);
  let zoom = $state(1);

  $effect(() => {
    const code = token.text;
    const config = streamdown.mermaidConfig;
    let cancelled = false;
    // Coalesce streaming chunks without rewriting Mermaid syntax or indentation.
    const timer = setTimeout(async () => {
      try {
        const result = await renderMermaid(code, config ?? {});
        if (!cancelled) {
          svg = result.svg;
          naturalWidth = Number(
            new DOMParser()
              .parseFromString(result.svg, "image/svg+xml")
              .documentElement.getAttribute("viewBox")
              ?.split(/\s+/)[2],
          );
          failed = false;
        }
      } catch {
        if (!cancelled) failed = true;
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  const download = () => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "scout-diagram.svg";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
</script>

{#snippet diagram()}
  <div
    class="flex items-center justify-end gap-0.5 border-b border-border p-1.5"
  >
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Show diagram source"
      title="Show diagram source"
      aria-pressed={showSource}
      onclick={() => (showSource = !showSource)}
      ><IconCode data-slot="button-icon" /></Button
    >
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Zoom out"
      title="Zoom out"
      disabled={!svg || failed || showSource || zoom <= 0.5}
      onclick={() => (zoom = Math.max(0.5, zoom - 0.25))}
      ><IconMinus data-slot="button-icon" /></Button
    >
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Zoom in"
      title="Zoom in"
      disabled={!svg || failed || showSource || zoom >= 3}
      onclick={() => (zoom = Math.min(3, zoom + 0.25))}
      ><IconPlus data-slot="button-icon" /></Button
    >
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Zoom to fit"
      title="Zoom to fit"
      disabled={!svg || failed || showSource}
      onclick={() => (zoom = 1)}
      ><IconFocusCentered data-slot="button-icon" /></Button
    >
    {#if !expanded}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Expand diagram"
        title="Expand diagram"
        onclick={() => (expanded = true)}
        ><IconArrowsMaximize data-slot="button-icon" /></Button
      >
    {/if}
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Download SVG"
      title="Download SVG"
      disabled={!svg || failed}
      onclick={download}><IconDownload data-slot="button-icon" /></Button
    >
  </div>
  {#if showSource || failed}
    {#if failed}
      <p class="px-4 pt-3 text-sm text-muted-foreground" role="status">
        {streamdown.static
          ? "This diagram could not be rendered. You can still read its source."
          : "Waiting for a complete diagram…"}
      </p>
    {/if}
    <pre class="max-h-96 overflow-auto p-4 text-xs"><code>{token.text}</code
      ></pre>
  {:else if svg}
    <div
      class="scout-diagram max-h-[32rem] overflow-auto p-4"
      class:scout-diagram-expanded={expanded}
      data-testid="scout-diagram"
    >
      <div
        class="mx-auto"
        style:width={`${zoom * 100}%`}
        style:max-width={naturalWidth ? `${naturalWidth * zoom}px` : undefined}
      >
        <!-- SVG is sanitized by Mermaid with securityLevel set to strict. -->
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        {@html svg}
      </div>
    </div>
  {:else}
    <p class="p-4 text-sm text-muted-foreground" role="status">
      Rendering diagram…
    </p>
  {/if}
{/snippet}

<div class="my-3 overflow-hidden rounded-lg border border-border bg-card">
  {#if !expanded}
    {@render diagram()}
  {/if}
</div>

<Dialog bind:open={expanded}>
  <DialogContent class="w-[calc(100%-2rem)] max-w-6xl sm:max-w-6xl">
    <DialogHeader><DialogTitle>Diagram</DialogTitle></DialogHeader>
    {#if expanded}
      <div
        class="min-w-0 overflow-hidden rounded-lg border border-border bg-card"
      >
        {@render diagram()}
      </div>
    {/if}
  </DialogContent>
</Dialog>

<style>
  .scout-diagram :global(svg) {
    width: 100%;
    height: auto;
    max-width: none !important;
  }

  .scout-diagram-expanded {
    max-height: 75vh;
  }
</style>
