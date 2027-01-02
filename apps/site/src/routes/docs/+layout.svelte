<script lang="ts">
  import { page } from '$app/state';
  import PageEnd from '$lib/crayon/page-end.svelte';

  import DocsNavigation from './_components/docs-navigation.svelte';

  let { data, children } = $props();
</script>

{#if page.route.id === '/docs/[category]/[...page]'}
  <div
    class="mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 pt-24 pb-16 md:flex-row md:gap-3 md:px-6"
  >
    <DocsNavigation groups={data.groups} />
    <main class="min-w-0 flex-1">
      {@render children()}
    </main>
  </div>
  <PageEnd />
{:else}
  {@render children()}
{/if}
