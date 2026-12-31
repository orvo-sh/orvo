<script lang="ts">
  import StatusView from '$lib/status-view.svelte';

  let { data } = $props();
</script>

<StatusView page={data} />
