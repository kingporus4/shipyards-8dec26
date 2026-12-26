# 04 — System

> **Orientation.** *How the pieces fit: the six layers, what each owns, and the rules that hold across all of them regardless of which layer is changing.* This is the system-level contract: the system truths and invariants (§3), the layers (§4), how work flows through them — the request pipeline and the built end-to-end flow (§5), the cross-cutting concerns every layer honours (§6), the contracts that span layers (§7), the proof recipes for system-level work (§8), open decisions (§9), tensions and risks (§10).
>
> Read after `docs/01-aim.md` and `docs/03-vocabulary.md`. What the system serves: `docs/02-product.md`. The code-level record of the built system: `platform/docs/ARCHITECTURE.md` (decisions D1–D15, schema, tests, bench). Layer detail lives in `docs/05`–`docs/10`. State as of 2026-12-26: layers 1, 2, 4 and the shared services Evidence, Logbook, Ops are `built · verified` in `platform/`; layers 3 (depth), 5 and 6 are `planned`.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and system invariants
4. The six layers
5. How work flows through the system
6. Cross-cutting concerns
7. Boundaries and contracts
8. How we prove it
9. Open decisions
10. Tensions and risks

## 1. Purpose

The product doc says what the system does for people. This doc says **how the system is put together and what is true of it everywhere** — the map a builder consults before choosing where a change belongs, the rules a reviewer checks across modules, and the plug-in contract a new layer must satisfy.

It does not spec the internals of any layer; those are the layer docs and `platform/docs/ARCHITECTURE.md`.

## 2. Who and the job

- **A builder starting any slice** — decides which module owns the change, which cross-cutting rules apply (§6), and which system-level proof the slice needs (§8).
- **A reviewer** — checks cross-layer consistency: tenancy, audit, error shape, concurrency, AI policy, network rules.
- **A fresh agent** — gets the system map without reading code: what exists, what each module owns, what "correct" means at the seams.
- **The owner** — checks that a new layer plugs into the loop instead of bypassing it.

## 3. Domain truths and system invariants

### 3.1 System truths

- **One system of record.** PostgreSQL holds all persisted truth. Clients display state; they never own it.
- **One deployable process today.** The backend is a modular monolith — chosen because the target workload is comfortably served by one process over one database, and the modules split mechanically along their lines later if needed (D1). Microservices are not the starting point.
- **The trust boundary is the server.** Every request goes through the same pipeline (§5.1); handlers never read auth from raw headers (D15).
- **Every write includes its audit.** A mutation and its Logbook event commit in the same transaction (D10), so the record cannot disagree with the state.
- **Evidence is a snapshot.** External facts are captured at `observed_at` and stored as rows; later checks are new rows, not edits.
- **Concurrency is optimistic** (D6) and creates are idempotent (D7).
- **AI is an instrument with a recorded provider** (D11). No silent fallback; state changes by an agent only through a human decision.
- **One database transaction is the integration.** Modules call each other's service functions in-process and share the transaction; the module boundary is a code boundary, not a network boundary (D1).
- **Additive growth.** New layers add tables, modules, endpoints, verbs and evidence kinds; they do not fork existing truths.

### 3.2 System invariants

Each invariant names where it is enforced today. A change that would break one needs the invariant challenged explicitly — not sidestepped.

- **INV-SYS-1 — Tenancy.** Every stored object belongs to an organization, directly or through its Yard. Every request is authorized against that organization and the caller's role before any data is read or written.
  *Enforced by:* role checks in Helm (`assertOrgRole`-style helpers), Yard access checks in Keel (`assertYardAccess`), membership lookups in every module's service. Tests: every suite.
- **INV-SYS-2 — Trust boundary.** Every request passes: request id → auth → route-level permission → strict input validation → transactional handler → Logbook → response (D15). Unknown input fields are rejected (D8).
  *Enforced by:* the shared route helper (`platform/src/http/route.ts`) and zod schemas per route.
- **INV-SYS-3 — Audit in transaction.** Every state-changing operation writes its Logbook event(s) inside the same transaction as the change. `events` is append-only: a database trigger rejects `UPDATE` and `DELETE`.
  *Enforced by:* services calling the Logbook inside their transaction; the trigger in `0001_init.sql`.
