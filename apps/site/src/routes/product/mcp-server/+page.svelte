<script lang="ts">
  import McpSettings from '$lib/assets/product/mcp-settings.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { ClaudeCodeIcon } from '@repo/components/icons/claude-code';
  import { CodexIcon } from '@repo/components/icons/codex';
  import { CursorIcon } from '@repo/components/icons/cursor';
  import { McpIcon } from '@repo/components/icons/mcp';
  import { Card } from '@repo/components/ui/card';
  import {
    IconAlertTriangle,
    IconArrowRight,
    IconBinaryTree2,
    IconChartLine,
    IconHeartbeat,
    IconLayoutGrid,
    IconNetwork,
    IconRocket,
    IconServer,
    IconTerminal2
  } from '@tabler/icons-svelte';
  import CodeTabs from '../_components/code-tabs.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import AgentSession from './_components/agent-session.svelte';

  // Four strands that cross over and carry on together.
  const weave = (from: number, step: number, x: number[], y: number[]): Pt[][] =>
    [0, 1, 2, 3].map((i) =>
      x.map((at, k) => {
        const order = k > 3 && k < 7 ? 3 - i : i;
        return [at, y[k]! + from + order * step] as const;
      })
    );
  const wide = weave(
    0,
    30,
    [-1300, -200, 260, 560, 800, 960, 1110, 1290, 1460, 2700],
    [560, 550, 545, 505, 400, 310, 236, 168, 142, 130]
  );
  const narrow = weave(
    0,
    17,
    [-800, -80, 40, 120, 190, 236, 282, 340, 420, 1300],
    [590, 582, 570, 548, 516, 494, 474, 452, 440, 430]
  );

  const url = 'https://app.orvo.sh/api/mcp';
  const snippets = [
    {
      label: 'Claude Code',
      icon: ClaudeCodeIcon,
      code: `claude mcp add --transport http orvo ${url}`,
      note: 'Then run /mcp inside Claude Code and sign in to Orvo.'
    },
    {
      label: 'Codex',
      icon: CodexIcon,
      code: `codex mcp add orvo --url ${url}
codex mcp login orvo`,
      note: 'The second command opens your browser so you can sign in to Orvo.'
    },
    {
      label: 'Cursor',
      icon: CursorIcon,
      code: `{
  "mcpServers": {
    "orvo": {
      "url": "${url}"
    }
  }
}`,
      note: 'Save this as .cursor/mcp.json, then sign in to Orvo when Cursor asks.'
    },
    {
      label: 'Other clients',
      icon: McpIcon,
      code: url,
      note: 'Works with clients that support Streamable HTTP and OAuth.'
    }
  ];

  const abilities = [
    {
      title: 'Logs',
      icon: IconTerminal2,
      text: 'Search by message, severity, service, or attribute, then open the full record.',
      tools: ['search_logs', 'get_log']
    },
    {
      title: 'Traces',
      icon: IconBinaryTree2,
      text: 'Find slow and failed requests and inspect the spans that matter.',
      tools: ['search_traces', 'get_trace']
    },
    {
      title: 'Metrics',
      icon: IconChartLine,
      text: 'Query performance and custom metrics by service or environment.',
      tools: ['query_metrics']
    },
    {
      title: 'Services',
      icon: IconNetwork,
      text: 'See how your services connect and how each one is doing.',
      tools: ['list_apps', 'get_app_overview', 'get_service_graph']
    },
    {
      title: 'Deployments',
      icon: IconRocket,
      text: 'Check what shipped, and compare errors and latency before and after.',
      tools: ['list_deployments', 'get_deployment_impact']
    },
    {
      title: 'Incidents and alerts',
      icon: IconAlertTriangle,
      text: 'Check what’s open, what caused it, and which rule was watching.',
      tools: ['list_incidents', 'get_incident', 'list_alert_rules', 'get_alert_rule']
    },
    {
      title: 'Heartbeats',
      icon: IconHeartbeat,
      text: 'Find scheduled jobs that are late or have missed a check-in.',
      tools: ['list_heartbeat_monitors', 'get_heartbeat_monitor', 'get_heartbeat_check_in_history']
    },
    {
      title: 'Hosts',
      icon: IconServer,
      text: 'See which servers are reporting, and their CPU, memory, and disk.',
      tools: ['list_hosts', 'get_host']
    },
    {
      title: 'Dashboards',
      icon: IconLayoutGrid,
      text: 'Read your team’s dashboards, or group results by endpoint, status code, or model.',
      tools: ['list_dashboards', 'get_dashboard', 'query_dashboard_panel']
    }
  ];
</script>

<ProductHead
  slug="mcp-server"
  title="MCP server for your production telemetry"
  description="Connect Claude Code, Codex, or Cursor to your logs, traces, and metrics through MCP, with read-only access you can revoke at any time."
/>

