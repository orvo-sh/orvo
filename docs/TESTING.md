# Testing Orvo

Test product promises, not files or service counts. A passing suite should mean the workflows below work, the data is right, and the wrong user can't see it. This is the **target release gate**, not a claim that every row is implemented today.

## Every product test must earn its CI gate

Keep a test only when its failure should block a release and no cheaper, reliable test already proves the same behavior. Delete tests that fail that standard, even if they are slightly useful. Do not move them to a manual suite, skip them, quarantine them, or make their job nonblocking. If an essential test is flaky, repair it or prove its contract at a reliable boundary; do not silence it.

A retained or new test should have a specific release contract, a meaningful way to fail, and a clear reason the existing suite cannot catch it. Bias toward the smallest suite that protects customer access and privacy, billing, telemetry correctness, durable state, and a few end-to-end journeys. Marketing asset generation is a tool, not an exception to this policy.

## Put the test where the bug lives

| Layer       | Owns                                                                                                                   | Does not own                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Browser     | A few complete user journeys where routing, session, UI, and persistence must agree                                    | Every filter, role, chart type, or error branch                          |
| Integration | Public HTTP/remote or service contracts against the real databases and workers they use                                | Trivial forwarding code or component layout                              |
| Unit        | A pure rule with meaningful boundaries: time windows, filter semantics, retry/state transitions, limits, or accounting | Getters, framework behavior, or assertions about a mocked implementation |
| Release     | Migrations, startup, and minimal post-deploy verification                                                              | Re-running the whole product suite against production                    |

Test an invariant once at the cheapest boundary that can actually fail when it breaks. A browser journey may cross the same boundary as an integration test, but should assert a different outcome. Cover a whole **contract family** consistently. If a case doesn't apply, say why; don't silently stop at whichever endpoint had an existing fixture.

## Release-blocking matrix

| Product promise                                   | Required cases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Owning suite                                               |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| First telemetry                                   | A new user signs in, creates an org and app, sends a real fixture through ingest, and sees the expected signal in the app. No direct ClickHouse seeding for this journey.                                                                                                                                                                                                                                                                                                                                            | Browser: `apps/app/tests/e2e/`                             |
| Invited teammate can work                         | Accept a restricted invite; the pending invite disappears; the invitee can open the granted app but not a sibling app.                                                                                                                                                                                                                                                                                                                                                                                               | Browser                                                    |
| Investigate a failure                             | Open a known error log, follow its trace link, and see the matching trace and span context, not merely a URL change.                                                                                                                                                                                                                                                                                                                                                                                                 | Browser                                                    |
| Alert on a real condition                         | Create an alert, send a matching signal, and observe the resulting incident via the UI. Control evaluation and time; don't wait on a wall-clock cron.                                                                                                                                                                                                                                                                                                                                                                | Browser                                                    |
| Ingest the three OTLP signals                     | For **each** of logs, traces, and metrics: accept a representative valid payload and persist the expected rows and attributes to the right app; reject missing, invalid, and revoked keys, malformed data, and oversize decoded bodies without persistence. Include an accepted compressed payload where supported. Test accounting/retry behavior only against the actual signal contract, not assumed exactly-once delivery.                                                                                       | Go HTTP + real stores: `apps/ingest/test/ingest/`          |
| Retrieve telemetry correctly                      | For **each** signal: known matches and nonmatches, time-boundary and supported filters, empty result, and app isolation. Cover ordering and pagination wherever supported, plus representative aggregation where it is part of the contract.                                                                                                                                                                                                                                                                         | App integration: `apps/app/tests/integration/`             |
| Enforce access across entry points                | Inventory app data exposed via page/remote, direct API, MCP, and ingest. For each applicable boundary: authorized access works; unauthenticated or invalid credential is denied; another org or ungranted sibling app is denied; revocation takes effect. Assert reads and writes independently where both exist. Cover invite expiry/reuse at the service boundary.                                                                                                                                                 | App + Go integration                                       |
| Evaluate alerts and heartbeats reliably           | Trigger, stay quiet on nonmatching input, resolve/recover, avoid duplicate incident or notification on re-evaluation. Test heartbeat grace at the boundary and webhook delivery success, retry, and terminal handling with a local receiver; assert committed state.                                                                                                                                                                                                                                                 | App integration; pure timing rules at unit level if needed |
| Persist dashboards and show correct data          | Create and reopen a dashboard; execute representative panel queries over fixed rows; distinguish correct empty results from failure. Test each distinct query/aggregation contract, not every cosmetic panel permutation.                                                                                                                                                                                                                                                                                            | App integration                                            |
| Resolve Scout navigation safely and predictably   | A typed model result resolves a page, named record, latest trace, and supported filters. Cover ambiguity, no match, invalid or inaccessible destinations, and successful-use accounting once; no charge for a failed or cancelled navigation. Stub the model at the provider boundary, not the resolver.                                                                                                                                                                                                             | App integration with a deterministic provider fixture      |
| Keep long Scout chats in context                  | An oversized history compacts natively with the conversation's instructions and tools, replays checkpoint plus later messages statelessly, survives reload, and compacts again from the checkpoint. Failure or cancellation never advances the boundary. One run owns a chat; a stale owner can't persist. A pending approval stays uncovered and executes with its signed input. Compaction usage is billed. History evidence is chat-scoped. Use the real OpenAI provider over a fake `fetch`, never the live API. | App integration with a deterministic provider fixture      |
| Preserve billing and usage state                  | Cover only supported billing transitions and limits: valid and rejected provider events, duplicate delivery, exact usage/limit boundary, and persistent accounting with a fixed clock. Use a fake provider or local signed fixtures, not live billing accounts.                                                                                                                                                                                                                                                      | App integration                                            |
| Upgrade without breaking an existing installation | Apply Postgres and ClickHouse migrations from empty and from the previous release schema with representative data. Start the new app and ingest, then assert an old row remains readable and a new write works.                                                                                                                                                                                                                                                                                                      | Release check against disposable stores                    |
| Ship the same revision that passed                | Run app and ingest tests before publishing; deploy those immutable images; check both health endpoints. An isolated post-deploy canary should exercise a real write/read without customer data; don't describe the current health checks as a canary.                                                                                                                                                                                                                                                                | CI + deploy verification                                   |

