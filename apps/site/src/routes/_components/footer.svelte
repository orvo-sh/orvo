<script lang="ts">
  /* eslint-disable svelte/no-navigation-without-resolve -- external URLs are data-driven */
  import { resolve } from '$app/paths';
  import { track } from '@repo/analytics';
  import OrvoLogoTrimmed from '$lib/brand/orvo-logo-trimmed.webp';
  import { DEMO_URL } from '$lib/demo';
  import { products } from '$lib/products';

  import { IconExternalLink } from '@tabler/icons-svelte';

  const links = [
    {
      label: 'Product',
      items: [
        ...products.map(({ slug, title }) => ({
          label: title,
          href: `/product/${slug}` as const,
          external: false as const
        })),
        { label: 'Pricing', href: '/pricing', external: false },
        { label: 'Demo', href: DEMO_URL, external: false, app: true }
      ]
    },
    {
      label: 'Resources',
      items: [
        { label: 'Documentation', href: '/docs', external: false },
        { label: 'Blog', href: '/blog', external: false },
        { label: 'Sign in', href: 'https://app.orvo.sh/sign-in', external: false, app: true },
        {
          label: 'Create account',
          href: 'https://app.orvo.sh/sign-up',
          external: false,
          app: true
        },
        { label: 'Roadmap', href: 'https://feedback.orvo.sh/roadmap', external: true },
        { label: 'Changelog', href: 'https://feedback.orvo.sh/updates', external: true }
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

<footer class="bg-crayon-wash text-foreground relative">
  <div class="mx-auto grid max-w-6xl gap-10 px-3 py-12 sm:px-6 md:grid-cols-[1.3fr_2fr] md:py-16">
    <div class="max-w-sm">
      <a href={resolve('/')} aria-label="Orvo home" class="inline-flex items-center gap-3">
        <!-- The logo without the grey that spills past its outline, which shows on a coloured footer. -->
        <img
          src={OrvoLogoTrimmed}
          alt="Orvo logo"
          width="304"
          height="212"
          class="size-10 object-contain"
        />
        <span class="text-lg font-medium tracking-tight">Orvo</span>
      </a>
      <p class="text-muted-foreground mt-4 text-sm leading-relaxed">
        © {new Date().getFullYear()} Sopeasy, LLC
      </p>
    </div>

    <div class="grid grid-cols-2 gap-8 lg:grid-cols-4">
      {#each links as group (group.label)}
        <div class:col-span-2={group.label === 'Product'}>
          <p class="text-sm font-medium">{group.label}</p>
          <ul
            class={group.label === 'Product'
              ? 'mt-4 grid grid-cols-2 gap-x-4 gap-y-3'
              : 'mt-4 space-y-3'}
          >
            {#each group.items as item (item.label)}
              <li>
                <a
                  href={item.external || 'app' in item
                    ? item.href
                    : 'page' in item
                      ? resolve('/legal/[page]', { page: item.page })
                      : resolve(item.href)}
                  onclick={item.label === 'Create account'
                    ? () => track('signup_clicked', { placement: 'footer' })
                    : item.label === 'Demo'
                      ? () => track('demo_clicked', { placement: 'footer' })
                      : undefined}
                  target={item.external ? '_blank' : undefined}
                  rel={item.external ? 'noreferrer' : undefined}
                  class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
                >
                  {item.label}
                  {#if item.external}
                    <IconExternalLink class="size-3" />
                  {/if}
                </a>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  </div>
</footer>
