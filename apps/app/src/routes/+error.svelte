<script lang="ts">
  import { page } from "$app/state";
  import { OrvoLogo } from "@repo/components/icons/orvo-logo";
  import { Button } from "@repo/components/ui/button";
</script>

<svelte:head>
  <title
    >{page.status === 404 ? "Page not found" : "Something went wrong"} · Orvo</title
  >
</svelte:head>

<div
  class="flex min-h-svh flex-col items-center gap-6 p-6 not-sm:pt-20 sm:justify-center md:p-10"
>
  <div class="flex w-full max-w-sm flex-col items-center gap-6 text-center">
    <OrvoLogo class="size-14" />
    <div class="space-y-1">
      <p class="font-mono text-xs text-muted-foreground tabular-nums">
        {page.status}
      </p>
      <h1 class="text-xl font-semibold">
        {page.status === 404 ? "Page not found" : "Something went wrong"}
      </h1>
      <p class="text-sm text-muted-foreground">
        {page.status === 404 && page.error?.message === "Not Found"
          ? "This page doesn’t exist or has moved."
          : page.error?.message && page.error.message !== "Internal Error"
            ? page.error.message
            : "Try again in a moment."}
      </p>
    </div>
    <Button href="/" class="w-full">Go to Orvo</Button>
  </div>
</div>
