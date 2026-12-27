# 13 — Craft · Backend & API: The Contract and the Machine Behind It

> **Orientation.** *The HTTP contract of the ShipYards platform — the request pipeline every route passes through, the error envelope and every code in use, validation and concurrency rules, the complete endpoint reference of what exists, the process and its configuration — and the standard any new route must meet.* **Built and verified:** the platform backend in `platform/` (Express 5, PostgreSQL 17, `/api/v1`), 24 routes across Helm, Keel, Foundry, Evidence, Logbook and Ops; cookie + CSRF session auth alongside `Authorization: Bearer` (D16); 28 automated tests in 5 suites; a benchmark script. **Planned:** CORS for cross-origin clients, webhooks/events out, idempotency expiry, distributed rate limiting, an API description file. Design decisions D1–D15 are in `platform/docs/ARCHITECTURE.md`; D16 is in `docs/17-decisions.md` §5.
>
> Read after `docs/12-frontend.md`. System rules: `docs/04-system.md` §3, §6, §7. Data and security: `docs/14-data-security.md`. Layer behaviours: `docs/05-layer-1-helm-talent.md`, `docs/06-layer-2-keel.md`, `docs/07-layer-3-yard.md`, `docs/08-layer-4-foundry.md`, `docs/09-layer-5-slipway.md`.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — the request pipeline
5. What exists today — the error envelope and every code in use
6. What exists today — validation, concurrency and pagination conventions
7. What exists today — endpoint reference
8. What exists today — process, configuration and operational endpoints
9. What does not exist today
10. Standard for a new endpoint
11. Quality bar and anti-goals
12. Boundaries and contracts
13. How we prove it
14. Open decisions
15. Tensions and risks

## 1. Purpose

Every screen, every agent action and every future integration talks to the platform over this one HTTP surface. This document is the contract: what goes in, what comes out, what is guaranteed, what is refused and how, and where the line sits between what the backend owns and what callers may assume.

## 2. Who and the job

- **A builder of any endpoint** — knows the pipeline it will run through, the envelope it must answer in, the conventions it must follow, and the tests it must ship.
- **A builder of the frontend or an agent** — knows the exact routes, roles, bodies, responses and refusals it can rely on.
- **A reviewer** — checks tenancy before anything, role levels, transactions, events, error codes, idempotency and versioning.

## 3. Domain truths and invariants

### 3.1 Truths

- **One pipeline, no bypass.** Every route is registered through `Api.handle` (`platform/src/http/route.ts`). There is no second way into a module.
- **The response is sent after the transaction commits.** A failed commit never leaves a success on the wire; a thrown error rolls back and goes to the single error handler.
- **Tenancy is checked before an object is revealed.** A Yard, Deliverable, approval or member outside the caller's organization answers `404 not_found` or `403 forbidden` exactly as the layer doc defines; an object's existence is never leaked to an outsider.
- **The database is the system of record** (D2). No state lives in process memory except the rate-limit counters and configured dependencies.
- **Errors are structured data**, not prose to be parsed: `{error: {code, message, details?}}` plus `x-request-id` on every response.
- **A contract change is deliberate.** Adding a route or changing a response shape is a documented change; consumers (the console, future agents) must not be surprised.

### 3.2 Invariants

