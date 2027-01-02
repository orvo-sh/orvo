<script lang="ts">
  import { cn } from '@repo/components';
  import { Button } from '@repo/components/ui/button';
  import { Card } from '@repo/components/ui/card';
  import * as Tabs from '@repo/components/ui/tabs';
  import { IconCheck, IconCopy } from '@tabler/icons-svelte';
  import type { Component } from 'svelte';
  import { codeLines } from './code-lines';

  type Snip = {
    label: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Icons come from several sets.
    icon?: Component<any> | typeof IconCheck;
    /** Lines wrapped in «» are the part to add, and stand out. */
    code: string;
    note?: string;
  };
  let {
    snippets,
    label,
    class: className
  }: { snippets: Snip[]; label: string; class?: string } = $props();

  let current = $state(snippets[0]!.label);
  let copied = $state(false);
  // Logos need an empty alt. Line icons ignore it.
  const iconProps = { class: 'size-4', alt: '', 'aria-hidden': 'true' as const };

  const copy = async () => {
    const snippet = snippets.find((item) => item.label === current)!;
    await navigator.clipboard.writeText(snippet.code.replace(/[«»]/g, ''));
    copied = true;
    setTimeout(() => (copied = false), 1600);
  };
  // Keeps line breaks when the code is copied by hand.
  const NEWLINE = '\n';
</script>

<Card
  class={cn(
    'border-foreground/20 min-w-0 gap-0 overflow-hidden border p-0 shadow-none ring-0',
    className
  )}
>
  <Tabs.Root bind:value={current} class="min-w-0 gap-0">
    <div class="flex items-center gap-2 border-b pr-2 pl-1">
      <Tabs.List
        aria-label={label}
        class="h-12! min-w-0 flex-1 [scrollbar-width:none] justify-start gap-0 overflow-x-auto rounded-none bg-transparent p-0"
      >
        {#each snippets as snippet (snippet.label)}
          <Tabs.Trigger
            value={snippet.label}
            class="text-muted-foreground hover:text-foreground data-[state=active]:border-foreground data-[state=active]:text-foreground h-12 flex-none gap-2 rounded-none border-0 border-b-2 border-transparent bg-transparent! px-3 text-sm shadow-none! after:hidden"
          >
            {#if snippet.icon}<snippet.icon {...iconProps} />{/if}
            {snippet.label}
          </Tabs.Trigger>
        {/each}
      </Tabs.List>
      <Button variant="secondary" size="sm" onclick={copy}>
        {#if copied}<IconCheck data-slot="button-icon" />{:else}<IconCopy
            data-slot="button-icon"
          />{/if}Copy
      </Button>
    </div>
    {#each snippets as snippet (snippet.label)}
      <Tabs.Content value={snippet.label} class="mt-0">
        <pre class="overflow-x-auto py-4 font-mono text-[0.8rem] leading-7"><code
            class="block w-max min-w-full"
            >{#each codeLines(snippet.code) as line, i (i)}<span
                class={['block pr-5', line.added && 'bg-primary/6']}
                ><span
                  class="text-muted-foreground/50 inline-block w-12 pr-4 text-right select-none"
                  aria-hidden="true">{i + 1}</span
                >{#each line.parts as part, j (j)}<span class={part.class}>{part.text}</span
                  >{/each}{NEWLINE}</span
              >{/each}</code
          ></pre>
        {#if snippet.note}
          <p class="text-muted-foreground border-t px-5 py-3 text-base leading-relaxed">
            {snippet.note}
          </p>
        {/if}
      </Tabs.Content>
    {/each}
  </Tabs.Root>
</Card>
