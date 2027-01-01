<script lang="ts">
  import SpanWaterfall from '@app/routes/(dashboard)/a/[app_id]/traces/[trace_id]/_components/span-waterfall.svelte';
  import PageContainer from '@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte';
  import { Button } from '@repo/components/ui/button';
  import { Textarea } from '@repo/components/ui/textarea';
  import {
    IconArrowDown,
    IconArrowUp,
    IconArrowUpRight,
    IconHistory,
    IconPaperclip,
    IconX
  } from '@tabler/icons-svelte';
  import { Streamdown } from 'svelte-streamdown';
  import Code from 'svelte-streamdown/code';
  import { spans, diagnosis } from '../fixtures/trace-fixture';

  let {
    showScout = true,
    selectedSpanId = 'stock',
    title = 'POST /v1/checkout',
    traceSpans = spans
  }: {
    showScout?: boolean;
    selectedSpanId?: string;
    title?: string;
    traceSpans?: typeof spans;
  } = $props();
</script>

<div class="flex h-full min-w-0 flex-1 overflow-hidden" data-testid="trace-showcase">
  <PageContainer
    {title}
    back={{ href: '/a/app_orvo/traces', title: 'Traces' }}
    contentClass="p-0!"
    scout={{} as never}
  >
    <div class="flex min-h-0 flex-1 overflow-hidden" data-testid="hero-waterfall">
      <SpanWaterfall spans={traceSpans} {selectedSpanId} onSelectSpan={() => {}} />
    </div>
  </PageContainer>
  {#if showScout}
    <aside
      class="bg-background flex h-full w-[420px] shrink-0 flex-col border-l"
      data-testid="hero-scout"
      aria-label="Scout investigation"
    >
      <div class="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <span class="min-w-0 flex-1 truncate text-sm font-medium">Diagnose failed checkout</span>
        <Button variant="ghost" size="icon-sm" aria-label="Chat history"
          ><IconHistory data-slot="button-icon" /></Button
        >
        <Button variant="ghost" size="icon-sm" aria-label="Open Scout page"
          ><IconArrowUpRight data-slot="button-icon" /></Button
        >
        <Button variant="ghost" size="icon-sm" aria-label="Close Scout"
          ><IconX data-slot="button-icon" /></Button
        >
      </div>
      <div class="relative flex min-h-0 flex-1 flex-col">
        <div class="chat-scroll flex-1 overflow-auto px-5 py-5" data-testid="hero-scout-messages">
          <div class="bg-muted mb-6 ml-8 rounded-xl px-3 py-2 text-sm">
            Why did this checkout fail?
          </div>
          <Streamdown
            content={diagnosis}
            static
            baseTheme="shadcn"
            components={{ code: Code }}
            class="chat-markdown"
          />
        </div>
        <Button
          variant="outline"
          size="icon-sm"
          class="bg-background absolute bottom-3 left-1/2 rounded-full shadow-sm"
          aria-label="Scroll to latest message"><IconArrowDown data-slot="button-icon" /></Button
        >
      </div>
      <div class="p-4 pt-2">
        <div class="bg-background rounded-xl border p-2 shadow-xs">
          <Textarea
            placeholder="Ask Scout about your telemetry"
            aria-label="Ask Scout about your telemetry"
            class="min-h-12 resize-none border-0 bg-transparent! px-2 py-1.5 shadow-none focus-visible:ring-0"
          />
          <div class="flex items-center justify-between">
            <Button variant="ghost" size="icon-sm" aria-label="Attach files"
              ><IconPaperclip data-slot="button-icon" /></Button
            >
            <Button size="icon-sm" disabled aria-label="Send message"
              ><IconArrowUp data-slot="button-icon" /></Button
            >
          </div>
        </div>
      </div>
    </aside>
  {/if}
</div>
