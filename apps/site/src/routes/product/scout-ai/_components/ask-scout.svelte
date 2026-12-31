<script lang="ts">
  import { IconArrowUpRight, IconCheck } from '@tabler/icons-svelte';
  import ScoutExchange from '../../_components/scout-exchange.svelte';

  const questions = [
    {
      ask: 'Why is checkout failing?',
      looked: [
        'Searched checkout errors',
        'Opened the slowest failed trace',
        'Checked recent releases'
      ],
      answer:
        'Payments is running out of database connections. It started at 14:24, when payments v2.14.3 went out.',
      evidence: [
        {
          from: 'Trace',
          what: 'POST /v1/checkout spent 1.80 s of its 1.84 s waiting for a connection',
          href: '/product/distributed-tracing'
        },
        {
          from: 'Log',
          what: 'PostgreSQL pool saturated: 20 active connections, 0 idle',
          href: '/product/log-management'
        },
        {
          from: 'Release',
          what: 'Error rate went from 0.42% to 2.38% after v2.14.3',
          href: '/product/deployment-tracking'
        }
      ],
      next: 'Roll payments back first. Then look for code that holds a connection open while it waits for Stripe.'
    },
    {
      ask: 'What else is affected?',
      looked: ['Read the service map', 'Compared error rates by service'],
      answer:
        'Only checkout, because it calls payments. The other services that share the database are fine.',
      evidence: [
        {
          from: 'Service map',
          what: 'checkout-api is the only service that calls payments-service',
          href: '/product/service-map'
        },
        {
          from: 'Metric',
          what: 'inventory-service has under 0.1% errors on the same database',
          href: '/product/metrics-monitoring'
        }
      ],
      next: 'Browsing, carts, and sign-in are all working. Orders are the only thing at risk.'
    },
    {
      ask: 'Did any jobs miss a run this week?',
      looked: ['Listed your heartbeat monitors', 'Read their check-in history'],
      answer:
        'One did. The nightly billing sync missed its check-in on 24 November and was back 22 minutes later.',
      evidence: [
        {
          from: 'Heartbeat',
          what: 'Missed at 02:19, checked in again at 02:41',
          href: '/product/heartbeat-monitoring'
        },
        {
          from: 'Incident',
          what: 'Nightly billing sync missed, resolved by itself',
          href: '/product/alerting'
        }
      ],
      next: 'It has checked in on time every night since.'
    }
  ];
  let picked = $state(0);
  const current = $derived(questions[picked]!);
</script>

<div class="grid gap-x-12 gap-y-6 lg:grid-cols-[21rem_minmax(0,1fr)]">
  <div class="flex flex-col border-t" role="group" aria-label="Choose a question">
    {#each questions as question, i (question.ask)}
      <button
        type="button"
        aria-pressed={i === picked}
        onclick={() => (picked = i)}
        class={[
          'focus-visible:ring-ring/40 cursor-pointer rounded-sm border-b py-4 text-left text-xl tracking-tight transition-colors outline-none focus-visible:ring-3 lg:py-5 lg:text-2xl',
          i === picked
            ? 'text-foreground font-medium'
            : 'text-muted-foreground hover:text-foreground'
        ]}
      >
        {question.ask}
      </button>
    {/each}
  </div>

  <div
    class="border-foreground/20 bg-background rounded-xl border p-4 shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)] sm:p-6 lg:min-h-[32rem]"
    aria-live="polite"
  >
    <ScoutExchange question={current.ask}>
      <ul class="text-muted-foreground space-y-1 text-sm">
        {#each current.looked as step (step)}
          <li class="flex items-center gap-2">
            <IconCheck class="size-4" aria-hidden="true" />{step}
          </li>
        {/each}
      </ul>
      <p class="mt-4 text-lg leading-relaxed font-medium text-pretty">{current.answer}</p>
      <ul class="border-foreground/15 mt-4 divide-y rounded-lg border">
        {#each current.evidence as item (item.what)}
          <li>
            <!-- eslint-disable svelte/no-navigation-without-resolve -->
            <a
              href={item.href}
              class="group hover:bg-muted focus-visible:ring-ring/40 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-3 outline-none focus-visible:ring-3 focus-visible:ring-inset sm:grid-cols-[6rem_minmax(0,1fr)_auto]"
            >
              <span class="text-muted-foreground text-sm max-sm:col-span-2">{item.from}</span>
              <span>{item.what}</span>
              <IconArrowUpRight
                class="text-muted-foreground group-hover:text-foreground size-4"
                aria-hidden="true"
              />
            </a>
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
          </li>
        {/each}
      </ul>
      <p class="mt-4 text-pretty">{current.next}</p>
    </ScoutExchange>
  </div>
</div>
<p class="text-muted-foreground mt-3 text-sm">
  Example answers from a demo store. In Orvo, each piece of evidence opens the record itself.
</p>
