<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import {
    addStatusPageDomainCommand,
    removeStatusPageDomainCommand,
    verifyStatusPageDomainCommand,
  } from "$lib/api/status-pages.remote";
  import { cn } from "@repo/components";
  import { Badge } from "@repo/components/ui/badge";
  import { Button } from "@repo/components/ui/button";
  import { Input } from "@repo/components/ui/input";
  import { toast } from "@repo/components/ui/sonner";
  import { IconCopy } from "@tabler/icons-svelte";

  let {
    pageId,
    defaultUrl,
    enabled,
    domains,
  }: {
    pageId: string;
    defaultUrl: string | null;
    enabled: boolean;
    domains: {
      id: string;
      hostname: string;
      status:
        | "pending_verification"
        | "pending_ssl"
        | "active"
        | "failed"
        | "expired";
      statusDetail: string | null;
      records: { type: string; name: string; value: string }[];
    }[];
  } = $props();

  const statusLabels = {
    pending_verification: "Waiting for DNS",
    pending_ssl: "Issuing certificate",
    active: "Active",
    failed: "Failed",
    expired: "Expired",
  };
  const statusTone = {
    pending_verification: "border-amber-600/20 bg-amber-600/7 text-amber-800",
    pending_ssl: "border-amber-600/20 bg-amber-600/7 text-amber-800",
    active: "border-green-600/20 bg-green-600/7 text-green-700",
    failed: "border-red-600/20 bg-red-600/7 text-red-800",
    expired:
      "border-muted-foreground/20 bg-muted-foreground/7 text-muted-foreground",
  };

  let hostname = $state("");
  let busy = $state<string | null>(null);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied.");
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const run = async <T,>(
    key: string,
    action: () => Promise<
      { success: true; data: T } | { success: false; error: string }
    >,
    message: (data: T) => string,
  ) => {
    busy = key;
    const result = await action();
    busy = null;
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    await invalidateAll();
    toast.success(message(result.data));
  };
</script>

<div class="flex flex-col gap-6">
  <section class="space-y-2">
    <h3 class="text-sm font-medium">Default address</h3>
    {#if defaultUrl}
      <div class="flex items-center gap-2 rounded-md bg-muted px-3 py-2">
        <code class="min-w-0 flex-1 truncate text-sm">{defaultUrl}</code>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy address"
          onclick={() => copy(defaultUrl)}
        >
          <IconCopy />
        </Button>
      </div>
    {:else}
      <p class="text-sm text-muted-foreground">
        Set <code class="font-mono">STATUS_PAGES_DOMAIN</code> or
        <code class="font-mono">STATUS_PAGES_URL</code>
        to give pages an address.
      </p>
    {/if}
  </section>

  <section class="space-y-3">
    <div>
      <h3 class="text-sm font-medium">Custom domain</h3>
      <p class="text-sm text-muted-foreground">
        Serve this page from a subdomain you own, like status.example.com.
      </p>
    </div>

    {#if !enabled}
      <p class="text-sm text-muted-foreground">
        Custom domains aren't set up on this Orvo deployment.
      </p>
    {:else if domains.length === 0}
      <form
        class="flex flex-wrap gap-2"
        onsubmit={(event) => {
          event.preventDefault();
          void run(
            "add",
            () => addStatusPageDomainCommand({ pageId, hostname }),
            () => "Domain added. Now create the DNS records below.",
          ).then(() => (hostname = ""));
        }}
      >
        <Input
          bind:value={hostname}
          placeholder="status.example.com"
          class="max-w-sm font-mono"
        />
        <Button type="submit" loading={busy === "add"}>Add domain</Button>
      </form>
    {/if}

    {#each domains as domain (domain.id)}
      <div class="space-y-4 rounded-lg border p-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono text-sm font-medium">{domain.hostname}</span>
          <Badge variant="outline" class={cn("h-5", statusTone[domain.status])}
            >{statusLabels[domain.status]}</Badge
          >
          <div class="ml-auto flex gap-2">
            {#if domain.status === "pending_verification" || domain.status === "pending_ssl"}
              <Button
                variant="outline"
                size="sm"
                loading={busy === `verify:${domain.id}`}
                onclick={() =>
                  run(
                    `verify:${domain.id}`,
                    () => verifyStatusPageDomainCommand(domain.id),
                    (data) =>
                      data.status === "active"
                        ? "Domain is live."
                        : data.status === "pending_ssl"
                          ? "Ownership confirmed. Issuing the certificate now."
                          : "Not found yet. DNS changes can take a few minutes.",
                  )}>Check now</Button
              >
            {/if}
            <Button
              variant="ghost"
              size="sm"
              loading={busy === `remove:${domain.id}`}
              onclick={() =>
                run(
                  `remove:${domain.id}`,
                  () => removeStatusPageDomainCommand(domain.id),
                  () => "Domain removed.",
                )}>Remove</Button
            >
          </div>
        </div>

        {#if domain.statusDetail && domain.status !== "active"}
          <p class="text-sm text-muted-foreground">{domain.statusDetail}</p>
        {/if}

        {#if domain.status !== "active"}
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs text-muted-foreground">
                <tr
                  ><th class="py-1 pr-4 font-medium">Type</th><th
                    class="py-1 pr-4 font-medium">Name</th
                  ><th class="py-1 font-medium">Value</th></tr
                >
              </thead>
              <tbody class="font-mono">
                {#each domain.records as record (record.type)}
                  <tr class="border-t">
                    <td class="py-2 pr-4">{record.type}</td>
                    <td class="py-2 pr-4">
                      <button
                        type="button"
                        class="hover:underline"
                        onclick={() => copy(record.name)}>{record.name}</button
                      >
                    </td>
                    <td class="py-2">
                      <button
                        type="button"
                        class="text-left break-all hover:underline"
                        onclick={() => copy(record.value)}
                        >{record.value}</button
                      >
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="text-xs text-muted-foreground">
            We check every few minutes. Claims that aren't finished within 7
            days expire.
          </p>
        {/if}
      </div>
    {/each}
  </section>
</div>
