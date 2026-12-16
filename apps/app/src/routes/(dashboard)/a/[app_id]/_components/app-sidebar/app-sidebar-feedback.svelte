<script lang="ts">
  import { getFeedbackClient } from "$lib/feedback";
  import { Button } from "@repo/components/ui/button";
  import * as Dialog from "@repo/components/ui/dialog";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import { toast } from "@repo/components/ui/sonner";
  import { Textarea } from "@repo/components/ui/textarea";
  import {
    IconCamera,
    IconMessageCircle,
    IconPhoto,
    IconX,
  } from "@tabler/icons-svelte";
  import { onDestroy } from "svelte";

  let {
    user,
  }: {
    user: { id: string; name: string; email: string; image?: string | null };
  } = $props();

  const id = $props.id();
  let open = $state(false);
  let description = $state("");
  let attachments = $state<{ file: File; url: string }[]>([]);
  let sending = $state(false);
  let capturing = $state(false);
  let input = $state<HTMLInputElement>();
  let textarea = $state<HTMLTextAreaElement | null>(null);

  const addImages = (files: File[]) => {
    if (files.some((file) => !file.type.startsWith("image/"))) {
      toast.error("Choose image files to attach.");
    }
    attachments = [
      ...attachments,
      ...files
        .filter((file) => file.type.startsWith("image/"))
        .map((file) => ({ file, url: URL.createObjectURL(file) })),
    ];
  };

  const removeImage = (url: string) => {
    URL.revokeObjectURL(url);
    attachments = attachments.filter((attachment) => attachment.url !== url);
  };

  const clearDraft = () => {
    for (const attachment of attachments) URL.revokeObjectURL(attachment.url);
    attachments = [];
    description = "";
  };

  onDestroy(() => {
    for (const attachment of attachments) URL.revokeObjectURL(attachment.url);
  });

  const capture = async () => {
    if (capturing || sending) return;
    capturing = true;
    try {
      const { toBlob } = await import("html-to-image");
      const blob = await toBlob(document.body, {
        width: window.innerWidth,
        height: window.innerHeight,
        pixelRatio: 1,
        filter: (node) =>
          !(node instanceof HTMLImageElement && !node.currentSrc) &&
          !(
            node instanceof Element &&
            node.matches(
              '[data-slot="dialog-content"], [data-slot="dialog-overlay"], [data-slot="sheet-content"], [data-slot="sheet-overlay"], [data-sonner-toaster]',
            )
          ),
      });
      if (!blob) throw new Error("Screenshot failed");
      addImages([new File([blob], "screenshot.png", { type: "image/png" })]);
    } catch {
      toast.error(
        "Could not take a screenshot. You can attach an image instead.",
      );
    } finally {
      capturing = false;
    }
  };

  const send = async () => {
    if (
      sending ||
      capturing ||
      !description.trim() ||
      description.length > 4000
    )
      return;
    sending = true;
    try {
      const sey = await getFeedbackClient();
      await sey.identify({
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image ?? undefined,
      });
      await sey.submitFeedback({
        description: description.trim(),
        attachments: attachments.map(({ file }) => file),
      });
      clearDraft();
      open = false;
      toast.success("Feedback sent. Thank you!");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not send feedback. Please try again.",
      );
    } finally {
      sending = false;
    }
  };
</script>

<Sidebar.MenuItem>
  <Dialog.Root bind:open>
    <Dialog.Trigger>
      {#snippet child({ props })}
        <Sidebar.MenuButton
          {...props}
          class="gap-2.5"
          tooltipContent="Feedback"
          isActive={open}
        >
          <IconMessageCircle class="opacity-75" />
          <span>Feedback</span>
        </Sidebar.MenuButton>
      {/snippet}
    </Dialog.Trigger>
    <Dialog.Content
      class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
      showCloseButton={!sending && !capturing}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        textarea?.focus();
      }}
      onInteractOutside={(event) => {
        if (sending || capturing) event.preventDefault();
      }}
      onEscapeKeydown={(event) => {
        if (sending || capturing) event.preventDefault();
      }}
    >
      <Dialog.Header>
        <Dialog.Title>Send feedback</Dialog.Title>
        <Dialog.Description class="sr-only"
          >Share feedback with the Orvo team.</Dialog.Description
        >
      </Dialog.Header>
      <form
        class="grid gap-4"
        onsubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div class="space-y-2">
          <Textarea
            id={`${id}-description`}
            bind:ref={textarea}
            bind:value={description}
            aria-label="Feedback"
            placeholder="e.g. Keep my log filters when I switch between services."
            maxlength={4000}
            required
            disabled={sending}
            class="h-32 min-h-32 resize-y"
            onpaste={(event) => {
              if (sending || capturing) return;
              const files = Array.from(event.clipboardData?.files ?? []);
              if (files.length) {
                event.preventDefault();
                addImages(files);
              }
            }}
          />
          <input
            bind:this={input}
            type="file"
            accept="image/*"
            multiple
            class="hidden"
            aria-label="Attach images"
            onchange={() => {
              addImages(Array.from(input?.files ?? []));
              if (input) input.value = "";
            }}
          />
          {#if description.length >= 3600}
            <p
              class="text-right text-xs text-muted-foreground"
              aria-live="polite"
            >
              {description.length.toLocaleString()} / 4,000
            </p>
          {/if}
        </div>
        {#if attachments.length}
          <ul
            class="max-h-40 space-y-2 overflow-y-auto"
            aria-label="Attachments"
          >
            {#each attachments as attachment (attachment.url)}
              <li class="flex min-w-0 items-center gap-3">
                <!-- Attachment previews are local object URLs, not app routes. -->
                <!-- eslint-disable svelte/no-navigation-without-resolve -->
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noreferrer"
                  class="shrink-0 rounded ring-ring focus-visible:ring-2"
                  aria-label={`Preview ${attachment.file.name}`}
                >
                  <img
                    src={attachment.url}
                    alt={attachment.file.name}
                    class="h-12 w-18 rounded border border-border object-cover"
                  />
                </a>
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
                <span
                  class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
                  >{attachment.file.name}</span
                >
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={sending || capturing}
                  aria-label={`Remove ${attachment.file.name}`}
                  onclick={() => removeImage(attachment.url)}><IconX /></Button
                >
              </li>
            {/each}
          </ul>
        {/if}
        <Dialog.Footer
          class="flex-row items-center justify-between sm:justify-between"
        >
          <div class="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Take screenshot"
              title="Take screenshot"
              loading={capturing}
              disabled={sending}
              onclick={capture}
            >
              <IconCamera data-slot="button-icon" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach images"
              title="Attach images"
              disabled={sending || capturing}
              onclick={() => input?.click()}
            >
              <IconPhoto />
            </Button>
          </div>
          <Button
            type="submit"
            class="w-36"
            loading={sending}
            disabled={capturing ||
              !description.trim() ||
              description.length > 4000}>Send feedback</Button
          >
        </Dialog.Footer>
      </form>
    </Dialog.Content>
  </Dialog.Root>
</Sidebar.MenuItem>
