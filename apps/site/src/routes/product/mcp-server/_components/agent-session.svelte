<script lang="ts">
  import { ClaudeCodeIcon } from '@repo/components/icons/claude-code';
  import { IconFileDiff } from '@tabler/icons-svelte';
  import { highlight } from '../../_components/code-lines';

  const calls = [
    { tool: 'search_traces', input: 'statuses: ["error"]', found: ['41 traces, slowest 1.91s'] },
    {
      tool: 'get_trace',
      input: 'traceId: "cartlane-checkout"',
      found: ['postgres.pool.acquire  Error  1.80s of 1.84s']
    },
    {
      tool: 'search_logs',
      input: 'service: "payments-service"',
      found: ['Payment provider returned 502', 'PostgreSQL pool saturated: 20 active, 0 idle']
    }
  ];

  const unchanged = ' ';
  const source = [
    [unchanged, '/** Charges the card, then records it. */'],
    [unchanged, 'export async function confirm(order: Order) {'],
    ['-', '  const db = await pool.connect();'],
    [unchanged, '  const charge = await stripe.paymentIntents.confirm('],
    [unchanged, '    order.paymentIntentId,'],
    [unchanged, '    { idempotencyKey: order.id }'],
    [unchanged, '  );'],
    ['+', '  const db = await pool.connect();'],
    [unchanged, '  try {'],
    [unchanged, '    await saveCharge(db, order, charge);'],
    [unchanged, '  } finally {'],
    [unchanged, '    db.release();'],
    [unchanged, '  }'],
    [unchanged, '}']
  ] as const;
  const FIRST_LINE = 18;
  let before = FIRST_LINE;
  let after = FIRST_LINE;
  const diff = source.map(([kind, text]) => ({
    kind,
    parts: highlight(text),
    before: kind === '+' ? '' : before++,
    after: kind === '-' ? '' : after++
  }));
  // Keeps line breaks when the code is copied by hand.
  const NEWLINE = '\n';
</script>

<figure
  aria-label="Example session: a coding agent finds a bug with Orvo, then fixes it"
  class="border-foreground/20 bg-background grid grid-cols-1 overflow-hidden rounded-xl rounded-b-none border border-b-0 shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)] lg:grid-cols-[1fr_1.05fr]"
>
  <div class="flex min-w-0 flex-col">
    <p class="flex h-11 shrink-0 items-center gap-2 border-b px-4 text-sm">
      <ClaudeCodeIcon class="size-4" alt="" />Claude Code
    </p>
    <div class="flex-1 space-y-4 p-4 font-mono text-[0.8rem] leading-6 sm:p-5">
      <p class="bg-muted rounded-md px-3 py-2">
        <span class="text-muted-foreground" aria-hidden="true">&gt;</span>
        Checkout is timing out in production. Can you find out why and fix it?
      </p>
      {#each calls as call (call.tool)}
        <div class="grid grid-cols-[1rem_minmax(0,1fr)]">
          <span class="text-emerald-600" aria-hidden="true">●</span>
          <p class="break-words">
            <span class="font-semibold">orvo:{call.tool}</span><span class="text-muted-foreground"
              >({call.input})</span
            >
          </p>
          <span class="text-muted-foreground" aria-hidden="true">⎿</span>
          <div class="text-muted-foreground min-w-0">
            {#each call.found as line (line)}<p class="break-words">{line}</p>{/each}
          </div>
        </div>
      {/each}
      <div class="grid grid-cols-[1rem_minmax(0,1fr)]">
        <span aria-hidden="true">●</span>
        <p>
          confirm() takes a database connection before it calls Stripe. When Stripe returns an
          error, the connection is never released, so the pool fills up. I’ll connect after the call
          instead.
        </p>
      </div>
    </div>
  </div>

  <div class="min-w-0 border-t lg:border-t-0 lg:border-l">
    <p class="flex h-11 items-center gap-2 border-b px-4 text-sm">
      <IconFileDiff class="text-muted-foreground size-4" aria-hidden="true" />
      payments/confirm.ts
      <span class="ml-auto font-mono text-xs">
        <span class="text-emerald-700">+1</span> <span class="text-destructive">-1</span>
      </span>
    </p>
    <pre class="overflow-x-auto pb-4 font-mono text-[0.8rem] leading-7"><code
        class="block w-max min-w-full"
        ><span class="bg-primary/5 text-muted-foreground block px-4"
          >@@ -18,13 +18,13 @@ confirm.ts</span
        >{#each diff as line, i (i)}<span
            class={[
              'flex pr-5',
              line.kind === '+' && 'bg-emerald-500/10',
              line.kind === '-' && 'bg-destructive/8'
            ]}
            ><span
              class="text-muted-foreground/60 flex shrink-0 border-r select-none"
              aria-hidden="true"
              ><span class="w-10 pr-2 text-right">{line.before}</span><span
                class="w-10 pr-2 text-right">{line.after}</span
              ></span
            ><span
              class={[
                'w-7 shrink-0 text-center select-none',
                line.kind === '+' ? 'text-emerald-700' : 'text-destructive'
              ]}>{line.kind}</span
            ><span
              >{#each line.parts as part, j (j)}<span class={part.class}>{part.text}</span
                >{/each}{NEWLINE}</span
            ></span
          >{/each}</code
      ></pre>
  </div>
</figure>
