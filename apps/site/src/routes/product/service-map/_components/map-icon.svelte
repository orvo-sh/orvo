<script lang="ts">
  import { cn } from '@repo/components';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PostgresqlIcon } from '@repo/components/icons/postgresql';
  import { PythonIcon } from '@repo/components/icons/python';
  import { RustIcon } from '@repo/components/icons/rust';
  import { StripeIcon } from '@repo/components/icons/stripe';
  import { marks } from './technology-marks';

  const icons = {
    nodejs: NodejsIcon,
    go: GolangIcon,
    python: PythonIcon,
    rust: RustIcon,
    postgresql: PostgresqlIcon,
    stripe: StripeIcon
  };
  let {
    icon,
    class: className
  }: { icon: keyof typeof icons | keyof typeof marks; class?: string } = $props();
</script>

{#if icon in icons}
  {@const Icon = icons[icon as keyof typeof icons]}
  <Icon class={cn('size-4 shrink-0 rounded-[3px] object-contain', className)} alt="" />
{:else}
  {@const mark = marks[icon as keyof typeof marks]}
  <svg
    viewBox="0 0 24 24"
    fill={mark.color}
    class={cn('size-4 shrink-0', className)}
    aria-hidden="true"><path d={mark.path} /></svg
  >
{/if}
