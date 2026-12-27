# ShipYards Platform — Architecture (v0.1)

Status: **in construction** · Started 2026-12-26 · Living document (updated as each layer lands)

This is the decision record and operating map for the ShipYards backend. It exists so every layer is
coherent with the others, not so every line is pre-planned: where this document makes a call, it is a
default chosen on the record; implementation detail is owned by the code and its tests.

---

## 1. What we are building

ShipYards is an AI-native software company operating environment. Six layers from the product vision:

1. Identity and talent
2. Project and planning
3. Yard collaboration
4. AI development and agent runtime
5. Build and delivery
6. Hosting and operations

Core objects: Organization, Workspace, Product, Yard, Deliverable, Member & role, Evidence,
Agent & Agent Run, Approval, Deployment & Service, Event (Logbook).

The backend is built as **one thin-but-real vertical spine**: every core object exists in a real
schema, connected from day one, with real auth, real persistence, real audit events and real
external evidence. No layer is faked for another.

### Terminology adopted (defaults on the record)

| Term | Meaning | Note |
|---|---|---|
| **ShipYards** | The platform (plural, always) | |
| **Deliverable** | Unit of scoped work in a Yard, with a contract | Retires "Task" |
| **Deliverable Contract** | Domain Constraint · Architectural Boundary · Definition of Done | Stored as three fields on the deliverable |
| **Allocation** | Budget/compute allocation per Yard or agent | Replaces "escrow" in the backend; the UI's "escrow" label is a demo artefact migrated later |
| **Founder** | Org member who commissions work | Role mapping: `owner` |
| **Supervisor** | Member who reviews and approves | Role mapping: `supervisor` |
| **Builder** | Member who executes work | Role mapping: `builder` |
| **Reviewer** | Read + review access | Role mapping: `reviewer` |
| **Evidence** | Verifiable signal recorded against a Yard/Deliverable | e.g. GitHub repo snapshot, AI audit verdict |
| **Logbook** | Append-only event log of everything that happens | |
| **Yard lifecycle** | In Dry Dock → Launched → Refitting | Mirrors the product |
| **Deliverable lifecycle** | Scoped → Executing → Checks Passing → Verified | Server-enforced state machine |

Internal module codenames (engineering only, never user-facing):
**Helm** = identity & access · **Keel** = Yard core · **Foundry** = AI gateway & agent runs ·
**Logbook** = audit/events · **Slipway** = build & release (next layer) · **Sonar** = search/embeddings (later).

---

## 2. Decisions on the record (ADR summary)

