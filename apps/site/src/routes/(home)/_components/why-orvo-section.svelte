<script lang="ts">
  import FounderPortrait from '$lib/assets/founder-portrait.jpg';
  import FounderSignature from '$lib/assets/founder-signature.png';
</script>

<section class="bg-background w-full pt-18 pb-14 md:pt-24 md:pb-20">
  <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
    <div class="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-16">
      <div class="space-y-8">
        <h2 class="max-w-md text-3xl font-medium tracking-tight text-balance lg:text-4xl">
          Observability shouldn’t be a full-time job.
        </h2>

        <div class="text-secondary-foreground space-y-5 text-lg leading-relaxed">
          <p>
            Somewhere along the way, keeping software running became almost as complicated as
            building it.
          </p>
          <p>
            Separate tools for logs, metrics, traces, and infrastructure. Pricing that grows with
            every host and seat. Hours spent jumping between dashboards just to understand one
            issue.
          </p>
        </div>
      </div>

      <div class="space-y-5">
        <p class="text-foreground text-lg leading-relaxed font-medium">
          <mark class="bg-highlight/30 text-foreground rounded-md px-2 py-0.5">
            We think observability should be simpler.
          </mark>
        </p>

        <div class="text-secondary-foreground space-y-5 text-lg leading-relaxed">
          <p>
            One place to understand your systems, with pricing that doesn’t penalise you for
            growing your team or infrastructure—and an open-source codebase built on open
            standards.
          </p>
          <p>
            When something breaks, Orvo helps you find answers instead of handing you more data to
            sift through.
          </p>
        </div>

        <div class="flex items-end gap-4 pt-3">
          <div class="size-16 shrink-0 overflow-hidden">
            <img
              src={FounderPortrait}
              alt="Decie Femayi"
              class="size-full object-cover"
              width="64"
              height="64"
            />
          </div>
          <div class="flex flex-col">
            <img
              src={FounderSignature}
              alt=""
              aria-hidden="true"
              class="-mb-4 h-20 w-auto object-contain object-left opacity-80 dark:invert"
            />
            <p class="text-muted-foreground z-10 text-lg leading-none">
              Decie Femayi · Founder, Orvo
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
