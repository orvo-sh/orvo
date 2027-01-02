<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { invalidateAll } from "$app/navigation";
  import { page as appPage } from "$app/state";
  import { startAutoRefresh } from "$lib/browser/auto-refresh";
  import {
    deleteStatusPagePostCommand,
    setStatusPageVisibilityCommand,
  } from "$lib/api/status-pages.remote";
  import { cn } from "@repo/components";
  import { Badge } from "@repo/components/ui/badge";
  import { Button, buttonVariants } from "@repo/components/ui/button";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import { toast } from "@repo/components/ui/sonner";
  import * as Tabs from "@repo/components/ui/tabs";
  import {
    IconDots,
    IconExternalLink,
    IconPlus,
    IconTrash,
  } from "@tabler/icons-svelte";
  import { onMount } from "svelte";

  import PageContainer from "../../_components/page-container/page-container.svelte";
  import ComponentsEditor from "./_components/components-editor.svelte";
  import DomainPanel from "./_components/domain-panel.svelte";
  import { postStatusLabels, type PostStatus } from "./_components/labels";
  import PostDialog from "./_components/post-dialog.svelte";
  import SettingsPanel from "./_components/settings-panel.svelte";

  let { data } = $props();

  const statusPage = $derived(data.page);
  const liveUrl = $derived(
    statusPage.domains.find((domain) => domain.status === "active")
      ? `https://${statusPage.domains.find((domain) => domain.status === "active")!.hostname}`
      : statusPage.defaultUrl,
  );
  const openPosts = $derived(
    statusPage.posts.filter(
      (post) => post.status !== "resolved" && post.status !== "completed",
    ),
  );

  let tab = $state("components");
  let publishing = $state(false);
  let postDialog = $state<{
    open: boolean;
    kind: "incident" | "maintenance";
    post: { id: string; title: string; status: PostStatus } | null;
  }>({ open: false, kind: "incident", post: null });

  onMount(() =>
    startAutoRefresh({ refresh: () => invalidateAll(), intervalMs: 15_000 }),
  );

  const setVisibility = async (visibility: "draft" | "public") => {
    publishing = true;
    const result = await settleCommand(
      setStatusPageVisibilityCommand({
        id: statusPage.id,
        visibility,
      }),
    );
    publishing = false;
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    await invalidateAll();
    if (data.settings.publishingEnabled && !result.data.synced) {
      toast.warning(
        visibility === "public"
          ? "Saved. Publishing is delayed; we'll retry automatically."
          : "Saved as draft. Unpublishing is delayed; we'll retry automatically.",
      );
      return;
    }
    toast.success(
      visibility === "public"
        ? data.settings.publishingEnabled
          ? "Published. Your status page is live."
          : "Marked public. It goes live once publishing is set up."
        : "Unpublished. Visitors now see a not-found page.",
    );
  };

  const deletePost = async (id: string) => {
    const result = await settleCommand(deleteStatusPagePostCommand(id));
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    await invalidateAll();
    toast.success("Post deleted.");
  };

  const formatTime = (value: Date | string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(value))
      : "—";

  const stateTone = {
    live: "border-green-600/20 bg-green-600/7 text-green-700",
    publishing: "border-amber-600/20 bg-amber-600/7 text-amber-800",
    draft:
      "border-muted-foreground/20 bg-muted-foreground/7 text-muted-foreground",
  };
  const stateLabel = {
    live: "Live",
    publishing: "Publishing…",
    draft: "Draft",
  };
</script>

<PageContainer
  title={statusPage.title}
  back={{
    href: `/a/${appPage.params.app_id}/status-pages`,
    title: "Status pages",
  }}
  contentClass="px-4 py-6 sm:px-6"