- **INV-API-1 — Auth and CSRF are resolved once, by the pipeline.** `Authorization: Bearer <token>` is checked first: if present and invalid → `401 unauthenticated` on any route, including public ones (never falls back to a cookie). Otherwise the `sy_session` cookie is checked: valid → `authSource = 'cookie'`; invalid on a protected route → `401 unauthenticated`; invalid on a public route (`auth: false`) → ignored so a stale cookie cannot block login/register. On cookie-authenticated non-safe methods (`POST`, `PATCH`, `PUT`, `DELETE`), header `x-csrf-token` must match the session's HMAC-derived CSRF token in constant time, else `403 csrf_invalid`. Bearer-authenticated requests are not subject to CSRF. A route with `auth !== false` requires a valid session → `401 unauthenticated`. Authenticated routes run with `ctx.auth = {userId, email, name}`. *Enforced by:* `Api.handle` (`platform/src/http/route.ts`) and `platform/src/http/cookies.ts`. *Tests:* `helm.test.ts` (login/session + D16 cookie/CSRF/bearer precedence), all suites exercise 401 paths.
- **INV-API-2 — Every write is one transaction.** Mutating routes run inside `BEGIN…COMMIT` (default `tx = method !== 'GET'` unless a route opts out); the domain change, its Logbook event(s) and any idempotency record commit together or not at all. *Enforced by:* `Api.handle` + `withTransaction`. *Tested:* `spine.test.ts` (append-only Logbook, collapsed idempotent duplicates).
- **INV-API-3 — Role checks use one ladder.** `owner (4) > admin (3) > supervisor (2) > builder (1) > reviewer (0)`; `assertOrgRole(db, orgId, userId, min)` answers `404 not_found` "Organization" if the org is missing, `403 forbidden` "You are not a member of this organization." if the caller has no membership, `403 forbidden` "This action requires the ${min} role or higher." otherwise. *Enforced by:* `platform/src/modules/helm/rbac.ts`. *Tests:* `helm.test.ts` (membership RBAC, non-member 403), `keel.test.ts` (reviewers read not mutate, outsiders rejected), `evidence.test.ts` (reviewer cannot trigger a check).
- **INV-API-4 — Input is validated strictly.** Every body and path parameter is parsed with Zod (`strictObject` = `.strict()`, unknown keys rejected); invalid input → `400 validation_failed` with `details: [{path, message}]`; malformed JSON → `400 invalid_json`; over 1 MB → `413 payload_too_large`; a malformed UUID in a path or PostgreSQL `22P02` → `400 invalid_request`. *Enforced by:* `http/errors.ts`, `http/validate.ts`. *Tests:* every suite.
- **INV-API-5 — Errors are enveloped and traceable.** Every error response has the shape in §5 and carries `x-request-id` (client-supplied or a new UUID, truncated to 64 chars, echoed on every response). A 500 logs a structured JSON error line with `requestId`, `path`, `error`, `stack` and answers `{code: 'internal_error'}` with no internals leaked. *Enforced by:* `Api.handle`, `errorHandler`, `middleware.ts`. *Tests:* implicit in every 4xx assertion; 500 path not tested.
- **INV-API-6 — Unknown routes answer in the same envelope.** `404 {error: {code: 'not_found', message: 'Route not found.'}}`. *Enforced by:* `notFoundHandler`.
- **INV-API-7 — Idempotent creates replay their answer.** Routes marked `idempotent: true` accept `Idempotency-Key` (trimmed, max 200 chars; requires auth): the key is inserted in the same transaction as the mutation with `request_hash = sha256("METHOD\nfullPath\nstableStringify(body ?? null)")`. A replay with the same hash commits and returns the stored status and body `Idempotent-Replayed: true`; the same key with a different body → `422 idempotency_key_reuse`; a concurrent duplicate collapses to one resource. A failed request rolls back its placeholder, so a retry after a failure is allowed. Keys are scoped per user (`PRIMARY KEY (user_id, key)`) and **never expire in today's code** — see §9. *Enforced by:* `Api.handle` lines 119–166, 180–186; `idempotency_keys`. *Tests:* `helm.test.ts` (org creation idempotency), `spine.test.ts` (replay, reuse 422, race collapse).
- **INV-API-8 — Versioned edits require a matching version.** Deliverables carry `version`; responses carry `ETag: "v<version>"`; `PATCH /deliverables/:id` requires `If-Match: "v<n>"` (`W/`, quotes and leading `v` tolerated) — missing → `422 precondition_required`; stale → `409 version_conflict` with `details.currentVersion` where known. `POST /deliverables/:id/status` accepts `expectedVersion` in the body or `If-Match`. A stale conditional UPDATE that loses the race → `409 version_conflict`. *Enforced by:* `keel/routes.ts`, `keel/service.ts`, `parseIfMatch`/`etag` in `keel/routes.ts`. *Tests:* `keel.test.ts` (If-Match required, stale 409, version bumps).
- **INV-API-9 — Rate limits are fixed-window, per subject, with `Retry-After`.** Over the limit → `429 rate_limited`, header `retry-after` in whole seconds (`min 1`). Buckets: `auth` per IP (register, login; default 30/min, `AUTH_RATE_LIMIT_PER_MIN`), `agent-run` per user (default 20/min, `AI_RATE_LIMIT_PER_MIN`), `github-check` per user (30/min). The limiter is in-process memory (pruned above 50 000 buckets) — correct for one process, not shared across instances. *Enforced by:* `http/rate-limit.ts`. *Tests:* not directly tested (limits are raised in tests).
- **INV-API-10 — External calls happen outside transactions.** Provider calls (Gemini, GitHub) run with no database lock held; model calls are wrapped as recorded runs (queued/running → succeeded/failed) and a provider failure is a failed run, not a 500 (`docs/08-layer-4-foundry.md`, `docs/09-layer-5-slipway.md`). *Enforced by:* Foundry service (`tx: false` on the route; short transactions around recording), Evidence service (`tx: false`).
- **INV-API-11 — No secrets in responses or logs.** Tokens are returned only at register/login; `GET /api/v1/meta` reports only booleans/what is configured; request logs contain `requestId, method, path, status, ms` and never bodies, headers or secrets. *Enforced by:* `middleware.ts` (`requestLogger`), `ops/routes.ts`. *Review rule.*

## 4. What exists today — the request pipeline

`Api.handle(opts, fn)` runs, in order (`platform/src/http/route.ts` line 63):

1. **Request id** — `x-request-id` header if supplied, else `crypto.randomUUID()`, truncated to 64 chars; set on the response.
2. **Security headers** (global, `middleware.ts` `securityHeaders`): `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`, `cache-control: no-store`.
3. **Request log** (global, unless `LOG_REQUESTS=false`): one JSON line `{level:'info', msg:'request', requestId, method, path: req.originalUrl, status, ms}` on response finish.
4. **JSON body** — `express.json({limit: '1mb'})`; parse failure → `400 invalid_json`; too large → `413 payload_too_large`.
5. **Auth & CSRF** — `Authorization: Bearer <token>` takes precedence (invalid bearer always → `401`, no CSRF required). Else checks `sy_session` cookie (token hashed, not expired, not revoked); stale cookie on a public route is treated as unauthenticated; missing/invalid session on a protected route → `401 unauthenticated`. If `authSource === 'cookie'` and method is not `GET`/`HEAD`/`OPTIONS`, validates `x-csrf-token` against `HMAC-SHA256(rawSessionToken, 'shipyards-csrf-v1')` via `timingSafeEqual` → `403 csrf_invalid` on mismatch/missing.
6. **Rate limit** — only on routes that declare it; see INV-API-9.
7. **Transaction** — `BEGIN` unless `tx: false` (or a GET with no override).
8. **Idempotency** — only on routes marked `idempotent`; see INV-API-7.
9. **Handler** — runs with `ctx = {req, res, requestId, auth, db, params, query, body, ip}`; returns `{status?, body?, headers?}` (default status 200).
10. **Record & commit** — store the idempotency response row if applicable → `COMMIT` → set result headers → send status and body. On any throw: `ROLLBACK` → `next(err)` → error handler → envelope.

