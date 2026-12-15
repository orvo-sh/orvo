<script lang="ts">
  import { cn } from "@repo/components";
  import {
    IconBrandOpenai,
    IconBrandSlack,
    IconBrandTwilio,
    IconBrandAws,
    IconBrandAzure,
  } from "@tabler/icons-svelte";
  import {
    siClickhouse,
    siMysql,
    siMariadb,
    siMongodb,
    siRedis,
    siSqlite,
    siElasticsearch,
    siOpensearch,
    siApachekafka,
    siRabbitmq,
    siNatsdotio,
    siNodedotjs,
    siGo,
    siPython,
    siDotnet,
    siPhp,
    siRuby,
    siRust,
    siDeno,
    siBun,
    siSvelte,
    siBetterauth,
    siNextdotjs,
    siExpress,
    siFastify,
    siDjango,
    siFlask,
    siStripe,
    siGithub,
    siAnthropic,
    siResend,
    siDiscord,
    siCloudflare,
    siSupabase,
    siSentry,
    siVercel,
    siClerk,
    siAuth0,
    siDatadog,
    siPosthog,
    siNotion,
    siShopify,
    siLinear,
    siGoogle,
    siPaypal,
    siBrevo,
    siMailgun,
    siPusher,
    siAlgolia,
    siIntercom,
    siHubspot,
    siAirtable,
    siNeon,
    siUpstash,
  } from "simple-icons";
  // Official three-colour elephant: https://wiki.postgresql.org/wiki/Logo
  import postgresqlLogo from "./assets/postgresql.svg";
  import { technologyNames, type Technology } from "./technology";
  let {
    technology,
    class: className,
  }: { technology: Technology; class?: string } = $props();
  const icons = {
    clickhouse: siClickhouse,
    postgresql: { hex: "336791", image: postgresqlLogo },
    mysql: siMysql,
    mariadb: siMariadb,
    mongodb: siMongodb,
    redis: siRedis,
    sqlite: siSqlite,
    elasticsearch: siElasticsearch,
    opensearch: siOpensearch,
    kafka: siApachekafka,
    rabbitmq: siRabbitmq,
    nats: siNatsdotio,
    nodejs: siNodedotjs,
    go: siGo,
    python: siPython,
    dotnet: siDotnet,
    php: siPhp,
    ruby: siRuby,
    rust: siRust,
    deno: siDeno,
    bun: siBun,
    sveltekit: siSvelte,
    betterauth: siBetterauth,
    nextjs: siNextdotjs,
    express: siExpress,
    fastify: siFastify,
    django: siDjango,
    flask: siFlask,
    stripe: siStripe,
    github: siGithub,
    anthropic: siAnthropic,
    resend: siResend,
    discord: siDiscord,
    cloudflare: siCloudflare,
    supabase: siSupabase,
    sentry: siSentry,
    vercel: siVercel,
    clerk: siClerk,
    auth0: siAuth0,
    datadog: siDatadog,
    posthog: siPosthog,
    notion: siNotion,
    shopify: siShopify,
    linear: siLinear,
    google: siGoogle,
    paypal: siPaypal,
    brevo: siBrevo,
    mailgun: siMailgun,
    pusher: siPusher,
    algolia: siAlgolia,
    intercom: siIntercom,
    hubspot: siHubspot,
    airtable: siAirtable,
    neon: siNeon,
    upstash: siUpstash,
    openai: { hex: "111111", component: IconBrandOpenai },
    slack: { hex: "4A154B", component: IconBrandSlack },
    twilio: { hex: "F22F46", component: IconBrandTwilio },
    aws: { hex: "FF9900", component: IconBrandAws },
    azure: { hex: "0078D4", component: IconBrandAzure },
  };
  const icon = $derived(icons[technology]);
</script>

<span
  role="img"
  aria-label={technologyNames[technology]}
  data-technology={technology}
  class={cn("technology-icon inline-flex size-4 shrink-0", className)}
  style:--technology-color={`#${icon.hex}`}
>
  {#if "image" in icon}
    <img src={icon.image} class="size-full" alt="" aria-hidden="true" />
  {:else if "path" in icon}
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      class="size-full"
      aria-hidden="true"
    >
      <path fill="currentColor" d={icon.path} />
    </svg>
  {:else}
    <icon.component class="size-full" aria-hidden="true" />
  {/if}
</span>

<style>
  .technology-icon {
    /* Preserve brand hue while keeping yellow, black and white logos legible in both themes. */
    color: oklch(from var(--technology-color) min(l, 0.55) c h);
  }
  :global(.dark) .technology-icon {
    color: oklch(from var(--technology-color) max(l, 0.72) c h);
  }
</style>
