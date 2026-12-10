<script lang="ts">
  import type { Snippet } from "svelte";
  import { Spinner } from "@repo/components/ui/spinner";
  let {
    title,
    description,
    loading = false,
    error = false,
    children,
  }: {
    title: string;
    description?: string;
    loading?: boolean;
    error?: boolean;
    children?: Snippet;
  } = $props();
</script>

<div
  class={`flex min-h-0 flex-1 items-center justify-center overflow-auto px-4 py-3 text-center ${error ? "flex-wrap gap-x-1 gap-y-0" : "flex-col gap-2"}`}
  role={error ? "alert" : "status"}
>
  {#if loading}<Spinner class="size-4 text-muted-foreground" />{/if}
  <p class="text-sm text-muted-foreground">{title}</p>
  {#if description}<p class="max-w-64 text-sm text-muted-foreground">
      {description}
    </p>{/if}
  {#if children}<div class="flex flex-wrap items-center justify-center gap-2">
      {@render children()}
    </div>{/if}
</div>
