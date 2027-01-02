<script lang="ts">
  import { cn } from '../../../utils.js';
  import type { ClassValue } from 'tailwind-variants';
  import type { HTMLImgAttributes } from 'svelte/elements';
  import OrvoLogoAsset from './orvo-logo.webp';

  let {
    class: className,
    alt = 'Orvo logo',
    ...restProps
  }: HTMLImgAttributes & { class: ClassValue | null | undefined } = $props();
</script>

<img src={OrvoLogoAsset} {alt} class={cn('h-6 w-6 object-contain', className)} {...restProps} />