- **INV-SYS-4 — One error shape.** Every failure answers `{ "error": { "code", "message", "details?" } }` with an `x-request-id` header. Consumers branch on `code`, never on message text.
  *Enforced by:* the error handler in `platform/src/http/`.
- **INV-SYS-5 — Optimistic concurrency.** Deliverable edits require `If-Match: "v<version>"` (missing → `422 precondition_required`); a stale version → `409 version_conflict`. Status changes accept an expected version (header or body) and refuse stale writes. Versioned responses carry an `ETag`.
  *Enforced by:* Keel routes/services.
- **INV-SYS-6 — Idempotency.** Create-style POSTs accept `Idempotency-Key`; the key and its response are stored in the same transaction as the mutation. A replay returns the stored response with `Idempotent-Replayed: true`; the same key with a different body → `422 idempotency_key_reuse`; concurrent duplicates collapse to one resource.
  *Enforced by:* the shared route helper and `idempotency_keys` table.
- **INV-SYS-7 — Server is the authority on state.** Lifecycle rules, the Verification Gate, the Approval Gate and Momentum are computed and enforced on the server. Client-side copies of the rules (for explaining a refusal before it happens) are UX only.
  *Enforced by:* Keel lifecycle and gate code, Foundry approval code. The web's mirror (e.g. `gateStateFor`) never substitutes.
- **INV-SYS-8 — No gate bypass.** An agent run cannot write a Deliverable, change a status, or decide an approval. A `draft-deliverable` run produces a pending Approval and nothing else; an `audit-deliverable` run produces an evidence row linked to a Deliverable. Applying a draft happens only through an approval decision, in one transaction that links the source run.
  *Enforced by:* Foundry service; covered by Foundry and spine tests.
- **INV-SYS-9 — Honest AI availability.** Every run records the provider and model that served it. With no model configured the API answers `503 ai_not_configured` and records no run. The test stub is an explicit provider (`stub`), never a silent fallback.
  *Enforced by:* Foundry provider selection; spine and foundry tests.
- **INV-SYS-10 — Outbound calls are contained.** Network calls are made outside database transactions, with timeouts. GitHub is called only on `api.github.com`, with the repository slug validated first (no path traversal, no other hosts). External results enter the system as evidence rows only.
  *Enforced by:* the Evidence GitHub client; the AI provider adapter.
- **INV-SYS-11 — Additive, versioned contracts.** The API lives under `/api/v1`. Shipped response shapes change compatibly or by an explicit recorded decision. Database migrations are numbered and append-only (`0001_init.sql` today).
  *Enforced by:* route mounting, migration runner, review.

## 4. The six layers

| Layer | Codename | Owns | Core objects | API surface today | Status |
|---|---|---|---|---|---|
| **1 Identity & talent** | Helm | Accounts, sessions, organizations, memberships, roles and permissions; later: profiles, portfolios, verified contributions, reputation | `users`, `sessions`, `organizations`, `memberships` | `POST /api/v1/auth/register`, `/auth/login`, `/auth/logout`; `GET /me`; `POST /orgs`; `GET/POST /orgs/:orgId/members` | Identity & access `built · verified`. Talent `planned` |
| **2 Project & planning** | Keel | Yards, Deliverables, contracts, stages, the Deliverable lifecycle, the Verification Gate, Momentum | `yards`, `deliverables`, `stages` | `GET/POST /orgs/:orgId/yards`; `GET /yards/:yardId`; `POST /yards/:yardId/deliverables`; `PATCH /deliverables/:deliverableId`; `POST /deliverables/:deliverableId/status`; `POST /stages/:stageId/complete` | `built · verified` |
| **3 Yard collaboration** | — (served today by Keel + Foundry + Logbook) | The shared workspace: brief, work, evidence, approvals, history; later: threads, documents, decisions, reviews | No own tables yet beyond Keel's and Logbook's | The core-loop routes above | Core `built · verified`. Threads, documents, decisions `planned` |
| **4 AI development & agent runtime** | Foundry | Agent registry, AI provider gateway, agent runs, the Approval Gate; later: context packages, tools, sandbox, skills | `agents`, `agent_runs`, `approvals` | `GET /agents`; `GET/POST /yards/:yardId/agent-runs`; `GET /orgs/:orgId/approvals`; `POST /approvals/:approvalId/decide` | `built · verified` (stub AI); real Gemini calls `built · unverified` |
| **5 Build & delivery** | Slipway | Repositories, builds, tests, environments, previews, releases; later: context assembly for agents | — | — | `planned` |
| **6 Hosting & operations** | — (codename open) | Deployments, services, secrets, metrics, incidents, backups, rollback | — | — | `planned` |
| **Cross-layer services** | Evidence | Evidence rows, GitHub repository checks | `evidence` | `POST /yards/:yardId/evidence/github-check`; `GET /yards/:yardId/evidence` | `built · verified` (public repositories) |
| | Logbook | Event log, paginated read | `events` | `GET /yards/:yardId/logbook` (`limit` default 50, max 100; `before` cursor) | `built · verified` |
| | Ops | Health, metadata | — | `GET /api/health`; `GET /api/v1/meta` | `built · verified` |

