<script lang="ts">
  import ScoutChatScreenshot from '$lib/assets/scout-chat-screenshot.png';
  import Fringe from '$lib/crayon/fringe.svelte';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import ScoutCapabilities from './scout-capabilities.svelte';
</script>

<section id="scout" class="bg-crayon-wash relative my-16 overflow-x-clip pb-14 md:my-24 md:pb-20">
  <Fringe side="bottom" seed={8} color="var(--color-crayon-wash)" />
  <div class="relative z-10 pt-14 pb-6 md:pt-20 md:pb-8">
    <div class="relative z-10 mx-auto w-full max-w-6xl px-3 md:px-6">
      <div class="mx-auto max-w-200 text-center">
        <div class="space-y-3">
          <h2 class="text-3xl font-medium tracking-tight text-balance lg:text-4xl">
            Ask Scout AI why checkout is failing.
          </h2>
          <p class="text-secondary-foreground text-lg leading-relaxed">
            Scout AI investigates your telemetry to help you understand what's happening and why.
            Ask a question, explore the evidence, and follow the investigation wherever it leads.
          </p>
        </div>
      </div>

      <div class="relative mx-auto mt-10 pb-8 md:mt-14 md:pb-10">
        <!-- On phones the full window is too small to read, so frame the conversation instead. -->
        <div
          class="border-foreground/20 bg-card relative overflow-hidden rounded-xl border shadow-[0_24px_60px_-26px_rgba(16,23,34,0.35)]"
        >
          <img
            src={ScoutChatScreenshot}
            alt="Scout AI investigates a checkout error spike, compares latency and database connections, and recommends rolling back the payments deployment"
            width="2160"
            height="1230"
            loading="lazy"
            class="relative h-auto w-full max-w-none max-sm:left-[-55%] max-sm:w-[180%]"
          />
        </div>
      </div>

      <ScoutCapabilities />

      <div class="flex justify-center pt-8 md:pt-10">
        <a
          href="/docs/product/scout"
          class="text-foreground bg-background/70 hover:bg-background inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-base font-medium transition-colors"
        >
          Learn more about Scout AI
          <IconArrowRight class="size-4" aria-hidden="true" />
        </a>
      </div>
    </div>
  </div>
</section>