| # | Decision | Choice | Why |
|---|---|---|---|
| D1 | Shape | **TypeScript modular monolith** (Express 5 + `pg`), routers per module | 10k-user workloads are comfortably served by a monolith; avoids premature distribution. Modules communicate through service functions and shared DB transactions, so a later split along module lines is mechanical. |
| D2 | Datastore | **PostgreSQL 17** as the single system of record | Transactions, constraints, JSONB, row-level optimistic concurrency. Dev runs a project-local embedded Postgres; production uses any managed Postgres via `DATABASE_URL` — same SQL, zero code change. |
| D3 | API | REST under `/api/v1`, JSON, plural nouns, cursor pagination where lists grow | Boring, cacheable, easily consumed by the existing frontend. SSE for live Yard activity comes with the realtime layer. |
| D4 | Auth | **Opaque session tokens**: 32-byte random, stored SHA-256-hashed in `sessions`, sent as `Authorization: Bearer` (API clients) or `sy_session` `HttpOnly` cookie + `sy_csrf` HMAC-derived CSRF token (browsers, D16) | Revocable instantly, no JWT key management, no token-stuffing; no session token in browser storage. |
| D5 | Passwords | `scrypt` (N=16384, r=8, p=1) + per-user salt, constant-time compare | Node built-in, no native dep. |
| D6 | Concurrency | **Optimistic** via `version` column + `If-Match` on mutating resource endpoints → `409 conflict` on mismatch | No lost updates; simpler than locks for sparse editing. |
| D7 | Idempotency | `Idempotency-Key` header on create-style POSTs. Key + user + (method, path, request hash) stored with the response inside the **same transaction** as the mutation | Retries are safe; a replayed key returns the original response; a reused key with a different body returns `422`. |
| D8 | Validation | `zod` schemas at every boundary; unknown fields rejected | Boundary validation only; internal calls trust each other. |
| D9 | Errors | Uniform envelope `{ error: { code, message, details? } }` + `x-request-id` on every response | Consumers can branch on `code`; logs correlate by request id. |
| D10 | Audit | **Logbook events** written in the same transaction as every mutation; append-only enforced by a DB trigger | The Logbook cannot disagree with the state it describes. |
| D11 | AI | **Foundry** gateway: provider interface (`AiProvider`) with `GeminiProvider` (real `@google/genai`) and an explicit `StubProvider` (never used silently — runs record `provider`). Provider chosen by config; missing `GEMINI_API_KEY` → `503 ai_not_configured`, never a fake success | Agents are instruments: every run is recorded (input hash, output, model, tokens, timings) and outputs that change state require an **Approval Gate** decision by a human. |
| D12 | Evidence | **Evidence over credentials**: `evidence` rows hold external verifiable facts (GitHub repo/branch/latest commit; AI audit verdicts). The `verified` lifecycle step requires linked verification evidence — the server rejects it otherwise | The core principle is enforced by the machine, not by UI copy. |
| D13 | Local dev DB | `embedded-postgres` (PostgreSQL 17.12 binaries) as a devDependency; `npm run db:start` | No system Postgres, no Docker on the target machine; identical SQL to production. |
| D14 | Runtime | Node 26, `tsx` for execution, TypeScript strict, `.ts` import specifiers | One toolchain; tests use `node:test`. |
| D15 | Trust boundary | Every request: request-id → auth (optional/required) → route-level permission check → zod-validated input → transactional handler → Logbook event → response | Permissions are declared per route and checked centrally; handlers never read auth from raw headers. |

---

## 3. System shape

```
            ┌──────────────────────────── platform (one process) ───────────────────────────┐
 Browser ──▶│ Express 5                                                                       │
            │  ├─ http kit: request-id · JSON logging · error envelope · auth · idempotency   │
            │  ├─ Helm     /api/v1/auth/*  /api/v1/orgs/*/members        users, sessions,    │
            │  │                                                        orgs, memberships    │
            │  ├─ Keel     /api/v1/orgs/:orgId/yards ...                 yards, deliverables,│
            │  │                                                         stages              │
            │  ├─ Foundry  /api/v1/yards/:id/agent-runs  /api/v1/approvals/*   agents, runs,  │
            │  │                                                         approvals           │
            │  ├─ Evidence /api/v1/yards/:id/evidence/*                  evidence (GitHub)    │
            │  ├─ Logbook  /api/v1/yards/:id/logbook                     events (append-only)│
            │  └─ Ops      /api/health  /api/v1/meta                                          │
            │                                                                                 │
            │  service functions ──▶ pg Pool ──▶ PostgreSQL 17 (system of record)             │
            └─────────────────────────────────────────────────────────────────────────────────┘
```

Module boundaries: routes own HTTP shape; services own invariants and transactions; Logbook is
called by services inside the caller's transaction, never after the fact.

---

## 4. Data model (migration 0001)

**Helm** — `users` (id, email, name, password_hash, created_at; unique on lower(email)) ·
`sessions` (id, user_id, token_hash unique, created_at, expires_at, revoked_at) ·
`organizations` (id, name, slug unique, created_by) ·
`memberships` (org_id, user_id, role ∈ owner|admin|supervisor|builder|reviewer).

**Keel** — `yards` (id, org_id, slug, name, product_brief, status ∈ in_dry_dock|launched|refitting,
version, created_by, timestamps; unique (org_id, slug)) ·
`deliverables` (id, yard_id, title, contract_domain_constraint, contract_architectural_boundary,
contract_definition_of_done, status ∈ scoped|executing|checks_passing|verified, position, version,
source_run_id, created_by, timestamps) ·
`stages` (id, deliverable_id, title, position, completed, completed_at; unique (deliverable_id, position)).

