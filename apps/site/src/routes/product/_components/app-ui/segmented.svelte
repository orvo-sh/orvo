<script lang="ts" generics="T extends string">
  import { Button } from '@repo/components/ui/button';

  /** The switch the app uses for time ranges. */
  let {
    options,
    value = $bindable(),
    label
  }: { options: readonly { value: T; label: string }[]; value: T; label: string } = $props();
</script>

<div
  class="bg-secondary flex w-fit max-w-full shrink-0 gap-1 overflow-x-auto rounded-lg border p-0.75"
  role="group"
  aria-label={label}
>
  {#each options as option (option.value)}
    <Button
      class="h-7"
      variant={option.value === value ? 'default' : 'ghost'}
      size="sm"
      aria-pressed={option.value === value}
      onclick={() => (value = option.value)}>{option.label}</Button
    >
  {/each}
</div>