Outside the layers: `platform/src/http/` (pipeline, errors, validation helpers, rate limiting), `platform/src/config.ts` (all configuration), `platform/src/db/` (pool, migrations). The module-to-table map and file layout are recorded in `platform/docs/ARCHITECTURE.md` §4.

## 5. How work flows through the system

### 5.1 The request pipeline

Every request, without exception:

```
request
  → request id assigned or echoed; structured access log line
  → JSON body parsed (≤ 1 MB); security headers set
  → auth: bearer token → session lookup (stored hashed, not expired, not revoked) → user
  → route-level permission check (organization role and/or Yard access)
  → input validation (strict schemas; unknown fields rejected)
  → handler — inside a transaction for mutations:
        domain change + Logbook event(s) + idempotency record, committed together
  → response with ETag where the resource is versioned; or the uniform error envelope
```

A route declares whether auth is required and its transaction mode. Read routes run in a transaction or not as declared; mutations must be transactional. Network calls are never held inside a database transaction: the GitHub check and AI runs perform their outbound call with no open transaction and then persist the result in a new one.

### 5.2 The built end-to-end flow

Which module does what, in the order of the core loop (`docs/02-product.md` §5.2):

| Step | Module | What happens | Events |
|---|---|---|---|
| Register / sign in / sign out | Helm | Opaque bearer session token (random, stored SHA-256-hashed, with expiry); logout revokes the session; an expired or revoked session fails auth with `401`. | session lifecycle |
| Create organization | Helm | Caller becomes `owner`; role hierarchy owner > admin > supervisor > builder > reviewer; `last_owner` guard stops removing or demoting the final owner. | `organization.created`; `organization.member_added`, `organization.member_role_changed` |
| Create Yard | Keel | Slug unique per organization; starts `in_dry_dock`; product brief stored. | `yard.created` |
| Scope Deliverable | Keel | Contract (three required parts) and ordered stages; starts `scoped`. | `deliverable.created` |
| Edit Deliverable | Keel | Optimistic concurrency via `If-Match`; stale → `409`; missing → `422`. | `deliverable.updated` |
| Work stages | Keel | Complete / reopen; guarded by Yard access. | `stage.completed`, `stage.reopened` |
| Change status | Keel | One step forward only (`scoped → executing → checks_passing → verified`); skipping → `422 invalid_transition`; entering `verified` consults Evidence for a passing deliverable-linked audit or a manual sign-off (same transaction) → else `422 evidence_required`. | `deliverable.status_changed` |
| Momentum | Keel | Computed per Yard from persisted counts and stages; returned with the Yard and the Yard list. | — |
| Run an agent | Foundry | Rate-limited per user (default 20/min); run row created; provider called outside a transaction; result recorded with provider, model, tokens; failure recorded as a failed run. Draft → pending Approval + `approval.requested`. Audit → `ai_audit` evidence + `evidence.recorded`. | `agent_run.created`, `agent_run.succeeded` / `agent_run.failed` |
| Decide an approval | Foundry | Supervisor+; the requester cannot decide their own request unless owner/admin. Approve a `deliverable_draft` → Deliverable + Stages created with the source run linked, approval `applied`, in one transaction. Reject → `approval.rejected`, nothing created. | `approval.approved` / `approval.rejected` |
| GitHub evidence | Evidence | Slug validated; live fetch on `api.github.com` outside a transaction, with timeout and optional token; result recorded as a `github_repo` evidence row (including `not_found`). | `evidence.github_checked` |
| Read the history | Logbook | Yard events, newest first, cursor-paginated. | — |
| Health and metadata | Ops | DB ping and latency, uptime, version; module and capability list. | — |

