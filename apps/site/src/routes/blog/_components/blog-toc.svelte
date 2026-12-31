<script lang="ts">
  let {
    headings,
    activeHeading,
    showTitle = true
  }: {
    headings: { id: string; text: string; level: number }[];
    activeHeading?: string;
    showTitle?: boolean;
  } = $props();
</script>

<nav aria-label="Table of contents" data-testid="blog-toc">
  {#if showTitle}
    <p class="text-foreground mb-3 text-sm font-medium">Table of contents</p>
  {/if}
  <div class="lg:max-h-[min(50svh,26rem)] lg:overflow-y-auto">
    <ul class="border-foreground/10 space-y-1 border-l pr-2">
      {#each headings as heading (heading.id)}
        <li>
          <a
            href={`#${heading.id}`}
            aria-current={activeHeading === heading.id ? 'location' : undefined}
            class="focus-visible:ring-ring/40 -ml-px block rounded-r-sm border-l py-1.5 text-sm leading-snug transition-colors outline-none focus-visible:ring-[3px] lg:py-1 {heading.level ===
            3
              ? 'pl-6'
              : 'pl-3'} {activeHeading === heading.id
              ? 'border-primary text-primary font-medium'
              : 'text-muted-foreground hover:text-foreground border-transparent'}"
          >
            {heading.text}
          </a>
        </li>
      {/each}
    </ul>
  </div>
</nav>