**Foundry** — `agents` (registry: slug, name, kind, capabilities[], default_mode, enabled) ·
`agent_runs` (id, yard_id, deliverable_id?, agent_slug, mode, provider, model,
status ∈ queued|running|succeeded|failed, input, output, error, tokens_in, tokens_out,
requested_by, timestamps) ·
`approvals` (id, yard_id, agent_run_id?, deliverable_id?, kind ∈ deliverable_draft|status_transition,
summary, proposal, status ∈ pending|approved|rejected|applied, requested_by, decided_by,
decision_note, decided_at, created_at).

**Evidence** — `evidence` (id, yard_id, deliverable_id?, kind ∈ github_repo|ai_audit|manual_signoff,
source, external_ref, url, summary jsonb, observed_at, created_by).

**Logbook** — `events` (id bigserial, org_id, yard_id?, actor_user_id?, actor_agent_slug?, verb,
subject_type, subject_id, payload jsonb, created_at). `UPDATE`/`DELETE` blocked by trigger.

**Platform** — `idempotency_keys` (user_id, key, method, path, request_hash, status_code,
response_body, created_at; PK (user_id, key)) · `schema_migrations`.

Indexes: FKs used in list paths are indexed (`deliverables(yard_id, position)`,
`agent_runs(yard_id, created_at desc)`, `evidence(yard_id, observed_at desc)`, `events(yard_id, id desc)`,
`events(org_id, id desc)`, `sessions(user_id)`).

---

## 5. Invariants enforced by the server

**Deliverable lifecycle** — one step at a time, forward only:
`scoped → executing → checks_passing → verified`. Skipping a step is `422 invalid_transition`.
- `checks_passing → verified` (the Verification Gate) requires at least one deliverable-linked
  evidence row of kind `ai_audit` (summary.verdict = `pass`) or `manual_signoff`. Otherwise `422 evidence_required`.
- Every transition writes a Logbook event `deliverable.status_changed` with from/to.

**Approval Gate** — Agent runs that propose state changes never apply them.
- A `draft-deliverable` run always produces a `pending` approval carrying the proposal.
- Deciding requires role ≥ supervisor, and the requester cannot decide their own approval unless owner/admin.
- Approving a `deliverable_draft` applies the proposal (creates the Deliverable + Stages, links
  `source_run_id`) and marks the approval `applied`, all in one transaction with two Logbook events.

**RBAC (per organization)** — role hierarchy `owner > admin > supervisor > builder > reviewer`.
- Read anything in the org: reviewer+
- Create/update Yards, Deliverables, stages, evidence checks, agent runs: builder+
- Decide approvals: supervisor+ (not own request unless admin+)
- Manage members: admin+

**Idempotency** — `Idempotency-Key` on POSTs that create resources; stored response replayed within
24h of the key; mismatched body for the same key → `422 idempotency_key_reuse`.

---

## 6. API surface (v1)

