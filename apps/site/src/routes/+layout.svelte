<script lang="ts">
  import { browser } from '$app/environment';
  import { init } from '@repo/analytics';
  import { type Snippet } from 'svelte';

  import '../app.css';
  import Footer from './_components/footer.svelte';
  import Header from './_components/header.svelte';

  let { children }: { children: Snippet } = $props();

  if (browser && import.meta.env.VITE_POSTHOG_ENABLED === 'true') {
    init({
      projectToken: import.meta.env.VITE_POSTHOG_PROJECT_TOKEN,
      host: import.meta.env.VITE_POSTHOG_HOST,
      uiHost: import.meta.env.VITE_POSTHOG_UI_HOST
    });
  }
</script>

<Header />
{@render children()}
<Footer />
