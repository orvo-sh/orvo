<script lang="ts">
  import { createAgentEnrollmentCommand } from "$lib/api/agents.remote";
  import { Button } from "@repo/components/ui/button";
  import * as Dialog from "@repo/components/ui/dialog";
  import { Input } from "@repo/components/ui/input";
  import { Label } from "@repo/components/ui/label";
  import { toast } from "@repo/components/ui/sonner";
  import { IconCopy, IconPlus } from "@tabler/icons-svelte";
  import { tick } from "svelte";

  const formId = $props.id();
  let open = $state(false);
  let displayName = $state("");
  let environment = $state("production");
  let loading = $state(false);
  let enrollment = $state<{ command: string; expiresAt: string } | null>(null);
  let expired = $state(false);
  let title = $state<HTMLElement | null>(null);
  let nameInput = $state<HTMLInputElement | null>(null);
  let submission = 0;

  $effect(() => {
    if (!enrollment) return;
    const timer = setTimeout(
      () => (expired = true),
      Math.max(0, Date.parse(enrollment.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  });

  const createEnrollment = async () => {
    if (loading || !displayName.trim() || !environment.trim()) return;

    const current = ++submission;
    loading = true;
    try {
      const result = await createAgentEnrollmentCommand({
        displayName,
        environment,
      });
      if (current !== submission) return;
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      expired = false;
      enrollment = result.data;
      await tick();
      title?.focus();
    } catch {
      if (current === submission)
        toast.error("Failed to create the install command.");
    } finally {
      if (current === submission) loading = false;
    }
  };

  const copy = async () => {
    if (!enrollment) return;
    if (Date.now() >= Date.parse(enrollment.expiresAt)) {
      expired = true;
      return;
    }

    try {
      await navigator.clipboard.writeText(enrollment.command);
      toast.success("Command copied.");
    } catch {
      toast.error("Failed to copy the install command.");
    }
  };
</script>

<Dialog.Root
  bind:open
  onOpenChange={(nextOpen) => {
    if (nextOpen) return;
    submission++;
    displayName = "";
    environment = "production";
    loading = false;
    enrollment = null;
    expired = false;
  }}
>
  <Dialog.Trigger>
    {#snippet child({ props })}
      <Button {...props}>
        <IconPlus data-slot="button-icon" />
        Add host
      </Button>
    {/snippet}
  </Dialog.Trigger>
  <Dialog.Content class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title bind:ref={title} tabindex={-1}>
        {enrollment
          ? expired
            ? "Install command expired"
            : "Install the Orvo Agent"
          : "Add host"}
      </Dialog.Title>
      <Dialog.Description>
        {enrollment
          ? expired
            ? "Generate a new command to connect this host."
            : "Run this command on the Linux server. The host appears in the inventory once it connects."
          : "Generate a one-time install command for a Linux host."}
      </Dialog.Description>
    </Dialog.Header>

    {#if enrollment}
      {#if !expired}
        <div class="min-w-0 space-y-2">
          <pre
            class="rounded-lg bg-zinc-900 p-3 font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-zinc-50"><code
              >{enrollment.command}</code
            ></pre>
          <p class="text-xs text-muted-foreground">
            Single use. Expires at <time datetime={enrollment.expiresAt}
              >{new Date(enrollment.expiresAt).toLocaleTimeString(undefined, {
                timeStyle: "short",
              })}</time
            >.
          </p>
        </div>
      {/if}
      <Dialog.Footer>
        <Button
          variant="outline"
          disabled={loading}
          onclick={async () => {
            enrollment = null;
            await tick();
            nameInput?.focus();
          }}>Back</Button
        >
        {#if expired}
          <Button {loading} onclick={createEnrollment}>Generate command</Button>
        {:else}
          <Button onclick={copy}>
            <IconCopy data-slot="button-icon" />
            Copy command
          </Button>
        {/if}
      </Dialog.Footer>
    {:else}
      <form
        id={formId}
        class="grid gap-4"
        onsubmit={(event) => {
          event.preventDefault();
          void createEnrollment();
        }}
      >
        <div class="grid gap-2">
          <Label for={`${formId}-name`}>Display name</Label>
          <Input
            id={`${formId}-name`}
            bind:ref={nameInput}
            bind:value={displayName}
            placeholder="Production API"
            maxlength={80}
            required
          />
        </div>
        <div class="grid gap-2">
          <Label for={`${formId}-environment`}>Environment</Label>
          <Input
            id={`${formId}-environment`}
            bind:value={environment}
            placeholder="production"
            maxlength={64}
            required
          />
        </div>
      </form>
      <Dialog.Footer>
        <Dialog.Close>
          {#snippet child({ props })}
            <Button {...props} variant="outline">Cancel</Button>
          {/snippet}
        </Dialog.Close>
        <Button
          type="submit"
          form={formId}
          {loading}
          disabled={!displayName.trim() || !environment.trim()}
          >Generate command</Button
        >
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
