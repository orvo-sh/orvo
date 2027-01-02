<script lang="ts">
  import { Badge } from "@repo/components/ui/badge";
  let {
    status,
  }: { status: "in_progress" | "success" | "failed" | "rolled_back" } =
    $props();
</script>

<Badge variant="outline" class="text-muted-foreground"
  >{{
    success: "Deployment completed",
    failed: "Deployment failed",
    in_progress: "Deploying",
    rolled_back: "Rolled back",
  }[status]}</Badge
>
