<script lang="ts">
  import { Badge } from "@repo/components/ui/badge";
  import * as Card from "@repo/components/ui/card";

  let { data } = $props();

  const features = $derived([
    {
      name: "Email",
      description:
        "Verification, invitations, password resets, and email alerts.",
      enabled: data.capabilities.email,
      variables: ["SMTP_URL", "EMAIL_FROM"],
    },
    {
      name: "Scout",
      description: "Ask questions about your telemetry with OpenAI.",
      enabled: data.capabilities.scout,
      variables: ["OPENAI_API_KEY"],
    },
    {
      name: "Slack",
      description: "Alerts in your channels, and Scout when it is on.",
      enabled: data.capabilities.slack,
      variables: [
        "SLACK_CLIENT_ID",
        "SLACK_CLIENT_SECRET",
        "SLACK_SIGNING_SECRET",
      ],
    },
    {
      name: "GitHub sign-in",
      description: "Sign in with a GitHub account.",
      enabled: data.capabilities.github,
      variables: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
    },
    {
      name: "Uploads",
      description: "Profile images and Scout attachments in S3 storage.",
      enabled: data.capabilities.uploads,
      variables: [
        "S3_ENDPOINT",
        "S3_REGION",
        "S3_BUCKET_NAME",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
        "CDN_BASE_URL",
      ],
    },
  ]);
</script>

<div class="flex w-full max-w-2xl flex-col gap-6">
  <section class="space-y-1">
    <h2 class="text-base font-medium">Features</h2>
    {#if data.canManageFeatures}
      <p class="max-w-xl text-sm text-muted-foreground">
        Add the variables for a feature to your <code>.env</code> file, then run
        <code>docker compose up -d</code>. See the
        <a
          href="https://orvo.sh/docs/getting-started/self-hosting"
          target="_blank"
          rel="noreferrer"
          class="text-primary hover:underline">self-hosting guide</a
        > for details.
      </p>{:else}<p class="max-w-xl text-sm text-muted-foreground">
        What is set up on this Orvo instance. Ask an organization owner to turn
        on more.
      </p>{/if}
  </section>

  <Card.Root class="gap-0 divide-y rounded-xl p-0 shadow-xs">
    {#each features as feature (feature.name)}
      <div class="flex items-start justify-between gap-4 px-4 py-3">
        <div class="min-w-0 space-y-1">
          <h3 class="text-sm font-medium">{feature.name}</h3>
          <p class="text-sm text-muted-foreground">{feature.description}</p>
          {#if !feature.enabled && data.canManageFeatures}
            <p class="text-xs break-words text-muted-foreground">
              Set <code>{feature.variables.join(", ")}</code>
            </p>
          {/if}
        </div>
        <Badge
          variant="outline"
          class={feature.enabled
            ? "border-green-600/20 bg-green-600/7 text-green-700"
            : "text-muted-foreground"}
        >
          {feature.enabled ? "On" : "Off"}
        </Badge>
      </div>
    {/each}
  </Card.Root>
</div>