### 5.3 Module boundaries and dependency rules

- **Routes own the HTTP shape** — paths, parameters, status codes, request and response shapes. No business rules in routes.
- **Services own invariants and transactions** — lifecycle, gates, approvals, Momentum, any multi-row rule.
- **The Logbook is written by the service, inside the caller's transaction** — never afterwards, never from a route wrapper on its own.
- **Modules read each other's data through services or shared SQL in the same transaction** — never through another module's HTTP layer. Shared truth is one database transaction (D1).
- **A new layer plugs in through the same shape:** its own tables and module; RBAC through Helm's helpers; Logbook events in its transactions; new evidence kinds where it produces proof; rate limits on anything a user can call repeatedly; outbound calls outside transactions; runs and AI work through Foundry.
- **Nothing bypasses the loop.** A new layer's results become Deliverables, evidence, approvals or events — they do not create parallel status stores. A layer is not faked for another (a simulated deployment is not a deployment).

## 6. Cross-cutting concerns

Rules every layer obeys, with what is built and where the detail lives.

| Concern | Rule | Built today | Detail |
|---|---|---|---|
| **Identity & access** | Roles: owner > admin > supervisor > builder > reviewer, per organization. Read: reviewer+. Create/update work, stages, evidence, agent runs: builder+. Decide approvals: supervisor+. Manage members: admin+. Owner-only where marked. Every route checks server-side. | `built · verified` | `docs/05-layer-1-helm-talent.md`; `docs/14-data-security.md` |
| **Audit** | Every state change is a Logbook event in the same transaction. Verbs are past-tense facts (`deliverable.status_changed`, `approval.approved`). Append-only trigger. | `built · verified` | layer docs; `docs/03-vocabulary.md` §7 |
| **Validation & errors** | Strict schemas at the boundary; unknown fields rejected (D8). Uniform error envelope (D9). `x-request-id` on every response. | `built · verified` | `docs/13-backend-api.md` |
| **Concurrency & idempotency** | Versioned resources use ETag/`If-Match` or an expected version → `409 version_conflict` on stale. Create-style POSTs accept `Idempotency-Key` (same-transaction record; keys do not expire in today's code — see `docs/13-backend-api.md` §9). | `built · verified` | Keel, `docs/13-backend-api.md` |
| **AI gateway** | All model calls go through one `AiProvider` interface. Providers: `gemini` (default when a key is set) and `stub` (explicit only). Missing configuration → `503 ai_not_configured`. Runs record provider, model, tokens. State-changing outputs need an approval. | `built · verified`; real calls `built · unverified` | `docs/08-layer-4-foundry.md` |
| **Rate limiting** | Fixed-window in memory: auth endpoints per IP (default 30/min), agent runs per user (default 20/min). Beyond `429` with `Retry-After`. **Single-instance only** — must move to a shared store before running more than one replica. | `built · verified` | this doc §10 |
| **Realtime** | Direction: server-sent events for Yard activity; today clients refresh resources and read the Logbook cursor. | `planned` | `docs/16-roadmap.md` |
| **Background work** | No job queue exists. Agent runs execute inline in the POST request. Anything long-running needs a queue/worker model first. | Not built (open, §9) | — |
| **Integrations** | GitHub: read-only repository check, fixed host, validated slug, timeout, optional token; outbound fetch outside transactions. AI: `@google/genai`. Everything else listed in `docs/02-product.md` §5.8 is `planned`. | `built · verified` / `built · unverified` (token) | layer docs |
| **Observability** | Structured JSON request logs: requestId, method, path, status, ms (no userId in code today). No secrets and no request bodies logged. `x-request-id` on every response. `/api/health` reports DB ping and latency, uptime, version. Structured lifecycle logs (listening, shutdown). | `built · verified` | `platform/docs/ARCHITECTURE.md` §9 |
| **Config & environment** | One configuration module (`platform/src/config.ts`) reads all environment variables; `.env.example` documents every key. Defaults are safe for local development; secrets never have defaults in code. | `built · verified` | `platform/README.md` |
| **Runtime & operations** | One Node process (Express 5) + PostgreSQL, pooled (default 20 connections). The app is stateless — sessions live in the database — so replicas behind a load balancer are possible once rate limiting moves to a shared store. Graceful shutdown on SIGTERM/SIGINT: stop accepting, drain the pool, exit. Request bodies capped at 1 MB; security headers set. | `built · verified` | `platform/docs/ARCHITECTURE.md` §9 |
| **Portability & export** | P7: customers must be able to leave with their code, deliverables, documentation, agent traces and deployment configuration. No export path exists yet. | `planned` (open, §9) | `docs/14-data-security.md` |
| **Performance** | Measured: hot reads 1,600–3,700 rps at p97.5 ≤ 15 ms, writes 1,300–690 rps at p97.5 ≤ 41 ms on a 2019 Intel laptop with 16 connections (2026-12-26). The bench gate is p97.5 ≤ target with zero errors; `npm run bench` fails if missed. Numbers describe one machine's saturation, not production capacity. | `built · verified` | `platform/docs/ARCHITECTURE.md` §8 |

## 7. Boundaries and contracts

**HTTP contract conventions**

- Base path `/api/v1`; health at `/api/health`; metadata at `/api/v1/meta`.
- JSON only. IDs are UUIDs. Timestamps are ISO-8601 UTC.
- Auth: `Authorization: Bearer <token>` (D4).
- Errors: `{ "error": { "code", "message", "details"? } }`; codes in use include `invalid_transition`, `evidence_required`, `version_conflict`, `precondition_required`, `idempotency_key_reuse`, `ai_not_configured`, `last_owner`, `invalid_repo`. New codes are added deliberately and documented — never free text that consumers must parse.
- Status codes: `401` unauthenticated, `403` forbidden, `404` not found or not visible, `409` conflict, `422` rule violation or validation, `429` rate limit, `503` dependency not configured.
- Concurrency: versioned resources answer with `ETag: "v<version>"`; edits send `If-Match`.
- Idempotency: `Idempotency-Key` on create-style POSTs; replay header `Idempotent-Replayed: true`; keys are per user and do not expire in today's code — no time filter, no cleanup (`docs/13-backend-api.md` §9).
- Lists that grow without bound are cursor-paginated (`before`, `limit` for the Logbook); other lists cap their size server-side.

**Data**

- PostgreSQL 17, single system of record (D2). Connection settings via environment; embedded PostgreSQL provides the local development database.
- Migrations in `platform/src/db/migrations/`, numbered, append-only; applied through the migration runner by file path (a test can point at a fresh database). The current schema is `0001_init.sql`.
- `events` is append-only by trigger.

**External contracts**

- GitHub: read-only repository metadata; fixed `api.github.com`; slug `owner/repo` validated; timeout; optional `GITHUB_TOKEN` for higher limits and private repositories.
- AI: Gemini through the `AiProvider` interface; responses are validated against the mode's output schema before being stored or turned into a draft.

**What other docs own**

- Layer objects, invariants, endpoints and proof: `docs/05`–`docs/10`.
- Interface standards (design system, frontend): `docs/11-design-system.md`, `docs/12-frontend.md`.
- API conventions in full: `docs/13-backend-api.md`; data and security: `docs/14-data-security.md`; proof detail and metrics: `docs/15-quality-verification.md`.
- The code-level record: `platform/docs/ARCHITECTURE.md`.

## 8. How we prove it

**Test strategy.** Integration tests with `node:test` against a real PostgreSQL test database (migrated fresh), real HTTP, no database mocks. External edges are injected: a deterministic stub AI provider and a fake GitHub fetcher, so tests never touch the network. Five suites, 27 tests: `helm`, `keel`, `foundry`, `evidence`, `spine`.

**Invariant proof.** Every invariant in §3.2 has an allowed path and a refused path in tests — a test that only proves the happy path does not prove the invariant.

**Definition of done for a slice** includes, in `platform/`: `npm run typecheck` clean, `npm test` green, and `npm run bench` passing when a route on a measured path changed. Real-process smoke (`tsx src/index.ts`, live HTTP) confirms health, a real flow, a gate refusal, `503 ai_not_configured`, and graceful shutdown.

**New-layer checklist** — system-level done, checked by the reviewer:

1. Every new route: auth requirement declared; organization/Yard permission check through Helm helpers; strict input schema.
2. Every mutation: one transaction; Logbook events inside it; `Idempotency-Key` accepted on create-style POSTs.
3. Versioned resources: version column, ETag, `If-Match` or expected version, `409` on stale.
4. Outbound calls: outside transactions; fixed hosts; validated inputs; timeouts; result stored as a snapshot where it is evidence.
5. AI use: through Foundry's gateway; provider recorded; `503` when unconfigured; any state change only through an approval.
6. Rate limits on anything a user can trigger repeatedly.
7. Error codes: specific, documented, tested on the refusal path.
8. Tests: allowed and rejected paths against real PostgreSQL; fakes only at external edges.
9. Performance: bench or a recorded reason it is not on a measured path.
10. Records updated: the layer doc's status tags, `platform/docs/ARCHITECTURE.md`, and a decision entry if the change was significant.

**Contract probes.** Every response carries `x-request-id`; every error uses the envelope; a stale `If-Match` produces exactly `409 version_conflict`.

## 9. Open decisions

System-level decisions that shape later layers. The register is `docs/17-decisions.md`. Until settled, builders do not assume them:

- **Background execution** — agent runs execute inline in the request. A real model call can be slow; a queue/worker model with timeouts and status polling is needed before agents do long work. *Which* mechanism is open.
- **Shared rate-limit store** — required before more than one replica exists.
- **Realtime transport details** — SSE is the recorded direction; what is streamed (Logbook events, run status), who subscribes, and reconnect behaviour are open.
- **Browser session transport** — bearer tokens work for API clients; whether the browser holds a session cookie (D4 notes this as pending) is to be decided with the frontend.
- **Evidence kinds for future layers** — builds, test runs and deployments will need new kinds; how a new kind participates in the Verification Gate is a decision per kind.
- **Retention and deletion against append-only history** — privacy obligations may require deleting personal data from a log that is append-only today.
- **Deployment topology and sizing** — hosting target, managed PostgreSQL, replica count; to be decided from bench numbers when deploying.
- **Codenames** — Sonar (search/matching) and the layer 6 hosting codename are reserved, not yet defined.

## 10. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Monolith discipline vs future scale | Modules blur; a later split becomes expensive | Module boundaries are code and transaction boundaries; services own their invariants; split along module lines when a real need is measured (D1) |
| Inline runs vs real AI latency | A slow model call is a slow HTTP request; a client timeout loses the response though the run persists | Runs are persisted before the provider call; the queue decision (§9) precedes long-running agents |
| In-memory rate limits vs replicas | Limits double or vanish when replicas are added | Recorded as single-instance only; a shared store is required before replicas |
| Stub AI in tests vs real model variance | Tests pass on deterministic output; real models vary | Provider and model recorded per run; integration tests use the stub; real-model verification requires a key and is listed as unverified until done |
| Snapshot evidence vs live state | A recorded check goes stale while nobody notices | Evidence carries `observed_at`; new checks are new rows; the UI must show when a check was taken |
| Optimistic concurrency vs usability | Users hit `409` under collaboration | Conflicts are explicit and recoverable; the server never silently overwrites |
| Append-only log vs privacy obligations | Personal data cannot be deleted from events | Open decision (§9); the append-only trigger is deliberate and must not be dropped casually |
| Single database as shared dependency | It is the integration point and the scaling ceiling | One database is the correct cost today (D2); measure before changing it |
| Doc drift | Docs stop matching code | Truth order: code, tests and measurements beat every doc; the record is fixed when reality disagrees (`docs/README.md` §4) |
