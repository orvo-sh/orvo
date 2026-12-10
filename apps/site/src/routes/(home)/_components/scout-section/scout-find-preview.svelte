<script lang="ts">
  import { Kbd } from '@repo/components/ui/kbd';
  import { IconSearch } from '@tabler/icons-svelte';

  const prompt = 'payment timeouts in checkout over the last hour';
</script>

<div class="pt-4 text-sm select-none" aria-hidden="true">
  <div class="border-border bg-background overflow-hidden rounded-xl border">
    <div class="border-border flex items-center gap-2.5 border-b px-3.5 py-2.5">
      <IconSearch class="text-muted-foreground size-4 shrink-0" />
      <span class="text-foreground min-w-0 flex-1 truncate">{prompt}</span>
      <Kbd>Esc</Kbd>
    </div>

    <div class="p-1.5">
      <div class="bg-muted flex items-center gap-2.5 rounded-lg px-2.5 py-2">
        <span class="scout-find-sparkle block size-4 shrink-0"></span>
        <span class="text-foreground min-w-0 flex-1 truncate">
          <span class="text-muted-foreground">Find “</span>{prompt}<span
            class="text-muted-foreground">”</span
          >
        </span>
      </div>
    </div>
  </div>
</div>

<style>
  @property --scout-find-angle {
    syntax: '<angle>';
    initial-value: 0deg;
    inherits: false;
  }

  .scout-find-sparkle {
    background: conic-gradient(
      from var(--scout-find-angle),
      #60a5fa,
      #22d3ee,
      #4ade80,
      #facc15,
      #fb923c,
      #f472b6,
      #a78bfa,
      #60a5fa
    );
    mask: center / contain no-repeat
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M21 12c-6.597 0 -9 2.403 -9 9c0 -6.597 -2.403 -9 -9 -9c6.597 0 9 -2.403 9 -9c0 6.597 2.403 9 9 9' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  }

  @media (prefers-reduced-motion: no-preference) {
    .scout-find-sparkle {
      animation: scout-find-spin 2s linear infinite;
    }
  }

  @keyframes scout-find-spin {
    to {
      --scout-find-angle: 360deg;
    }
  }
</style>
