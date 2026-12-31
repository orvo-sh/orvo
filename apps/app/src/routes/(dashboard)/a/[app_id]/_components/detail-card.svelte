<script context="module" lang="ts">
  export {
    toDetailFieldValue,
    type DetailFieldValue,
  } from "./detail-field-value";
</script>

<script lang="ts">
  import { Button } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as HoverCard from "@repo/components/ui/hover-card";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconCircleFilled,
    IconCopy,
    IconExternalLink,
  } from "@tabler/icons-svelte";
  import type { DetailFieldValue } from "./detail-field-value";

  type Props = {
    title: string;
  } & (
    | { variant: "single"; value: DetailFieldValue }
    | {
        variant: "multiple";
        value: {
          label: string;
          value: DetailFieldValue;
        }[];
      }
    | { variant: "json"; value: unknown }
  );

  let props: Props = $props();

  const toJsonPreview = (value: unknown) => {
    const preview = JSON.stringify(value).replace(/\s+/g, " ");
    return preview.length <= 96 ? preview : `${preview.slice(0, 95)}…`;
  };

  const formatJsonTokens = (value: unknown) => {
    const formatted = JSON.stringify(value, null, 2);
    const tokens: Array<{ text: string; className: string }> = [];
    const pattern =
      /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")|\b(true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    let lastIndex = 0;

    for (const match of formatted.matchAll(pattern)) {
      const token = match[0];
      const index = match.index ?? 0;

      if (index > lastIndex) {
        tokens.push({
          text: formatted.slice(lastIndex, index),
          className: "text-foreground",
        });
      }

      tokens.push({
        text: token,
        className: match[1]
          ? "text-sky-600"
          : match[2]
            ? "text-emerald-600"
            : token === "null"
              ? "text-rose-600"
              : token === "true" || token === "false"
                ? "text-violet-600"
                : "text-amber-600",
      });

      lastIndex = index + token.length;
    }

    if (lastIndex < formatted.length) {
      tokens.push({
        text: formatted.slice(lastIndex),
        className: "text-foreground",
      });
    }

    return tokens;
  };
</script>

{#if props.variant !== "multiple" || props.value.length > 0}
  <section class="flex min-w-0 flex-col">
    <div class="flex translate-y-2 items-center justify-between pb-2">
      <div
        class="flex min-h-7 flex-1 items-center justify-between px-2 py-0.75"
      >
        <h2
          class="text-sm font-normal tracking-tight text-secondary-foreground"
        >
          {props.title}
        </h2>
        {#if props.variant === "single"}
          {@const value = props.value}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Copy ${props.title.toLowerCase()}`}
            onclick={() => {
              navigator.clipboard
                .writeText(
                  (() => {
                    if (value.type === "object") {
                      return JSON.stringify(value.value, null, 2);
                    } else if (value.type === "link") {
                      return value.href;
                    } else if (value.type === "date") {
                      return value.value.toISOString();
                    } else {
                      return String(value.value);
                    }
                  })(),
                )
                .then(() =>
                  toast.success(`${props.title} copied to clipboard.`),
                )
                .catch(() => toast.error("Failed to copy to clipboard."));
            }}
          >
            <IconCopy class="size-3.5 text-secondary-foreground opacity-75" />
          </Button>
        {/if}
      </div>
    </div>
    <Card.Root class="relative w-full min-w-0 gap-0 p-0 shadow-xs">
      {#if props.variant === "single"}
        <div class="px-4 py-2.5 text-sm">
          {@render renderValue(props.value)}
        </div>
      {:else if props.variant === "multiple"}
        <div class="divide-y">
          {#each props.value as v (v.label)}
            <div class="flex min-w-0 items-start gap-3 px-4 py-2.5">
              <span
                title={v.label}
                class="w-24 shrink-0 truncate text-sm text-muted-foreground"
                >{v.label}</span
              >
              <div class="min-w-0 flex-1 text-sm">
                {@render renderValue(v.value)}
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <div class="max-h-96 overflow-auto p-3">
          <pre
            class="rounded-md bg-muted/50 p-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">{#each formatJsonTokens(props.value) as token, i (i)}<span
                class={token.className}>{token.text}</span
              >{/each}</pre>
        </div>
      {/if}
    </Card.Root>
  </section>
{/if}

{#snippet renderValue(value: DetailFieldValue)}
  <div class="font-mono tabular-nums">
    {#if value.type === "object"}
      {@const jsonPreview = toJsonPreview(value.value)}
      {@const jsonTokens = formatJsonTokens(value.value)}
      <HoverCard.Root openDelay={50} closeDelay={50}>
        <HoverCard.Trigger
          type="button"
          class="max-w-full min-w-0 rounded-md text-left"
        >
          <span
            class="flex min-w-0 items-start gap-2 rounded-md px-1 py-0.5 transition-colors hover:bg-muted/60"
          >
            <span
              class="mt-0.5 flex h-fit w-fit shrink-0 gap-0.5 rounded-sm border border-foreground/10 bg-muted px-1 py-1 text-muted-foreground"
            >
              <IconCircleFilled class="size-1.5" />
              <IconCircleFilled class="size-1.5" />
              <IconCircleFilled class="size-1.5" />
            </span>
            <span
              class="min-w-0 truncate font-mono text-xs text-muted-foreground"
            >
              {jsonPreview}
            </span>
          </span>
        </HoverCard.Trigger>
        <HoverCard.Content
          side="left"
          align="start"
          class="w-[28rem] max-w-[min(42rem,calc(100vw-2rem))] p-0"
        >
          <div class="max-h-96 overflow-auto p-3">
            <pre
              class="rounded-md bg-muted/50 p-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">{#each jsonTokens as token, i (i)}<span
                  class={token.className}>{token.text}</span
                >{/each}</pre>
          </div>
        </HoverCard.Content>
      </HoverCard.Root>
    {:else if value.type === "link"}
      <div class="min-w-0">
        <!-- Callers pass a resolved href. -->
        <!-- eslint-disable svelte/no-navigation-without-resolve -->
        <a
          href={value.href}
          class="inline-flex min-w-0 items-center gap-1 font-medium text-secondary-foreground underline underline-offset-4 transition-colors hover:text-foreground"
        >
          <span class="truncate">{value.label}</span>
          <IconExternalLink class="size-3.5 shrink-0" />
        </a>
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      </div>
    {:else if value.type === "number"}
      <span class="break-all whitespace-pre-wrap">
        {value.value}
      </span>
    {:else if value.type === "date"}
      <span class="break-all whitespace-pre-wrap">
        {new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          fractionalSecondDigits: 3,
          hour12: false,
        }).format(value.value)}
      </span>
    {:else}
      <span class="break-all whitespace-pre-wrap">{value.value}</span>
    {/if}
  </div>
{/snippet}
