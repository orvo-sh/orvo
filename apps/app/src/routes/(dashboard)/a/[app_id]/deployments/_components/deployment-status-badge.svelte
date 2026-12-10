<script lang="ts">
  import { Badge } from "@repo/components/ui/badge";
  import { IconCircleFilled } from "@tabler/icons-svelte";

  let {
    status,
  }: {
    status: "in_progress" | "success" | "failed" | "rolled_back";
  } = $props();

  const statusMeta = {
    success: {
      label: "Success",
      badgeClass:
        "border-emerald-600/20 bg-emerald-600/7 text-emerald-700 dark:text-emerald-300",
      dotClass: "text-emerald-500",
    },
    failed: {
      label: "Failed",
      badgeClass: "border-destructive/30 bg-destructive/10 text-destructive",
      dotClass: "text-destructive",
    },
    in_progress: {
      label: "In progress",
      badgeClass:
        "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      dotClass: "text-amber-500",
    },
    rolled_back: {
      label: "Rolled back",
      badgeClass:
        "border-muted-foreground/25 bg-muted-foreground/8 text-muted-foreground",
      dotClass: "text-muted-foreground",
    },
  } as const;

  const meta = $derived(statusMeta[status] ?? statusMeta.success);
</script>

<Badge variant="outline" class={`gap-1 whitespace-nowrap ${meta.badgeClass}`}>
  <IconCircleFilled class={`size-2 ${meta.dotClass}`} />
  {meta.label}
</Badge>
