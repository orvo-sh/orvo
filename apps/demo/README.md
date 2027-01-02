# `@orvo/demo`

Static interactive Orvo demo backed by deterministic Cartlane fixtures and real
`apps/app` Svelte components. Vite builds a Cloudflare-hostable SPA (`dist/`) with
no backend, credentials, or database connections. A document CSP disallows
connections, except to PostHog when analytics is on; all executable assets, fonts, and images are local.

```bash
pnpm dev:demo
NODE_OPTIONS="--max-old-space-size=850" pnpm build:demo
NODE_OPTIONS="--max-old-space-size=850" pnpm --filter @orvo/demo test
```

Run resource-heavy checks sequentially. To verify without replacing an existing
preview, build with `pnpm --filter @orvo/demo exec vite build --outDir /tmp/orvo-demo-dist`
and serve that directory on a separate loopback port. The CSP is intended for the
static build; Vite's development WebSocket is deliberately blocked.

## Scout

The demo runs the app's own chat state, composer, messages, rail and history.
`vite.config.ts` swaps only the network transport: `src/scout/transport.ts`
streams recorded answers from `src/scout/answers.ts`.

Every question Home suggests, at every time range, has a recorded answer, as do
the heartbeat prompts and the alert-rule review and threshold prompts. Trace and
deployment links in answers open real views. Anything else gets a short reply
saying this is a demo workspace, a **Start free trial** button, and the
questions that do work. Conversations live in session storage.

Answers quote fixture numbers, so change them together. Scout describes timing
and correlation; it must not claim a cause the telemetry doesn't show. When the
app offers a new suggestion, add an answer; a test fails if Home's are missing
one.

## Tour

`src/tour/` is an optional five-step walkthrough: ask Scout, read the answer,
compare the release, find the slow span, read its connection pool. It ends on a
recap with the trial link. Phones skip the last step because span details open in
a sheet.

- The step comes from the URL, so browser Back, reloads and using the product's
  own controls all keep the tour in step.
- A spotlight dims everything but the target and glides between targets. It
  never blocks: a click elsewhere still lands and pauses the tour, leaving a
  **Continue tour** button. Escape pauses too.
- The invite sits in a dark corner, gone once answered.
- Steps whose target can be used directly say so, and its own click moves the tour on.
- Reduced motion removes the movement. Declined or finished tours don't return
  unless started from the corner button.

## Analytics

Off unless the build sets `VITE_POSTHOG_ENABLED=true`, `VITE_POSTHOG_PROJECT_TOKEN`
and `VITE_POSTHOG_HOST`, like the marketing site. The build then lets the CSP reach
that host, and nothing loads from PostHog's CDN. For a reverse proxy, set
`VITE_POSTHOG_UI_HOST` to the PostHog dashboard URL.

| Event                                  | Properties                                                            |
| -------------------------------------- | --------------------------------------------------------------------- |
| `demo_tour_started`                    | `source`: invite, corner, replay                                      |
| `demo_tour_declined`                   |                                                                       |
| `demo_tour_step_viewed`                | `step`, `step_number`, `via`: start, button, product, back            |
| `demo_tour_paused`                     | `step`, `step_number`, `reason`                                       |
| `demo_tour_resumed`, `demo_tour_ended` | `step_number`                                                         |
| `demo_tour_completed`                  |                                                                       |
| `demo_question_asked`                  | `answered`, `answer`                                                  |
| `demo_limit_reached`                   | `limit`                                                               |
| `signup_clicked`                       | `placement`: demo_sidebar, demo_scout, demo_limit, demo_tour_finished |
| `setup_guide_clicked`                  | `placement`                                                           |

Never send what someone typed. Unscripted conversations are titled "Your question"
because page titles and button labels are captured too. Shared app code resolves
`@repo/analytics` to a stub here, so demo use doesn't count as product use.

## Limits

Actions that need a real workspace call `demoLimit` in `src/sign-up.ts`. Its
messages appear as a toast with a **Start free trial** action instead of an
error. Write them as what someone can do in their own workspace. Don't add demo
badges or notices to product screens. Don't restyle them either:
`src/app.css` must not override the app's own styles.

Links go to `https://app.orvo.sh/sign-up`, set in `src/sign-up.ts` with the trial
terms. Keep the terms in step with the site's pricing.

## Data

Fixtures retain 168 unique requests and 676 logs, including eight ordered events
for the featured checkout. Generic requests have coherent three-span waterfalls;
the featured request keeps the real 28-span waterfall. Timestamps are relative to
a tab-session clock preserved across reloads, versions follow their deployment, and errors occur after
the regressing release. Errors are deliberately retained more densely. Release
charts show full traffic, while lists and log volume show these records. There is no claim that 168 objects enumerate
all 6,420 post-release requests. Filtering, sorting, time ranges, suggestions,
refresh, and reverse correlation run locally against these records.

Before accepting changes, walk the built entry point at desktop and 390×844:

- Take the tour with its own buttons, then again with the product's controls.
  Try Back, reload, Escape and a click outside the spotlight.
- Send each Home suggestion, then type something unscripted. Follow the links.
- Open every sidebar page; fixtures drift when the app's page data changes.
- Check dark mode, keyboard and reduced motion.
- Check page/console errors and network requests; none should leave this origin.

Fixture contracts verify bounded samples, nested span timings, matching trace and
span identities, log ordering, histogram totals, and restrictions. Browser checks
prove integration and layout; fixture tests cannot replace them.
