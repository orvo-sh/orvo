<script lang="ts">
  import { Badge } from '@repo/components/ui/badge';
  import * as Card from '@repo/components/ui/card';
  import { Label } from '@repo/components/ui/label';
  import { IconArrowRight, IconArrowUpRight, IconCircleFilled } from '@tabler/icons-svelte';

  const logs = [
    {
      time: '13:42:18',
      severity: 'info',
      service: 'api-gateway',
      message: 'GET /v1/projects completed in 84ms',
      attributes: ['trace_id:4bf92f3577b34da6a3ce929d0e0e4736', 'status:200', 'region:iad1']
    },
    {
      time: '13:42:18',
      severity: 'warn',
      service: 'worker-sync',
      message: 'Retrying failed webhook delivery after upstream timeout',
      attributes: ['job:webhooks', 'attempt:2', 'tenant:acme']
    },
    {
      time: '13:42:19',
      severity: 'error',
      service: 'postgres-primary',
      message: 'statement timeout while loading organization usage summary',
      attributes: ['db:billing', 'span:query_usage', 'timeout:5s']
    },
    {
      time: '13:42:19',
      severity: 'info',
      service: 'otel-collector',
      message: 'Accepted 128 log records from edge-eu-west',
      attributes: ['source:otlp', 'batch:128', 'pipeline:logs']
    },
    {
      time: '13:42:20',
      severity: 'debug',
      service: 'scheduler',
      message: 'Heartbeat check completed for 42 recurring jobs',
      attributes: ['job:heartbeats', 'late:1', 'missed:0']
    },
    {
      time: '13:42:20',
      severity: 'error',
      service: 'payments',
      message: 'Stripe webhook signature verification failed for replayed event',
      attributes: ['provider:stripe', 'event:invoice.paid', 'env:production']
    },
    {
      time: '13:42:21',
      severity: 'info',
      service: 'frontend',
      message: 'Deployed build 8f3c7de to production',
      attributes: ['release:8f3c7de', 'branch:main', 'actor:ci']
    },
    {
      time: '13:42:21',
      severity: 'trace',
      service: 'queue-consumer',
      message: 'Processing invoice.paid event from billing queue',
      attributes: [
        'trace_id:7a941b3086ef4cc1aebd89073f260d5e',
        'span:process_invoice',
        'sampled:true'
      ]
    }
  ];

  const scrollingLogs = [...logs, ...logs];

  /** Same colours and stacking as the volume chart in the product, top segment first. */
  const volumeColors = [
    'color-mix(in oklab, var(--color-muted-foreground) 25%, transparent)', // debug
    'color-mix(in oklab, var(--color-muted-foreground) 62%, transparent)', // info
    '#f59e0b', // warn
    'var(--color-destructive)' // error
  ];

  /** Logs per bucket: [debug, info, warn, error]. */
  const volume = [
    [3, 17, 0, 0],
    [4, 24, 1, 0],
    [6, 33, 2, 0],
    [3, 26, 0, 0],
    [5, 30, 1, 0],
    [4, 25, 0, 0],
    [3, 21, 2, 0],
    [6, 37, 2, 1],
    [4, 35, 1, 0],
    [7, 40, 2, 0],
    [5, 38, 0, 0],
    [3, 22, 1, 0],
    [5, 31, 2, 0],
    [6, 44, 2, 0],
    [4, 29, 1, 1],
    [3, 23, 0, 0],
    [7, 42, 2, 0],
    [5, 34, 1, 0],
    [4, 32, 2, 0],
    [6, 38, 0, 0],
    [3, 19, 1, 0],
    [5, 28, 2, 0],
    [6, 39, 2, 1],
    [4, 25, 1, 0],
    [7, 41, 2, 0],
    [5, 36, 1, 0],
    [4, 27, 2, 0],
    [3, 30, 3, 1],
    [5, 33, 3, 2],
    [6, 36, 4, 4],
    [5, 38, 5, 6],
    [7, 40, 6, 9],
    [4, 34, 6, 11],
    [6, 39, 5, 10],
    [5, 35, 5, 8],
    [6, 37, 4, 6]
  ];
  const severityColors: Record<string, string> = {
    error: 'text-destructive/80',
    warn: 'text-amber-600/80',
    info: 'text-primary/80'
  };
  const sum = (counts: number[]) => counts.reduce((total, count) => total + count, 0);
  const maxVolume = Math.max(...volume.map(sum));