>
  {#snippet actions()}
    <Badge
      variant="outline"
      class={cn("h-6", stateTone[statusPage.publishState])}
    >
      {stateLabel[statusPage.publishState]}
    </Badge>
    {#if liveUrl && statusPage.publishState !== "draft"}
      <!-- eslint-disable svelte/no-navigation-without-resolve -->
      <a
        href={liveUrl}
        target="_blank"
        rel="noopener noreferrer"
        class={buttonVariants({ variant: "outline" })}
      >
        <IconExternalLink /> View page
      </a>
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
    {/if}
    {#if statusPage.visibility === "draft"}
      <Button loading={publishing} onclick={() => setVisibility("public")}
        >Publish</Button
      >
    {:else}
      <Button
        variant="outline"
        loading={publishing}
        onclick={() => setVisibility("draft")}>Unpublish</Button
      >
    {/if}
  {/snippet}

  <div class="flex w-full max-w-4xl flex-col gap-6">
    {#if !data.settings.publishingEnabled}
      <p
        class="rounded-lg border border-amber-600/30 bg-amber-600/5 px-4 py-3 text-sm text-amber-900"
      >
        Publishing is off on this deployment, so changes are saved but not shown
        publicly yet.
      </p>
    {/if}

    <Tabs.Root bind:value={tab} class="gap-4">
      <Tabs.List variant="line" class="w-full justify-start border-b">
        <Tabs.Trigger value="components" class="px-3">Components</Tabs.Trigger>
        <Tabs.Trigger value="posts" class="px-3">
          Posts
          {#if openPosts.length > 0}
            <span
              class="rounded-sm border border-red-600/40 bg-red-600/10 px-1 font-mono text-xs text-red-800"
            >
              {openPosts.length}
            </span>
          {/if}
        </Tabs.Trigger>
        <Tabs.Trigger value="domain" class="px-3">Domain</Tabs.Trigger>
        <Tabs.Trigger value="settings" class="px-3">Settings</Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="components">
        <ComponentsEditor
          pageId={statusPage.id}
          components={statusPage.components}
          monitors={data.monitors}
        />
      </Tabs.Content>

      <Tabs.Content value="posts" class="flex flex-col gap-4">
        <div class="flex flex-wrap gap-2">
          <Button
            onclick={() =>
              (postDialog = { open: true, kind: "incident", post: null })}
          >
            <IconPlus /> Report incident
          </Button>
          <Button
            variant="outline"
            onclick={() =>
              (postDialog = { open: true, kind: "maintenance", post: null })}
          >
            <IconPlus /> Schedule maintenance
          </Button>
        </div>

        {#if statusPage.posts.length === 0}
          <p class="py-6 text-sm text-muted-foreground">
            No posts yet. Uptime incidents in Orvo aren't posted automatically:
            you decide what customers see.
          </p>
        {:else}
          <div class="divide-y rounded-lg border">
            {#each statusPage.posts as post (post.id)}
              {@const closed =
                post.status === "resolved" || post.status === "completed"}
              <div class="flex flex-col gap-2 px-4 py-3">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-medium">{post.title}</span>
                  <Badge
                    variant="outline"
                    class={cn(
                      "h-5",
                      closed
                        ? "border-green-600/20 bg-green-600/7 text-green-700"
                        : post.kind === "maintenance"
                          ? "border-blue-600/20 bg-blue-600/7 text-blue-800"
                          : "border-red-600/20 bg-red-600/7 text-red-800",
                    )}>{postStatusLabels[post.status]}</Badge
                  >
                  <span class="text-xs text-muted-foreground">
                    {post.kind === "maintenance"
                      ? `${formatTime(post.startsAt)} – ${formatTime(post.endsAt)}`
                      : formatTime(post.createdAt)}
                  </span>
                  <div class="ml-auto flex items-center gap-1">
                    {#if !closed}
                      <Button
                        variant="outline"
                        size="sm"
                        onclick={() =>
                          (postDialog = {
                            open: true,
                            kind: post.kind,
                            post: {
                              id: post.id,
                              title: post.title,
                              status: post.status,
                            },
                          })}>Post update</Button
                      >
                    {/if}
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger
                        class={buttonVariants({
                          variant: "ghost",
                          size: "icon-sm",
                        })}
                        aria-label="Post actions"
                        ><IconDots /></DropdownMenu.Trigger
                      >
                      <DropdownMenu.Content align="end">
                        <DropdownMenu.Item
                          variant="destructive"
                          onSelect={() => deletePost(post.id)}
                        >
                          <IconTrash /> Delete post
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Root>
                  </div>
                </div>
                {#if post.updates[0]}
                  <p
                    class="line-clamp-2 text-sm whitespace-pre-line text-muted-foreground"
                  >
                    {post.updates[0].body}
                  </p>
                {/if}
                {#if post.updates.length > 1}
                  <p class="text-xs text-muted-foreground">
                    {post.updates.length} updates
                  </p>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </Tabs.Content>

      <Tabs.Content value="domain">
        <DomainPanel
          pageId={statusPage.id}
          defaultUrl={statusPage.defaultUrl}
          enabled={data.settings.customDomainsEnabled}
          domains={statusPage.domains}
        />
      </Tabs.Content>

      <Tabs.Content value="settings">
        <SettingsPanel {statusPage} domain={data.settings.domain} />
      </Tabs.Content>
    </Tabs.Root>
  </div>
</PageContainer>

<PostDialog
  bind:open={postDialog.open}
  pageId={statusPage.id}
  kind={postDialog.kind}
  post={postDialog.post}
  components={statusPage.components}
/>
