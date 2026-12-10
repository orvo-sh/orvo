<script lang="ts">
  import { Badge } from "@repo/components/ui/badge";
  import { IconCircle, IconCircleFilled } from "@tabler/icons-svelte";

  let {
    status,
  }: {
    status: "in_progress" | "success" | "failed" | "rolled_back";
  } = $props();

  const statusMeta = {
    success: {
      label: "Success",
      badgeClass: "border-green-600/20 bg-green-600/7 text-green-700",
    },
    failed: {
      label: "Failed",
      badgeClass: "border-red-600/20 bg-red-600/7 text-red-800",
    },
    in_progress: {
      label: "In progress",
      badgeClass: "border-amber-600/20 bg-amber-600/7 text-amber-800",
    },
    rolled_back: {
      label: "Rolled back",
      badgeClass:
        "border-muted-foreground/20 bg-muted-foreground/7 text-muted-foreground",
    },
  } as const;

  const meta = $derived(statusMeta[status] ?? statusMeta.success);
</script>

<Badge variant="outline" class={`gap-0.5 pr-1.5 pl-0.75 ${meta.badgeClass}`}>
  {#if status === "rolled_back"}
    <IconCircle class="size-2.5" />
  {:else}
    <IconCircleFilled class="size-2.5" />
  {/if}
  {meta.label}
</Badge>
