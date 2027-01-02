<script lang="ts">
  import { cn } from '@repo/components';
  import { Button } from '@repo/components/ui/button';
  import {
    IconArrowUp,
    IconFileDescription,
    IconHeartbeat,
    IconNetwork,
    IconPaperclip,
    IconRocket,
    IconSearch
  } from '@tabler/icons-svelte';

  type Table = { head: string[]; rows: string[][] };
  type Answer = {
    ask: string;
    /** Step names are the ones Scout shows in the app. */
    steps: { icon: typeof IconSearch; text: string }[];
    title: string;
    lead: string;
    table: Table;
    evidence: { before: string; link: string; href: string; after: string };
    next: string;
  };

  const answers: Answer[] = [
    {
      ask: 'Why is checkout failing?',
      steps: [
        { icon: IconSearch, text: 'Searched traces' },
        { icon: IconFileDescription, text: 'Read trace details' },
        { icon: IconRocket, text: 'Analyzed deployment impact' }
      ],
      title: 'Payments is running out of database connections',
      lead: 'The errors started at 14:24, right after payments v2.14.3 was deployed.',
      table: {
        head: ['Signal', 'Before deploy', 'Now'],
        rows: [
          ['Checkout error rate', '0.42%', '2.38%'],
          ['Checkout p95 latency', '192 ms', '418 ms'],
          ['Database connections', '7 / 20', '20 / 20']
        ]
      },
      evidence: {
        before: 'The',
        link: 'slowest failed checkout',
        href: '/product/distributed-tracing',
        after: 'spent 1.80 of its 1.84 seconds waiting for a connection.'
      },
      next: 'Roll back payments first. Then look for code that holds a connection while it waits for Stripe.'
    },
    {
      ask: 'Which other services are affected?',
      steps: [
        { icon: IconNetwork, text: 'Mapped services' },
        { icon: IconSearch, text: 'Searched traces' }
      ],
      title: 'Only checkout depends on payments',
      lead: 'The rest of the services behind checkout are responding normally.',
      table: {
        head: ['Service', 'Error rate', 'p95 latency'],
        rows: [
          ['payments-service', '3.81%', '1.82 s'],
          ['inventory-service', '<0.1%', '162 ms'],
          ['shipping-service', '<0.1%', '94 ms']
        ]
      },
      evidence: {
        before: 'On the',
        link: 'service map',
        href: '/product/service-map',
        after: 'checkout-api is the only service that calls payments.'
      },
      next: 'Customers can still browse and add to their cart, but some orders won’t go through.'
    },
    {
      ask: 'Did any scheduled jobs fail this week?',
      steps: [
        { icon: IconHeartbeat, text: 'Checked heartbeats' },
        { icon: IconFileDescription, text: 'Read heartbeat details' }
      ],
      title: 'The nightly billing sync missed one run',
      lead: 'It recovered by itself and has checked in on time every night since.',
      table: {
        head: ['Nightly billing sync', '24 November'],
        rows: [
          ['Expected by', '02:19'],
          ['Checked in', '02:41'],
          ['Missed for', '22 minutes']
        ]
      },
      evidence: {
        before: 'The',
        link: 'heartbeat',
        href: '/product/heartbeat-monitoring',
        after: 'opened an incident and resolved it when the job ran again.'
      },
      next: 'No other monitor missed a check-in this week.'
    }
  ];

  let picked = $state(0);
  const answer = $derived(answers[picked]!);
</script>

<div class="border-foreground/20 bg-background overflow-hidden rounded-xl border">
  <div class="flex items-center gap-1.5 border-b px-5 py-3 text-sm">
    <span class="text-muted-foreground">Chat</span>
    <span class="text-muted-foreground/60" aria-hidden="true">/</span>
    <span class="truncate">{answer.title}</span>
  </div>
  <div class="mx-auto w-full max-w-3xl px-4 pt-7 pb-5 text-sm sm:px-6">
    <div class="space-y-5 sm:min-h-[26rem]" aria-live="polite">
      <p class="bg-muted ml-auto w-fit max-w-xl rounded-xl px-4 py-2.5">{answer.ask}</p>
      <ul class="text-muted-foreground space-y-2.5">
        {#each answer.steps as step (step.text)}
          <li class="flex items-center gap-2">
            <step.icon class="size-3.5 shrink-0" aria-hidden="true" />{step.text}
          </li>
        {/each}
      </ul>
      <div class="space-y-3 leading-relaxed">
        <h3 class="text-base font-semibold tracking-tight">{answer.title}</h3>
        <p>{answer.lead}</p>
        <div class="overflow-x-auto rounded-lg border">
          <table class="w-full text-left tabular-nums">
            <thead class="bg-muted/60">
              <tr>
                {#each answer.table.head as cell (cell)}
                  <th class="px-3 py-2 font-medium whitespace-nowrap sm:px-4">{cell}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each answer.table.rows as row (row[0])}
                <tr class="border-t">
                  {#each row as cell, i (i)}
                    <td
                      class={cn(
                        'px-3 py-2 sm:px-4 sm:whitespace-nowrap',
                        i && i === row.length - 1 && 'font-medium'
                      )}>{cell}</td
                    >
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p>
          {answer.evidence.before}
          <!-- eslint-disable svelte/no-navigation-without-resolve -->
          <a
            href={answer.evidence.href}
            class="text-primary font-medium underline underline-offset-4">{answer.evidence.link}</a
          >
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
          {answer.evidence.after}
        </p>
        <p>{answer.next}</p>
      </div>
    </div>

    <div class="mt-7 flex flex-wrap gap-2" role="group" aria-label="Questions to ask Scout">
      {#each answers as item, i (item.ask)}
        <Button
          variant="outline"
          aria-pressed={i === picked}
          onclick={() => (picked = i)}
          class={cn(
            'h-auto min-h-9 max-w-full rounded-lg px-3 py-1.5 text-left text-sm leading-snug font-normal whitespace-normal shadow-none',
            i === picked && 'border-foreground/40 bg-muted'
          )}>{item.ask}</Button
        >
      {/each}
    </div>
    <div class="bg-card mt-3 rounded-2xl border p-1.5" aria-hidden="true">
      <p class="text-muted-foreground px-2.5 py-2">Ask Scout about your telemetry</p>
      <div class="flex items-center justify-between px-1 pb-0.5">
        <span class="grid size-7 place-items-center"><IconPaperclip class="size-4" /></span>
        <span
          class="bg-primary text-primary-foreground grid size-7 place-items-center rounded-xl opacity-50"
          ><IconArrowUp class="size-4" /></span
        >
      </div>
    </div>
  </div>
</div>
