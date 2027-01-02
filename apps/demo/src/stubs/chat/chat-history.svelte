<script lang="ts">
  let { mode = "page" }: { mode?: "page" | "popover"; onSelect?: () => void } =
    $props();
</script>

<div
  class="flex flex-col gap-1.5 p-3 text-xs text-muted-foreground"
  data-testid={`demo-scout-history-${mode}`}
>
  <p class="font-medium text-foreground">No saved conversations</p>
  <p>
    Conversation persistence requires an authenticated Orvo workspace and is
    disabled in this static preview.
  </p>
</div>
