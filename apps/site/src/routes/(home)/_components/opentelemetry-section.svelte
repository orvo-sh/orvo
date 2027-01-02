<script lang="ts">
  import DotnetIcon from '$lib/assets/dotnet.svg';
  import { GitHubIcon } from '@repo/components/icons/github';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { JavaIcon } from '@repo/components/icons/java';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PythonIcon } from '@repo/components/icons/python';
  import { RustIcon } from '@repo/components/icons/rust';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight, IconArrowUpRight } from '@tabler/icons-svelte';

  const languages = [
    { label: 'Node.js', slug: 'nodejs', icon: NodejsIcon },
    { label: 'Python', slug: 'python', icon: PythonIcon },
    { label: 'Go', slug: 'go', icon: GolangIcon },
    { label: 'Java', slug: 'java', icon: JavaIcon },
    { label: '.NET', slug: 'dotnet', icon: null },
    { label: 'Rust', slug: 'rust', icon: RustIcon }
  ];
</script>

<section id="opentelemetry" aria-labelledby="opentelemetry-heading" class="py-14 md:py-20">
  <div
    class="mx-auto grid w-full max-w-6xl items-center gap-6 px-3 md:gap-8 md:px-6 lg:grid-cols-2 lg:gap-16"
  >
    <div class="space-y-4">
      <h2
        id="opentelemetry-heading"
        class="max-w-xl text-3xl font-medium tracking-tight text-balance lg:text-4xl"
      >
        Open source. Open standards.
      </h2>
      <p class="text-secondary-foreground max-w-xl text-lg leading-relaxed">
        Built on OpenTelemetry and developed in the open. Keep your existing instrumentation,
        inspect the source code, and send your telemetry through standard OTLP without proprietary
        SDKs.
      </p>
      <div class="flex flex-wrap items-center gap-2.5 pt-1">
        <a
          href="/docs/opentelemetry/overview"
          class="text-foreground bg-muted hover:bg-muted/80 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-base font-medium transition-colors"
        >
          Explore OpenTelemetry <IconArrowRight class="size-4" aria-hidden="true" />
        </a>
        <a
          href="https://github.com/orvo-sh/orvo"
          target="_blank"
          rel="noreferrer"
          class="text-foreground bg-muted hover:bg-muted/80 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-base font-medium transition-colors"
        >
          <GitHubIcon alt="" class="size-4" />
          Explore GitHub <IconArrowUpRight class="size-4" aria-hidden="true" />
        </a>
      </div>
    </div>
    <nav aria-label="Instrumentation guides">
      <ul class="grid grid-cols-2 gap-3">
        {#each languages as language (language.slug)}
          <li>
            <a
              href={`/docs/opentelemetry/${language.slug}`}
              aria-label={`${language.label} instrumentation guide`}
              class="focus-visible:outline-ring group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              <Card
                class="border-foreground/20 flex-row items-center gap-2 px-2 py-3.5 text-base font-medium shadow-none motion-safe:transition-colors sm:gap-3 sm:px-3 border ring-0 group-hover:border-foreground/25"
              >
                <span class="flex size-9 shrink-0 items-center justify-center">
                  {#if language.icon}
                    <language.icon
                      class={language.slug === 'go'
                        ? 'h-7 w-9 object-contain'
                        : 'size-7 object-contain'}
                      alt=""
                    />
                  {:else}
                    <span class="grid size-7 place-items-center rounded-md bg-[#512BD4]">
                      <img
                        src={DotnetIcon}
                        alt=""
                        width="22"
                        height="22"
                        class="size-5.5 brightness-0 invert"
                      />
                    </span>
                  {/if}
                </span>
                {language.label}
                <span
                  class="bg-secondary *:*flex ml-auto flex size-8 items-center justify-center rounded-full"
                >
                  <IconArrowRight
                    class="text-muted-foreground group-hover:text-foreground size-4 shrink-0"
                    aria-hidden="true"
                  />
                </span>
              </Card>
            </a>
          </li>
        {/each}
      </ul>
    </nav>
  </div>
</section>
