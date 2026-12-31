<script lang="ts">
  import DashboardTraceScreenshot from '$lib/assets/dashboard-trace-screenshot.png';
  import Ribbon from '$lib/crayon/ribbon.svelte';
  import { track } from '@repo/analytics';
  import AgentSetupButton from '@repo/components/ui/agent-setup-button';
  import { Button } from '@repo/components/ui/button';
  import { IconAsterisk, IconChevronRight } from '@tabler/icons-svelte';

  const setupPrompt =
    'Set up Orvo observability in this project. Read https://orvo.sh/SKILL.md and follow its instructions.';

  const heroHighlights = ['No card required', 'Open source', 'OpenTelemetry native'];
</script>

<section
  class="via-secondary/70 border-foreground/15 to-background from-secondary border-foreground/20 relative flex w-full flex-col items-center justify-center overflow-hidden border-b bg-linear-to-t"
>
  <!-- One ribbon runs behind the product. Everything under it is coloured in. -->
  <Ribbon
    reveal
    size={[1440, 1090]}
    knots={[
      [2700, 330],
      [2200, 420],
      [1800, 350],
      [1520, 372],
      [1290, 424],
      [1150, 416],
      [1010, 368],
      [962, 280],
      [998, 192],
      [1085, 158],
      [1172, 192],
      [1208, 280],
      [1166, 372],
      [1040, 460],
      [800, 560],
      [420, 600],
      [200, 560],
      [40, 540],
      [-160, 590],
      [-500, 540],
      [-1300, 600]
    ]}
    ground={[
      [2700, 330],
      [2200, 420],
      [1800, 350],
      [1520, 372],
      [1290, 424],
      [1150, 420],
      [1040, 460],
      [800, 560],
      [420, 600],
      [200, 560],
      [40, 540],
      [-160, 590],
      [-500, 540],
      [-1300, 600]
    ]}
    class="absolute top-0 left-1/2 -translate-x-1/2 max-lg:hidden"
  />
  <Ribbon
    reveal
    w={17}
    size={[390, 1000]}
    knots={[
      [1500, 400],
      [700, 470],
      [450, 478],
      [350, 496],
      [262, 526],
      [190, 576],
      [80, 592],
      [-60, 572],
      [-800, 610]
    ]}
    ground={[
      [1500, 400],
      [700, 470],
      [450, 478],
      [350, 496],
      [262, 526],
      [190, 576],
      [80, 592],
      [-60, 572],
      [-800, 610]
    ]}
    class="absolute top-0 left-1/2 -translate-x-1/2 lg:hidden"
  />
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
          variant="ink"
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
        <img
          src={DashboardTraceScreenshot}
          class="border-foreground/20 relative z-10 w-full rounded-xl rounded-b-none border border-b-0 shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
          alt="Cartlane checkout trace with three pinned dashboards and Scout AI investigating an exhausted payment database connection pool"
          width="2160"
          height="1230"
        />
      </div>
    </div>
  </div>
</section>