<main>
  <ProductHero
    title="Let your coding agent see production."
    intro="Connect Claude Code, Codex, or Cursor to Orvo through MCP, so your agent can investigate with real logs, traces, and metrics."
    placement="mcp"
    docs="/docs/integrations/mcp"
    demo={false}
    seed={15}
    wide={{ knots: wide[3]!, strands: wide, ground: wide[3] }}
    narrow={{ knots: narrow[3]!, strands: narrow, ground: narrow[3] }}
  >
    <AgentSession />
  </ProductHero>

  <section aria-labelledby="connect-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-x-14 gap-y-8 px-3 md:px-6 lg:grid-cols-[0.75fr_1.25fr]"
    >
      <div>
        <SectionIntro id="connect-heading" title="Connect the agent you already use.">
          Add the Orvo MCP server and sign in through your browser. There’s no API key to create or
          share.
        </SectionIntro>
        <TextLink href="/docs/integrations/mcp" class="mt-5">Read the setup guide</TextLink>
      </div>
      <CodeTabs {snippets} label="Your agent" />
    </div>
  </section>

  <section aria-labelledby="abilities-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="abilities-heading" title="Everything your agent needs to investigate.">
        The server has 22 tools for exploring your telemetry, and your agent chooses which ones to
        use.
      </SectionIntro>
      <ul class="mt-9 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {#each abilities as ability (ability.title)}
          <li>
            <Card class="border-foreground/20 h-full gap-0 border p-5 shadow-none ring-0">
              <h3 class="text-secondary-foreground flex items-center gap-2.5 text-lg font-medium">
                <ability.icon class="text-muted-foreground size-5" aria-hidden="true" />
                {ability.title}
              </h3>
              <p class="text-muted-foreground mt-1.5 mb-5 text-base leading-relaxed">
                {ability.text}
              </p>
              <ul class="mt-auto flex flex-wrap gap-1.5" aria-label="Tools">
                {#each ability.tools as tool (tool)}
                  <li class="bg-muted rounded-md px-2 py-1 font-mono text-[0.8rem]">{tool}</li>
                {/each}
              </ul>
            </Card>
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <section aria-labelledby="access-heading" class="relative overflow-hidden py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-x-14 gap-y-10 px-3 md:px-6 lg:grid-cols-[1.15fr_0.85fr]"
    >
      <div class="relative max-lg:order-last">
        <Scribble
          size={[760, 520]}
          color="color-mix(in oklab, var(--color-crayon-1) 72%, white)"
          w={46}
          seed={2}
          class="absolute -bottom-[22%] -left-[15%] w-[84%]"
        />
        <!-- The page itself, without the menus around it. -->
        <div
          class="border-foreground/20 bg-card relative aspect-square overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)] sm:aspect-[6/5]"
        >
          <img
            src={McpSettings}
            alt="MCP settings in Orvo, with the server address and two connected clients, Claude Code and Cursor, each with a Revoke button"
            width="2880"
            height="1720"
            loading="lazy"
            class="absolute top-[-9.5%] -left-[70%] w-[202%] max-w-none"
          />
        </div>
      </div>
      <div class="relative z-10">
        <SectionIntro id="access-heading" title="Your agent can read, but never change anything.">
          Every tool is read-only. You choose which organisation to connect when you sign in, and
          your agent only sees that one.
        </SectionIntro>
        <p class="text-secondary-foreground mt-4 text-lg leading-relaxed">
          You can see your connected agents in settings and revoke their access whenever you like.
        </p>
      </div>
    </div>
  </section>

  <section aria-labelledby="which-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="which-heading" title="Should you use MCP or Scout?">
        They can both search your telemetry. It mostly depends on where you’re working.
      </SectionIntro>
      <div class="mt-9 grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card class="border-foreground/20 gap-0 border p-5 shadow-none ring-0">
          <h3 class="text-secondary-foreground text-lg font-medium">
            Use MCP when you’re in your editor
          </h3>
          <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
            Your agent can read your code, so it can connect an error in production to the line that
            caused it and write the fix. It runs on your own AI plan and doesn’t use Scout credits.
          </p>
        </Card>
        <Card class="border-foreground/20 gap-0 border p-5 shadow-none ring-0">
          <h3 class="text-secondary-foreground text-lg font-medium">
            Use Scout when you’re in Orvo or Slack
          </h3>
          <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
            Scout knows what you’re looking at. It can also build dashboards and create alert rules
            with your approval.
            <!-- eslint-disable svelte/no-navigation-without-resolve -->
            <a
              href="/product/scout-ai"
              class="text-foreground inline-flex items-center underline underline-offset-4"
            >
              Explore Scout AI <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
            </a>
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
          </p>
        </Card>
      </div>
    </div>
  </section>

  <ProductClose
    slug="mcp-server"
    heading="Questions about MCP"
    placement="mcp_cta"
    next={['scout-ai', 'log-management', 'distributed-tracing']}
    questions={[
      {
        question: 'What is MCP?',
        answer:
          'The Model Context Protocol is an open standard that lets AI tools use other software. Orvo’s MCP server gives your agent a set of tools for searching your telemetry.'
      },
      {
        question: 'Which agents does it work with?',
        answer:
          'Claude Code, Codex, Cursor, and any other client that supports MCP over Streamable HTTP with OAuth.'
      },
      {
        question: 'Can my agent change or delete anything in Orvo?',
        answer:
          'No. All 22 tools are read-only. Creating alert rules, editing dashboards, and resolving incidents aren’t available through MCP.'
      },
      {
        question: 'What can my AI provider see?',
        answer:
          'The telemetry your agent looks up is sent to the model you’re using, under your agreement with that provider. Avoid sending passwords or personal data in your telemetry.'
      },
      {
        question: 'Does it work if I self-host Orvo?',
        answer: 'Yes. Your own instance has an MCP server at /api/mcp.'
      },
      {
        question: 'Can an agent set up Orvo for me?',
        answer:
          'Yes. Ask it to read orvo.sh/SKILL.md and it will add OpenTelemetry to your project and send your first data.'
      }
    ]}
  />
</main>
