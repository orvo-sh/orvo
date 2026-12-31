<script lang="ts">
  import McpSettings from '$lib/assets/product/mcp-settings.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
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
    [560, 550, 545, 500, 370, 260, 180, 110, 90, 60]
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
      code: `claude mcp add --transport http orvo ${url}`,
      note: 'Then run /mcp inside Claude Code and sign in to Orvo.'
    },
    {
      label: 'Codex',
      code: `codex mcp add orvo --url ${url}
codex mcp login orvo`,
      note: 'The second command opens your browser so you can sign in to Orvo.'
    },
    {
      label: 'Cursor',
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
      label: 'Anything else',
      code: url,
      note: 'Works with clients that support Streamable HTTP and OAuth.'
    }
  ];
  const abilities = [
    {
      title: 'Read the logs',
      text: 'Search by text, severity, or attribute, then open the full record.',
      tools: ['search_logs', 'get_log']
    },
    {
      title: 'Follow a request',
      text: 'Find slow or failed traces and look at the steps that matter.',
      tools: ['search_traces', 'get_trace']
    },
    {
      title: 'See the system',
      text: 'What calls what, how often, and where it’s failing.',
      tools: ['get_service_graph', 'get_app_overview', 'list_apps']
    },
    {
      title: 'Check the numbers',
      text: 'Chart any metric over time, by service or environment.',
      tools: ['query_metrics']
    },
    {
      title: 'Catch up on incidents',
      text: 'What’s open, what set it off, and which rule was watching.',
      tools: ['list_incidents', 'get_incident', 'list_alert_rules', 'get_alert_rule']
    },
    {
      title: 'Look in on jobs',
      text: 'Which ones are healthy and which are overdue.',
      tools: ['list_heartbeat_monitors', 'get_heartbeat_monitor']
    }
  ];
</script>

<ProductHead
  slug="mcp-server"
  title="MCP server for production telemetry"
  description="Connect Claude Code, Codex, or Cursor to your logs, traces, and metrics over MCP. Read-only access, sign in with OAuth, revoke it any time."
/>

<main>
  <ProductHero
    title="Let your coding agent see production."
    intro="The Orvo MCP server gives Claude Code, Codex, and Cursor your real logs, traces, and metrics, so they fix the bug you have instead of the one they imagined."
    placement="mcp"
    docs="/docs/integrations/mcp"
    seed={15}
    wide={{ knots: wide[3]!, strands: wide, ground: wide[3] }}
    narrow={{ knots: narrow[3]!, strands: narrow, ground: narrow[3] }}
  >
    <AgentSession />
  </ProductHero>

  <section aria-labelledby="connect-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-16 gap-y-8 px-3 md:px-6 lg:grid-cols-[0.8fr_1.2fr]"
    >
      <div>
        <SectionIntro id="connect-heading" title="Connect it in a minute.">
          Add one address, then sign in. There’s nothing to install and no API key to paste.
        </SectionIntro>
        <TextLink href="/docs/integrations/mcp" class="mt-5">Read the MCP docs</TextLink>
      </div>
      <CodeTabs {snippets} label="Your agent" />
    </div>
  </section>

  <section aria-labelledby="abilities-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="abilities-heading" title="What your agent can look up.">
        Fourteen tools, and every one of them is read-only.
      </SectionIntro>
      <dl class="border-foreground/20 mt-9 border-t">
        {#each abilities as ability (ability.title)}
          <div
            class="border-foreground/20 grid items-baseline gap-x-8 gap-y-2 border-b py-5 md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)_23rem]"
          >
            <dt class="text-xl font-medium tracking-tight">{ability.title}</dt>
            <dd class="text-secondary-foreground text-lg leading-relaxed">{ability.text}</dd>
            <dd class="flex flex-wrap gap-1.5 md:max-lg:col-start-2">
              {#each ability.tools as tool (tool)}
                <code class="bg-muted rounded-md px-2 py-1 font-mono text-[0.8rem]">{tool}</code>
              {/each}
            </dd>
          </div>
        {/each}
      </dl>
    </div>
  </section>

  <section aria-labelledby="access-heading" class="relative overflow-hidden py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-14 gap-y-10 px-3 md:px-6 lg:grid-cols-[1.15fr_0.85fr]"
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
            class="absolute top-[-1.5%] -left-[70%] w-[202%] max-w-none"
          />
        </div>
      </div>
      <div class="relative z-10">
        <SectionIntro id="access-heading" title="It can look. It can’t touch.">
          You sign in through your browser and choose one organization. The agent can read its
          telemetry and nothing more.
        </SectionIntro>
        <p class="text-secondary-foreground mt-4 text-lg leading-relaxed">
          Every connection is listed in your settings. Revoke one and it stops working straight
          away.
        </p>
      </div>
    </div>
  </section>

  <section aria-labelledby="which-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="which-heading" title="MCP or Scout?" />
      <div class="border-foreground/20 mt-8 grid border-t md:grid-cols-2">
        <div class="border-foreground/20 border-b py-7 md:pr-10">
          <h3 class="text-2xl font-medium tracking-tight">Use MCP when the fix is in the code</h3>
          <p class="text-secondary-foreground mt-2 text-lg leading-relaxed text-pretty">
            Your agent already has the repository open. Now it can match what production did to the
            line that did it. It runs on your own AI plan and uses no Scout credits.
          </p>
        </div>
        <div class="border-foreground/20 border-b py-7 md:border-l md:pl-10">
          <h3 class="text-2xl font-medium tracking-tight">Use Scout for everything around it</h3>
          <p class="text-secondary-foreground mt-2 text-lg leading-relaxed text-pretty">
            Scout also sees releases and dashboards, works in Slack, and can create alerts or
            resolve incidents once you approve.
          </p>
          <TextLink href="/product/scout-ai" class="mt-4">Meet Scout AI</TextLink>
        </div>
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
        question: 'Can the agent change or delete anything in Orvo?',
        answer:
          'No. All 14 tools only read. Creating alerts, editing dashboards, and resolving incidents aren’t available over MCP.'
      },
      {
        question: 'What data does my AI provider see?',
        answer:
          'Whatever the agent looks up goes to the model you’re using, under your agreement with that provider. Keep secrets and personal data out of your telemetry, as you would anyway.'
      },
      {
        question: 'Does it work if I self-host Orvo?',
        answer: 'Yes. Your own instance serves MCP at /api/mcp on its address.'
      },
      {
        question: 'Can it get Orvo set up in my project?',
        answer:
          'That’s a separate step. Ask your agent to read orvo.sh/SKILL.md and it will add OpenTelemetry and send your first data.'
      }
    ]}
  />
</main>
