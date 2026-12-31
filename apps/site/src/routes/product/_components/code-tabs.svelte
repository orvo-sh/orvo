<script lang="ts">
  import { cn } from '@repo/components';
  import * as Tabs from '@repo/components/ui/tabs';
  import { IconCheck, IconCopy } from '@tabler/icons-svelte';

  type Snip = {
    label: string;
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
  const plain = (code: string) => code.replace(/[«»]/g, '');
  const parts = (code: string) =>
    code.split(/(«[^»]*»)/).map((text) => ({ text: plain(text), added: text.startsWith('«') }));

  const copy = async () => {
    const snippet = snippets.find((item) => item.label === current)!;
    await navigator.clipboard.writeText(plain(snippet.code));
    copied = true;
    setTimeout(() => (copied = false), 1600);
  };
</script>

<Tabs.Root
  bind:value={current}
  class={cn('min-w-0 gap-0 overflow-hidden rounded-xl bg-[#101822] text-[#d9e2ec]', className)}
>
  <div class="flex items-center justify-between gap-2 border-b border-white/12 px-2">
    <Tabs.List
      aria-label={label}
      class="no-scrollbar h-12 min-w-0 justify-start gap-0 overflow-x-auto rounded-none bg-transparent p-0"
    >
      {#each snippets as snippet (snippet.label)}
        <Tabs.Trigger
          value={snippet.label}
          class="h-12 flex-none rounded-none border-0 border-b-2 border-transparent bg-transparent! px-3 text-sm text-white/65 shadow-none! after:hidden hover:text-white data-[state=active]:border-[#f5cf4e] data-[state=active]:text-white"
        >
          {snippet.label}
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
    <button
      type="button"
      onclick={copy}
      class="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-white/70 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-white/40"
      aria-label={copied ? 'Copied' : 'Copy code'}
    >
      {#if copied}<IconCheck class="size-4" />{:else}<IconCopy class="size-4" />{/if}
    </button>
  </div>
  {#each snippets as snippet (snippet.label)}
    <Tabs.Content value={snippet.label} class="mt-0">
      <pre
        class="overflow-x-auto px-5 py-5 font-mono text-[0.8rem] leading-6 sm:text-[0.85rem]"><code
          >{#each parts(snippet.code) as part, i (i)}<span
              class={part.added ? 'text-[#f5cf4e]' : ''}>{part.text}</span
            >{/each}</code
        ></pre>
      {#if snippet.note}
        <p class="border-t border-white/12 px-5 py-3 text-sm leading-relaxed text-white/70">
          {snippet.note}
        </p>
      {/if}
    </Tabs.Content>
  {/each}
</Tabs.Root>
