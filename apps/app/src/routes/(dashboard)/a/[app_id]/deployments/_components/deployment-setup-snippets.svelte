<script lang="ts">
  import { page } from "$app/state";
  import { Button } from "@repo/components/ui/button";
  import * as Tabs from "@repo/components/ui/tabs";
  import { toast } from "@repo/components/ui/sonner";
  import { IconCopy, IconKey } from "@tabler/icons-svelte";

  let {
    ingestBaseUrl,
  }: {
    ingestBaseUrl: string;
  } = $props();

  const normalizedIngestUrl = $derived(
    (ingestBaseUrl || "https://ingest.orvo.sh").replace(/\/+$/, ""),
  );

  const githubActionSnippet = $derived(`- name: Record deployment in Orvo
  if: always()
  uses: orvo-sh/deploy-action@v1
  with:
    ingestion-key: \${{ secrets.ORVO_INGESTION_KEY }}
    ingest-url: ${normalizedIngestUrl}
    service: checkout-api
    environment: production
    version: \${{ github.ref_name }}-\${{ github.sha }}
    status: \${{ job.status == 'success' && 'success' || 'failed' }}`);

  const curlSnippet = $derived(`curl -fsS -X POST "${normalizedIngestUrl}/v1/deployments" \\
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: deploy-$(date -u +%Y%m%d%H%M%S)" \\
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "commitSha": "'"$(git rev-parse HEAD)"'",
    "commitMessage": "'"$(git log -1 --pretty=%s)"'",
    "repositoryUrl": "https://github.com/acme/checkout",
    "author": "'"$(git log -1 --pretty=%an)"'",
    "status": "success"
  }'`);

  let activeTab = $state<"github" | "curl">("github");

  const copySnippet = async () => {
    const text = activeTab === "github" ? githubActionSnippet : curlSnippet;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Snippet copied to clipboard.");
    } catch {
      toast.error("Could not copy snippet.");
    }
  };
</script>

<div class="space-y-4">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <Tabs.Root bind:value={activeTab}>
      <Tabs.List>
        <Tabs.Trigger value="github">GitHub Actions</Tabs.Trigger>
        <Tabs.Trigger value="curl">cURL</Tabs.Trigger>
      </Tabs.List>
    </Tabs.Root>

    <div class="flex items-center gap-2">
      <Button
        href={`/a/${page.params.app_id}/settings/ingest-keys`}
        variant="outline"
        size="sm"
      >
        <IconKey data-slot="button-icon" />
        Ingestion keys
      </Button>
      <Button variant="secondary" size="sm" onclick={copySnippet}>
        <IconCopy data-slot="button-icon" />
        Copy
      </Button>
    </div>
  </div>

  {#if activeTab === "github"}
    <pre
      class="max-h-80 overflow-x-auto rounded-lg border bg-muted/40 p-3.5 font-mono text-xs leading-relaxed text-foreground"
    ><code>{githubActionSnippet}</code></pre>
    <p class="text-xs text-muted-foreground">
      Automatically captures commit SHA, commit message, repository link, author name, GitHub avatar, and job idempotency.
    </p>
  {:else}
    <pre
      class="max-h-80 overflow-x-auto rounded-lg border bg-muted/40 p-3.5 font-mono text-xs leading-relaxed text-foreground"
    ><code>{curlSnippet}</code></pre>
    <p class="text-xs text-muted-foreground">
      Replace <code>YOUR_INGESTION_KEY</code> with an active key from your app settings. Repeat calls with the same <code>Idempotency-Key</code> safely update status.
    </p>
  {/if}
</div>
