<script lang="ts">
  import type { ComponentStatus } from '@repo/uptime-core';

  /** A small filled glyph per status, so status never depends on colour alone. */
  let { status, size = 16 }: { status: ComponentStatus; size?: number } = $props();
</script>

<svg
  class="status-icon"
  width={size}
  height={size}
  viewBox="0 0 16 16"
  aria-hidden="true"
  focusable="false"
>
  <circle cx="8" cy="8" r="8" fill="currentColor" />
  {#if status === 'operational'}
    <path
      d="m4.8 8.2 2.2 2.2 4.2-4.6"
      fill="none"
      stroke="#fff"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  {:else if status === 'degraded'}
    <path d="M4.8 8h6.4" stroke="#fff" stroke-width="1.8" stroke-linecap="round" />
  {:else if status === 'partial_outage' || status === 'major_outage'}
    <path d="M8 4.4v4.4" stroke="#fff" stroke-width="1.8" stroke-linecap="round" />
    <circle cx="8" cy="11.3" r="1.05" fill="#fff" />
  {:else if status === 'maintenance'}
    <path
      d="M5 11 9.1 6.9m-.4-1.8a2 2 0 0 0 2.4 2.6l-.9-.9.4-1.3 1.3-.4.9.9a2 2 0 0 0-2.6-2.4"
      fill="none"
      stroke="#fff"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  {:else}
    <path
      d="M6.3 6.2a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1.1v.2"
      fill="none"
      stroke="#fff"
      stroke-width="1.5"
      stroke-linecap="round"
    />
    <circle cx="8" cy="11.6" r="0.95" fill="#fff" />
  {/if}
</svg>

<style>
  .status-icon {
    flex: none;
    display: block;
  }
</style>
