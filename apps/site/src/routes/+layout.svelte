<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { trackPublicPage, trackSignupClick } from '$lib/analytics';
  import { type Snippet } from 'svelte';

  import '../app.css';
  import Footer from './_components/footer.svelte';
  import Header from './_components/header.svelte';

  let { children }: { children: Snippet } = $props();
  afterNavigate(({ from, to }) => {
    if (to && from?.url.pathname !== to.url.pathname) trackPublicPage(to.url);
  });
</script>

<svelte:document onclick={trackSignupClick} />

<Header />
{@render children()}
<Footer />
