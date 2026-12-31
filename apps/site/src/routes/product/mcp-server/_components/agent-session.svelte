<script lang="ts">
  import { IconCheck } from '@tabler/icons-svelte';

  const calls = [
    { tool: 'search_traces', found: '41 failed checkouts since 14:24' },
    { tool: 'get_trace', found: '1.80 s of 1.84 s spent in postgres.pool.acquire' },
    {
      tool: 'search_logs',
      found: '“Payment provider returned 502”, then “PostgreSQL pool saturated”'
    }
  ];
  const diff = [
    { kind: ' ', text: 'export async function confirm(order: Order) {' },
    { kind: '-', text: '  const db = await pool.connect();' },
    { kind: ' ', text: '  const charge = await stripe.confirm(order.paymentId);' },
    { kind: '+', text: '  const db = await pool.connect();' },
    { kind: ' ', text: '  try {' },
    { kind: ' ', text: '    await saveCharge(db, order, charge);' },
    { kind: ' ', text: '  } finally {' },
    { kind: ' ', text: '    db.release();' },
    { kind: ' ', text: '  }' },
    { kind: ' ', text: '}' }
  ];
</script>

<figure
  aria-label="Example session: a coding agent uses Orvo to find a bug, then fixes it"
  class="overflow-hidden rounded-xl rounded-b-none bg-[#101822] text-[#d9e2ec] shadow-[0_18px_50px_-22px_rgba(16,23,34,0.5)]"
>
  <div class="grid grid-cols-1 lg:grid-cols-[1.08fr_1fr]">
    <div class="p-5 sm:p-7">
      <p class="flex gap-3 text-lg leading-relaxed text-white">
        <span class="text-[#f5cf4e]" aria-hidden="true">›</span>
        Checkout is timing out in production. Find out why and fix it.
      </p>
      <ul class="mt-6 space-y-4">
        {#each calls as call (call.tool)}
          <li class="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2.5">
            <IconCheck class="mt-0.5 size-5 text-[#6fa8ee]" aria-hidden="true" />
            <div>
              <p class="font-mono text-sm leading-6">
                <span class="text-white/60">orvo</span>
                {call.tool}
              </p>
              <p class="text-base leading-relaxed text-white/80">{call.found}</p>
            </div>
          </li>
        {/each}
      </ul>
      <p class="mt-6 text-base leading-relaxed text-pretty">
        Payments takes a database connection, then calls Stripe. When Stripe returns an error, that
        connection is never released, and after twenty of those the pool is empty. I’ll call Stripe
        first and connect once it answers.
      </p>
    </div>
    <div class="border-white/12 pb-8 max-lg:border-t lg:border-l">
      <p class="flex justify-between border-b border-white/12 px-5 py-3.5 font-mono text-[0.8rem]">
        payments/confirm.ts
        <span><span class="text-[#8fd3a8]">+1</span> <span class="text-[#f4a08c]">-1</span></span>
      </p>
      <pre class="overflow-x-auto py-4 font-mono text-[0.8rem] leading-6"><code
          class="block w-max min-w-full"
          >{#each diff as line, i (i)}<span
              class={[
                'block px-5',
                line.kind === '+' && 'bg-[#8fd3a8]/14 text-[#b5ecc8]',
                line.kind === '-' && 'bg-[#f4a08c]/13 text-[#f7bcae]'
              ]}>{line.kind} {line.text}</span
            >{/each}</code
        ></pre>
    </div>
  </div>
</figure>
