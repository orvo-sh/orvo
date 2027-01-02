<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { createStatusPageCommand } from "$lib/api/status-pages.remote";
  import { Button } from "@repo/components/ui/button";
  import * as Dialog from "@repo/components/ui/dialog";
  import { Input } from "@repo/components/ui/input";
  import { toast } from "@repo/components/ui/sonner";
  import type { Snippet } from "svelte";

  let {
    domain,
    children,
    class: className,
  }: { domain: string | null; children?: Snippet; class?: string } = $props();

  let open = $state(false);
  let title = $state("");
  let slug = $state("");
  let slugEdited = $state(false);
  let submitting = $state(false);

  const toSlug = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 40);

  $effect(() => {
    if (!open) return;
    title = "";
    slug = "";
    slugEdited = false;
  });

  const submit = async () => {
    submitting = true;
    const result = await settleCommand(
      createStatusPageCommand({ title, slug }),
    );
    submitting = false;
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    open = false;
    await goto(
      resolve("/(dashboard)/a/[app_id]/status-pages/[status_page_id]", {
        app_id: page.params.app_id!,
        status_page_id: result.data.id,
      }),
      { invalidateAll: true },
    );
    toast.success("Status page created. Add components, then publish it.");
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Trigger class={className}>{@render children?.()}</Dialog.Trigger>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Create status page</Dialog.Title>
      <Dialog.Description
        >It stays a draft until you publish it.</Dialog.Description
      >
    </Dialog.Header>
    <div class="grid gap-4 py-2">
      <label class="grid gap-2">
        <span class="text-sm font-medium">Title</span>
        <Input
          bind:value={title}
          placeholder="Acme status"
          oninput={() => {
            if (!slugEdited) slug = toSlug(title.replace(/\bstatus\b/giu, ""));
          }}
        />
      </label>
      <label class="grid gap-2">
        <span class="text-sm font-medium">Address</span>
        <div class="flex items-center gap-2">
          <Input
            bind:value={slug}
            placeholder="acme"
            class="font-mono"
            oninput={() => (slugEdited = true)}
          />
          {#if domain}
            <span class="shrink-0 font-mono text-sm text-muted-foreground"
              >.{domain}</span
            >
          {/if}
        </div>
      </label>
    </div>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>Cancel</Button>
      <Button loading={submitting} onclick={submit}>Create</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
