<script lang="ts">
  /* eslint-disable svelte/no-navigation-without-resolve -- external URLs are data-driven */
  import { resolve } from '$app/paths';
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';

  import { IconExternalLink } from '@tabler/icons-svelte';

  const links = [
    {
      label: 'Product',
      items: [
        { label: 'Pricing', href: '/pricing', external: false },
        { label: 'Roadmap', href: 'https://feedback.orvo.sh/roadmap', external: true }
      ]
    },
    {
      label: 'Telemetry',
      items: [
        { label: 'Logs', href: '/docs/product/logs', external: false },
        { label: 'Traces', href: '/docs/product/traces', external: false },
        { label: 'Metrics', href: '/docs/product/metrics', external: false },
        { label: 'Heartbeats', href: '/docs/product/heartbeats', external: false }
      ]
    },
    {
      label: 'Resources',
      items: [
        { label: 'Documentation', href: '/docs', external: false },
        { label: 'Sign in', href: 'https://app.orvo.sh/sign-in', external: true },
        { label: 'Create account', href: 'https://app.orvo.sh/sign-up', external: true }
      ]
    },
    {
      label: 'Legal',
      items: [
        {
          label: 'Terms of service',
          href: '/legal/[page]',
          page: 'terms-of-service',
          external: false
        },
        { label: 'Privacy policy', href: '/legal/[page]', page: 'privacy-policy', external: false },
        { label: 'DPA', href: '/legal/[page]', page: 'dpa', external: false }
      ]
    }
  ] as const;
</script>

<footer class="bg-muted text-foreground border-foreground/20 relative border-t">
  <div class="mx-auto grid max-w-6xl gap-10 px-3 py-12 sm:px-6 md:grid-cols-[1.3fr_2fr] md:py-16">
    <div class="max-w-sm">
      <a href={resolve('/')} aria-label="Orvo home" class="inline-flex items-center gap-3">
        <OrvoLogo class="size-10" />
        <span class="text-lg font-medium tracking-tight">Orvo</span>
      </a>
      <p class="text-muted-foreground mt-4 text-sm leading-relaxed">
        Logs, metrics, traces, and infrastructure monitoring via OpenTelemetry.
      </p>
    </div>

    <div class="grid grid-cols-2 gap-8 lg:grid-cols-4">
      {#each links as group (group.label)}
        <div>
          <p class="text-sm font-medium">{group.label}</p>
          <ul class="mt-4 space-y-3">
            {#each group.items as item (item.label)}
              <li>
                {#if item.external}
                  <a
                    href={item.href}
                    data-analytics-signup={item.label === 'Create account' ? 'footer' : undefined}
                    target="_blank"
                    rel="noreferrer"
                    class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
                  >
                    {item.label}
                    <IconExternalLink class="size-3" />
                  </a>
                {:else}
                  <a
                    href={'page' in item
                      ? resolve('/legal/[page]', { page: item.page })
                      : resolve(item.href)}
                    class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
                  >
                    {item.label}
                  </a>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  </div>

  <div>
    <div
      class="text-muted-foreground mx-auto flex max-w-6xl justify-center px-3 py-5 text-center text-xs sm:px-6"
    >
      <p>© {new Date().getFullYear()} Sopeasy, LLC</p>
    </div>
  </div>
</footer>
