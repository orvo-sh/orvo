<script lang="ts">
  let {
    children,
  }: {
    appId?: string;
    children: import("svelte").Snippet;
  } = $props();
</script>

{@render children()}