These paths are starting points, not proof of complete coverage. Current CI runs the existing app and ingest suites. The matrix adds an explicit target for gaps such as a consistent cross-signal/entry-point inventory, upgrade-from-previous-release coverage, and an isolated canary. For essential behavior with duplicate tests, verify the retained proof before removing the duplicate. There is no retention period for nonessential tests.

## Fixtures and flakes

- Use a fresh org/app or namespace per case **and per retry**. Pin time, timezone, inputs, and event IDs when they matter. Don't rely on production data or another test's state.
- Use real Postgres, ClickHouse, Go ingest, and app wiring where they own the behavior. Fake external providers such as email, Stripe, and the model at the edge. Drive workers with a controlled clock or a deterministic trigger; wait for an observable result with a deadline, never a blanket sleep.
- Prefer accessible roles and labels in browser tests. Add a stable test ID when there's no reliable semantic handle. Assert an outcome, not a selector, snapshot of layout, copy trivia, or a call count unless the call count **is** the contract (for example sending one notification).
- For regressions, show the test failing on the broken behavior and passing on the fix when practical. Say which bug it catches, which result proves it, and why it isn't already covered at a simpler boundary.
- **A release-gating test that passes on retry still failed.** CI allows at most one diagnostic Playwright retry to collect a trace, but fails retry-only passes. Fix or relocate the proof of an essential contract; there is no nonblocking test quarantine.

## Maintain the matrix

Mark each case as covered (link its owning test), missing, or not applicable (state why). Address missing release contracts by writing the smallest test that can fail on the actual defect. When a cheaper test takes ownership, delete the redundant case. Reassess the suite whenever a feature or contract is removed.

CI gates the app suite (`pnpm --filter app test`), analytics (`pnpm --filter @repo/analytics test`), and ingest (`go test ./...` from `apps/ingest`). App scripts also expose `test:unit`, `test:integration`, and `test:e2e`. See [CI and deployment](INFRA.md) for the production release flow.

## Regression boundaries for access and worker recovery

| Contract                                                                                       | Owning proof                                                       |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| App updates respect selected grants and revocation                                             | `apps/app/tests/integration/app/app-access.test.ts`                |
| Slack Scout respects app grants for messages and approvals, and selects the configured channel | `apps/app/tests/integration/slack/slack-integration.test.ts`       |
| A stale alert evaluator cannot write or release a replacement lease                            | `apps/app/tests/integration/alerts/evaluation-lease.test.ts`       |
| Overlapping notification workers claim once; expired claims recover and retries terminate      | `apps/app/tests/integration/notifications/delivery.test.ts`        |
| Partial deletion stays inaccessible and resumes from persisted state                           | `apps/app/tests/integration/organization/deletion.test.ts`         |
| Concurrent Scout runs cannot spend the same admission allowance                                | `apps/app/tests/integration/chat-usage/chat-usage-service.test.ts` |
| Handled exceptions retain error span status                                                    | `apps/app/tests/unit/server/instrumentation.test.ts`               |
| Failed heartbeat requests do not log their credentials                                         | `apps/ingest/internal/http/http_test.go`                           |
| Publish writes the selected status page before responding; storage failures retry and concurrent edits remain current | `apps/app/tests/integration/status-page/publish.test.ts` |
| A missing or unpublished public address becomes readable after publishing without retaining a cached error | `apps/status/tests/public-cache.test.ts` |
| MCP tools stay read-only, and the deployment, host, dashboard, and check-in history tools refuse another organization's app | `apps/app/tests/integration/mcp/mcp-tools.test.ts` |

App type checking is also a release gate (`pnpm --filter app check-types`).

## Self-hosting

Self-hosted telemetry and heartbeat admission without billing have a Go HTTP/store
regression in `apps/ingest/test/ingest/selfhosted_test.go`. App heartbeat check-in
and incident evaluation are covered by the self-hosted case in
`apps/app/tests/integration/heartbeats/heartbeat-timezone.test.ts`. Scout allowance
creation, exhaustion, and renewal have a case in
`apps/app/tests/integration/chat-usage/chat-usage-service.test.ts`. Configured email
sender behavior is tested at the provider boundary in
`apps/app/tests/unit/server/email.test.ts`. Generated secrets and public URLs are covered in
`apps/app/tests/unit/selfhost/settings.test.ts`, and invite-only sign-up in
`apps/app/tests/integration/auth/invite-only-sign-up.test.ts`.

`apps/app/tests/selfhost` drives a running installation from first sign-up to stored telemetry.
It needs a fresh one, and gates image publishing:

```sh
docker compose -f compose.yaml -f compose.build.yaml up -d --build
pnpm --filter app test:selfhost
```

See the
[self-hosting guide](https://orvo.sh/docs/getting-started/self-hosting) for setup.
