<script lang="ts">
  import { page } from '$app/state';
</script>

<svelte:head
  ><title>{page.status === 404 ? 'Status page not found' : 'Status unavailable'}</title
  ></svelte:head
>

<main>
  <h1>{page.status === 404 ? 'Status page not found' : 'Status temporarily unavailable'}</h1>
  <p>{page.error?.message}</p>
</main>

<style>
  main {
    max-width: 560px;
    margin: 20vh auto;
    padding: 0 20px;
    font:
      15px/1.55 ui-sans-serif,
      system-ui,
      sans-serif;
    color: #52525b;
  }
  h1 {
    color: #18181b;
    font-size: 22px;
  }
</style>