| Module | Endpoint | Notes |
|---|---|---|
| Ops | `GET /api/health` | DB ping + latency + uptime + version |
| Ops | `GET /api/v1/meta` | Platform name, version, modules, capabilities |
| Helm | `POST /api/v1/auth/register` | → user + session token |
| Helm | `POST /api/v1/auth/login` | → session token |
| Helm | `POST /api/v1/auth/logout` | revokes session |
| Helm | `GET /api/v1/me` | user + memberships |
| Helm | `POST /api/v1/orgs` | create org (creator = owner) |
| Helm | `GET /api/v1/orgs/:orgId/members` | |
| Helm | `POST /api/v1/orgs/:orgId/members` | add/invite by email with role (admin+) |
| Keel | `POST /api/v1/orgs/:orgId/yards` | |
| Keel | `GET /api/v1/orgs/:orgId/yards` | with server-computed momentum summary |
| Keel | `GET /api/v1/yards/:yardId` | yard + deliverables + stages + momentum |
| Keel | `POST /api/v1/yards/:yardId/deliverables` | optional `stages[]` |
| Keel | `PATCH /api/v1/deliverables/:id` | `If-Match: <version>` required |
| Keel | `POST /api/v1/deliverables/:id/status` | lifecycle step, server-enforced |
| Keel | `POST /api/v1/stages/:id/complete` | `{ completed: boolean }` |
| Foundry | `GET /api/v1/agents` | agent registry |
| Foundry | `POST /api/v1/yards/:yardId/agent-runs` | `{ mode: draft-deliverable\|audit-deliverable, agentSlug?, prompt?, deliverableId? }`; rate-limited per user |
| Foundry | `GET /api/v1/yards/:yardId/agent-runs` | |
| Foundry | `GET /api/v1/approvals?status=&yardId=` | |
| Foundry | `POST /api/v1/approvals/:id/decide` | `{ decision: approved\|rejected, note? }` |
| Evidence | `POST /api/v1/yards/:yardId/evidence/github-check` | `{ repo }` → live GitHub API snapshot recorded as evidence |
| Evidence | `GET /api/v1/yards/:yardId/evidence` | |
| Logbook | `GET /api/v1/yards/:yardId/logbook` | cursor `before` (event id), `limit` |

Conventions: JSON only · `Authorization: Bearer <token>` · errors `{error:{code,message,details?}}` ·
`x-request-id` echoed/generated · resource ids are UUIDs · timestamps ISO-8601 UTC.

---

## 7. Security & operational posture

- SQL: parameterised queries only (`pg` placeholders); no string interpolation of user input.
- GitHub proxy: repo slug validated (`^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$` per segment, no `..`/`.` segments,
  non-github.com URLs rejected) before any outbound request; fixed `api.github.com` host; timeouts;
  optional `GITHUB_TOKEN`; responses recorded as evidence. Outbound fetch runs outside DB transactions.
- Rate limits: fixed-window per user on AI runs (configurable) and per IP on auth (configurable), in-memory
  single-instance for now; documented as a thing to move to Redis/shared store when replicas are added.
- Request bodies limited to 1 MB; security headers (`x-content-type-options`, `x-frame-options`, `referrer-policy`).
- Logging: structured JSON per request (requestId, method, path, status, ms, userId). No secrets or bodies logged.
- Graceful shutdown: SIGTERM/SIGINT → stop accepting, drain pool, exit.
- Config via env with defaults in one place (`src/config.ts`); `.env.example` documents every key.

## 8. Performance & the 10k-user claim

Targets on local hardware (measured, not claimed): `GET` p95 < 20 ms, mutating p95 < 50 ms at moderate
concurrency; horizontal headroom from: pooled connections, indexed queries, single round-trip reads,
stateless app process (sessions in DB) so N app instances can sit behind a load balancer; the DB is the
only shared dependency. `/api/health` reports DB latency. `npm run bench` runs autocannon and fails if
targets are exceeded. Because autocannon reports p97.5 and not p95, the gate uses **p97.5 ≤ target**, a
strictly harder bound, plus zero errors / zero non-2xx. Production sizing (real Postgres instance,
connection limits, N app replicas) is a deployment-time calculation from the benchmark numbers.

Measured 2026-12-26 — MacBook Pro 2019 (Intel), Node 26.15.1, embedded PostgreSQL 17.12 on the same
machine, server in its own OS process, 16 connections, 4 s per endpoint, stub AI, writes round-robin
over 8 independent yards (`DB_POOL_MAX` 20):

