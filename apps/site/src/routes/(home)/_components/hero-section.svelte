<script lang="ts">
  import DashboardTraceScreenshot from '$lib/assets/dashboard-trace-screenshot.png';
  import { track } from '@repo/analytics';
  import AgentSetupButton from '@repo/components/ui/agent-setup-button';
  import { Button } from '@repo/components/ui/button';
  import { PixelBackground } from '@repo/components/ui/pixel-background';
  import { IconAsterisk, IconChevronRight } from '@tabler/icons-svelte';

  const setupPrompt =
    'Set up Orvo observability in this project. Read https://orvo.sh/SKILL.md and follow its instructions.';

  const heroHighlights = ['No card required', 'Open source', 'OpenTelemetry native'];
</script>

<section
  class="via-secondary/70 border-foreground/15 to-background from-secondary border-foreground/20 relative flex w-full flex-col items-center justify-center overflow-hidden border-b bg-linear-to-t"
>
  <div class="relative flex w-full max-w-6xl flex-col gap-10 px-3 pt-24 md:gap-16 md:px-6 md:pt-28">
    <div class="relative flex flex-col">
      <h1 class="mt-5 max-w-3xl text-4xl text-balance sm:text-5xl lg:text-6xl">
        Make sense of production.
      </h1>
      <p class="text-secondary-foreground mt-3 mb-7 max-w-4xl text-lg leading-relaxed text-balance">
        Bring your telemetry and infrastructure monitoring together. Understand how your systems
        behave, detect issues and investigate with Scout AI.
      </p>

      <div class="z-10 flex flex-col items-center gap-3 *:w-full sm:flex-row sm:*:w-fit">
        <Button
          variant="default"
          href="https://app.orvo.sh/sign-up"
          onclick={() => track('signup_clicked', { placement: 'hero' })}
          size="lg"
          >Start free trial
          <IconChevronRight data-slot="button-icon" />
        </Button>
        <AgentSetupButton prompt={setupPrompt} />
      </div>

      <p class="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-0.5 gap-y-1 text-sm">
        <IconAsterisk class="text-muted-foreground size-3" />
        <span>no card required</span>
      </p>

      <div class="relative mt-16 md:mt-20">
        <PixelBackground
          colorScale={[0.5, 0.72, 1]}
          class="hero-pixels text-highlight"
          density={0.8}
          maxOpacity={0.55}
          valleyOffset={-1}
          accentRatio={0.3}
          vShapeIntensity={0}
          fadeStart={-1}
          fadeEnd={0}
        />
        <img
          src={DashboardTraceScreenshot}
          class="border-foreground/20 relative z-10 w-full rounded-xl rounded-b-none border border-b-0"
          alt="Cartlane checkout trace with three pinned dashboards and Scout AI investigating an exhausted payment database connection pool"
          width="2160"
          height="1230"
        />
      </div>
    </div>
  </div>
</section>

<style>
  :global(.hero-pixels) {
    inset-inline: -15%;
    top: -18%;
    bottom: 0;
    width: 130%;
    mask-image: radial-gradient(ellipse at center, black 35%, transparent 72%);
  }
</style>
