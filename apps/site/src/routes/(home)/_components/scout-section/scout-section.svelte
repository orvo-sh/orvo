<script lang="ts">
  import ScoutChatScreenshot from '$lib/assets/scout-chat-screenshot.png';
  import { PixelBackground } from '@repo/components/ui/pixel-background';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import ScoutCapabilities from './scout-capabilities.svelte';

  const transitionHeight = 640;
</script>

<section id="scout" class="relative pb-14 md:pb-20">
  <div class="border-border relative z-10 border-t pt-14 pb-6 md:pt-20 md:pb-8">
    <div class="relative z-10 mx-auto w-full max-w-6xl px-3 md:px-6">
      <div class="mx-auto max-w-200 text-center">
        <div class="space-y-3">
          <h2 class="text-3xl font-medium tracking-tight text-balance lg:text-4xl">
            Ask Scout AI why checkout is failing.
          </h2>
          <p class="text-secondary-foreground text-lg leading-relaxed">
            Scout AI investigates your telemetry to help you understand what's happening and why.
            Ask a question, explore the evidence, and follow the investigation wherever it leads
          </p>
        </div>
      </div>

      <div class="relative mx-auto mt-10 pb-8 md:mt-14 md:pb-10">
        <img
          src={ScoutChatScreenshot}
          alt="Scout AI investigates a checkout error spike, compares latency and database connections, and recommends rolling back the payments deployment"
          width="2160"
          height="1230"
          loading="lazy"
          class="border-foreground/15 bg-card h-auto w-full rounded-xl border"
        />
      </div>

      <ScoutCapabilities />

      <div class="flex justify-center pt-8 md:pt-10">
        <a
          href="/docs/product/scout"
          class="text-foreground bg-background before:bg-highlight/30 hover:before:bg-highlight/50 relative isolate inline-flex items-center gap-2 rounded-md px-2 text-base underline-offset-4 before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:transition-colors"
        >
          Learn more about Scout AI
          <IconArrowRight class="size-4" aria-hidden="true" />
        </a>
      </div>
    </div>
  </div>
  <div class="pointer-events-none absolute inset-0">
    <div class="bg-muted absolute inset-x-0 top-0" style={`bottom: ${transitionHeight}px`}></div>
    <PixelBackground
      colorScale={[0.5, 0.72, 1]}
      class="text-muted"
      ditherTransition
      varySquareSize
      upwardSpread="full"
      {transitionHeight}
      pixelDensity={1.6}
      colorVariance={1.2}
      darkPixelRatio={0.45}
      animationSpeed={1.5}
    />
  </div>
</section>
