<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { invalidateAll } from "$app/navigation";
  import { deleteUptimeMonitorCommand } from "$lib/api/uptime.remote";
  import * as AlertDialog from "@repo/components/ui/alert-dialog";
  import { toast } from "@repo/components/ui/sonner";
  import type { Snippet } from "svelte";

  let {
    uptimeMonitor,
    children,
    onSuccess,
    open = $bindable(false),
  }: {
    uptimeMonitor: {
      id: string;
      name: string;
    };
    children?: Snippet<[{ openDialog: () => void }]>;
    onSuccess?: () => void | Promise<void>;
    open?: boolean;
  } = $props();

  const submit = async () => {
    const result = await settleCommand(
      deleteUptimeMonitorCommand(uptimeMonitor.id),
    );

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    open = false;
    if (onSuccess) {
      await onSuccess();
    } else {
      await invalidateAll();
    }
    toast.success("Uptime monitor deleted.");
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
      <AlertDialog.Title>Delete uptime monitor?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. {uptimeMonitor.name} and its check history will
        be permanently removed.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action variant="destructive" onclick={submit}>
        Delete
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