</script>

<Card.Root
  class="border-foreground/20 relative h-[33rem] lg:aspect-square lg:h-auto overflow-hidden p-0 shadow-none md:col-span-6 border ring-0"
>
  <div class="relative p-5 pb-0">
    <h2 class="text-secondary-foreground flex items-center gap-1.5 text-lg font-medium">Logs</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[86%] text-base leading-relaxed">
      Search and filter structured logs with service details, attributes, and trace context.
      <a
        href="/product/log-management"
        class="text-foreground inline-flex items-center text-base underline underline-offset-4"
        >Explore logs <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>
  <div class="logs-surface relative mt-4 overflow-hidden select-none">
    <div class="bg-card px-5">
      <div
        class="flex h-8 items-end gap-0.5"
        role="img"
        aria-label="Log volume over time, with warnings and errors rising towards the end"
      >
        {#each volume as bucket, i (i)}
          <div
            class="from-foreground/30 flex min-w-0 flex-1 flex-col overflow-hidden rounded-t-[2px] bg-linear-to-t to-transparent opacity-85"
            style="height:{(sum(bucket) / maxVolume) * 100}%"
          >
            {#each bucket as count, level (level)}
              {#if count}
                <div
                  class="min-h-px w-full"
                  style="flex:{count} 0 0; background:{volumeColors[level]}"
                ></div>
              {/if}
            {/each}
          </div>
        {/each}
      </div>
      <div class="bg-border -mx-5 h-px"></div>
    </div>
    <div class="relative z-20">
      <div
        class="border-foreground/10 bg-card text-secondary-foreground relative flex items-center gap-0 border-b px-3 py-2 text-xs tracking-wide uppercase"
      >
        <Label class="ml-2.5 w-20 shrink-0 text-[0.8rem] font-normal">Time</Label>
        <Label class="w-22 shrink-0 text-[0.8rem] font-normal">Severity</Label>
        <Label class="flex-1 text-[0.8rem] font-normal">Message</Label>
      </div>
    </div>
    <div class="bg-background relative h-[92%] overflow-hidden">
      <div class="logs-stream">
        {#each scrollingLogs as log, index (`${log.time}-${log.service}-${index}`)}
          <div class="relative flex items-start gap-0 border-b px-3 py-2 font-mono text-[0.8rem]">
            <div class="text-secondary-foreground ml-2.5 w-20 shrink-0 tabular-nums">
              {#each log.time.split(':') as segment, i}
                <span class={i === 2 ? 'text-muted-foreground/60' : ''}>{segment}</span>{i < 2
                  ? ':'
                  : ''}
              {/each}
            </div>

            <div class="w-22 shrink-0 pr-2">
              <span
                class={[
                  'inline-flex items-center gap-1.5 uppercase',
                  severityColors[log.severity] ?? 'text-muted-foreground'
                ]}
              >
                <IconCircleFilled aria-hidden="true" class="size-2 shrink-0" />
                {log.severity}
              </span>
            </div>

            <div class="flex min-w-0 flex-1 flex-col gap-1.5">
              <div class="text-secondary-foreground leading-relaxed break-words">
                {log.message}
              </div>
              <div class="flex flex-wrap gap-1">
                {#each log.attributes as attribute}
                  <Badge
                    variant="outline"
                    class="border-foreground/10 from-secondary h-6 max-w-full gap-0.5 rounded-md  bg-linear-to-t to-transparent px-1.5 py-[1px] text-[11px] font-normal inset-shadow-[0px_1px_--theme(--color-white)]"
                  >
                    <span class="text-muted-foreground truncate">{attribute.split(':')[0]}:</span>
                    <span class="text-foreground max-w-64 truncate">{attribute.split(':')[1]}</span>
                  </Badge>
                {/each}
                {#if log.service === 'payments'}
                  <a
                    href="/product/distributed-tracing"
                    class="text-primary ml-0.5 inline-flex h-6 items-center gap-1 text-[11px] font-medium underline-offset-4 hover:underline"
                  >
                    View related trace
                    <IconArrowUpRight class="size-3" />
                  </a>
                {/if}
              </div>
            </div>
          </div>
        {/each}
      </div>
    </div>
  </div>
  <div
    class="from-card pointer-events-none absolute inset-x-0 bottom-0 z-10 h-8 bg-linear-to-t to-transparent"
  ></div>
</Card.Root>
