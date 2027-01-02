<script lang="ts">
  import Scribble from '$lib/crayon/scribble.svelte';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowUpRight } from '@tabler/icons-svelte';
  import { failedCheckout } from '../../_components/app-ui/spans';
  import Waterfall from '../../_components/app-ui/waterfall.svelte';
  import SectionIntro from '../../_components/section-intro.svelte';

  // The spans on the way down to the failure, and one that was fine.
  const path = ['request', 'resolve', 'checkout', 'payment', 'pool', 'inventory', 'stock'];
  const spans = failedCheckout.filter(({ id }) => path.includes(id));
</script>

<section id="trace" aria-labelledby="trace-heading" class="scroll-mt-20 py-14 md:py-20">
  <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
    <SectionIntro id="trace-heading" title="Go from an error to the request behind it.">
      When a log carries a trace ID, Orvo links it to the full request. Here, the trace shows that
      checkout spent 1.8 seconds waiting for a database connection.
    </SectionIntro>

    <Card
      class="border-foreground/20 relative mt-9 gap-0 overflow-hidden border p-0 shadow-none ring-0"
    >
      <Scribble
        size={[760, 520]}
        color="color-mix(in oklab, var(--color-crayon-1) 72%, white)"
        w={46}
        seed={2}
        class="absolute -top-[46%] -right-[10%] w-[88%] md:-top-[38%] md:w-[46%]"
      />
      <div class="relative p-4 md:p-6 md:pb-5">
        <div
          class="border-foreground/10 bg-background overflow-hidden rounded-xl border md:max-w-2xl"
        >
          <div
            class="bg-destructive/8 flex flex-wrap items-start gap-x-5 gap-y-1 px-4 py-3 font-mono text-xs"
          >
            <span class="text-secondary-foreground mt-0.5 tabular-nums">14:29:49</span>
            <span class="text-destructive/75 mt-0.5 flex items-center gap-1.5 font-sans">
              <span class="size-2 rounded-full bg-current" aria-hidden="true"></span>ERROR
            </span>
            <span class="min-w-0 flex-1 basis-64">
              <span class="text-secondary-foreground block leading-relaxed"
                >PostgreSQL connection acquisition timed out after 1800 ms</span
              >
              <span class="text-primary mt-1 inline-flex items-center gap-1 font-sans font-medium">
                View related trace <IconArrowUpRight class="size-3" aria-hidden="true" />
              </span>
            </span>
          </div>
        </div>
      </div>
      <div class="relative px-4 md:px-6">
        <div
          class="border-foreground/10 bg-background overflow-hidden rounded-xl rounded-b-none border border-b-0"
        >
          <Waterfall {spans} total={failedCheckout[0]!.ms} selected="pool" />
        </div>
      </div>
    </Card>
  </div>
</section>