Routing (`platform/src/app.ts`): `/api` → ops (`/health`, `/v1/meta`); `/api/v1` → helm, keel, foundry, evidence, logbook; then `notFoundHandler`, then `errorHandler`. There is **no CORS middleware**: the console reaches the API through the Vite proxy in development (same origin).

Route options in use: `auth` (default true), `tx` (default: non-GET), `idempotent` (default false), `rateLimit {bucket, by: 'ip'|'user', limit, windowMs?}`. Only three routes are idempotent: `POST /orgs`, `POST /orgs/:orgId/yards`, `POST /yards/:yardId/deliverables`.

## 5. What exists today — the error envelope and every code in use

Success responses are the resource objects named in §7. Every error response is:

```json
{ "error": { "code": "…", "message": "Human readable.", "details": "optional" } }
```

| HTTP | code | Raised when | Example message |
|---|---|---|---|
| 400 | `invalid_request` | `errors.badRequest`; route-level checks (e.g. approval status filter value, slug shape, PATCH with neither title nor contract, `Idempotency-Key` too long, unknown member role) | `Provide at least one of "title" or "contract".` |
| 400 | `validation_failed` | Zod parse of body/params/query (`details: [{path, message}]`) | `Request failed validation.` |
| 400 | `invalid_json` | Body is not valid JSON | `Request body is not valid JSON.` |
| 400 | `invalid_request` | PostgreSQL `22P02` malformed identifier | `Malformed identifier.` |
| 400 | `invalid_repo` | GitHub repo slug/URL cannot be parsed | `Enter a valid GitHub repository (owner/repo).` |
| 401 | `unauthenticated` | No session on a protected route; invalid/expired/revoked bearer token; idempotency key without auth | `Authentication required.` / `Session is missing, expired or revoked.` |
| 401 | `invalid_credentials` | Wrong email or password on login | `Email or password is incorrect.` |
| 403 | `csrf_invalid` | Cookie-authenticated non-safe request missing or carrying an invalid `x-csrf-token` header | `Missing or invalid CSRF token.` |
| 403 | `forbidden` | Not a member; role below the required level; self-decision of an approval by a supervisor/builder/reviewer | `You are not a member of this organization.` / `This action requires the ${min} role or higher.` / `You cannot decide your own approval request.` |
| 404 | `not_found` | Missing or invisible resource (`${what} not found.`), unknown route (`Route not found.`) | `Yard not found.` |
| 409 | `conflict` | Same `Idempotency-Key` concurrently in progress | `A concurrent request with the same Idempotency-Key is in progress.` |
| 409 | `version_conflict` | Stale `If-Match`/expected version on a Deliverable | `The deliverable was modified by someone else. Reload and retry.` |
| 409 | `slug_taken` | Org slug or Yard slug already exists | `That organization slug is already taken.` / `A yard with that slug already exists in this organization.` |
| 409 | `email_taken` | Registering an email that exists | `An account with this email already exists.` |
| 409 | `already_decided` | Deciding an approval that is not pending (`details.status`) | `This approval is already approved.` |
| 413 | `payload_too_large` | Body over 1 MB | `Request body exceeds the 1 MB limit.` |
| 422 | `idempotency_key_reuse` | Same key, different request hash | `This Idempotency-Key was already used with a different request.` |
| 422 | `precondition_required` | `PATCH /deliverables/:id` without `If-Match` | `PATCH requires an If-Match header carrying the current version (e.g. If-Match: "v3").` |
| 422 | `cannot_change_own_role` | A member changing their own role | `You cannot change your own role.` |
| 422 | `last_owner` | Demoting the last owner | `An organization must keep at least one owner.` |
| 422 | `invalid_status` | Unknown target status on the lifecycle route | `Unknown deliverable status "…".` |
| 422 | `invalid_transition` | Status not equal to the allowed next status (`details: {from, to, allowedNext}`) | `A deliverable cannot move from "scoped" to "verified".` |
| 422 | `evidence_required` | Advancing to `verified` without a passing `ai_audit` or a `manual_signoff` on the Deliverable | `A deliverable can only be verified with passing audit evidence or a manual sign-off.` |
| 422 | `agent_unavailable` / `agent_mode_mismatch` / `no_agent_for_mode` | Requested `agentSlug` missing or disabled; agent does not serve the mode; no enabled agent for the mode | `Agent "…" is not available.` |
| 422 | `unsupported_approval_kind` / `invalid_proposal` | Approving a non-`deliverable_draft` approval; stored proposal fails validation | `Approvals of kind "…" cannot be applied yet.` |
| 429 | `rate_limited` + `retry-after` | Fixed-window limit exceeded | `Too many requests. Try again shortly.` |
| 503 | `ai_not_configured` | A run is requested while no AI provider is configured (`AI_PROVIDER=gemini` and no `GEMINI_API_KEY`) — no run row is created | `AI provider is not configured. Set GEMINI_API_KEY on the server.` |
| 503 | — | `GET /api/health` when the DB ping fails (body `status: 'degraded'`) | — |
| 500 | `internal_error` | Anything unhandled — logged with stack, never detailed to the client | `Unexpected server error.` |

