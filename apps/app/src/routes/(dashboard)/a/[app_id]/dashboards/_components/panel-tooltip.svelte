<script lang="ts">
  import { cn } from "@repo/components";
  import * as Tooltip from "@repo/components/ui/tooltip";
  import type { ComponentProps } from "svelte";

  let { class: className, ...props }: ComponentProps<typeof Tooltip.Content> =
    $props();
</script>

<Tooltip.Content
  {...props}
  sideOffset={props.sideOffset ?? 6}
  arrowClasses="hidden"
  class={cn(
    "rounded-lg border border-transparent bg-background px-2.5 py-1.5 text-xs text-foreground shadow-xl ring-1 ring-foreground/10",
    className,
  )}
/>
