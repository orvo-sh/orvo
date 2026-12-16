<script lang="ts">
  import { page } from "$app/state";
  import { Button } from "@repo/components/ui/button";
  import PageContainer from "./_components/page-container/page-container.svelte";
</script>

<PageContainer
  title={page.status === 404 ? "Page not found" : "Something went wrong"}
>
  <div
    class="flex flex-col items-center gap-4 px-3 pt-[10%] text-center text-sm"
  >
    <div class="space-y-1">
      <p class="font-mono text-xs text-muted-foreground tabular-nums">
        {page.status}
      </p>
      <p class="text-muted-foreground">
        {page.status === 404 && page.error?.message === "Not Found"
          ? "This page doesn’t exist or has moved."
          : page.error?.message && page.error.message !== "Internal Error"
            ? page.error.message
            : "Try again in a moment."}
      </p>
    </div>
    <Button
      variant="outline"
      size="sm"
      href={`/a/${page.params.app_id}/overview`}>Back to overview</Button
    >
  </div>
</PageContainer>
