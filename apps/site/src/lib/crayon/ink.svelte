<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = {
    viewBox: string;
    class?: string;
    style?: string;
    /** Crayon texture. Off for solid layers that sit underneath. */
    textured?: boolean;
    /** Fill the box instead of keeping proportions. */
    stretch?: boolean;
    children: Snippet;
  };
  let {
    viewBox,
    class: className = '',
    style = '',
    textured = true,
    stretch = false,
    children
  }: Props = $props();
</script>

<svg
  {viewBox}
  fill="none"
  preserveAspectRatio={stretch ? 'none' : undefined}
  aria-hidden="true"
  class="pointer-events-none {className}"
  class:textured
  {style}
>
  {@render children()}
</svg>

<style>
  .textured {
    mask-image: url('./grain.png');
    mask-size: 560px 560px;
  }
</style>
