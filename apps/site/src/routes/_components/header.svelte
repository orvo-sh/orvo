<script lang="ts">
  import { cn } from '@repo/components';
  import { GitHubIcon } from '@repo/components/icons/github';
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { Button, buttonVariants } from '@repo/components/ui/button';
  import * as NavigationMenu from '@repo/components/ui/navigation-menu';
  import * as Sheet from '@repo/components/ui/sheet';
  import { IconExternalLink, IconMenu, IconX } from '@tabler/icons-svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  const productFeatures = [
    {
      href: '/docs/product/traces',
      title: 'Distributed tracing',
      content: 'Follow requests across services and dependencies.'
    },
    {
      href: '/docs/product/logs',
      title: 'Log management',
      content: 'Search, filter, and investigate application logs.'
    },
    {
      href: '/docs/product/metrics',
      title: 'Metrics monitoring',
      content: 'Track performance, errors, and system health.'
    },
    {
      href: '/docs/product/alerts',
      title: 'Alerting',
      content: 'Get notified when your telemetry crosses a threshold.'
    },
    {
      href: '/docs/product/heartbeats',
      title: 'Heartbeat monitoring',
      content: 'Know when jobs and processes miss a check-in.'
    },
    {
      href: '/#scout',
      title: 'Scout AI',
      content: 'Ask questions and investigate your telemetry.'
    },
    {
      href: '/docs/integrations/mcp',
      title: 'MCP',
      content: 'Give your AI agent read-only access to Orvo telemetry.'
    }
  ];

  let mobileSheetOpen = $state(false);
  let scrollY = $state(0);
</script>

<svelte:window bind:scrollY />

<header
  class="border-border bg-background fixed top-0 z-30 w-full border-b {scrollY > 55
    ? 'lg:border-border'
    : 'lg:border-transparent'}"