Two codes exist in service code but are unreachable through HTTP because the route schema refuses first: `invalid_mode` (Foundry `startRunSchema` is `z.enum(AGENT_MODES)` → `400 validation_failed`) and the `unknown role` branch of `upsertMember` (`z.enum(ORG_ROLES)` → `400 validation_failed`). Note: `unknown mode` through HTTP is `400 validation_failed`; `agent_unavailable`/`agent_mode_mismatch`/`no_agent_for_mode` hold for an agent slug or mode accepted by the schema.

## 6. What exists today — validation, concurrency and pagination conventions

- **Bodies** — Zod objects with `.strict()` (`strictObject` in `http/validate.ts`). Unknown keys are rejected, not ignored.
- **Path ids** — `uuidSchema` on every id; a non-UUID is `400 validation_failed`. Service-level UUID users fall back to `400 invalid_request` on `22P02`.
- **Pagination** — `limitQuery(raw, fallback, max)`: missing, non-positive or NaN → fallback; otherwise `min(n, max)`. Used limits: agent runs 25/100; approvals 50/100; evidence 50/100; logbook 50/100. Only the Logbook is cursor-paginated: `before` (positive integer event id), answer `{events, nextBefore}` (`nextBefore` null when no older page). Other lists return the newest slice with no cursor.
- **ETag / If-Match** — only Deliverables are versioned today. `ETag: "v<n>"` on create, PATCH, status change. `parseIfMatch` accepts optional `W/`, quoted or bare value, optional leading `v`, positive integer; anything else is treated as no version.
- **Slugs** — Organization: schema length 3–48 and `SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/` with no `--`; invalid → `400 invalid_request` "Slug must be 3–48 lowercase letters, digits or single hyphens.". Yard: explicit bad slug → `400 invalid_request` "Yard slug must be 2–48 lowercase letters, digits or hyphens."; omitted → derived from the name with a suffix on collision. Collisions → `409 slug_taken`.
- **Timestamps** — ISO-8601 UTC strings; ids are UUIDv4 strings.
- **Auth** — opaque 32-byte random tokens; only the SHA-256 hash is stored (`sessions.token_hash`); TTL `SESSION_TTL_DAYS` (default 30); logout revokes and clears cookies. Transport (D16): `Authorization: Bearer` header for API clients, or `sy_session` (`HttpOnly; SameSite=Lax; Path=/`) + `sy_csrf` (JS-readable HMAC-SHA256 bound to the session token; echoed in `x-csrf-token` on mutations) for browsers; `Secure` is governed by `COOKIE_SECURE` (`auto` checks `req.secure` or first `X-Forwarded-Proto === 'https'`).

## 7. What exists today — endpoint reference

