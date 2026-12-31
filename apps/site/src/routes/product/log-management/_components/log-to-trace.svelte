<script lang="ts">
  import { resolve } from '$app/paths';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { IconArrowDown, IconArrowRight, IconCircleFilled } from '@tabler/icons-svelte';

  const total = 1842;
  const spans = [
    { name: 'POST /v1/checkout', depth: 0, start: 0, ms: 1842, failed: true },
    { name: 'inventory.reserve', depth: 1, start: 22, ms: 950, failed: false },
    { name: 'payments.confirm', depth: 1, start: 18, ms: 1804, failed: true },
    { name: 'postgres.pool.acquire', depth: 2, start: 20, ms: 1800, failed: true }
  ];
  const format = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`);
</script>

<section
  id="trace"
  aria-labelledby="trace-heading"
  class="relative scroll-mt-20 overflow-hidden py-14 md:py-20"
>
  <div
    class="mx-auto grid w-full max-w-6xl items-center gap-10 px-3 md:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16"
  >
    <div class="relative z-10 space-y-4">
      <h2 id="trace-heading" class="text-3xl font-medium tracking-tight text-balance lg:text-4xl">
        Go from the error to the request behind it.
      </h2>
      <p class="text-secondary-foreground text-lg leading-relaxed">
        When a log carries a trace ID, Orvo links it to the full request. Here, one click shows
        where checkout failed: 1.8 seconds spent waiting for a database connection.
      </p>
      <a
        href={resolve('/product/distributed-tracing')}
        class="text-foreground bg-muted hover:bg-muted/80 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-base font-medium transition-colors"
      >
        See distributed tracing <IconArrowRight class="size-4" aria-hidden="true" />
      </a>
    </div>

    <div class="relative">
      <Scribble
        size={[760, 520]}
        color="color-mix(in oklab, var(--color-crayon-1) 72%, white)"
        w={46}
        seed={2}
        class="absolute top-0 -right-[14%] w-[112%] max-w-none lg:-top-[26%]"
      />
      <div class="relative py-6 sm:px-6 sm:py-10">
        <div
          class="border-foreground/20 bg-background rounded-xl border px-4 py-3.5 font-mono text-[0.8rem] leading-5"
        >
          <p class="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span class="tabular-nums">14:29:49</span>
            <span class="text-destructive inline-flex items-center gap-1.5">
              <IconCircleFilled class="size-2" aria-hidden="true" /> ERROR
            </span>
            <span class="text-muted-foreground">payments-service</span>
          </p>
          <p class="mt-1.5 break-words">
            PostgreSQL connection acquisition timed out after 1800 ms
          </p>
        </div>

        <div class="flex h-11 items-center justify-center" aria-hidden="true">
          <IconArrowDown class="size-5" />
        </div>

        <div class="border-foreground/20 bg-background overflow-hidden rounded-xl border">
          <p class="flex justify-between border-b px-4 py-2.5 text-sm font-medium">
            cartlane-checkout <span class="tabular-nums">{format(total)}</span>
          </p>
          <ul class="divide-y font-mono text-[0.8rem]">
            {#each spans as span (span.name)}
              <li
                class={[
                  'grid items-center gap-x-4 gap-y-1.5 px-4 py-2.5 sm:grid-cols-[13rem_1fr]',
                  span.failed && 'bg-destructive/7 text-destructive'
                ]}
              >
                <span class="truncate" style="padding-left:{span.depth * 0.9}rem">{span.name}</span>
                <span class="flex items-center gap-3">
                  <span class="relative h-4 flex-1">
                    <span
                      class={[
                        'absolute inset-y-0 min-w-1 rounded-[3px]',
                        span.failed ? 'bg-destructive' : 'bg-primary'
                      ]}
                      style="left:{(span.start / total) * 100}%;width:{(span.ms / total) * 100}%"
                    ></span>
                  </span>
                  <span class="w-12 text-right tabular-nums">{format(span.ms)}</span>
                </span>
              </li>
            {/each}
          </ul>
        </div>
      </div>
    </div>
  </div>
</section>
