<script lang="ts">
  import SpanDetailPanel from "@app/routes/(dashboard)/a/[app_id]/traces/[trace_id]/_components/span-detail-panel.svelte";
  import { Button } from "@repo/components/ui/button";
  import { buildCorrelatedLogHref } from "../fixtures/demo-data";
  let { span, onClose } = $props();
</script>

<div class="flex h-full min-h-0 flex-col">
  <div class="shrink-0 px-3 pb-2">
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
