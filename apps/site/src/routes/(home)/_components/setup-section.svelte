<script lang="ts">
  import DotnetIcon from '$lib/assets/dotnet.svg';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PythonIcon } from '@repo/components/icons/python';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { JavaIcon } from '@repo/components/icons/java';
  import { RustIcon } from '@repo/components/icons/rust';
  import { Button } from '@repo/components/ui/button';
  import { Card } from '@repo/components/ui/card';
  import { PixelBackground } from '@repo/components/ui/pixel-background';
  import { IconArrowRight, IconCheck, IconCopy, IconSettingsFilled } from '@tabler/icons-svelte';

  const languages = [
    { label: 'Node.js', slug: 'nodejs', icon: NodejsIcon },
    { label: 'Python', slug: 'python', icon: PythonIcon },
    { label: 'Go', slug: 'go', icon: GolangIcon },
    { label: 'Java', slug: 'java', icon: JavaIcon },
    { label: '.NET', slug: 'dotnet', icon: null },
    { label: 'Rust', slug: 'rust', icon: RustIcon }
  ];
  const configuration = [
    { key: 'OTEL_SERVICE_NAME', value: 'checkout-api' },
    { key: 'OTEL_EXPORTER_OTLP_PROTOCOL', value: 'http/protobuf' },
    { key: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'https://ingest.orvo.sh' },
    { key: 'OTEL_EXPORTER_OTLP_HEADERS', value: 'Authorization=Bearer YOUR_INGESTION_KEY' }
  ];
  let copied = $state(false);
</script>

<section class="bg-background pt-24 pb-16 md:pt-32 md:pb-24">
  <div
    class="mx-auto grid max-w-6xl gap-10 px-3 md:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-12"
  >
    <div>
      <h2 class="max-w-2xl text-3xl font-medium tracking-tight text-balance lg:text-4xl">
        And the best part? Getting started is easy.
      </h2>
      <p class="text-secondary-foreground mt-3 max-w-150 text-lg leading-relaxed">
        Already using OpenTelemetry? Point your exporter at Orvo. Starting fresh? We've got guides
        to instrument your app in your favourite language.
      </p>
      <nav aria-label="OpenTelemetry language guides" class="mt-5 flex flex-wrap gap-2">
        {#each languages as language (language.slug)}
          <a
            href={`/docs/opentelemetry/${language.slug}`}
            class="text-foreground bg-highlight/30 hover:bg-highlight/50 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-base underline-offset-4 transition-colors"
          >
            {#if language.icon}
              <language.icon class="size-4" alt="" />
            {:else}
              <img src={DotnetIcon} alt="" class="size-4" width="16" height="16" />
            {/if}
            {language.label}
            <IconArrowRight class="size-3.5" aria-hidden="true" />
          </a>
        {/each}
      </nav>
    </div>
    <div class="relative isolate min-w-0" data-testid="telemetry-setup-preview">
      <PixelBackground
        colorScale={[0.5, 0.72, 1]}
        class="inset-auto top-0 right-0 -z-10 h-48 w-2/3 -scale-y-100 text-yellow-500"
        density={0.8}
        maxOpacity={0.18}
        valleyOffset={0}
        vShapeIntensity={0}
        fadeStart={0}
        fadeEnd={1}
      />
      <Card class="bg-card relative z-10 gap-0 overflow-hidden p-0 shadow-none">
        <div class="bg-card flex items-center justify-between py-2 pr-2 pl-4">
          <span class="text-muted-foreground flex items-center gap-2 text-xs">
            <IconSettingsFilled class="size-3.5" aria-hidden="true" />
            <span class="text-foreground font-mono">.env</span>
          </span>
          <Button
            variant="secondary"
            size="sm"
            onclick={async () => {
              await navigator.clipboard.writeText(
                configuration
                  .map(({ key, value }) => `${key}=${value.includes(' ') ? `"${value}"` : value}`)
                  .join('\n')
              );
              copied = true;
            }}
            >{#if copied}<IconCheck data-slot="button-icon" />{:else}<IconCopy
                data-slot="button-icon"
              />{/if}Copy</Button
          >
        </div>
        <div class="overflow-x-auto pb-4 font-mono text-[11px] leading-8 sm:text-xs">
          <div class="flex min-w-max pr-5 whitespace-nowrap">
            <span
              class="text-muted-foreground/40 w-10 shrink-0 pr-3 text-right select-none"
              aria-hidden="true">1</span
            >
            <span class="text-emerald-700 dark:text-emerald-400"># OpenTelemetry configuration</span
            >
          </div>
          {#each configuration as line, index (line.key)}
            <div
              class={line.key === 'OTEL_EXPORTER_OTLP_ENDPOINT'
                ? 'bg-primary/5 flex min-w-max pr-5 whitespace-nowrap'
                : 'flex min-w-max pr-5 whitespace-nowrap'}
            >
              <span
                class="text-muted-foreground/40 w-10 shrink-0 pr-3 text-right select-none"
                aria-hidden="true">{index + 2}</span
              >
              <span
                ><span class="text-secondary-foreground">{line.key}</span><span
                  class="text-muted-foreground">=</span
                ><span
                  class={line.key === 'OTEL_EXPORTER_OTLP_ENDPOINT'
                    ? 'text-primary'
                    : 'text-muted-foreground'}
                  >{line.key === 'OTEL_EXPORTER_OTLP_HEADERS'
                    ? '"Authorization=Bearer ing_11ar••••••••••••"'
                    : line.value}</span
                ></span
              >
            </div>
          {/each}
        </div>
      </Card>
    </div>
  </div>
</section>
