<script lang="ts">
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { PythonIcon } from '@repo/components/icons/python';
  import { RustIcon } from '@repo/components/icons/rust';
  import { PostgresqlIcon } from '@repo/components/icons/postgresql';
  import { StripeIcon } from '@repo/components/icons/stripe';
  import { IconArrowRight, IconDatabase, IconStack2, IconWorld } from '@tabler/icons-svelte';

  /** Same shop, same hour, and same numbers as the screenshot above. Positions are on a 1060 x 560 board. */
  const nodes = [
    {
      id: 'storefront',
      x: 0,
      y: 210,
      type: 'Node.js',
      icon: NodejsIcon,
      total: 342810,
      errors: 118,
      p95: 124,
      say: 'Where shoppers land. It only talks to the gateway.'
    },
    {
      id: 'api-gateway',
      x: 221,
      y: 210,
      type: 'Go',
      icon: GolangIcon,
      total: 518420,
      errors: 1142,
      p95: 89,
      say: 'The front door. Everything behind it is reached from here.'
    },
    {
      id: 'auth-service',
      x: 663,
      y: 0,
      type: 'Go',
      icon: GolangIcon,
      total: 148200,
      errors: 14,
      p95: 38,
      say: 'Healthy. You can rule it out.'
    },
    {
      id: 'inventory-service',
      x: 663,
      y: 112,
      type: 'Python',
      icon: PythonIcon,
      total: 94180,
      errors: 24,
      p95: 162,
      say: 'Shares a database with payments, but isn’t failing.'
    },
    {
      id: 'shipping-service',
      x: 663,
      y: 224,
      type: 'Rust',
      icon: RustIcon,
      total: 41920,
      errors: 12,
      p95: 94,
      say: 'Healthy. You can rule it out.'
    },
    {
      id: 'checkout-api',
      x: 442,
      y: 336,
      type: 'Node.js',
      icon: NodejsIcon,
      total: 64820,
      errors: 612,
      p95: 412,
      say: 'Checkout is slow because it’s waiting on payments. Go one step right.'
    },
    {
      id: 'payments-service',
      x: 663,
      y: 336,
      type: 'Go',
      icon: GolangIcon,
      total: 28450,
      errors: 1084,
      p95: 1820,
      say: 'This is where it goes wrong. Nearly 4 in 100 calls fail, and the slow ones take almost two seconds.'
    },
    {
      id: 'notifications',
      x: 663,
      y: 448,
      type: 'Node.js',
      icon: NodejsIcon,
      total: 22640,
      errors: 6,
      p95: 186,
      say: 'Sends the receipts. Healthy.'
    },
    {
      id: 'redis',
      x: 884,
      y: 56,
      type: 'Redis',
      icon: IconDatabase,
      total: 132680,
      errors: 0,
      p95: 11,
      external: true,
      say: 'Three services use it and none of them are having trouble.'
    },
    {
      id: 'postgres',
      x: 884,
      y: 168,
      type: 'PostgreSQL',
      icon: PostgresqlIcon,
      total: 178420,
      errors: 428,
      p95: 84,
      external: true,
      say: 'Fine for everyone else. Most of its failed calls come from payments.'
    },
    {
      id: 'api.stripe.com',
      x: 884,
      y: 280,
      type: 'Stripe',
      icon: StripeIcon,
      total: 24180,
      errors: 648,
      p95: 816,
      external: true,
      say: 'You can’t see inside Stripe, but you can see how it’s treating you.'
    },
    {
      id: 'kafka',
      x: 884,
      y: 392,
      type: 'Apache Kafka',
      icon: IconStack2,
      total: 48390,
      errors: 4,
      p95: 28,
      external: true,
      say: 'Messages are getting through.'
    },
    {
      id: 'api.resend.com',
      x: 884,
      y: 504,
      type: 'Resend',
      icon: IconWorld,
      total: 18420,
      errors: 6,
      p95: 214,
      external: true,
      say: 'Emails are going out.'
    }
  ];
  const edges: [string, string, number, number][] = [
    ['storefront', 'api-gateway', 312400, 118],
    ['api-gateway', 'auth-service', 148200, 14],
    ['api-gateway', 'inventory-service', 52400, 9],
    ['api-gateway', 'checkout-api', 64820, 612],
    ['auth-service', 'redis', 96400, 0],
    ['auth-service', 'postgres', 34200, 6],
    ['checkout-api', 'inventory-service', 41780, 15],
    ['checkout-api', 'shipping-service', 41920, 12],
    ['checkout-api', 'payments-service', 28450, 1084],
    ['checkout-api', 'notifications', 18420, 6],
    ['checkout-api', 'postgres', 62100, 28],
    ['inventory-service', 'redis', 24180, 0],
    ['inventory-service', 'postgres', 37300, 0],
    ['shipping-service', 'redis', 12100, 0],
    ['payments-service', 'postgres', 44820, 394],
    ['payments-service', 'api.stripe.com', 24180, 648],
    ['payments-service', 'kafka', 27360, 4],
    ['notifications', 'kafka', 21030, 0],
    ['notifications', 'api.resend.com', 18420, 6]
  ];
  const W = 176;
  const H = 56;
  const byId = new Map(nodes.map((node) => [node.id, node]));

  let picked = $state('payments-service');
  const node = $derived(byId.get(picked)!);
  const upstream = $derived(
    edges.filter(([, to]) => to === picked).toSorted((a, b) => b[2] - a[2])
  );
  const downstream = $derived(
    edges.filter(([from]) => from === picked).toSorted((a, b) => b[2] - a[2])
  );
  const near = $derived(
    new Set([picked, ...upstream.map(([from]) => from), ...downstream.map(([, to]) => to)])
  );

  const compact = (n: number) => (n >= 1000 ? `${(Math.round(n / 100) / 10).toFixed(1)}K` : `${n}`);
  const percent = (errors: number, total: number) => {
    const rate = (errors / total) * 100;
    return rate === 0 ? '0%' : rate < 0.1 ? '<0.1%' : `${rate.toFixed(1)}%`;
  };
  const bad = (errors: number, total: number) => errors / total >= 0.01;
  const wire = (from: string, to: string) => {
    const a = byId.get(from)!;
    const b = byId.get(to)!;
    const [x1, y1, x2, y2] = [a.x + W, a.y + H / 2, b.x, b.y + H / 2];
    const mid = Math.max(18, (x2 - x1) / 2);
    return `M${x1} ${y1}C${x1 + mid} ${y1} ${x2 - mid} ${y2} ${x2} ${y2}`;
  };
  /** On phones the board scrolls, so open it on the part that matters. */
  const centre = (board: HTMLElement) => {
    board.scrollLeft = 440;
  };
