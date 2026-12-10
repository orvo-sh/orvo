# Orvo code conventions

Use the existing SvelteKit and TypeScript stack for the app; shared DB and infra belong under `packages/`. For UI composition and CSS, see [Design](DESIGN.md).

## Code style

- Use arrow functions for handlers and helpers in the app codebase unless there is a concrete reason not to.
- Commit messages should follow the existing history style: conventional prefix like `feat:`, `fix:`, or `refactor:` followed by a lowercase subject.
- Prefer inlining one-off values and helpers unless extraction clearly improves reuse or readability.
- Prefer inlining file-local types too. Do not introduce local `type` aliases or interfaces for props, rows, page data, or other small shapes that are only used once or twice inside the same file unless the inline form is materially hard to read.
- In UI code, treat explicit file-local types as the exception. Default to inference first, then inline object shapes at the use site if a type annotation is still needed.
- In UI files, default to inlining one-off derived values, booleans, ids, and tiny formatting decisions directly at the use site. Do not extract `has*`, `display*`, `trend*`, or similar locals unless they are reused enough to clearly pay for themselves.
- Prefer grouping exports at the very bottom of the file (e.g., `export { x, y }`) instead of using inline exports on every member (e.g., `export const x = ...`).

## Server wiring

- `apps/app/src/lib/server/container.ts` is the server-side composition root. Instantiate concrete infrastructure and implementations there, then inject them into services and factories.
- Prefer dependency injection for server modules. Factories like auth should accept the dependencies they need instead of reading environment and selecting implementations internally.
- `ServerContainer` should expose only services that routes, hooks, and API handlers call directly. Do not export raw infrastructure dependencies like the email client from the container type.
- Environment-based implementation choice belongs in `container.ts`. For example, choose console vs external email providers there and inject the selected implementation into auth.
- If email templates change, regenerate `src/lib/server/email/email.generated.ts` from the `.html` templates instead of editing the generated file by hand.
- Prefer server-side route guardrails for auth and onboarding flows. Redirect logic for unauthenticated, unverified, or already-onboarded users should live in `+layout.server.ts` or `+page.server.ts`, not only in client navigation code.
- In SvelteKit `load` functions, treat failed server fetches as page-load failures: throw with `error(...)` instead of returning error strings through page data. Reserve client-side fetch failures for toast feedback, not inline page-level `error` props.
- Keep app services in `apps/app/src/lib/server/services/<service-name>/`, with the service entrypoint in `index.ts`, request schemas in `schema.ts`, and each service behavior in its own file under `methods/`.
- Treat the service class in `index.ts` as a thin composition layer. It should wire dependencies once in the constructor, build method factories like `createGetLogs`, and expose small forwarding methods such as `getLogs(...)` and `revokeMcpToken(...)`.
- Prefer one method per file under `methods/`, with shared service-local helpers in `methods/shared.ts` only when multiple methods actually reuse them.
- Export the zod input schemas from the service package via `schema.ts` and `export * from "./schema"` in `index.ts`, then keep remote functions thin over those shared schemas.
- Service entrypoints should use the `@Instrument(...)` decorator where that pattern is already established, and derive a child logger once in the constructor for the wired method factories.
- Prefer implicit TypeScript inference in services. Do not create row/result/input type aliases when the value can be inferred clearly from zod, Drizzle, or the returned object.
- Avoid one-off private service helper methods for logic used by a single method. Keep that logic inline unless the helper is reused or materially improves readability.
- Use `genId(prefix)` from `@repo/utils` for app-generated ids. Pass prefixes without underscores, for example `genId('logv')`; the utility adds the underscore and lowercases the ULID.
- When a service creates a new resource, return `ok({ id })` unless the caller explicitly needs a richer payload.
- Returning Drizzle rows directly from services is fine. Do not add mapper functions or DTOs unless the caller needs a different shape.
- Prefer a small verb surface over CRUD-by-default. Add only the methods the product uses, for example `get*`, `create*`, and `rotate*` instead of list/revoke variants when rotation is the actual workflow.
- Service methods should take request metadata such as `organizationId` through a `context` object, not as zod input. Direct identifiers like `id` or `slug` may stay in the zod input when they are part of the user action.
- Transaction handles (`tx`) must be passed as a separate trailing parameter, never nested inside the `context` object. The standard service method signature is `method(input, context, tx?)`.
- Service method factories should take their dependencies as one object and return the async method implementation. Validate with `safeParse` near the top of the method when the method has a zod schema.
- `hooks.server.ts` should create the request-scoped logger and container once per request. Routes and remote functions should call `event.locals.container.*` rather than instantiating services directly.
- Only add Drizzle relationships when a direct query in the codebase benefits from them. Do not add relations preemptively just because the foreign keys exist.
- Frontend-to-service calls go through SvelteKit remote functions in `src/lib/api/*.remote.ts`. Use the owning service’s Zod schema, call `query(...)` or `command(...)`, and forward from `getRequestEvent()` to the request-local container with the required auth context. Keep business logic and validation rules in the service; don’t duplicate schemas or recheck context guaranteed by the boundary.

