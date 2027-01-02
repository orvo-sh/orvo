<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import { products, type ProductSlug } from '$lib/products';
  import * as Accordion from '@repo/components/ui/accordion';
  import { Card } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import CtaSection from '../../(home)/_components/cta-section.svelte';
  import ProductGlyph from './product-glyph.svelte';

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
      question: 'How much does it cost?',
      answer: `It’s included in Orvo Pro at $${PRO_PLAN.priceUsd} per month, along with every other feature, ${PRO_PLAN.includedIngestGb} GB of monthly telemetry ingest, and ${PRO_PLAN.retentionDays}-day retention. You don’t pay more for additional hosts or team members. You can also self-host Orvo for free.`
    }
  ]);
</script>

<section aria-labelledby="{slug}-faq" class="py-14 md:py-20">
  <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
    <h2 id="{slug}-faq" class="mb-5 text-3xl font-medium tracking-tight lg:text-4xl">{heading}</h2>
    <Accordion.Root type="single" class="w-full">
      {#each priced as item (item.question)}
        <Accordion.Item value={item.question}>
          <Accordion.Trigger class="items-center gap-3 py-4 text-base md:text-lg"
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
  </div>
</section>

<section aria-labelledby="{slug}-next" class="py-14 md:py-20">
  <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
    <h2 id="{slug}-next" class="text-3xl font-medium tracking-tight lg:text-4xl">
      Explore more of Orvo
    </h2>
    <ul class="mt-8 grid gap-6 md:grid-cols-3">
      {#each next as target (target)}
        {@const product = products.find((item) => item.slug === target)!}
        <li class="min-w-0">
          <!-- eslint-disable svelte/no-navigation-without-resolve -->
          <a
            href="/product/{product.slug}"
            class="group focus-visible:outline-ring block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            <Card
              class="border-foreground/20 group-hover:border-foreground/35 h-full gap-0 overflow-hidden border p-0 shadow-none ring-0 motion-safe:transition-colors"
            >
              <ProductGlyph slug={product.slug} />
              <div class="p-5 pt-3">
                <h3
                  class="text-secondary-foreground flex items-center justify-between gap-3 text-lg font-medium"
                >
                  {product.title}
                  <span class="bg-secondary flex size-8 items-center justify-center rounded-full">
                    <IconArrowRight
                      class="text-muted-foreground group-hover:text-foreground size-4"
                      aria-hidden="true"
                    />
                  </span>
                </h3>
                <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
                  {product.content}
                </p>
              </div>
            </Card>
          </a>
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
        </li>
      {/each}
    </ul>
  </div>
</section>

<CtaSection {placement} secondary={{ label: 'See full pricing', href: '/pricing' }} />
