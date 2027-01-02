<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { page } from '$app/state';
  import type { DocLink } from '$lib/server/docs';
  import { Button } from '@repo/components/ui/button';
  import * as Sheet from '@repo/components/ui/sheet';
  import { IconChevronDown, IconChevronRight } from '@tabler/icons-svelte';
  import { tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';

  let { groups }: { groups: { label: string; links: DocLink[] }[] } = $props();

  let mobileOpen = $state(false);
  let desktopNav = $state<HTMLElement>();
  let mobileNav = $state<HTMLElement>();
  let mobileTitle = $state<HTMLHeadingElement | null>(null);
  let pathname = $derived(page.url.pathname);
  let collapsed = new SvelteSet<string>();
  let opened = new SvelteSet<string>();

  const isActiveBranch = (href: string) => pathname === href || pathname.startsWith(href + '/');
  const isExpanded = (href: string) =>
    opened.has(href) || (isActiveBranch(href) && !collapsed.has(href));

  const toggle = (href: string) => {
    if (isExpanded(href)) {
      opened.delete(href);
      if (isActiveBranch(href)) collapsed.add(href);
    } else {
      collapsed.delete(href);
      opened.add(href);
    }
  };

  const revealCurrentPage = (nav?: HTMLElement) => {
    const link = nav?.querySelector('[aria-current="page"]');
    if (!nav?.clientHeight || !link) return;
    const viewport = nav.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.top < viewport.top || item.bottom > viewport.bottom) {
      const group = link.closest('[data-docs-group]')?.getBoundingClientRect();
      const top = group && item.bottom - group.top < nav.clientHeight ? group.top : item.top - 24;
      nav.scrollTop += top - viewport.top;
    }
  };

  afterNavigate(({ from, to }) => {
    if (from?.url.pathname === to?.url.pathname) return;
    if (from) {
      collapsed.clear();
      mobileOpen = false;
    }
    void tick().then(() => revealCurrentPage(desktopNav));
  });

  $effect(() => {
    if (mobileOpen && mobileNav) revealCurrentPage(mobileNav);
  });

  const closeCurrentLink = (event: MouseEvent, href: string) => {
    if (
      href === pathname &&
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey
    )
      mobileOpen = false;
  };
</script>

<aside
  class="hidden w-60 shrink-0 md:sticky md:top-24 md:flex md:max-h-[calc(100svh-7rem)] md:flex-col md:self-start"
>
  <nav aria-label="Documentation" bind:this={desktopNav} class="min-h-0 overflow-y-auto pr-3 pl-1">
    {@render navigation('desktop')}
  </nav>
</aside>

<div class="px-3 md:hidden">
  <Sheet.Root bind:open={mobileOpen}>
    <Sheet.Trigger>
      {#snippet child({ props })}
        <Button {...props} variant="outline" class="min-h-11 gap-2">
          Browse docs
          <IconChevronDown data-slot="button-icon" aria-hidden="true" />
        </Button>
      {/snippet}
    </Sheet.Trigger>
    <Sheet.Content
      side="left"
      class="w-full max-w-sm gap-0 p-0 motion-reduce:animate-none motion-reduce:transition-none md:hidden"
      onOpenAutoFocus={(event) => {
        if (!mobileTitle) return;
        event.preventDefault();
        mobileTitle.focus({ preventScroll: true });
      }}
    >
      <Sheet.Header class="px-5 pt-5 pb-3">
        <Sheet.Title bind:ref={mobileTitle} tabindex={-1}>Documentation</Sheet.Title>
      </Sheet.Header>
      <nav
        aria-label="Documentation"
        bind:this={mobileNav}
        class="min-h-0 flex-1 overflow-y-auto px-5 py-1"
      >
        {@render navigation('mobile')}
      </nav>
    </Sheet.Content>
  </Sheet.Root>
</div>

{#snippet navigation(surface: string)}
  {#each groups as group (group.label)}
    <div class="pb-6" data-docs-group>
      <p class="text-muted-foreground/80 text-sm tracking-wide uppercase">{group.label}</p>
      <ul class="mt-2">
        {#each group.links as item (item.href)}
          {@render navItem(item, surface)}
        {/each}
      </ul>
    </div>
  {/each}
{/snippet}

{#snippet navItem(item: DocLink, surface: string)}
  {@const id = surface + ':' + item.href}
  <li>
    <div class="flex items-center not-md:gap-2.5">
      <a
        href={resolve(item.href as Pathname)}
        aria-current={pathname === item.href ? 'page' : undefined}
        class:text-primary!={pathname === item.href}
        class:text-foreground!={pathname !== item.href && isActiveBranch(item.href)}
        class="text-muted-foreground hover:text-foreground focus-visible:ring-ring min-w-0 flex-1 rounded-md py-1.5 text-sm not-md:py-3 focus-visible:ring-2 focus-visible:outline-none"
        onclick={(event) => closeCurrentLink(event, item.href)}
      >
        {item.title}
      </a>
      {#if item.children.length}
        <Button
          variant="ghost"
          size="icon"
          class="text-muted-foreground border-border relative size-6 shrink-0 rounded-full border not-md:after:absolute not-md:after:-inset-2.5"
          aria-label={(isExpanded(item.href) ? 'Collapse ' : 'Expand ') + item.title}
          aria-expanded={isExpanded(item.href)}
          aria-controls={id}
          onclick={() => toggle(item.href)}
        >
          {#if isExpanded(item.href)}
            <IconChevronDown class="size-3.5" aria-hidden="true" />
          {:else}
            <IconChevronRight class="size-3.5" aria-hidden="true" />
          {/if}
        </Button>
      {/if}
    </div>
    {#if item.children.length}
      <ul {id} hidden={!isExpanded(item.href)} class="border-border ml-1 border-l pl-3">
        {#each item.children as child (child.href)}
          {@render navItem(child, surface)}
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}
