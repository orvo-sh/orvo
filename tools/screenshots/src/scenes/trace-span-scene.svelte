<script lang="ts">
  import SpanDetailPanel from "@app/routes/(dashboard)/a/[app_id]/traces/[trace_id]/_components/span-detail-panel.svelte";
  import SpanWaterfall from "@app/routes/(dashboard)/a/[app_id]/traces/[trace_id]/_components/span-waterfall.svelte";
  import PageContainer from "@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte";
  import { spans } from "../fixtures/trace-fixture";

  const selected = spans.find((span) => span.span_id === "pool")!;
</script>

<PageContainer
  title="POST /v1/checkout"
  back={{ href: "/a/app_orvo/traces", title: "Traces" }}
  asideTitle={selected.name}
  asideOpen={true}
  class="min-h-0 overflow-hidden"
  contentClass="p-0!"
  scout={{} as never}
>
  {#snippet aside()}
    <SpanDetailPanel span={selected as never} onClose={() => {}} />
  {/snippet}
  <div class="flex min-h-0 flex-1 overflow-hidden" data-testid="span-waterfall">
    <SpanWaterfall
      spans={spans as never}
      selectedSpanId="pool"
      onSelectSpan={() => {}}
    />
  </div>
</PageContainer>
