<script lang="ts" module>
  export const scoutConversation = {
    title: 'Investigating checkout failures',
    question: 'Checkout errors just spiked. What changed, and what should we do first?'
  };
</script>

<script lang="ts">
  import PageContainer from '@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte';
  import { Button } from '@repo/components/ui/button';
  import { Textarea } from '@repo/components/ui/textarea';
  import {
    IconArrowDown,
    IconArrowUp,
    IconHistory,
    IconPaperclip,
    IconSearch
  } from '@tabler/icons-svelte';
  import { Streamdown } from 'svelte-streamdown';
  import Code from 'svelte-streamdown/code';

  // A submitted prompt has no fixture reply, so the scene shows it unanswered.
  const {
    prompt,
    back = { href: '/a/app_orvo/chat', title: 'Scout' }
  }: {
    prompt?: string;
    back?: { href: string; title: string };
  } = $props();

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

<div class="flex h-full min-w-0 flex-1 overflow-hidden" data-testid="scout-showcase">
  <PageContainer
    title={prompt ?? scoutConversation.title}
    {back}
    contentClass="relative flex min-h-0 flex-1 flex-col overflow-hidden p-0!"
  >
    {#snippet actions()}
      <Button variant="ghost" size="icon-sm" aria-label="Chat history">
        <IconHistory data-slot="button-icon" />
      </Button>
    {/snippet}

    <div class="relative flex min-h-0 flex-1 flex-col">
      <div class="chat-scroll flex-1 overflow-auto px-6 py-8" data-testid="scout-chat-messages">
        <div class="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-28">
          <div class="bg-muted ml-auto max-w-xl rounded-xl px-4 py-2.5 text-sm">
            {prompt ?? scoutConversation.question}
          </div>

          {#if prompt}
            <p class="text-muted-foreground text-sm">Design preview: Scout doesn’t reply here.</p>
          {:else}
            <div class="text-muted-foreground space-y-2.5 text-sm">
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
          {/if}
        </div>
      </div>

      <div class="pointer-events-none absolute inset-x-0 bottom-0 px-6 pb-4">
        <div class="mx-auto flex w-full max-w-3xl flex-col items-center gap-3">
          {#if !prompt}
            <Button
              variant="outline"
              size="icon-sm"
              class="bg-background pointer-events-auto rounded-full shadow-sm"
              aria-label="Scroll to latest message"
            >
              <IconArrowDown data-slot="button-icon" />
            </Button>
          {/if}
          <div class="bg-background pointer-events-auto w-full rounded-xl border p-2.5 shadow-xs">
            <Textarea
              value={prompt
                ? ''
                : 'Which other services are affected, and how can we verify the rollback worked?'}
              placeholder="Ask Scout about your telemetry"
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
