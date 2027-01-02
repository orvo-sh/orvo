<script lang="ts">
  import { resolve } from '$app/paths';
  import MenuDoodle from '$lib/crayon/menu-doodle.svelte';
  import { DEMO_URL } from '$lib/demo';
  import { products } from '$lib/products';
  import { track } from '@repo/analytics';
  import { GitHubIcon } from '@repo/components/icons/github';
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { Button, buttonVariants } from '@repo/components/ui/button';
  import * as NavigationMenu from '@repo/components/ui/navigation-menu';
  import * as Sheet from '@repo/components/ui/sheet';
  import { IconMenu, IconX } from '@tabler/icons-svelte';

  const pages = [
    { name: 'pricing', href: '/pricing', title: 'Pricing' },
    { name: 'docs', href: '/docs', title: 'Docs' },
    { name: 'blog', href: '/blog', title: 'Blog' }
  ] as const;

  let mobileSheetOpen = $state(false);
  // Let the link be followed before the sheet takes it off the page.
  const closeSheet = () => queueMicrotask(() => (mobileSheetOpen = false));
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
    <a href={resolve('/')}>
      <OrvoLogo class="size-10" />
    </a>

    <NavigationMenu.Root viewport={false} class="ml-auto hidden justify-end lg:flex">
      <NavigationMenu.List class="gap-2">
        <!-- Not positioned, so the menu lines up with the end of the bar instead of this item. -->
        <NavigationMenu.Item class="static">
          <NavigationMenu.Trigger
            class={buttonVariants({ variant: 'link', class: 'text-foreground bg-transparent!' })}
          >
            Product
          </NavigationMenu.Trigger>
          <NavigationMenu.Content class="right-0 left-auto w-[820px] p-2 md:w-[820px]">
            <ul class="grid grid-cols-3 gap-1">
              {#each products as { slug, title, content } (slug)}
                <li>
                  <NavigationMenu.Link>
                    {#snippet child()}
                      <a
                        href={resolve(`/product/${slug}`)}
                        class="hover:bg-accent focus-visible:bg-accent flex h-full gap-3 rounded-lg p-3 leading-snug transition-colors outline-none select-none"
                      >
                        <MenuDoodle name={slug} class="size-5 shrink-0" />
                        <span class="min-w-0 space-y-1">
                          <span class="text-foreground block text-sm font-medium">{title}</span>
                          <span class="text-muted-foreground block text-sm leading-snug"
                            >{content}</span
                          >
                        </span>
                      </a>
                    {/snippet}
                  </NavigationMenu.Link>
                </li>
              {/each}
            </ul>
          </NavigationMenu.Content>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button
                href={DEMO_URL}
                onclick={() => track('demo_clicked', { placement: 'header' })}
                variant="link"
                class="text-foreground">Demo</Button
              >
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="/pricing" variant="link" class="text-foreground">Pricing</Button>
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="/docs" variant="link" class="text-foreground">Docs</Button>
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="/blog" variant="link" class="text-foreground">Blog</Button>
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button href="https://app.orvo.sh/sign-in" variant="link" class="text-foreground"
                >Sign in</Button
              >
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link>
            {#snippet child()}
              <Button
                variant="ink"
                href="https://app.orvo.sh/sign-up"
                onclick={() => track('signup_clicked', { placement: 'header' })}
                >Start free trial</Button
              >
            {/snippet}
          </NavigationMenu.Link>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <Button
            href="https://github.com/orvo-sh/orvo"
            target="_blank"
            rel="noreferrer"
            aria-label="Star Orvo on GitHub"
            variant="outline"
            class="gap-0 overflow-hidden p-0 inset-shadow-none!"
          >
            <span
              class="border-border bg-muted dark:bg-foreground/7 flex h-full w-8 items-center justify-center border-r"
            >
              <GitHubIcon alt="" class="size-4 dark:invert" />
            </span>
            <span class="px-3">Star us</span>
          </Button>
        </NavigationMenu.Item>
      </NavigationMenu.List>
    </NavigationMenu.Root>
    <Sheet.Root bind:open={mobileSheetOpen}>
      <Sheet.Trigger>
        {#snippet child({ props }: { props: Record<string, unknown> })}
          <Button variant="outline" size="icon" class="lg:hidden" {...props}>
            <IconMenu data-slot="button-icon" />
            <span class="sr-only">Open menu</span>
          </Button>
        {/snippet}
      </Sheet.Trigger>

      <Sheet.Content
        side="right"
        class="gap-0 p-0 data-[side=right]:w-full lg:hidden"
        showCloseButton={false}
      >
        <!-- Same height and spacing as the bar behind it, so the logo and button stay put. -->
        <Sheet.Header
          class="flex-row items-center justify-between border-b px-3 py-2 sm:px-6 sm:py-3"
        >
          <Sheet.Title class="sr-only">Menu</Sheet.Title>
          <a href={resolve('/')} onclick={closeSheet}><OrvoLogo class="size-10" /></a>
          <Sheet.Close>
            {#snippet child({ props })}
              <Button variant="outline" size="icon" {...props}>
                <IconX data-slot="button-icon" />
                <span class="sr-only">Close menu</span>
              </Button>
            {/snippet}
          </Sheet.Close>
        </Sheet.Header>

        <nav class="flex-1 overflow-y-auto px-3 pt-4 pb-6 sm:px-6" aria-label="Menu">
          <p class="text-muted-foreground px-2 pb-1 text-sm">Product</p>
          <ul>
            {#each products as { slug, title } (slug)}
              <li>
                <a
                  href={resolve(`/product/${slug}`)}
                  onclick={closeSheet}
                  class="active:bg-accent focus-visible:bg-accent flex h-11 items-center gap-3 rounded-lg px-2 text-base font-medium outline-none"
                >
                  <MenuDoodle name={slug} class="size-5 shrink-0" />{title}
                </a>
              </li>
            {/each}
          </ul>
          <ul class="mt-3 border-t pt-3">
            <li>
              <!-- eslint-disable svelte/no-navigation-without-resolve -- The demo is its own site. -->
              <a
                href={DEMO_URL}
                onclick={() => {
                  track('demo_clicked', { placement: 'mobile_header' });
                  closeSheet();
                }}
                class="active:bg-accent focus-visible:bg-accent flex h-11 items-center gap-3 rounded-lg px-2 text-base font-medium outline-none"
              >
                <MenuDoodle name="demo" class="size-5 shrink-0" />Demo
              </a>
              <!-- eslint-enable svelte/no-navigation-without-resolve -->
            </li>
            {#each pages as { name, href, title } (href)}
              <li>
                <a
                  href={resolve(href)}
                  onclick={closeSheet}
                  class="active:bg-accent focus-visible:bg-accent flex h-11 items-center gap-3 rounded-lg px-2 text-base font-medium outline-none"
                >
                  <MenuDoodle {name} class="size-5 shrink-0" />{title}
                </a>
              </li>
            {/each}
          </ul>
        </nav>

        <Sheet.Footer
          class="grid grid-cols-2 gap-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
        >
          <Button
            href="https://app.orvo.sh/sign-in"
            size="xl"
            variant="outline"
            onclick={closeSheet}
          >
            Sign in
          </Button>
          <Button
            variant="ink"
            href="https://app.orvo.sh/sign-up"
            size="xl"
            onclick={() => {
              track('signup_clicked', { placement: 'mobile_header' });
              closeSheet();
            }}
          >
            Start free trial
          </Button>
        </Sheet.Footer>
      </Sheet.Content>
    </Sheet.Root>
  </div>
</header>
