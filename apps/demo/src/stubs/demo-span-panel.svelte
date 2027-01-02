<script lang="ts">
  import SpanDetailPanel from "@app/routes/(dashboard)/a/[app_id]/traces/[trace_id]/_components/span-detail-panel.svelte";
  import { tick } from "svelte";
  import { Button } from "@repo/components/ui/button";
  import { buildCorrelatedLogHref } from "../fixtures/demo-data";
  let { span, onClose } = $props();
</script>

<div class="flex h-full min-h-0 flex-col">
  <div class="flex shrink-0 flex-col gap-2 px-3 pb-2">
    <Button
      variant="ghost"
      size="sm"
      onclick={async () => {
        const id = span.span_id;
        onClose();
        await tick();
        document.querySelector<HTMLElement>(`[data-span-id="${id}"]`)?.focus();
      }}>Return to waterfall</Button
    >
    <Button
      variant="outline"
      size="sm"
      class="w-full"
      href={buildCorrelatedLogHref(span.trace_id)}
      data-demo-correlated-logs
    >
      Correlated logs
    </Button>
  </div>
  <div class="min-h-0 flex-1"><SpanDetailPanel {span} {onClose} /></div>
</div>
