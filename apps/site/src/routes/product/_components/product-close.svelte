<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import { products, type ProductSlug } from '$lib/products';
  import * as Accordion from '@repo/components/ui/accordion';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import CtaSection from '../../(home)/_components/cta-section.svelte';

  /** How every product page ends: questions, where to go next, and the closing call. */
  type Props = {
    slug: ProductSlug;
    heading: string;
    questions: { question: string; answer: string }[];
    next: ProductSlug[];
    placement: string;
  };
  let { slug, heading, questions, next, placement }: Props = $props();

  const priced = $derived([
    ...questions,
    {
      question: 'What does it cost?',
      answer: `Everything on this page is part of Orvo Pro, at $${PRO_PLAN.priceUsd} a month. That covers ${PRO_PLAN.includedIngestGb} GB of telemetry, ${PRO_PLAN.includedScoutCredits.toLocaleString('en-US')} Scout credits, and ${PRO_PLAN.retentionDays}-day retention, with no per-host or per-seat fees. You can try it free for ${PRO_PLAN.trialDays} days without a card.`
    }
  ]);
</script>

<section aria-labelledby="{slug}-faq" class="py-14 md:py-20">
  <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
    <h2 id="{slug}-faq" class="mb-5 text-3xl font-medium tracking-tight lg:text-4xl">{heading}</h2>
    <Accordion.Root type="single" class="w-full max-w-5xl">
      {#each priced as item (item.question)}
        <Accordion.Item value={item.question}>
          <Accordion.Trigger class="gap-3 py-4 text-base md:text-lg"
            >{item.question}</Accordion.Trigger
          >
          <Accordion.Content
            class="text-muted-foreground max-w-[70ch] pb-4 text-base leading-relaxed"
          >
            {item.answer}
          </Accordion.Content>
        </Accordion.Item>
      {/each}
    </Accordion.Root>

    <nav aria-label="Related features" class="mt-14 md:mt-20">
      <ul class="border-foreground/20 grid border-t md:grid-cols-3">
        {#each next as target (target)}
          {@const product = products.find((item) => item.slug === target)!}
          <li class="border-foreground/20 border-b md:border-b-0 md:not-first:border-l">
            <!-- eslint-disable svelte/no-navigation-without-resolve -->
            <a
              href="/product/{product.slug}"
              class="group focus-visible:ring-ring/40 block h-full rounded-md py-5 outline-none focus-visible:ring-3 md:px-6 md:py-6 {next[0] ===
              target
                ? 'md:pl-0'
                : ''}"
            >
              <span class="flex items-center justify-between gap-3 text-lg font-medium">
                {product.title}
                <IconArrowRight
                  class="text-muted-foreground group-hover:text-foreground size-5 transition-transform motion-safe:group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </span>
              <span class="text-muted-foreground mt-1 block text-base leading-relaxed">
                {product.content}
              </span>
            </a>
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
          </li>
        {/each}
      </ul>
    </nav>
  </div>
</section>

<CtaSection {placement} />