</script>

{#snippet neighbours(title: string, list: [string, string, number, number][], side: 0 | 1)}
  <div>
    <h3 class="text-muted-foreground text-sm">{title}</h3>
    {#if list.length}
      <ul class="mt-1 divide-y">
        {#each list as edge (edge[side])}
          {@const other = byId.get(edge[side])!}
          <li>
            <button
              type="button"
              onclick={() => (picked = other.id)}
              class="group focus-visible:ring-ring/40 flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-md py-1.5 text-left text-sm outline-none focus-visible:ring-3"
            >
              <other.icon class="size-4 shrink-0 object-contain" alt="" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate font-medium">{other.id}</span>
              <span
                class={[
                  'tabular-nums',
                  bad(edge[3], edge[2]) ? 'text-destructive' : 'text-muted-foreground'
                ]}
              >
                {percent(edge[3], edge[2])} of {compact(edge[2])}
              </span>
              <IconArrowRight
                class="text-muted-foreground group-hover:text-foreground size-4"
                aria-hidden="true"
              />
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="mt-1 py-2 text-sm">None seen in this window</p>
    {/if}
  </div>
{/snippet}

<div
  class="border-foreground/20 bg-background overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="board overflow-x-auto" tabindex="0" role="group" aria-label="Service map" use:centre>
    <div class="relative mx-auto my-6 h-[560px] w-[1060px]">
      <svg viewBox="0 0 1060 560" class="absolute inset-0 size-full" fill="none" aria-hidden="true">
        {#each edges as [from, to, total, errors] (`${from}-${to}`)}
          {@const on = from === picked || to === picked}
          <path
            d={wire(from, to)}
            stroke={on
              ? bad(errors, total)
                ? 'var(--color-destructive)'
                : 'var(--color-foreground)'
              : 'var(--color-muted-foreground)'}
            stroke-width={on ? 2 : 1.25}
            opacity={on ? 1 : 0.22}
          />
        {/each}
      </svg>
      {#each nodes as item (item.id)}
        {@const failing = bad(item.errors, item.total)}
        <button
          type="button"
          aria-pressed={item.id === picked}
          onclick={() => (picked = item.id)}
          style="left:{item.x}px;top:{item.y}px;width:{W}px;height:{H}px"
          class={[
            'focus-visible:ring-ring/40 bg-background absolute flex cursor-pointer flex-col justify-center gap-0.5 rounded-lg border px-3 text-left transition-[opacity,border-color] outline-none focus-visible:ring-3',
            item.id === picked
              ? 'border-primary ring-primary/20 ring-3'
              : failing
                ? 'border-destructive/50'
                : 'border-foreground/20 hover:border-foreground/45',
            !near.has(item.id) && 'opacity-40 hover:opacity-100'
          ]}
        >
          <span class="flex items-center gap-2 text-sm font-medium">
            <item.icon class="size-4 shrink-0 object-contain" alt="" aria-hidden="true" />
            <span class="truncate">{item.id}</span>
          </span>
          <span class="text-muted-foreground flex justify-between text-xs tabular-nums">
            <span class={failing ? 'text-destructive font-medium' : ''}
              >{percent(item.errors, item.total)} errors</span
            >
            <span>p95 {item.p95 >= 1000 ? `${item.p95 / 1000} s` : `${item.p95} ms`}</span>
          </span>
        </button>
      {/each}
    </div>
  </div>

  <div
    class="border-foreground/15 grid gap-x-10 gap-y-6 border-t p-5 md:grid-cols-[1.25fr_1fr_1fr] md:p-6"
    role="region"
    aria-label="Selected service"
    aria-live="polite"
  >
    <div>
      <p class="flex items-center gap-2 text-lg font-medium">
        <node.icon class="size-5 object-contain" alt="" aria-hidden="true" />{node.id}
      </p>
      <p class="mt-1.5 text-base leading-relaxed text-pretty md:min-h-18">{node.say}</p>
      <dl class="mt-4 flex gap-7 tabular-nums">
        <div>
          <dt class="text-muted-foreground text-sm">Error rate</dt>
          <dd
            class={[
              'text-2xl font-medium tracking-tight',
              bad(node.errors, node.total) && 'text-destructive'
            ]}
          >
            {percent(node.errors, node.total)}
          </dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">p95 latency</dt>
          <dd class="text-2xl font-medium tracking-tight">
            {node.p95 >= 1000 ? `${node.p95 / 1000} s` : `${node.p95} ms`}
          </dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">{node.external ? 'Calls' : 'Spans'}</dt>
          <dd class="text-2xl font-medium tracking-tight">{compact(node.total)}</dd>
        </div>
      </dl>
    </div>
    {@render neighbours('Upstream', upstream, 0)}
    {@render neighbours('Downstream', downstream, 1)}
  </div>
</div>
<p class="text-muted-foreground mt-3 text-sm">Example data, one hour of traffic.</p>

<style>
  .board {
    background-image: radial-gradient(
      color-mix(in oklab, var(--color-foreground) 14%, transparent) 1px,
      transparent 1px
    );
    background-size: 22px 22px;
  }
</style>
