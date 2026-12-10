<script lang="ts">
  import { IconSearch as MagnifyingGlassIcon } from '@tabler/icons-svelte';
  import { Command as CommandPrimitive } from 'bits-ui';
  import { cn } from '../../../utils.js';
  import { Spinner } from '../spinner/index.js';
  import * as InputGroup from '../input-group/index.js';

  let {
    ref = $bindable(null),
    class: className,
    value = $bindable(''),
    loading = false,
    ...restProps
  }: CommandPrimitive.InputProps & { loading?: boolean } = $props();
</script>

<div data-slot="command-input-wrapper" class="p-1 pb-0">
  <InputGroup.Root
    class="bg-input/30 border-input/30 h-8! rounded-lg! shadow-none!"
  >
    <CommandPrimitive.Input
      {value}
      data-slot="command-input"
      class={cn(
        'w-full text-sm outline-hidden disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...restProps}
    >
      {#snippet child({ props })}
        <InputGroup.Input {...props} bind:value bind:ref />
      {/snippet}
    </CommandPrimitive.Input>
    <InputGroup.Addon>
      {#if loading}
        <Spinner class="size-4 shrink-0 opacity-50" />
      {:else}
        <MagnifyingGlassIcon class="size-4 shrink-0 opacity-50" aria-hidden="true" />
      {/if}
    </InputGroup.Addon>
  </InputGroup.Root>
</div>
