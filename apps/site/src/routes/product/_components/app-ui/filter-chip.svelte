<script lang="ts">
  /** A filter as it looks in the app's search bar. */
  let { attribute, operator, value }: { attribute: string; operator: string; value: string } =
    $props();
</script>

<span
  class="bg-secondary inline-flex h-6 max-w-full items-center gap-1 rounded-md border px-2 font-sans text-sm whitespace-nowrap"
>
  <span class="text-muted-foreground">{attribute}</span>
  <span class="text-muted-foreground">{operator}</span>
  <span class="text-primary truncate">{value}</span>
</span>
