<script lang="ts">
  import { Dialog as SheetPrimitive } from 'bits-ui';
  import { cn } from '../../../utils.js';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: SheetPrimitive.OverlayProps = $props();
</script>

<SheetPrimitive.Overlay
  bind:ref
  data-slot="sheet-overlay"
  class={cn(
    'bg-background/55 fixed inset-0 z-50 supports-backdrop-filter:backdrop-blur-[1px] dark:bg-black/35',
    className
  )}
  {...restProps}
/>
