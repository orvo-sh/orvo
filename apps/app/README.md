# Orvo app

The SvelteKit web app for Orvo: the dashboard, auth, billing, Scout, the MCP
server, and the background workers that evaluate alerts and heartbeats and
deliver notifications. Telemetry arrives through the Go services in
[`apps/ingest`](../ingest).

## Running locally

Follow [Getting Started](../../README.md#getting-started) in the root README,
which covers dependencies, Postgres and ClickHouse migrations, NATS, and ingest.
To run only the app afterwards, from the repository root:

```sh
pnpm --filter app dev   # http://localhost:5173
```

[`.env.example`](.env.example) lists every variable the app reads, and the
[environment variable reference](../site/content/docs/reference/environment-variables.md)
explains each one. The app refuses to start without an `ENCRYPTION_SECRET` of at
least 32 characters, or with `STRIPE_SECRET_KEY` set but the rest of the billing
configuration missing.

| Command | What it does |
| --- | --- |
| `pnpm --filter app dev` | Start the dev server |
| `pnpm --filter app build` | Build the Node server into `build/` |
| `pnpm --filter app start` | Run the built server, reading `.env` if present |
| `pnpm --filter app check` | Type-check with `svelte-check` |
| `pnpm --filter app lint` | Lint with ESLint |
| `pnpm --filter app test` | Run unit, integration, and browser tests (needs Docker) |
| `pnpm --filter app email:generate` | Regenerate email templates after editing the `.html` sources |

See [the test README](tests/README.md) for what each suite proves and
[`Dockerfile`](Dockerfile) for the production image.

## Feedback

Feedback goes to Orvo's Sey workspace, whose ID is set in `src/lib/feedback.ts`.
The workspace needs a feedback board and a deployed client supporting
`submitFeedback()`. The sidebar's **Feedback** dialog lazily loads Sey's headless
client and identifies the signed-in user when sending. It sends only the description
and images the user attaches; no widget is mounted.

**Take screenshot** captures the current app viewport, excluding the dialog and
toasts, and adds a removable preview. Image files can also be selected or pasted.
Closing the dialog keeps the draft while the sidebar is mounted. Successful
submission clears it; a failure preserves the description and attachments for retry.

## Scout dashboards and token usage

Use **Dashboards → Create with Scout**, or open a dashboard and select Scout in
its header. For example: “Create and save a Scout token usage dashboard with input
and output token totals, usage over time, and a breakdown by model.” Scout edits
the visible grid and settings using revision-checked browser tools. A request for
a draft leaves it unsaved; a request to create or save persists the visible form.

The manual panel editor also supports **Traces → Input tokens / Output tokens /
Total tokens**, with model/provider filters and grouping. These measures sum
reported per-call usage; they do not average it. Input plus output is the total—do
not add the total series to those two series again. Missing usage remains absent.

Scout emits one `orvo-scout` client span per completed model step, including tool
loop steps and title generation. The spans include `gen_ai.provider.name`,
`gen_ai.request.model`, `gen_ai.response.model`, and reported
`gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, and
`gen_ai.usage.total_tokens`. `orvo.scout.purpose` distinguishes `conversation` from
`title`. Prompt and response contents are not added to these spans. No aggregate
turn span repeats those token fields. Usage spans are retained independently of
parent HTTP trace sampling, while normal self-telemetry keeps its sampler choice.

These spans use Orvo's existing self-telemetry exporter: configure `OTEL_ENDPOINT`
and `OTEL_INGESTION_KEY` and restart the app to load instrumentation. The resource
service is `orvo-app-server`. Build the dashboard in the app associated with that
ingestion key. Only newly recorded calls contain usage fields; old traces are not
backfilled. Totals describe provider-reported usage in retained telemetry, rather
than the billing credits counter.


AI usage spans also carry server-authenticated attribution: `user.id`,
`orvo.organization.id`, `orvo.app.id`, and `orvo.chat.id`. This applies to each
conversation step and title generation. Names and email addresses are excluded from Scout spans. External applications
may optionally send `user.name` as a display label alongside stable `user.id`.
Usage views should group by ID within the telemetry app and fall back to showing
the ID when no label is available; they must not depend on Orvo account lookups. Existing spans are not backfilled. These IDs
provide attribution only; dollar cost calculation and dashboard grouping by user
are separate capabilities and are not enabled by adding these attributes.
