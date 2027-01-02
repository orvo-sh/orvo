<script lang="ts">
  import { cn } from '@repo/components';
  import { Button } from '@repo/components/ui/button';
  import { IconCircleX, IconSearch } from '@tabler/icons-svelte';
  import FilterChip from '../../_components/app-ui/filter-chip.svelte';
  import { fields, operators, valuesOf, type Filter, type Operator } from './log-records';

  /** The app's filter bar: pick an attribute, an operator, then a value. */
  let { filters = $bindable() }: { filters: Filter[] } = $props();

  let input = $state<HTMLInputElement>();
  let open = $state(false);
  let draft = $state('');
  let attribute = $state<string>();
  let operator = $state<Operator>();
  let highlighted = $state(0);
  const listId = $props.id();

  const typing = $derived(operator === 'contains');
  const options = $derived.by(() => {
    if (typing) return [];
    const all = !attribute
      ? Object.keys(fields).map((value) => ({ value, title: value }))
      : !operator
        ? Object.entries(operators).map(([value, { label }]) => ({ value, title: label }))
        : valuesOf(attribute).map((value) => ({ value, title: value }));
    return all.filter(({ title }) => title.toLowerCase().includes(draft.trim().toLowerCase()));
  });

  const reset = () => {
    attribute = undefined;
    operator = undefined;
    draft = '';
    highlighted = 0;
  };
  const choose = (value: string | undefined) => {
    if (!value) return;
    draft = '';
    highlighted = 0;
    if (!attribute) attribute = value;
    else if (!operator) operator = value as Operator;
    else {
      filters = [...filters, { attribute, operator, value }];
      reset();
      open = false;
    }
  };
  const onkeydown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      highlighted = (highlighted + step + options.length) % Math.max(options.length, 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(typing ? draft.trim() : options[highlighted]?.value);
    } else if (event.key === 'Backspace' && !draft) {
      event.preventDefault();
      if (operator) operator = undefined;
      else if (attribute) attribute = undefined;
      else filters = filters.slice(0, -1);
    } else if (event.key === 'Escape') {
      reset();
      open = false;
    }
  };
</script>

<div class="relative">
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class={cn(
      'bg-background flex min-h-9 w-full cursor-text flex-wrap items-center gap-1 rounded-md border py-1 pr-9 pl-8 transition-colors',
      open && 'border-foreground/15 rounded-b-none'
    )}
    onclick={() => {
      input?.focus();
      open = true;
    }}
  >
    <IconSearch
      class="text-muted-foreground absolute top-2.5 left-3 size-4 opacity-80"
      aria-hidden="true"
    />
    {#each filters as filter, i (i)}
      <FilterChip
        attribute={filter.attribute}
        operator={operators[filter.operator].symbol}
        value={`"${filter.value}"`}
      />
    {/each}
    {#if attribute}
      <span class="text-muted-foreground text-sm">
        {attribute}
        {operator ? operators[operator].symbol : ''}
      </span>
    {/if}
    <input
      bind:this={input}
      bind:value={draft}
      class="placeholder:text-muted-foreground min-w-24 flex-1 bg-transparent py-0.5 text-sm outline-none max-md:text-base"
      placeholder={filters.length || attribute ? '' : 'Filter and search logs'}
      aria-label="Filter and search logs"
      role="combobox"
      aria-expanded={open}
      aria-controls={listId}
      aria-autocomplete="list"
      autocomplete="off"
      onfocus={() => (open = true)}
      onblur={() => setTimeout(() => (open = false), 120)}
      oninput={() => {
        open = true;
        highlighted = 0;
      }}
      {onkeydown}
    />
    {#if filters.length || attribute}
      <Button
        class="absolute top-1.5 right-1.5 size-6 opacity-80"
        size="icon-sm"
        variant="ghost"
        aria-label="Clear filters"
        onclick={(event: MouseEvent) => {
          event.stopPropagation();
          filters = [];
          reset();
        }}
      >
        <IconCircleX />
      </Button>
    {/if}
  </div>
  {#if open}
    <div
      id={listId}
      role="listbox"
      aria-label="Suggestions"
      class="border-foreground/15 bg-popover absolute inset-x-0 top-full z-30 flex flex-col overflow-hidden rounded-b-md border border-t-0 shadow-sm"
    >
      {#each options as option, i (option.value)}
        <button
          type="button"
          role="option"
          aria-selected={i === highlighted}
          tabindex="-1"
          class={cn(
            'hover:bg-muted/60 cursor-pointer truncate px-3 py-2 text-left text-sm',
            i === highlighted && 'bg-muted'
          )}
          onmousedown={(event) => event.preventDefault()}
          onmouseenter={() => (highlighted = i)}
          onclick={() => choose(option.value)}>{option.title}</button
        >
      {:else}
        <p class="text-muted-foreground px-3 py-3 text-sm">
          {typing ? 'Type a value and press Enter.' : 'No suggestions.'}
        </p>
      {/each}
    </div>
  {/if}
</div>
