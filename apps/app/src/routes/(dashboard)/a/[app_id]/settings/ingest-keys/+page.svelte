<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { invalidateAll, replaceState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { createNowStore } from "$lib/stores/now";
  import { page } from "$app/state";
  import {
    createIngestionKeyCommand,
    getIngestionKeyQuery,
    revokeIngestionKeyCommand,
  } from "$lib/api/ingestion-key.remote";
  import { Button } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as Dialog from "@repo/components/ui/dialog";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import { Input } from "@repo/components/ui/input";
  import { Label } from "@repo/components/ui/label";
  import { Spinner } from "@repo/components/ui/spinner";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconCopy as CopyIcon,
    IconDotsVertical,
    IconPlus,
    IconTrash,
  } from "@tabler/icons-svelte";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();
  let creating = $state(false);
  let copyingId = $state("");
  let revokingId = $state("");
  let dialogOpen = $state(false);
  let createQueryHandled = $state(false);
  let error = $state("");
  let name = $state("");
  const nowStore = createNowStore(1000);
  const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "always" });
  const timeAgo = (date: Date, now: number) => {
    const seconds = Math.max(0, (now - new Date(date).getTime()) / 1000);
    if (seconds < 60) return "just now";
    if (seconds < 3600)
      return relativeTime.format(-Math.floor(seconds / 60), "minute");
    if (seconds < 86400)
      return relativeTime.format(-Math.floor(seconds / 3600), "hour");
    if (seconds < 604800)
      return relativeTime.format(-Math.floor(seconds / 86400), "day");
    return relativeTime.format(-Math.floor(seconds / 604800), "week");
  };

  const keys = $derived(data.keys);

  const copyKey = async (id: string) => {
    if (copyingId) return;
    copyingId = id;

    try {
      const fetchKey = async () => {
        const result = await getIngestionKeyQuery({ id }).run();
        if (!result.success || !result.data.key) {
          throw new Error("Ingestion key unavailable.");
        }
        return result.data.key.key;
      };

      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        // Start the clipboard write during the click, including in Safari.
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": fetchKey().then(
              (value) => new Blob([value], { type: "text/plain" }),
            ),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(await fetchKey());
      }
      toast.success("Ingestion key copied.");
    } catch {
      toast.error("Could not copy the ingestion key.");
    } finally {
      copyingId = "";
    }
  };

  const openCreate = () => {
    name = "";
    error = "";
    dialogOpen = true;
  };

  const clearCreateQuery = () => {
    if (page.url.searchParams.get("create") === "1") {
      replaceState(
        resolve("/(dashboard)/a/[app_id]/settings/ingest-keys", {
          app_id: page.params.app_id!,
        }),
        page.state,
      );
    }
  };

  const handleDialogOpenChange = (open: boolean) => {
    if (!open && !dialogOpen) return;

    dialogOpen = open;
    if (!open) clearCreateQuery();
  };

  const createKey = async () => {
    error = "";

    if (name.trim().length === 0) {
      error = "Name is required.";
      return;
    }

    creating = true;

    const result = await settleCommand(
      createIngestionKeyCommand({
        name: name.trim(),
      }),
    );

    if (!result.success) {
      error = result.error;
      creating = false;
      return;
    }

    handleDialogOpenChange(false);
    name = "";
    creating = false;
    await invalidateAll();
    toast.success("Ingestion key created.");
  };

  const revokeKey = async (id: string) => {
    revokingId = id;

    const result = await settleCommand(revokeIngestionKeyCommand({ id }));

    if (!result.success) {
      revokingId = "";
      toast.error(result.error);
      return;
    }

    await invalidateAll();
    revokingId = "";
    toast.success("Ingestion key revoked.");
  };

  $effect(() => {
    const shouldCreate = page.url.searchParams.get("create") === "1";

    if (shouldCreate && !createQueryHandled) {
      createQueryHandled = true;
      openCreate();
    } else if (!shouldCreate) {
      createQueryHandled = false;
    }
  });
</script>

<div class="flex w-full max-w-4xl flex-col gap-8">
  {#if keys.length === 0}
    <div
      class="flex flex-col items-center pt-[5%] text-sm text-muted-foreground"
    >
      No ingestion keys yet.
    </div>
  {:else}
    <Card.Root class="gap-0 divide-y rounded-xl p-0 shadow-xs">
      {#each keys as key (key.id)}
        <div class="flex items-center gap-2 px-2 py-2">
          <div
            class="flex min-w-0 flex-1 flex-col gap-1 rounded-lg px-2 py-0.5 pt-0.75"
          >
            <div class="flex flex-wrap items-center gap-2 text-sm font-medium">
              {key.name}
            </div>
            <div
              class="flex flex-wrap gap-0.75 gap-y-1 text-[0.8rem] text-muted-foreground"
            >
              Created
              <time
                class="font-medium text-secondary-foreground"
                title={new Date(key.createdAt).toLocaleString()}
              >
                {timeAgo(key.createdAt, $nowStore)}.
              </time>
              {#if key.lastUsedAt}
                Last used
                <time
                  class="font-medium text-secondary-foreground"
                  title={new Date(key.lastUsedAt).toLocaleString()}
                >
                  {timeAgo(key.lastUsedAt, $nowStore)}.
                </time>
              {:else}
                Never used.
              {/if}
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Copy key for ${key.name}`}
            title="Copy key"
            loading={copyingId === key.id}
            disabled={Boolean(copyingId) || revokingId === key.id}
            onclick={() => copyKey(key.id)}
          >
            <CopyIcon data-slot="button-icon" />
          </Button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              {#snippet child({ props })}
                <Button
                  {...props}
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Open actions for ${key.name}`}
                >
                  {#if revokingId === key.id}
                    <Spinner class="size-3.5" />
                  {:else}
                    <IconDotsVertical />
                  {/if}
                </Button>
              {/snippet}
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="w-40">
              <DropdownMenu.Item
                variant="destructive"
                disabled={revokingId.length > 0}
                onSelect={() => void revokeKey(key.id)}
              >
                <IconTrash />
                Revoke key
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
      {/each}
    </Card.Root>
  {/if}
</div>

<Dialog.Root open={dialogOpen} onOpenChange={handleDialogOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>New ingestion key</Dialog.Title>
    </Dialog.Header>

    <div class="space-y-4">
      <div class="space-y-2">
        <Label for="ingestion-key-name">Name</Label>
        <Input
          id="ingestion-key-name"
          bind:value={name}
          maxlength={64}
          placeholder="Production API"
        />
      </div>

      {#if error}
        <p class="text-sm text-destructive">{error}</p>
      {/if}
    </div>

    <Dialog.Footer>
      <Button
        type="button"
        variant="outline"
        onclick={() => handleDialogOpenChange(false)}
      >
        Cancel
      </Button>
      <Button type="button" loading={creating} onclick={createKey}>
        <IconPlus data-slot="button-icon" />
        Create key
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
