<script lang="ts">
  import { IconChevronDown } from '@tabler/icons-svelte';
  import { PostgresqlIcon } from '@repo/components/icons/postgresql';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { StripeIcon } from '@repo/components/icons/stripe';

  type Span = {
    id: string;
    name: string;
    depth: number;
    start: number;
    ms: number;
    service: string;
    kind: string;
    failed?: string;
    icon?: 'node' | 'go' | 'postgres' | 'stripe';
    attributes?: Record<string, string>;
    say: string;
  };

  const postgres = { 'db.system.name': 'postgresql', 'server.address': 'pg-primary.internal' };
  const traces: Record<'before' | 'after', { total: number; open: string; spans: Span[] }> = {
    before: {
      total: 186,
      open: 'stripe',
      spans: [
        {
          id: 'request',
          name: 'POST /v1/checkout',
          depth: 0,
          start: 0,
          ms: 186,
          service: 'checkout-api',
          kind: 'Server',
          icon: 'node',
          attributes: { 'http.route': '/v1/checkout', 'http.response.status_code': '200' },
          say: 'The whole request, from the first byte in to the last byte out.'
        },
        {
          id: 'order',
          name: 'checkout.createOrder',
          depth: 1,
          start: 9,
          ms: 174,
          service: 'checkout-api',
          kind: 'Internal',
          say: 'Stock, shipping, and payment all run inside this step.'
        },
        {
          id: 'stock',
          name: 'inventory.reserve',
          depth: 2,
          start: 14,
          ms: 31,
          service: 'checkout-api',
          kind: 'Internal',
          say: 'Runs alongside payment, so it adds nothing to the wait.'
        },
        {
          id: 'stock-sql',
          name: 'SELECT inventory',
          depth: 3,
          start: 16,
          ms: 22,
          service: 'checkout-api',
          kind: 'Client',
          icon: 'postgres',
          attributes: postgres,
          say: 'A quick read from the primary database.'
        },
        {
          id: 'pay',
          name: 'payments.confirm',
          depth: 2,
          start: 18,
          ms: 158,
          service: 'payments-service',
          kind: 'Server',
          icon: 'go',
          say: 'The request crosses into another service and the trace follows it.'
        },
        {
          id: 'pool',
          name: 'postgres.pool.acquire',
          depth: 3,
          start: 20,
          ms: 2,
          service: 'payments-service',
          kind: 'Client',
          icon: 'postgres',
          attributes: postgres,
          say: 'A connection was free, so this took 2 ms.'
        },
        {
          id: 'stripe',
          name: 'POST api.stripe.com',
          depth: 3,
          start: 26,
          ms: 141,
          service: 'payments-service',
          kind: 'Client',
          icon: 'stripe',
          attributes: { 'server.address': 'api.stripe.com', 'http.request.method': 'POST' },
          say: 'On a good day, most of a checkout is spent waiting for Stripe.'
        }
      ]
    },
    after: {
      total: 1842,
      open: 'pool',
      spans: [
        {
          id: 'request',
          name: 'POST /v1/checkout',
          depth: 0,
          start: 0,
          ms: 1842,
          service: 'checkout-api',
          kind: 'Server',
          failed: 'HTTP 500',
          icon: 'node',
          attributes: { 'http.route': '/v1/checkout', 'http.response.status_code': '500' },
          say: 'The customer saw an error after nearly two seconds.'
        },
        {
          id: 'order',
          name: 'checkout.createOrder',
          depth: 1,
          start: 12,
          ms: 1826,
          service: 'checkout-api',
          kind: 'Internal',
          failed: 'Error',
          say: 'Failed because a step inside it failed. Keep going down.'
        },
        {
          id: 'stock',
          name: 'inventory.reserve',
          depth: 2,
          start: 22,
          ms: 950,
          service: 'checkout-api',
          kind: 'Internal',
          say: 'Slower than usual, but it finished. This isn’t the cause.'
        },
        {
          id: 'stock-sql',
          name: 'SELECT inventory',
          depth: 3,
          start: 24,
          ms: 820,
          service: 'checkout-api',
          kind: 'Client',
          icon: 'postgres',
          attributes: postgres,
          say: 'The same database is under pressure here too.'
        },
        {
          id: 'pay',
          name: 'payments.confirm',
          depth: 2,
          start: 18,
          ms: 1804,
          service: 'payments-service',
          kind: 'Server',
          failed: 'Error',
          icon: 'go',
          say: 'It never got as far as calling Stripe.'
        },
        {
          id: 'pool',
          name: 'postgres.pool.acquire',
          depth: 3,
          start: 20,
          ms: 1800,
          service: 'payments-service',
          kind: 'Client',
          failed: 'connection acquisition timeout: waited 1800ms',
          icon: 'postgres',
          attributes: { ...postgres, 'server.port': '5432' },
          say: 'Here it is. Payments waited 1.8 seconds for a free connection and gave up.'
        },
        {
          id: 'release',
          name: 'inventory.release',
          depth: 2,
          start: 1824,
          ms: 14,
          service: 'checkout-api',
          kind: 'Internal',
          say: 'The reserved stock was put back, so nothing was oversold.'
        }
      ]
    }
  };
  const icons = { node: NodejsIcon, go: GolangIcon, postgres: PostgresqlIcon, stripe: StripeIcon };
  const parents = ['request', 'order', 'stock', 'pay'];
  const tabs = [
    { id: 'before', label: 'Before v2.14.3' },
    { id: 'after', label: 'After v2.14.3' }
  ] as const;

  let shown = $state<'before' | 'after'>('after');
  let picked = $state('pool');
  const trace = $derived(traces[shown]);
  const span = $derived(trace.spans.find(({ id }) => id === picked) ?? trace.spans[0]!);
  const time = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`);
  const show = (id: 'before' | 'after') => {
    shown = id;
    picked = traces[id].open;
  };
</script>

<!-- Both requests on one scale. The bars are the switch. -->
<div class="grid gap-2" role="group" aria-label="Choose a request">
  {#each tabs as tab (tab.id)}
    {@const { total } = traces[tab.id]}
    <button
      type="button"
      aria-pressed={shown === tab.id}
      onclick={() => show(tab.id)}
      class="group focus-visible:ring-ring/40 grid cursor-pointer items-center gap-x-5 gap-y-1.5 rounded-lg py-1.5 text-left outline-none focus-visible:ring-3 sm:grid-cols-[9.5rem_minmax(0,1fr)]"
    >
      <span class={['text-base', shown === tab.id ? 'font-medium' : 'text-muted-foreground']}>
        {tab.label}
      </span>
      <span class="flex h-11 items-center gap-3">
        <span
          class={[
            'h-full rounded-md transition-opacity',
            tab.id === 'after' ? 'bg-destructive' : 'bg-primary',
            shown !== tab.id && 'opacity-30 group-hover:opacity-55'
          ]}
          style:width="calc({(total / 1842) * 100}% - {tab.id === 'after' ? 4.5 : 0}rem)"
        ></span>
        <span class="text-lg font-medium tabular-nums">{time(total)}</span>
      </span>
    </button>
  {/each}
</div>

<div
  class="border-foreground/20 bg-background mt-5 grid overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)] lg:grid-cols-[minmax(0,1fr)_20rem]"
>
  <div class="min-w-0 lg:min-h-[23rem]">
    <div
      class="text-muted-foreground hidden border-b px-3 py-2 font-mono text-xs tabular-nums sm:grid sm:grid-cols-[17rem_minmax(0,1fr)]"
      aria-hidden="true"
    >
      <span>Span</span>
      <span class="flex justify-between">
        {#each [0, 0.25, 0.5, 0.75, 1] as part (part)}
          <span>{part ? time(Math.round(trace.total * part)) : '0'}</span>
        {/each}
      </span>
    </div>
    <ul>
      {#each trace.spans as item (item.id)}
        {@const Icon = item.icon ? icons[item.icon] : null}
        <li>
          <button
            type="button"
            aria-pressed={item.id === span.id}
            onclick={() => (picked = item.id)}
            class={[
              'focus-visible:ring-ring/40 grid min-h-11 w-full cursor-pointer items-center gap-y-1.5 px-3 py-2 text-left font-mono text-[0.8rem] outline-none focus-visible:ring-3 focus-visible:ring-inset sm:grid-cols-[17rem_minmax(0,1fr)]',
              item.failed && 'text-destructive',
              item.id === span.id
                ? item.failed
                  ? 'bg-destructive/18'
                  : 'bg-primary/10'
                : item.failed
                  ? 'bg-destructive/7 hover:bg-destructive/12'
                  : 'hover:bg-muted'
            ]}
          >
            <span
              class="flex min-w-0 items-center gap-1.5"
              style:padding-left="{item.depth * 0.85}rem"
            >
              <IconChevronDown
                class="size-3 shrink-0 opacity-60 {parents.includes(item.id) ? '' : 'invisible'}"
                aria-hidden="true"
              />
              {#if Icon}<Icon class="size-4 shrink-0 object-contain" alt="" />{/if}
              <span class="truncate">{item.name}</span>
            </span>
            <span class="relative h-4">
              <span
                class={[
                  'bar absolute inset-y-0 min-w-[3px] rounded-[3px]',
                  item.failed ? 'bg-destructive' : 'bg-primary'
                ]}
                style:left="{(item.start / trace.total) * 100}%"
                style:width="{(item.ms / trace.total) * 100}%"
              ></span>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  </div>

  <div
    class="border-foreground/15 border-t p-4 lg:border-t-0 lg:border-l"
    role="region"
    aria-label="Selected span"
    aria-live="polite"
  >
    <p class="font-mono text-sm font-medium break-words">{span.name}</p>
    <p class="mt-2 text-base leading-relaxed text-pretty">{span.say}</p>
    <dl class="mt-4 divide-y border-y text-sm">
      {#each Object.entries( { Status: span.failed ?? 'OK', Duration: time(span.ms), Service: span.service, Kind: span.kind, ...span.attributes } ) as [name, value] (name)}
        <div class="flex gap-3 py-2">
          <dt class="text-muted-foreground w-30 shrink-0 truncate" title={name}>{name}</dt>
          <dd class="min-w-0 font-mono text-[0.8rem] leading-5 break-words">{value}</dd>
        </div>
      {/each}
    </dl>
  </div>
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .bar {
      transition:
        left 320ms cubic-bezier(0.23, 1, 0.32, 1),
        width 320ms cubic-bezier(0.23, 1, 0.32, 1);
    }
  }
</style>
