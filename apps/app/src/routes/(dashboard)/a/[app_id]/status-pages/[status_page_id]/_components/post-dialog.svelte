<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { invalidateAll } from "$app/navigation";
  import {
    addStatusPagePostUpdateCommand,
    createStatusPagePostCommand,
  } from "$lib/api/status-pages.remote";
  import { Button } from "@repo/components/ui/button";
  import * as Dialog from "@repo/components/ui/dialog";
  import { Input } from "@repo/components/ui/input";
  import * as Select from "@repo/components/ui/select";
  import { toast } from "@repo/components/ui/sonner";
  import { Textarea } from "@repo/components/ui/textarea";

  import {
    impactLabels,
    incidentStatuses,
    maintenanceStatuses,
    postStatusLabels,
    type PostImpact,
    type PostStatus,
  } from "./labels";

  let {
    open = $bindable(false),
    pageId,
    kind,
    components,
    post = null,
  }: {
    open?: boolean;
    pageId: string;
    kind: "incident" | "maintenance";
    components: { id: string; displayName: string }[];
    /** When set, the dialog adds an update to this post instead of creating one. */
    post?: { id: string; title: string; status: PostStatus } | null;
  } = $props();

  const statuses = $derived(
    kind === "incident" ? incidentStatuses : maintenanceStatuses,
  );
  const impacts: PostImpact[] = ["none", "minor", "major", "critical"];

  let title = $state("");
  let status = $state<PostStatus>("investigating");
  let impact = $state<PostImpact>("minor");
  let componentIds = $state<string[]>([]);
  let body = $state("");
  let startsAt = $state("");
  let endsAt = $state("");
  let submitting = $state(false);

  const localInput = (date: Date) =>
    new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);

  $effect(() => {
    if (!open) return;
    title = "";
    body = "";
    componentIds = [];
    impact = kind === "maintenance" ? "maintenance" : "minor";
    status = post
      ? post.status
      : kind === "incident"
        ? "investigating"
        : "scheduled";
    // The next full hour.
    const start = new Date(Math.ceil(Date.now() / 3600_000) * 3600_000);
    startsAt = localInput(start);
    endsAt = localInput(new Date(start.getTime() + 3600_000));
  });

  const submit = async () => {
    submitting = true;
    const result = post
      ? await settleCommand(
          addStatusPagePostUpdateCommand({ postId: post.id, status, body }),
        )
      : await settleCommand(
          createStatusPagePostCommand({
            pageId,
            kind,
            title,
            status,
            impact,
            componentIds,
            body,
            startsAt: kind === "maintenance" ? new Date(startsAt) : null,
            endsAt: kind === "maintenance" ? new Date(endsAt) : null,
          }),
        );
    submitting = false;
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    open = false;
    await invalidateAll();
    toast.success(
      post
        ? "Update posted."
        : kind === "incident"
          ? "Incident posted."
          : "Maintenance scheduled.",
    );
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
    <Dialog.Header>
      <Dialog.Title>
        {post
          ? `Update: ${post.title}`
          : kind === "incident"
            ? "Report an incident"
            : "Schedule maintenance"}
      </Dialog.Title>
      <Dialog.Description
        >Shown on the public page within a minute. Markdown is supported.</Dialog.Description
      >
    </Dialog.Header>

    <div class="grid gap-4 py-2">
      {#if !post}
        <label class="grid gap-2">
          <span class="text-sm font-medium">Title</span>
          <Input
            bind:value={title}
            placeholder={kind === "incident"
              ? "Elevated API error rates"
              : "Database upgrade"}
          />
        </label>
      {/if}

      <div class="grid gap-4 sm:grid-cols-2">
        <div class="grid gap-2">
          <span class="text-sm font-medium">Status</span>
          <Select.Root type="single" bind:value={status}>
            <Select.Trigger class="w-full bg-background"
              >{postStatusLabels[status]}</Select.Trigger
            >
            <Select.Content>
              {#each statuses as item (item)}
                <Select.Item value={item} label={postStatusLabels[item]} />
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
        {#if !post && kind === "incident"}
          <div class="grid gap-2">
            <span class="text-sm font-medium">Impact</span>
            <Select.Root type="single" bind:value={impact}>
              <Select.Trigger class="w-full bg-background"
                >{impactLabels[impact]}</Select.Trigger
              >
              <Select.Content>
                {#each impacts as item (item)}
                  <Select.Item value={item} label={impactLabels[item]} />
                {/each}
              </Select.Content>
            </Select.Root>
          </div>
        {/if}
      </div>

      {#if !post && kind === "maintenance"}
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="grid gap-2">
            <span class="text-sm font-medium">Starts</span>
            <Input type="datetime-local" bind:value={startsAt} />
          </label>
          <label class="grid gap-2">
            <span class="text-sm font-medium">Ends</span>
            <Input type="datetime-local" bind:value={endsAt} />
          </label>
        </div>
      {/if}

      {#if !post}
        <div class="grid gap-2">
          <span class="text-sm font-medium">Affected components</span>
          {#if components.length === 0}
            <p class="text-sm text-muted-foreground">
              Add components first to mark them as affected.
            </p>
          {:else}
            <Select.Root type="multiple" bind:value={componentIds}>
              <Select.Trigger class="w-full bg-background text-left">
                {componentIds.length === 0
                  ? "None"
                  : components
                      .filter((component) =>
                        componentIds.includes(component.id),
                      )
                      .map((component) => component.displayName)
                      .join(", ")}
              </Select.Trigger>
              <Select.Content>
                {#each components as component (component.id)}
                  <Select.Item
                    value={component.id}
                    label={component.displayName}
                  />
                {/each}
              </Select.Content>
            </Select.Root>
          {/if}
        </div>
      {/if}

      <label class="grid gap-2">
        <span class="text-sm font-medium">Message</span>
        <Textarea
          bind:value={body}
          rows={5}
          placeholder={kind === "incident"
            ? "We're investigating reports of failed requests."
            : "We'll upgrade the primary database. Expect up to 5 minutes of read-only mode."}
        />
      </label>
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>Cancel</Button>
      <Button loading={submitting} onclick={submit}
        >{post ? "Post update" : "Publish"}</Button
      >
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