| Endpoint | req/s | p50 | p97.5 | p99 |
|---|---|---|---|---|
| `GET /api/health` | 2,653 | 5 ms | 12 ms | 16 ms |
| `GET /api/v1/me` | 3,717 | 4 ms | 8 ms | 10 ms |
| `GET /api/v1/orgs/:id/yards` | 1,648 | 9 ms | 15 ms | 18 ms |
| `GET /api/v1/yards/:id` | 1,683 | 9 ms | 13 ms | 14 ms |
| `GET /api/v1/yards/:id/logbook?limit=50` | 1,806 | 8 ms | 13 ms | 14 ms |
| `GET /api/v1/orgs/:id/approvals` | 3,168 | 4 ms | 9 ms | 11 ms |
| `POST /api/v1/yards/:id/deliverables` | 1,326 | 10 ms | 25 ms | 34 ms |
| `POST /api/v1/yards/:id/agent-runs` (draft, stub) | 686 | 20 ms | 41 ms | 46 ms |

Notes: a single yard serialises deliverable creates on its row lock by design (positions stay dense);
pointing all writers at one yard drops that endpoint to ~450 req/s / p97.5 ≈ 60 ms. Hot reads spend
1 query on auth, 1 on the access check (yard + membership joined) and 2–3 on data. These are
closed-loop saturation numbers on one laptop — useful for regressions, not a capacity plan.

## 9. Verification strategy

- `node:test` integration tests against a real PostgreSQL test database (migrated per run) — no mocks
  of the DB. AI provider is injected as a deterministic stub in tests; the GitHub client is injected as a
  fake fetcher so tests never hit the network.
- Every invariant in §5 has a test proving both the allowed and the rejected path.
- Typecheck (`tsc --noEmit`) + benchmark are part of the definition of done for every layer.
- Honest reporting: what ran, what didn't, what is stubbed (StubProvider) vs real (GeminiProvider needs a key).

## 10. Build order (status)

| Step | Layer | Status |
|---|---|---|
| 1 | Platform skeleton, config, DB runner, migrations | **done — verified** |
| 2 | HTTP kit: errors, validation, auth, RBAC, transactions, idempotency, logging | **done — verified** |
| 3 | Helm: auth, orgs, members, RBAC matrix | **done — verified** |
| 4 | Keel: Yards, Deliverables, Contracts, Stages, lifecycle gate, momentum | **done — verified** |
| 5 | Logbook: events, append-only, read API | **done — verified** |
| 6 | Evidence: GitHub live check → evidence rows | **done — verified** |
| 7 | Foundry: agent registry, provider gateway, agent runs, Approval Gate | **done — verified (stub AI; live Gemini pending key)** |
| 8 | Tests (integration, real DB) + autocannon benchmark | **done — verified** |
| 9 | Frontend wiring: `work-7pm` UI → platform API (auth, yards, runs, approvals) | next |
| 10 | Slipway: build/release, preview deployment, health probe → Logbook | next |
| 11 | Sonar: semantic search / matching over deliverables & builders | later |
| 12 | Realtime: SSE Yard activity feed | later |

Verification behind steps 1–8 (2026-12-26):
- `npm run typecheck` — clean.
- `npm test` — 27 integration tests / 5 suites, all pass, real PostgreSQL (`shipyards_test`), real HTTP;
  only the AI provider (StubProvider) and GitHub fetch (fake) are injected.
- `npm run bench` — all 8 endpoints inside target, zero errors (table in §8).
- Real-process smoke (`tsx src/index.ts` on :4100, dev DB, no AI key, live network): health, register,
  org, yard, deliverable, stage, transitions (gate refused `verified` with `evidence_required`), agent
  run → `503 ai_not_configured`, live GitHub check of `expressjs/express` → `live on master · 43fca52`,
  logbook trail, logout → 401, SIGTERM graceful shutdown.
- Not yet verified: real Gemini calls (no `GEMINI_API_KEY`), GitHub with a token, behaviour under a real
  network latency / multi-replica deployment.

## 11. Open items (need the owner)

- `GEMINI_API_KEY` — without it Foundry answers `503 ai_not_configured`; with it, runs use `GeminiProvider`.
- `GITHUB_TOKEN` — optional; raises GitHub API limits from 60 to 5,000 req/h and unlocks private repos.
- Deployment target + managed Postgres URL when we leave localhost.
