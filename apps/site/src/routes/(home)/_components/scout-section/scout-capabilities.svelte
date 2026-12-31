<script lang="ts">
  import { ClaudeIcon } from '@repo/components/icons/claude';
  import { CodexIcon } from '@repo/components/icons/codex';
  import { CursorIcon } from '@repo/components/icons/cursor';
  import { McpIcon } from '@repo/components/icons/mcp';
  import { Card, CardContent } from '@repo/components/ui/card';
  import { IconArrowRight, IconCheck, IconSearch } from '@tabler/icons-svelte';
  import ScoutContextPreview from './scout-context-preview.svelte';
  import ScoutFindPreview from './scout-find-preview.svelte';
  import ScoutSlackPreview from './scout-slack-preview.svelte';
</script>

<div class="mx-auto w-full max-w-6xl">
  <div class="grid gap-6 md:grid-cols-2">
    <Card class="border-foreground/20 bg-card min-w-0 gap-0 border p-0 shadow-none ring-0">
      <div class="scout-detail-preview h-60 overflow-hidden px-5 pt-3">
        <div class="w-full">
          <ScoutContextPreview />
        </div>
      </div>
      <CardContent class="p-5 pt-3">
        <h3 class="text-secondary-foreground text-lg font-medium">
          Get answers without losing context
        </h3>
        <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
          Open Scout from any log, trace, deployment, alert, or incident and ask about what you’re
          looking at without copying IDs or leaving the page.
        </p>
      </CardContent>
    </Card>

    <Card class="border-foreground/20 bg-card min-w-0 gap-0 border p-0 shadow-none ring-0">
      <div class="scout-detail-preview h-60 overflow-hidden px-5 pt-3">
        <div class="w-full">
          <ScoutFindPreview />
        </div>
      </div>
      <CardContent class="p-5 pt-3">
        <h3 class="text-secondary-foreground text-lg font-medium">Can’t find it? Just ask.</h3>
        <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
          Press <kbd class="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-xs">F</kbd
          >
          and describe the logs, traces, deployments, metrics, or hosts you need. Scout navigates you
          straight to the filtered view.
        </p>
      </CardContent>
    </Card>
  </div>

  <div class="mt-14 space-y-6 md:mt-16">
    <div class="space-y-1.5">
      <h3 class="text-foreground text-2xl font-medium tracking-tight">Take Scout beyond Orvo.</h3>
      <p class="text-muted-foreground text-base leading-relaxed">
        Bring Scout into your Slack threads or connect your coding agent through MCP.
      </p>
    </div>

    <div class="grid gap-6 md:grid-cols-2">
      <Card class="border-foreground/20 bg-card min-w-0 gap-0 border p-0 shadow-none ring-0">
        <div class="scout-detail-preview h-80 overflow-hidden px-5 pt-3">
          <div class="w-full">
            <ScoutSlackPreview />
          </div>
        </div>
        <CardContent class="p-5 pt-3">
          <h3 class="text-secondary-foreground text-lg font-medium">
            Investigate with Scout AI in Slack
          </h3>
          <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
            Ask Scout AI about an alert, check which services are affected, and continue the
            investigation in a Slack thread.
            <a
              href="/docs/integrations/slack"
              class="text-foreground inline-flex items-center text-base underline underline-offset-4"
            >
              Explore Slack <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
            </a>
          </p>
        </CardContent>
      </Card>

      <Card class="border-foreground/20 bg-card min-w-0 gap-0 border p-0 shadow-none ring-0">
        <div class="scout-detail-preview h-80 overflow-hidden px-5 pt-3">
          <div class="w-full">
            <div class="flex items-center justify-between gap-3 py-4">
              <span class="flex items-center gap-2 text-sm font-medium">
                <McpIcon class="size-4" alt="" />
                Orvo MCP
              </span>
              <ul class="flex items-center gap-3" aria-label="Compatible agents">
                <li title="Claude"><ClaudeIcon class="size-5" /></li>
                <li title="Codex"><CodexIcon class="size-5 dark:invert" /></li>
                <li title="Cursor"><CursorIcon class="size-5" /></li>
              </ul>
            </div>
            <div class="space-y-5 pt-4">
              <div class="bg-muted rounded-xl rounded-br-sm px-3 py-2.5 text-sm leading-relaxed">
                Why did checkout errors increase in the last hour?
              </div>
              <div class="space-y-4">
                <div class="flex items-start gap-2.5 text-sm">
                  <IconSearch
                    class="text-muted-foreground mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div class="min-w-0 flex-1">
                    <p class="font-mono text-xs">search_traces</p>
                    <p class="text-muted-foreground mt-1 text-xs">
                      Follow failed checkout requests
                    </p>
                  </div>
                  <IconCheck class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                </div>
                <div class="flex items-start gap-2.5 text-sm">
                  <IconSearch
                    class="text-muted-foreground mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div class="min-w-0 flex-1">
                    <p class="font-mono text-xs">search_logs</p>
                    <p class="text-muted-foreground mt-1 text-xs">
                      Find payment errors for the same requests
                    </p>
                  </div>
                  <IconCheck class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                </div>
              </div>
              <p class="border-t pt-4 text-sm leading-relaxed">
                The failed requests share a timeout in <strong class="font-medium">payments</strong
                >.
              </p>
            </div>
          </div>
        </div>
        <CardContent class="p-5 pt-3">
          <h3 class="text-secondary-foreground text-lg font-medium">Bring your own agent</h3>
          <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
            Use Claude, Codex, or Cursor to investigate Orvo telemetry through MCP, with read-only
            access to your organisation.
            <a
              href="/docs/integrations/mcp"
              class="text-foreground inline-flex items-center text-base underline underline-offset-4"
            >
              Explore MCP <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
            </a>
          </p>
        </CardContent>
      </Card>
    </div>
  </div>
</div>

<style>
  .scout-detail-preview {
    mask-image: linear-gradient(to bottom, black 45%, transparent 100%);
  }
</style>
