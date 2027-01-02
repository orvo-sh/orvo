<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { invalidateAll } from "$app/navigation";
  import { toggleUptimeMonitorPausedCommand } from "$lib/api/uptime.remote";
  import * as AlertDialog from "@repo/components/ui/alert-dialog";
  import { toast } from "@repo/components/ui/sonner";
  import type { Snippet } from "svelte";

  let {
    open = $bindable(false),
    uptimeMonitor,
    children,
  }: {
    open: boolean;
    uptimeMonitor: {
      id: string;
      name: string;
      isPaused: boolean;
    };
    children?: Snippet<[{ openDialog: () => void }]>;
  } = $props();

  const submit = async () => {
    const result = await settleCommand(
      toggleUptimeMonitorPausedCommand(uptimeMonitor.id),
    );

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    open = false;
    await invalidateAll();
    toast.success(
      result.data.paused
        ? "Uptime monitor paused."
        : "Uptime monitor resumed. Checks start within a minute.",
    );
  };
</script>

<AlertDialog.Root bind:open>
  {@const openDialog = () => {
    queueMicrotask(() => {
      open = true;
    });
  }}
  {@render children?.({ openDialog })}

  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {uptimeMonitor.isPaused
          ? "Resume uptime monitor?"
          : "Pause uptime monitor?"}
      </AlertDialog.Title>
      <AlertDialog.Description>
        {#if uptimeMonitor.isPaused}
          Resume monitoring {uptimeMonitor.name}.
        {:else}
          Pause monitoring {uptimeMonitor.name} until you resume it.
        {/if}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action onclick={submit}>
        {uptimeMonitor.isPaused ? "Resume" : "Pause"}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
