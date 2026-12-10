<script lang="ts">
  import AiMonitoringScreenshot from '$lib/assets/dashboard-ai-llm-monitoring-screenshot.png';
  import ApiMonitoringScreenshot from '$lib/assets/dashboard-api-monitoring-screenshot.png';
  import InfrastructureMonitoringScreenshot from '$lib/assets/dashboard-infrastructure-monitoring-screenshot.png';
  import { PixelBackground } from '@repo/components/ui/pixel-background';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const dashboards = [
    {
      position: 'infrastructure',
      image: InfrastructureMonitoringScreenshot,
      height: 1266,
      alt: 'Infrastructure dashboard showing host health, CPU, memory, and network usage'
    },
    {
      position: 'ai',
      image: AiMonitoringScreenshot,
      height: 1140,
      alt: 'AI dashboard showing model requests, token consumption, and generation latency'
    },
    {
      position: 'api',
      image: ApiMonitoringScreenshot,
      height: 1140,
      alt: 'API dashboard showing requests, error rate, latency, and endpoint performance'
    }
  ];
</script>

<section
  id="dashboards"
  aria-labelledby="dashboards-heading"
  class="overflow-hidden py-14 md:py-20"
>
  <div class="mx-auto flex w-full max-w-6xl flex-col gap-10 px-3 md:gap-12 md:px-6">
    <div class="space-y-3 text-center">
      <h2
        id="dashboards-heading"
        class="mx-auto max-w-3xl text-3xl font-medium tracking-tight text-balance lg:text-4xl"
      >
        Dashboards that work the way you do.
      </h2>
      <p class="text-secondary-foreground mx-auto max-w-150 text-lg leading-relaxed">
        Not every application needs the same dashboard. Start with a template or build your own for
        application performance, infrastructure, or AI workloads.
      </p>
      <div class="flex justify-center pt-1">
        <a
          href="/docs/product/dashboards"
          class="text-foreground bg-muted hover:bg-muted/80 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-base font-medium transition-colors"
        >
          Explore dashboards
          <IconArrowRight class="size-4" aria-hidden="true" />
        </a>
      </div>
    </div>

    <div class="dashboard-showcase relative">
      <PixelBackground
        colorScale={[0.5, 0.72, 1]}
        class="dashboard-pixels text-yellow-500"
        density={0.8}
        maxOpacity={0.55}
        valleyOffset={-1}
        vShapeIntensity={0}
        fadeStart={-1}
        fadeEnd={0}
      />
      {#each dashboards as dashboard (dashboard.position)}
        <figure
          class="dashboard-preview border-foreground/20 bg-card absolute overflow-hidden rounded-xl border"
          class:preview-api={dashboard.position === 'api'}
          class:preview-infrastructure={dashboard.position === 'infrastructure'}
          class:preview-ai={dashboard.position === 'ai'}
        >
          <img
            src={dashboard.image}
            alt={dashboard.alt}
            width="1800"
            height={dashboard.height}
            loading="lazy"
            class="block h-auto w-full"
          />
        </figure>
      {/each}
    </div>
  </div>
</section>

<style>
  .dashboard-showcase {
    /* Align the rotated outer bottom corners with the hero's content edges. */
    width: calc(100% / 0.8563);
    margin-left: calc(-100% * 0.07336 / 0.8563);
    aspect-ratio: 1.65;
  }

  .dashboard-preview {
    width: 62%;
  }

  :global(.dashboard-pixels) {
    inset-inline: -15%;
    width: 130%;
    mask-image: radial-gradient(ellipse at center, black 35%, transparent 72%);
  }

  .preview-api {
    z-index: 2;
    top: 0;
    left: 16%;
    width: 68%;
  }

  .preview-infrastructure {
    top: 27%;
    left: 4%;
    transform: rotate(-8deg);
  }

  .preview-ai {
    top: 27%;
    right: 4%;
    transform: rotate(8deg);
  }

  @media (max-width: 639px) {
    .dashboard-showcase {
      width: calc(100% / 1.1168);
      margin-left: calc(100% * 0.05642 / 1.1168);
      aspect-ratio: 1.1;
    }

    .dashboard-preview {
      width: 81%;
    }

    .preview-api {
      left: 4%;
      width: 92%;
    }

    .preview-infrastructure {
      top: 29%;
      left: -10%;
    }

    .preview-ai {
      top: 29%;
      right: -10%;
    }
  }
</style>
