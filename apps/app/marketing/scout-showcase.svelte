<script lang="ts">
  import PageContainer from "../src/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte";
  import { Button } from "@repo/components/ui/button";
  import { Textarea } from "@repo/components/ui/textarea";
  import {
    IconArrowDown,
    IconArrowUp,
    IconHistory,
    IconPaperclip,
    IconSearch,
  } from "@tabler/icons-svelte";
  import { Streamdown } from "svelte-streamdown";
  import Code from "svelte-streamdown/code";

  const responseMarkdown = `### Payments is running out of database connections

The spike started at **10:32 UTC**, right after **payments v2.8.1** deployed. Checkout is waiting on payments, not failing on its own.

| Signal | Before deploy | Now |
| --- | --- | --- |
| Checkout error rate | 0.2% | **12.8%** |
| Payments p95 latency | 180 ms | **4.9 s** |
| Database connections | 24 / 100 | **100 / 100** |

The retry path holds connections open after a timeout. Logs show \`connection pool exhausted\`. The [slowest checkout trace](/a/app_orvo/traces) spends **4.7 of 5.0 seconds** waiting on \`payments → postgres\`.

**Roll back payments to v2.8.0 first.** Watch the pool drain and checkout errors recover before retrying failed payments.`;
</script>

<div
  class="flex h-full min-w-0 flex-1 overflow-hidden"
  data-testid="scout-showcase"
>
  <PageContainer
    title="Investigating checkout failures"
    back={{ href: "/a/app_orvo/chat", title: "Scout" }}
    contentClass="relative flex min-h-0 flex-1 flex-col overflow-hidden p-0!"
  >
    {#snippet actions()}
      <Button variant="ghost" size="icon-sm" aria-label="Chat history">
        <IconHistory data-slot="button-icon" />
      </Button>
    {/snippet}

    <div class="relative flex min-h-0 flex-1 flex-col">
      <div
        class="chat-scroll flex-1 overflow-auto px-6 py-8"
        data-testid="scout-chat-messages"
      >
        <div class="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-28">
          <div class="ml-auto max-w-xl rounded-xl bg-muted px-4 py-2.5 text-sm">
            Checkout errors just spiked. What changed, and what should we do first?
          </div>

          <div class="space-y-2.5 text-sm text-muted-foreground">
            <div class="flex items-center gap-2">
              <IconSearch class="size-3.5 shrink-0" aria-hidden="true" />
              <span>Checked checkout errors over the last 30 minutes</span>
            </div>
            <div class="flex items-center gap-2">
              <IconSearch class="size-3.5 shrink-0" aria-hidden="true" />
              <span>Followed failed requests into payments</span>
            </div>
          </div>

          <Streamdown
            content={responseMarkdown}
            static
            baseTheme="shadcn"
            components={{ code: Code }}
            class="chat-markdown"
          />
        </div>
      </div>

      <div class="pointer-events-none absolute inset-x-0 bottom-0 px-6 pb-4">
        <div class="mx-auto flex w-full max-w-3xl flex-col items-center gap-3">
          <Button
            variant="outline"
            size="icon-sm"
            class="pointer-events-auto rounded-full bg-background shadow-sm"
            aria-label="Scroll to latest message"
          >
            <IconArrowDown data-slot="button-icon" />
          </Button>
          <div
            class="pointer-events-auto w-full rounded-xl border bg-background p-2.5 shadow-xs"
          >
            <Textarea
              value="Which other services are affected, and how can we verify the rollback worked?"
              readonly
              aria-label="Ask Scout about your telemetry"
              class="min-h-12 resize-none border-0 bg-transparent! px-2 py-1 text-sm shadow-none focus-visible:ring-0"
            />
            <div class="flex items-center justify-between pt-1">
              <Button variant="ghost" size="icon-sm" aria-label="Attach files">
                <IconPaperclip data-slot="button-icon" />
              </Button>
              <Button size="icon-sm" aria-label="Send message">
                <IconArrowUp data-slot="button-icon" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </PageContainer>
</div>
