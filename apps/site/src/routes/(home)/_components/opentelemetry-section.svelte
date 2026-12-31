<script lang="ts">
  import { through, toPath, wobble } from '$lib/crayon/geometry';
  import Ink from '$lib/crayon/ink.svelte';
  import DotnetIcon from '$lib/assets/dotnet.svg';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { JavaIcon } from '@repo/components/icons/java';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PythonIcon } from '@repo/components/icons/python';
  import { RustIcon } from '@repo/components/icons/rust';
  import { IconArrowRight, IconArrowUpRight, IconCheck, IconCopy } from '@tabler/icons-svelte';

  const languages = [
    { label: 'Node.js', slug: 'nodejs', icon: NodejsIcon },
    { label: 'Python', slug: 'python', icon: PythonIcon },
    { label: 'Go', slug: 'go', icon: GolangIcon },
    { label: 'Java', slug: 'java', icon: JavaIcon },
    { label: '.NET', slug: 'dotnet', icon: null },
    { label: 'Rust', slug: 'rust', icon: RustIcon }
  ];

  // The same four settings for every language, as in the OpenTelemetry overview in the docs.
  const settings = [
    ['OTEL_EXPORTER_OTLP_PROTOCOL', 'http/protobuf'],
    ['OTEL_EXPORTER_OTLP_ENDPOINT', 'https://ingest.orvo.sh'],
    ['OTEL_EXPORTER_OTLP_HEADERS', 'Authorization=Bearer YOUR_INGESTION_KEY'],
    ['OTEL_SERVICE_NAME', 'checkout-api']
  ];
  let copied = $state(false);
  async function copy() {
    const quoted = settings.map(
      ([key, value]) => `${key}=${value.includes(' ') ? `"${value}"` : value}`
    );
    try {
      await navigator.clipboard.writeText(quoted.join('\n'));
      copied = true;
      setTimeout(() => (copied = false), 1600);
    } catch {
      copied = false;
    }
  }

  // Every language feeds the same line.
  const ROW = 56;
  const middle = (languages.length * ROW) / 2;
  const strands = languages.map((_, i) => {
    const y = ROW * (i + 0.5);
    return {
      color: `var(--color-crayon-${[1, 2, 4][i % 3]})`,
      d: toPath(
        wobble(
          through(
            [
              [6, y],
              [60, y],
              [120, y + (middle - y) * 0.45],
              [196, middle + (i - 2.5) * 8],
              [300, middle + (i - 2.5) * 8]
            ],
            10
          ),
          5 + i,
          1
        )
      )
    };
  });
</script>

<section id="opentelemetry" aria-labelledby="opentelemetry-heading" class="py-14 md:py-20">
  <div
    class="mx-auto grid w-full max-w-6xl items-center gap-6 px-3 md:gap-8 md:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14"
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
          Explore GitHub <IconArrowUpRight class="size-4" aria-hidden="true" />
        </a>
      </div>
    </div>
    <div class="flex items-center max-sm:flex-col max-sm:items-stretch max-sm:gap-5">
      <nav aria-label="Instrumentation guides" class="shrink-0">
        <ul class="max-sm:grid max-sm:grid-cols-2">
          {#each languages as language (language.slug)}
            <li style="height:{ROW}px" class="flex items-center">
              <a
                href={`/docs/opentelemetry/${language.slug}`}
                aria-label={`${language.label} instrumentation guide`}
                class="hover:bg-muted focus-visible:outline-ring -ml-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-base font-medium transition-colors focus-visible:outline-2"
              >
                <span class="flex w-9 shrink-0 items-center justify-center">
                  {#if language.icon}
                    <language.icon
                      class={language.slug === 'go'
                        ? 'h-7 w-9 object-contain'
                        : 'size-7 object-contain'}
                      alt=""
                    />
                  {:else}
                    <img
                      src={DotnetIcon}
                      alt=""
                      width="36"
                      height="28"
                      class="h-7 w-9 object-contain"
                    />
                  {/if}
                </span>
                {language.label}
              </a>
            </li>
          {/each}
        </ul>
      </nav>
      <div
        class="relative min-w-0 flex-1 max-sm:hidden"
        style="height:{languages.length * ROW}px"
        aria-hidden="true"
      >
        <!-- Runs on a little, so it tucks in behind the settings. -->
        <Ink
          viewBox="0 0 300 {languages.length * ROW}"
          stretch
          class="absolute inset-y-0 left-0 h-full w-[calc(100%+1rem)]"
        >
          {#each strands as s, i (i)}
            <path
              d={s.d}
              stroke={s.color}
              stroke-width="6.5"
              stroke-linecap="round"
              vector-effect="non-scaling-stroke"
            />
          {/each}
        </Ink>
      </div>
      <div
        class="border-foreground/20 bg-card relative shrink-0 rounded-xl border shadow-[0_18px_50px_-26px_rgba(16,23,34,0.3)] sm:w-80"
      >
        <div class="border-border flex items-center justify-between border-b py-1.5 pr-1.5 pl-4">
          <span class="text-muted-foreground font-mono text-xs">.env</span>
          <button
            type="button"
            onclick={copy}
            aria-label={copied ? 'Copied' : 'Copy settings'}
            class="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-ring grid size-8 place-items-center rounded-md transition-colors focus-visible:outline-2"
          >
            {#if copied}<IconCheck class="size-4" />{:else}<IconCopy class="size-4" />{/if}
          </button>
        </div>
        <dl class="space-y-3 px-4 py-4 font-mono text-xs leading-5">
          {#each settings as [key, value] (key)}
            <div>
              <dt class="text-muted-foreground">{key}</dt>
              <dd class="text-foreground font-medium break-words">{value}</dd>
            </div>
          {/each}
        </dl>
      </div>
    </div>
  </div>
</section>