## Tooling scripts

- Prefer TypeScript tooling scripts run through `vite-node` over package-local `.mjs` maintenance scripts.
- When a package has internal sync or codegen scripts, keep the `package.json` script entry aligned with the `vite-node` pattern.

## Go services

- Small standalone Go apps can live under `apps/*` when they are product-facing services in the monorepo.
- Each Go app should own its own `go.mod`, `Makefile`, and runtime assets.
- For thin single-purpose binaries, prefer a root `main.go` plus one local `internal/` package over deep horizontal layering.
- Keep `main.go` limited to wiring, startup, shutdown, and dependency assembly.
- Keep HTTP handlers thin. Header parsing, body decode, and response mapping can live near the server code, but transforms and business decisions should stay in focused helpers.
- Split files by concern only as far as it helps scanning the app. Prefer files like `server.go`, `auth.go`, `postgres.go`, `nats.go`, `logs.go`, `traces.go`, `metrics.go`, and `transform*.go` over `domain/services/infra` trees for small binaries.
- Default to stdlib `net/http`, `context`, and focused dependencies. Do not introduce framework-heavy Go stacks unless there is a hard requirement.
- In Go services, if a method needs more than one business parameter, define an `Input` struct and pass that single input value instead of widening the parameter list.
- Use typed `slog` fields and method-prefixed messages. Apply the logging policy below: log meaningful ingest or batch outcomes, not every entry or exit.
- Keep helpers inside the app-local `internal/` package by default. Only introduce a local `pkg/` if there is a real second consumer and the split clearly pays for itself.

## Service logging

- Keep routine reads and internal steps quiet. Log committed state changes when they help explain product behavior or operational health.
- Use `info` for important committed outcomes: resource creation/deletion, configuration changes, integration connections, credential rotation (IDs only), billing state transitions, and incident transitions. Do not add entry/exit logs to every method.
- Emit success logs after the owning transaction commits. A helper receiving `tx` must leave success logging to the transaction owner; never describe an uncommitted change as successful.
- Keep successful reads, authorization checks, usage accounting, message persistence, draft creation/touches/discards, normal heartbeat check-ins, empty worker polls, and unchanged reconciliation quiet. Use traces for execution detail and metrics for health and volume.
- Long-running operations should emit one terminal summary with outcome, duration, relevant IDs, and useful counts. Chat summaries should include model, surface, steps, tool-call count, and token usage; distinguish completion, cancellation, and failure. Never log individual streamed chunks.
- Summarize background batches only when meaningful work occurred. Use `warn` for recoverable degradation, fallback behavior, partial completion, and scheduled retries; use `error` for terminal failures requiring investigation. Expected validation failures, missing resources, quota denials, and user cancellation are not automatically warnings or errors.
- Log a failure once at the layer that handles it, using the existing `recordError` instrumentation pattern. Avoid repeating the same error at every forwarding layer. A terminal outcome summary may accompany a diagnostic error, but should not repeat its stack or payload.
- Use method-prefixed messages and structured metadata. Reuse request-scoped child loggers and include relevant app, organization, resource, or run IDs. Keep freeform content out of log messages and metadata.
- Never log credentials, tokens, signed URLs, authorization headers, webhook URLs/headers, email recipient lists, prompts, message bodies, attachments, or raw telemetry payloads. Prefer IDs, statuses, safe error categories, durations, and counts; never spread entire input/context/result objects into logs.
