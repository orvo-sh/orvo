<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { goto, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page as appPage } from "$app/state";
  import {
    deleteStatusPageCommand,
    updateStatusPageCommand,
  } from "$lib/api/status-pages.remote";
  import * as AlertDialog from "@repo/components/ui/alert-dialog";
  import { Button } from "@repo/components/ui/button";
  import { Input } from "@repo/components/ui/input";
  import * as Select from "@repo/components/ui/select";
  import { toast } from "@repo/components/ui/sonner";
  import { Textarea } from "@repo/components/ui/textarea";

  type Theme = "auto" | "light" | "dark";

  let {
    statusPage,
    domain,
  }: {
    statusPage: {
      id: string;
      title: string;
      slug: string;
      description: string | null;
      logoUrl: string | null;
      websiteUrl: string | null;
      theme: Theme;
      accentColor: string | null;
      historyDays: number;
    };
    domain: string | null;
  } = $props();

  const themes: { value: Theme; label: string }[] = [
    { value: "auto", label: "Match the visitor's system" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];

  let title = $state("");
  let slug = $state("");
  let description = $state("");
  let logoUrl = $state("");
  let websiteUrl = $state("");
  let theme = $state<Theme>("auto");
  let accentColor = $state("");
  let historyDays = $state("90");
  let saving = $state(false);
  let deleteOpen = $state(false);

  $effect(() => {
    title = statusPage.title;
    slug = statusPage.slug;
    description = statusPage.description ?? "";
    logoUrl = statusPage.logoUrl ?? "";
    websiteUrl = statusPage.websiteUrl ?? "";
    theme = statusPage.theme;
    accentColor = statusPage.accentColor ?? "";
    historyDays = String(statusPage.historyDays);
  });

  const save = async () => {
    saving = true;
    const result = await settleCommand(
      updateStatusPageCommand({
        id: statusPage.id,
        title,
        slug,
        description,
        logoUrl,
        websiteUrl,
        theme,
        accentColor,
        historyDays: Number(historyDays) as 30 | 60 | 90,
      }),
    );
    saving = false;
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    await invalidateAll();
    toast.success("Settings saved.");
  };

  const remove = async () => {
    const result = await settleCommand(deleteStatusPageCommand(statusPage.id));
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    deleteOpen = false;
    await goto(resolve(`/a/${appPage.params.app_id}/status-pages`), {
      invalidateAll: true,
    });
    toast.success("Status page deleted.");
  };
</script>

<div class="flex max-w-2xl flex-col gap-5">
  <label class="grid gap-2">
    <span class="text-sm font-medium">Title</span>
    <Input bind:value={title} />
  </label>
  <label class="grid gap-2">
    <span class="text-sm font-medium">Address</span>
    <div class="flex items-center gap-2">
      <Input bind:value={slug} class="font-mono" />
      {#if domain}<span class="shrink-0 font-mono text-sm text-muted-foreground"
          >.{domain}</span
        >{/if}
    </div>
    <span class="text-xs text-muted-foreground"
      >Changing it retires the old address.</span
    >
  </label>
  <label class="grid gap-2">
    <span class="text-sm font-medium">Description</span>
    <Textarea
      bind:value={description}
      rows={2}
      placeholder="Live status of Acme's services."
    />
  </label>
  <div class="grid gap-4 sm:grid-cols-2">
    <label class="grid gap-2">
      <span class="text-sm font-medium">Logo URL</span>
      <Input bind:value={logoUrl} placeholder="https://example.com/logo.svg" />
    </label>
    <label class="grid gap-2">
      <span class="text-sm font-medium">Website</span>
      <Input bind:value={websiteUrl} placeholder="https://example.com" />
    </label>
  </div>
  <div class="grid gap-4 sm:grid-cols-3">
    <div class="grid gap-2">
      <span class="text-sm font-medium">Theme</span>
      <Select.Root type="single" bind:value={theme}>
        <Select.Trigger class="w-full bg-background">
          {themes.find((item) => item.value === theme)?.label}
        </Select.Trigger>
        <Select.Content>
          {#each themes as item (item.value)}
            <Select.Item value={item.value} label={item.label} />
          {/each}
        </Select.Content>
      </Select.Root>
    </div>
    <label class="grid gap-2">
      <span class="text-sm font-medium">Accent color</span>
      <div class="flex items-center gap-2">
        <input
          type="color"
          class="size-9 shrink-0 cursor-pointer rounded-md border bg-background p-1"
          value={accentColor || "#2563eb"}
          oninput={(event) => (accentColor = event.currentTarget.value)}
          aria-label="Pick accent color"
        />
        <Input
          bind:value={accentColor}
          placeholder="#2563eb"
          class="font-mono"
        />
      </div>
    </label>
    <div class="grid gap-2">
      <span class="text-sm font-medium">History</span>
      <Select.Root type="single" bind:value={historyDays}>
        <Select.Trigger class="w-full bg-background"
          >{historyDays} days</Select.Trigger
        >
        <Select.Content>
          <Select.Item value="30" label="30 days" />
          <Select.Item value="60" label="60 days" />
          <Select.Item value="90" label="90 days" />
        </Select.Content>
      </Select.Root>
    </div>
  </div>
  <div class="flex justify-end">
    <Button loading={saving} onclick={save}>Save settings</Button>
  </div>

  <section class="mt-4 space-y-3 border-t pt-6">
    <h3 class="text-sm font-medium">Delete status page</h3>
    <p class="text-sm text-muted-foreground">
      The page and its custom domain stop working right away. This can't be
      undone.
    </p>
    <AlertDialog.Root bind:open={deleteOpen}>
      <AlertDialog.Trigger>
        {#snippet child({ props })}
          <Button {...props} variant="destructive">Delete status page</Button>
        {/snippet}
      </AlertDialog.Trigger>
      <AlertDialog.Content>
        <AlertDialog.Header>
          <AlertDialog.Title>Delete {statusPage.title}?</AlertDialog.Title>
          <AlertDialog.Description>
            Visitors will see a "page not found" message, and its posts are
            deleted.
          </AlertDialog.Description>
        </AlertDialog.Header>
        <AlertDialog.Footer>
          <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
          <AlertDialog.Action variant="destructive" onclick={remove}
            >Delete</AlertDialog.Action
          >
        </AlertDialog.Footer>
      </AlertDialog.Content>
    </AlertDialog.Root>
  </section>
</div>