Base: `/api/v1` unless noted. "Role" is the minimum organization role for the caller (via the Yard's organization for Yard-scoped routes). Success shown as status and body keys. `+` on a list means more refusals are catalogued in §5.

### 7.1 Ops (`/api`)

| Method & path | Auth | Success | Notes |
|---|---|---|---|
| `GET /api/health` | none | `200` (or `503` degraded) `{status, name, version, uptimeSec, db:{ok, latencyMs}, ai:{configured, provider}, timestamp}` | Platform's own health; never a customer's |
| `GET /api/v1/meta` | none | `200` `{name, version, api:'v1', modules, capabilities:{ai, github:{tokenConfigured}}}` | `ai` is `{available:true, provider, model}` or `{available:false, reason}` |

### 7.2 Helm — identity, sessions, organizations, members

| Method & path | Role | Request | Success | Refusals (selection) |
|---|---|---|---|---|
| `POST /auth/register` | public | `{email, name 1–120, password 8–200}` | `201 {user, token, tokenType:'Bearer', expiresAt}` + `Set-Cookie: sy_session` (`HttpOnly`), `sy_csrf` | `400 validation_failed`, `409 email_taken`, `429` (30/min per IP) |
| `POST /auth/login` | public | `{email, password}` | `200 {user, token, tokenType, expiresAt}` + `Set-Cookie: sy_session` (`HttpOnly`), `sy_csrf` | `401 invalid_credentials`, `400`, `429` |
| `POST /auth/logout` | any | — | `200 {ok:true}` + clears `sy_session` and `sy_csrf` | `401`, `403 csrf_invalid` (cookie auth) |
| `GET /me` | any | — | `200 {user:{id,email,name}, organizations}` | `401` |
| `POST /orgs` | any (idempotent) | `{name 2–120, slug 3–48}` | `201 {organization}` — caller becomes `owner` | `409 slug_taken`, `400`, `422 idempotency_key_reuse` |
| `GET /orgs/:orgId/members` | reviewer | — | `200 {members}` | `403`, `404 not_found` |
| `POST /orgs/:orgId/members` | admin | `{email, role}` | `201 {member, change:'added'}` or `200 {member, change:'role_changed'|'unchanged'}` | `404` (unknown user email: "User account for that email not found."), `422 cannot_change_own_role`, `422 last_owner`, `403` |

### 7.3 Keel — Yards, Deliverables, stages, lifecycle

| Method & path | Role | Request | Success | Refusals (selection) |
|---|---|---|---|---|
| `POST /orgs/:orgId/yards` | builder | `{name 2–120, slug? 2–48, productBrief? ≤4000}` | `201 {yard}` | `400 invalid_request` (bad slug), `409 slug_taken`, `403` |
| `GET /orgs/:orgId/yards` | reviewer | — | `200 {yards}` — newest first, each with its momentum figures | `403`, `404` |
| `GET /yards/:yardId` | reviewer | — | `200 {yard, deliverables, momentum}` — deliverables in position order, each with its stages | `403`, `404 Yard` |
| `POST /yards/:yardId/deliverables` | builder (idempotent) | `{title 2–200, contract?{domainConstraint?, architecturalBoundary?, definitionOfDone? ≤2000 each}, stages? ≤30 × {title 1–200}}` | `201 {deliverable}` + `ETag` | `403`, `404 Yard`, `400` |
| `PATCH /deliverables/:deliverableId` | builder | header `If-Match: "v<n>"`; `{title?, contract?}` (at least one) | `200 {deliverable}` + new `ETag` | `422 precondition_required`, `409 version_conflict`, `400`, `404` |
| `POST /deliverables/:deliverableId/status` | builder | `{to, expectedVersion?}` or `If-Match` | `200 {deliverable}` + `ETag` | `422 invalid_status`, `422 invalid_transition`, `422 evidence_required`, `409 version_conflict`, `404` |
| `POST /stages/:stageId/complete` | builder | `{completed: boolean}` | `200 {stage}` | `404 Stage`, `403` |

Lifecycle: `scoped → executing → checks_passing → verified`, forward only, one step per call (`nextStatus` in `platform/src/modules/keel/lifecycle.ts`); `verified` requires a Deliverable-linked passing `ai_audit` or `manual_signoff` Evidence row (§5, `evidence_required`).

### 7.4 Foundry — agents, runs, approvals

| Method & path | Role | Request | Success | Refusals (selection) |
|---|---|---|---|---|
| `GET /agents` | any authenticated | — | `200 {agents}` | `401` |
| `POST /yards/:yardId/agent-runs` | builder | `{mode: 'draft-deliverable' \| 'audit-deliverable', agentSlug?, prompt? ≤4000, deliverableId? (required for audit)}` | `201` — `{run, approval}` for a draft, `{run, evidence}` for an audit, `{run}` when the run failed | `503 ai_not_configured`, `422 agent_unavailable` / `agent_mode_mismatch` / `no_agent_for_mode`, `400 validation_failed`, `400` "deliverableId is required for mode \"audit-deliverable\".", `429` (20/min per user), `404` |
| `GET /yards/:yardId/agent-runs` | reviewer | `?limit` (default 25, max 100) | `200 {runs}` newest first | `403`, `404` |
| `GET /orgs/:orgId/approvals` | reviewer | `?status=pending\|approved\|rejected\|applied&yardId=<uuid>&limit` (default 50, max 100) | `200 {approvals}` (pending first) | `400 invalid_request` `status must be one of: …` |
| `POST /approvals/:approvalId/decide` | supervisor | `{decision: 'approved'\|'rejected', note? ≤1000}` | `200 {approval, role}` for reject; `{approval, deliverable, role}` for approve of a `deliverable_draft` | `409 already_decided`, `403` own request unless owner/admin, `422 unsupported_approval_kind`, `422 invalid_proposal`, `404` |

A failed provider call or a model output that fails schema validation is recorded as a `failed` run with its `error` and answered `201 {run}` — the run row is the record, not an HTTP error (`docs/08-layer-4-foundry.md` §5).

### 7.5 Evidence — GitHub check, evidence list

| Method & path | Role | Request | Success | Refusals |
|---|---|---|---|---|
| `POST /yards/:yardId/evidence/github-check` | builder | `{repo}` (slug or GitHub URL) | `201 {evidence, status}` — `status` ∈ `live\|not_found\|rate_limited\|error` | `400 invalid_repo` (nothing recorded, no fetch), `429` (30/min per user), `403`, `404` |
| `GET /yards/:yardId/evidence` | reviewer | `?limit` (default 50, max 100) | `200 {evidence}` newest first | `403`, `404` |

### 7.6 Logbook

| Method & path | Role | Request | Success | Refusals |
|---|---|---|---|---|
| `GET /yards/:yardId/logbook` | reviewer | `?limit` (default 50, max 100), `?before=<event id>` | `200 {events, nextBefore}` newest first | `403`, `404` |

## 8. What exists today — process, configuration and operational endpoints

**Startup** (`platform/src/index.ts`): load config → create pool → **run migrations** (`migrate.ts`: `pg_advisory_lock(947123)`, `schema_migrations(name PK, applied_at)`, sorted `.sql` files, each in its own transaction, failure stops the process with `Migration <file> failed: …`) → log `migrations_applied` → listen on `PORT` logging `{port, aiProvider, aiAvailable}`.

**Shutdown:** `SIGTERM`/`SIGINT` → stop accepting, `server.close` → `pool.end` → exit 0; forced exit 1 after 10 s if hung. `unhandledRejection`/`uncaughtException` are logged.

**Pool** (`db/pool.ts`): `max: DB_POOL_MAX` (20), `idleTimeoutMillis 30_000`, `connectionTimeoutMillis 5_000`, `statement_timeout 10_000`; pool errors logged as `pg_pool_error`.

**Configuration** (`platform/src/config.ts`; `.env.example` documents each):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4100` | HTTP port |
| `DATABASE_URL` | `postgres://shipyards:shipyards@127.0.0.1:54329/shipyards` | PostgreSQL connection |
| `SESSION_TTL_DAYS` | `30` | Session and cookie lifetime |
| `COOKIE_SECURE` | `auto` | `auto` sets `Secure` when `req.secure` or first `X-Forwarded-Proto` is `https`; `true`/`false` force it |
| `AI_PROVIDER` | `gemini` (only the exact value `stub` selects the stub) | Provider gateway mode |
| `GEMINI_API_KEY` | unset | Enables real AI; unset → `503 ai_not_configured` on runs |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Model name |
| `GITHUB_TOKEN` | unset | Optional token for GitHub reads (anonymous otherwise) |
| `AUTH_RATE_LIMIT_PER_MIN` | `30` | Register/login bucket per IP |
| `AI_RATE_LIMIT_PER_MIN` | `20` | Agent-run bucket per user |
| `LOG_REQUESTS` | on (`!== 'false'`) | Request log lines |
| `DB_POOL_MAX` | `20` | Connection pool size |

Constants: `PLATFORM_NAME = 'ShipYards Platform'`, `PLATFORM_VERSION = '0.1.0'`. Negative or non-numeric integers fall back to the default (`readInt`).

## 9. What does not exist today

- **No API description file** — no OpenAPI/Swagger document is generated or maintained; this doc and the source are the contract.
- **No API version negotiation or deprecation policy** — `/api/v1` is a path prefix only.
- **No CORS configuration.** Same-origin cookie + CSRF (D16) is built and verified on local HTTP (`sy_session`, `sy_csrf`, `x-csrf-token`); a browser on another origin still cannot call the API today (Vite proxies `/api` same-origin in development; cross-origin transport is open under OD-101/OD-109).
- **No webhooks, no server-sent events, no WebSocket, no outbound event delivery** of any kind. The Logbook is the only event output and is pull-only.
- **Idempotency keys never expire.** `ARCHITECTURE.md` D7/§5 and `docs/04-system.md` §6–§7 say "24 h window"; the code (`http/route.ts` SELECT by `user_id, key` with no time filter) does not enforce any expiry and `idempotency_keys` has no cleanup job. The row persists indefinitely. (Corrected in `docs/04-system.md` on 2026-12-26; expiry is an open decision.)
- **Request logs do not carry `userId`.** `ARCHITECTURE.md` §7 lists it; `middleware.ts` logs only `requestId, method, path, status, ms`. (Recorded here; `platform/` documentation is left for its owner.)
- **Rate limiting is per process, in memory.** Two instances would each allow the full limit; a restart resets counters.
- **No request-level timeout** on handlers; the DB has a `statement_timeout` of 10 s and GitHub calls have timeouts, but the Gemini call has no explicit timeout (see `docs/14-data-security.md` §7).
- **No batch, bulk, search or filter endpoints** beyond the query parameters listed in §7; no sorting options.
- **No cached responses, no conditional GET** (`ETag` is sent but not honoured on `If-None-Match`).
- **No admin, metrics, OpenMetrics or readiness/liveness split** endpoints; `/api/health` is the only probe.
- **No structured audit of reads** — only writes produce Logbook events.
- **No 500-path test, no rate-limit test, no idempotency-expiry test** (the feature does not exist).
- **No load test beyond `scripts/bench.ts`** (§13).

## 10. Standard for a new endpoint

- **One route, one pipeline registration.** Registered through `Api.handle` in the owning module's `routes.ts`; no direct Express handler, no second auth path.
- **Role and tenancy first.** Resolve the object to its organization and assert the minimum role before reading or revealing anything; choose `404` vs `403` by the layer's rule (outsiders get no existence signal; see the layer doc for the object).
- **Schema in, explicit out.** Zod strict schema for body/query/path; responses are plain objects with the keys documented here and in the layer doc.
- **Mutating routes use one transaction** including their Logbook event(s) — or document why not (e.g. an external call belongs outside).
- **Every refusal is a code.** New codes are added to §5 and `docs/17-decisions.md` if they are contract-level; no ad-hoc strings as codes.
- **Idempotency** for create-style POSTs that a user might retry; `If-Match`/version checks for edits of versioned objects.
- **Lists are bounded** — either `limitQuery` with a maximum or a documented cursor; unbounded lists are refused at review.
- **No provider call inside a transaction**; provider credentials come from config, never from requests.
- **Tests ship with the route**: at least one allowed path, one permission refusal, one validation refusal, one tenancy refusal (outsider), and the event/state assertions the layer promises. Fake external providers — never live network calls in tests.
- **Docs ship with the route**: the layer doc's API table and this document's §7, §5 (if a code is new) and §13 (if measured) are updated in the same change.
- **The benchmark** adds the route only if it is on a hot path (bench targets: read p97.5 < 20 ms, mutation p97.5 < 50 ms).

## 11. Quality bar and anti-goals

- **Predictable and boring** — same envelope, same codes, same conventions on every route.
- **Refusals are as designed as successes** — each has a status, a code, a message a user can act on, and `details` where a client can use structure.
- **The contract is honest about what it does not do** — no implied expiry, ordering, real-time or cross-instance guarantee that the code does not implement.
- **Anti-goals:** leaking object existence to outsiders via different 404/403 choices; a handler that catches and swallows; validation in the handler after a query; blocking on a provider inside a transaction; unbounded list responses; new error "codes" that are sentences; secrets in logs or error details; a route without tests; changing a response shape without updating this doc.

## 12. Boundaries and contracts

- **Owns:** HTTP surface, request pipeline, auth and session resolution, rate limiting, error envelope, validation schemas, transaction and idempotency behaviour, version/ETag conventions, operational endpoints and configuration.
- **Does not own:** domain rules and state machines (layer docs 05–10); roles' meaning (`docs/05-layer-1-helm-talent.md`); data model, tenancy and security posture (`docs/14-data-security.md`); browser session transport (`docs/12-frontend.md`); the proof standard (`docs/15-quality-verification.md`).
- **Consumers:** `web/src/lib/api.ts` (one method per route, `docs/12-frontend.md` §6); future agents and integrations call the same surface with the same bearer tokens (agent identities are planned).
- **Source of truth:** the code in `platform/src/modules/*/routes.ts` + `service.ts`, the migration `platform/src/db/migrations/0001_init.sql`, and the tests in `platform/tests/`.

## 13. How we prove it

- **Typecheck — verified 2026-12-26:** `cd platform && npm run typecheck` (`tsc --noEmit`, TypeScript 7.1.2) → exit 0, no output.
- **Tests — verified 2026-12-26 (M1.1):** `npm --prefix platform test` runs `tsx --test --test-concurrency=1 tests/*.test.ts` against a real `shipyards_test` PostgreSQL database, truncating tables between tests. 5 suites, 28 tests, 0 failures:
  - `helm.test.ts` (5) — register duplicate 409 / weak password 400; login, `/me`, logout; org creation slug rules and idempotency; membership RBAC, self-role guard, last-owner guard, non-member 403; D16 cookie auth (`HttpOnly` attributes, `Max-Age`/`Expires` match, `X-Forwarded-Proto: https` `Secure` switching, cookie-only `GET /me`, CSRF missing/wrong-session/valid on `POST /orgs`, bearer-with-cookie needing no CSRF, invalid bearer with valid cookie returning 401 on protected and public routes, logout CSRF/clear/revoke, stale cookie not blocking re-login).
  - `keel.test.ts` (5) — Yard slugs and momentum; Deliverable contract, ordered stages, positions, momentum, stage toggle; optimistic concurrency (If-Match required, stale 409, version bumps); lifecycle forward-only and `verified` requires linked passing evidence; RBAC (reviewers read not mutate, outsiders rejected, unknown ids 404).
  - `foundry.test.ts` (8) — agent registry; draft run → pending approval and nothing lands until a supervisor approves; a supervisor cannot approve their own request but an owner can; rejecting leaves the Yard untouched and decided approvals are final; audit is needs-work until stages complete then pass, and passing evidence unlocks verification; run validation is 4xx and never 500; AI not configured is `503 ai_not_configured` with no run row; agent runs are rate limited per user.
  - `evidence.test.ts` (6) — repo parsing and snapshot, invalid slug 400 never recorded, live check records evidence + event, 404 still recorded `not_found`, list order and logbook events, reviewer cannot trigger.
  - `spine.test.ts` (4) — health and meta report real state; the full spine idea → org → Yard → draft → approval → build → audit → verified → evidence → Logbook; Idempotency-Key replay, reuse 422, concurrent collapse; Logbook append-only at the database level (trigger raises `check_violation`).
- **Bench — re-run 2026-12-26 (M1.1, container environment — missed latency gates; host re-run 2026-12-27 passed all 8):** `npm --prefix platform run bench` (16 connections, 4 s per endpoint, stub AI, child server on a free port; targets: reads p97.5 ≤ 20 ms, mutations ≤ 50 ms) exited 1 with **0 errors and 0 non-2xx responses** across all 8 endpoints:

  | Endpoint | Earlier local baseline (p97.5) | M1.1 container run (rps / p50 / p97.5 / p99) |
  |---|---|---|
  | `GET /api/health` | 2 653 rps / 12 ms | 899 rps / 15.0 ms / 34.0 ms / 40.0 ms (FAIL ≤20 ms) |
  | `GET /api/v1/me` | 3 717 rps / 8 ms | 1 095 rps / 13.0 ms / 25.0 ms / 31.0 ms (FAIL ≤20 ms) |
  | `GET /orgs/:id/yards` | 1 648 rps / 15 ms | 645 rps / 23.0 ms / 38.0 ms / 43.0 ms (FAIL ≤20 ms) |
  | `GET /yards/:id` | 1 683 rps / 13 ms | 663 rps / 23.0 ms / 35.0 ms / 38.0 ms (FAIL ≤20 ms) |
  | `GET /yards/:id/logbook` | 1 806 rps / 13 ms | 730 rps / 21.0 ms / 33.0 ms / 38.0 ms (FAIL ≤20 ms) |
  | `GET /orgs/:id/approvals` | 3 168 rps / 9 ms | 918 rps / 16.0 ms / 28.0 ms / 33.0 ms (FAIL ≤20 ms) |
  | `POST /yards/:id/deliverables` | 1 326 rps / 25 ms | 491 rps / 29.0 ms / 62.0 ms / 74.0 ms (FAIL ≤50 ms) |
  | `POST /yards/:id/agent-runs` (draft, stub) | 686 rps / 41 ms | 315 rps / 49.0 ms / 67.0 ms / 72.0 ms (FAIL ≤50 ms) |

  Even unauthenticated `GET /api/health` (no cookie/CSRF code path) exceeded 20 ms (`34.0 ms`) and was slower than authenticated `GET /api/v1/me` (`25.0 ms`), indicating container CPU baseline rather than auth regression.
- **Bench — host re-run 2026-12-27 (independent review, same code):** `npm --prefix platform run bench` on the Mac host (16 connections, 4 s per endpoint, stub AI) exited **0 — all 8 endpoints PASS** with **0 errors** (`health` p97.5 8.0 ms, `me` 8.0 ms, `yards list` 12.0 ms, `yard detail` 13.0 ms, `logbook page` 14.0 ms, `approvals list` 9.0 ms, `create deliverable` 21.0 ms, `draft agent run` 30.0 ms). The container misses were host CPU, not an auth/CSRF regression; the latency targets hold on the reference hardware.
- **Bench — strict re-run 2026-12-27 (independent archive audit of M1.3–M1.5):** same code, Mac host, fresh embedded Postgres, exited **0 — all 8 PASS**, **0 errors** (p97.5: health 9.0, me 8.0, yards list 14.0, yard detail 14.0, logbook 14.0, approvals 8.0, create deliverable 24.0, draft agent run 32.0 ms).
- **CI and local DB scripts — updated 2026-12-27 (M1.4):** `platform/scripts/db.ts` resolves `pg_ctl` dynamically for `@embedded-postgres/${platform}-${arch}` (falling back to any installed binary or `PATH`), verified on `linux-x64` (`db:start`, `db:status`, `db:stop` exit 0). `platform/scripts/bench.ts` adds `BENCH_MODE=smoke` (0 errors / 0 non-2xx gate for shared CI runners; `BENCH_CONNECTIONS=8 BENCH_DURATION=2` exited 0 on 2026-12-27 with `0` errors across all 8 endpoints); default `strict` mode continues to enforce the p97.5 latency targets on host runs.
- **Not verified:** a real GitHub call with a token (live Gemini was verified in M1.3; private-repo GitHub check needs `GITHUB_TOKEN`); behaviour under more than one server instance (rate limit and idempotency in multi-process deployment); the 500 path.

## 14. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Browser session transport** — cookie (`HttpOnly`, same-site) vs bearer in storage; required for production frontend hosting; implies CORS/CSRF work (continues D4).
- **Idempotency-key expiry and cleanup** — implement the 24 h window D7 describes, or keep keys forever; who cleans `idempotency_keys`.
- **Rate-limit backend** — in-memory only (single instance) vs a shared store when the platform runs on more than one instance.
- **API description** — generate OpenAPI from Zod/route metadata, or hand-maintain; whether a contract test against `web/src/lib/types.ts` is added.
- **Pagination convention** — cursor for all growing lists vs the current mix; the parameter names.
- **Versioning and deprecation policy** — how `/api/v1` evolves; when a breaking change becomes `/api/v2`.
- **Outbound integration surface** — webhooks or event streams for approvals, runs and Logbook events; signing and retries.
- **Error code registry** — where new codes are approved and listed as the surface grows (this doc vs a machine-readable file).
- **Logging enrichment** — whether request logs include `userId` and agent identity (privacy vs traceability); log sink and retention.
- **Request timeouts and body limits per route** — keep 1 MB / 10 s globally or per route.
- **Agent and service identities** — how AI agents authenticate to the API as actors distinct from users (ties to Foundry).
- **Health endpoint shape** — whether a separate readiness probe and a public status page exist.
- **CORS allow-list** when the console is hosted on another origin.
- **Compression and caching** — gzip/brotli, cache headers on reads (`no-store` is global today).

## 15. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Global pipeline vs per-route needs | A special case bypasses a safety step | Options on `Api.handle` are the only variation; no direct handlers |
| Honest contract vs growing surface | Docs lag code; codes multiply | Docs and §5/§7 updated with the route; new codes deliberate |
| Idempotency without expiry | `idempotency_keys` grows without bound; an old key from months ago still replays a stale body | Open decision; benchmark unaffected; add cleanup with the chosen policy |
| In-memory rate limiting | Scale-out breaks per-user limits | Documented as single-process; shared store is an open decision |
| 24 h claim vs code | A reader trusts an expiry that does not exist | Corrected in `docs/04-system.md` and stated in §9; expiry is an open decision |
| Log fields discrepancy | `ARCHITECTURE.md` claims `userId`; logs lack it | Stated in §9; decision on log enrichment is open |
| Bearer tokens only | No safe browser transport for a separately hosted console | Vite proxy in dev; cookie transport is the first open decision |
| `403` vs `404` tenancy | A wrong choice leaks existence or confuses users | Layer docs specify per object; tests cover outsiders (`keel.test.ts`) |
| Provider calls and locks | A slow model or GitHub call holds a transaction | Provider work outside transactions (INV-API-10) |
| Bench vs production | Local single-process numbers read as capacity | Label the numbers a baseline; re-measure at deployment target |