>
  <div
    class="relative mx-auto flex max-w-6xl items-center justify-between px-3 py-2 sm:px-6 sm:py-3 lg:py-4"
  >
    <a href="/">
      <OrvoLogo class="size-10" />
    </a>

    <NavigationMenu.Root class="absolute left-1/2 hidden -translate-x-1/2 lg:flex">
      <NavigationMenu.List class="gap-1">
        <NavigationMenu.Item>
          <NavigationMenu.Trigger class={buttonVariants({ variant: 'ghost' })}>
            Product
          </NavigationMenu.Trigger>
          <NavigationMenu.Content class="p-0!">
            <ul class="grid w-90 p-0">
              {#each productFeatures as productFeatures, i (i)}
                {@render ListItem(productFeatures)}
              {/each}
            </ul>
          </NavigationMenu.Content>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="/pricing" variant="ghost">Pricing</Button>
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="/docs" variant="ghost">Docs</Button>
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button
                href="https://feedback.orvo.sh/roadmap"
                target="_blank"
                rel="noreferrer"
                variant="ghost">Roadmap <IconExternalLink data-slot="button-icon" /></Button
              >
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>
      </NavigationMenu.List>
    </NavigationMenu.Root>

    <NavigationMenu.Root class="ml-auto hidden justify-end lg:flex">
      <NavigationMenu.List class="gap-2">
        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="https://app.orvo.sh/sign-in" variant="ghost">Sign in</Button>
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="https://app.orvo.sh/sign-up" data-analytics-signup="header"
                >Start free trial</Button
              >
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <a
            href="https://github.com/orvo-sh/orvo"
            target="_blank"
            rel="noreferrer"
            aria-label="Star Orvo on GitHub"
            class="border-foreground/20 bg-background hover:bg-foreground/5 focus-visible:ring-ring inline-flex h-8 overflow-hidden rounded-lg border transition-colors outline-none focus-visible:ring-2"
          >
            <span class="border-foreground/20 flex w-8 items-center justify-center border-r">
              <GitHubIcon alt="" class="size-4 dark:invert" />
            </span>
            <span class="flex items-center px-3 font-mono text-sm font-medium">
              Star us
            </span>
          </a>
        </NavigationMenu.Item>
      </NavigationMenu.List>
    </NavigationMenu.Root>
    <Sheet.Root bind:open={mobileSheetOpen}>
      <Sheet.Trigger>
        {#snippet child({ props }: { props: any })}
          <Button variant="outline" size="icon" class="lg:hidden" {...props}>
            <IconMenu data-slot="button-icon" />
            <span class="sr-only">Open menu</span>
          </Button>
        {/snippet}
      </Sheet.Trigger>

      <Sheet.Content
        side="right"
        class="w-full max-w-sm gap-0 p-0 lg:hidden"
        showCloseButton={false}
      >
        <Sheet.Header class="flex-row items-center justify-between border-b px-3 py-2">
          <Sheet.Title>Menu</Sheet.Title>
          <Sheet.Close>
            {#snippet child({ props })}
              <Button size="icon-xl" variant="ghost" {...props}>
                <IconX data-slot="button-icon" />
                <span class="sr-only">Close menu</span>
              </Button>
            {/snippet}
          </Sheet.Close>
        </Sheet.Header>
        <div class="flex flex-1 flex-col overflow-y-auto px-3 py-2">
          <div class="space-y-2">
            <Button
              href="/pricing"
              size="xl"
              variant="ghost"
              class="w-full justify-start"
              onclick={() => {
                queueMicrotask(() => {
                  mobileSheetOpen = false;
                });
              }}
            >
              Pricing
            </Button>

            <Button
              href="/docs"
              size="xl"
              variant="ghost"
              class="w-full justify-start"
              onclick={() => {
                queueMicrotask(() => {
                  mobileSheetOpen = false;
                });
              }}
            >
              Docs
            </Button>

            <Button
              href="https://feedback.orvo.sh/roadmap"
              target="_blank"
              rel="noreferrer"
              size="xl"
              variant="ghost"
              class="w-full justify-start"
              onclick={() => {
                queueMicrotask(() => {
                  mobileSheetOpen = false;
                });
              }}
            >
              Roadmap
              <IconExternalLink data-slot="button-icon" />
            </Button>

            <Button
              href="https://app.orvo.sh/sign-in"
              size="xl"
              variant="ghost"
              class="w-full justify-start"
              onclick={() => {
                queueMicrotask(() => {
                  mobileSheetOpen = false;
                });
              }}
            >
              Sign in
            </Button>
          </div>

          <div class="border-border mt-3 space-y-2 border-t pt-2">
            <p class="text-primary px-4 py-2 text-xs font-medium tracking-[0.16em] uppercase">
              Product
            </p>

            {#each productFeatures as productFeature, i (i)}
              <Button
                href={productFeature.href}
                size="xl"
                variant="ghost"
                class="w-full justify-start"
                onclick={() => {
                  queueMicrotask(() => {
                    mobileSheetOpen = false;
                  });
                }}
              >
                {productFeature.title}
              </Button>
            {/each}
          </div>
        </div>

        <Sheet.Footer class="bg-secondary gap-3 border-t p-3 pb-4">
          <Button
            href="https://app.orvo.sh/sign-up"
            data-analytics-signup="mobile_header"
            size="xl"
            class="w-full"
            onclick={() => {
              queueMicrotask(() => {
                mobileSheetOpen = false;
              });
            }}
          >
            Start free trial
          </Button>
          <Button
            href="https://app.orvo.sh/sign-in"
            size="xl"
            class="w-full"
            variant="outline"
            onclick={() => {
              queueMicrotask(() => {
                mobileSheetOpen = false;
              });
            }}
          >
            Sign in
          </Button>
        </Sheet.Footer>
      </Sheet.Content>
    </Sheet.Root>
  </div>
</header>

{#snippet ListItem({
  title,
  content,
  href,
  class: className,
  ...restProps
}: HTMLAttributes<HTMLAnchorElement> & {
  title: string;
  href: string;
  content: string;
})}
  <li>
    <NavigationMenu.Link>
      {#snippet child()}
        <a
          {href}
          class={cn(
            'hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground block space-y-1 rounded-md p-3 pb-2 leading-none no-underline transition-colors outline-none select-none',
            className
          )}
          {...restProps}
        >
          <div class="text-sm leading-none font-medium">{title}</div>
          <p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
            {content}
          </p>
        </a>
      {/snippet}
    </NavigationMenu.Link>
  </li>
{/snippet}
