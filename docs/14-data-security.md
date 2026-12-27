# 14 — Craft · Data & Security: What Is Stored, Who Can See It, What Leaves

> **Orientation.** *The data model of the ShipYards platform, the rules that keep one organization's work invisible to another, how identity and sessions work, what secrets exist and where, and what data leaves the platform to external providers — with the standard every new table, route and integration must meet.* **Built and verified:** the full PostgreSQL 17 schema (`platform/src/db/migrations/0001_init.sql`), scrypt password hashing, hashed sessions carried via `HttpOnly` cookie + CSRF for browsers (D16) and `Authorization: Bearer` for API clients, the org-role ladder, append-only events, security headers, an error envelope that leaks nothing, and 28 tests including tenancy, permission, and cookie/CSRF refusals. **Not built:** production HTTPS/TLS termination, CORS policy, password reset, MFA, account/org deletion, backups, encryption beyond password/token hashing, a secret manager, CSP/HSTS, row-level security, and any security scanning. Hosting and runtime security of a deployed platform is `docs/10-layer-6-hosting.md`.
>
> Read after `docs/13-backend-api.md`. System invariants: `docs/04-system.md` §3. Auth roles: `docs/05-layer-1-helm-talent.md`. Decisions D1–D15: `platform/docs/ARCHITECTURE.md`.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — the data model
5. What exists today — authentication, sessions and passwords
6. What exists today — authorization and tenant isolation
7. What exists today — secrets, logs, external data flows and transport posture
8. What exists today — retention, deletion and recovery
9. What does not exist today
10. Standard for new data and security work
11. Quality bar and anti-goals
12. Boundaries and contracts
13. How we prove it
14. Open decisions
15. Tensions and risks

## 1. Purpose

ShipYards holds a founder's product ideas, contracts, reviews, agent runs and audit history — material whose value depends entirely on it staying private to the right organization and intact over time. This document states what is stored, who may see it, how the platform proves it, and what must be decided before it is trusted with production customer data.

## 2. Who and the job

- **A builder who adds a table, a route or an integration** — knows the tenancy rule, the hashing rules, what may be logged, what may leave the platform, and the checklist in §10.
- **A reviewer** — checks the authorization matrix and the outsider test for every new object, and that no secret or cross-tenant leak exists.
- **An owner or advisor assessing readiness** — reads §8–§9 and §14 for an honest list of what is missing before production customer data.

## 3. Domain truths and invariants

### 3.1 Truths

- **One organization is the tenant.** Every Yard, Deliverable, agent run, approval, evidence row and Logbook event belongs to exactly one organization, directly or through its parent. Membership is the only key.
- **Tenancy is enforced in application code, per request, on every object.** The database has no row-level security; one connection pool serves every organization. Correctness therefore rests on every query path going through the role check.
- **Credentials are never stored in clear.** Passwords are stored only as scrypt hashes; session tokens are stored only as SHA-256 hashes; provider keys exist only in the server environment.
- **History that must not change is made immutable in the database.** The `events` table refuses `UPDATE` and `DELETE` by trigger, so the Logbook is append-only even against a bug in application code.
- **Some data leaves the platform on purpose.** A Foundry run sends the Yard's name, brief and (for audits) the Deliverable's title, contract and stages to the configured AI provider; a GitHub check sends the repository slug to GitHub. Everything else stays inside the server and its database.
- **There is no production security posture yet.** TLS termination, backups, secret management and hosting are not built; the defaults in §7 are for local development. Claiming "secure" for a deployed instance is not allowed until §14's decisions are made and proven (`docs/15-quality-verification.md`).

### 3.2 Data invariants

- **INV-DATA-1 — Every row is scoped to an organization.** Tables that matter (`yards`, `deliverables`, `stages` via a Deliverable, `agent_runs`, `approvals`, `evidence`, `events`, `memberships`) resolve to one `org_id`. A query for one organization's data filters by that organization. *Enforced by:* schema (`org_id`/`yard_id` columns, cascades) and per-route checks. *Tests:* `keel.test.ts` (outsiders are rejected), `helm.test.ts` (non-member 403).
- **INV-DATA-2 — Deletes cascade by ownership, never across it.** Deleting an organization removes its memberships, Yards, deliverables (→ stages), agent runs, approvals and evidence (`ON DELETE CASCADE` on the parent's `org_id` or `yard_id`). References that must outlive or point at a removed record use `ON DELETE SET NULL` (`source_run_id`, `deliverable_id`, `agent_run_id`) or restrict (`created_by`, `requested_by`). `events` carries `org_id`, `yard_id` and `actor_user_id` as plain ids with **no foreign keys**, so nothing cascades into it and the append-only trigger blocks any `DELETE`. **No delete endpoint exists** for any organization or Yard today. *Enforced by:* `0001_init.sql`. *Tests:* not exercised through the API.
- **INV-DATA-3 — The Logbook is append-only.** `events_append_only()` raises `check_violation` "events is append-only" on any `UPDATE` or `DELETE`; `id` is a monotonic `bigserial`. *Enforced by:* trigger in `0001_init.sql`. *Tests:* `spine.test.ts` attempts a database-level mutation and expects the failure.
- **INV-DATA-4 — Constraints live in the schema as a last line.** Statuses (`yards.status`, `deliverables.status`, `agent_runs.status`, `approvals.status`, `agents.kind`, `agent_runs.mode`), roles (`memberships.role`), evidence kinds and approval kinds are `CHECK` constraints; `UNIQUE` on `(org_id, slug)`, `(deliverable_id, position)`, `(user_id, key)` and `sessions.token_hash`; partial index on pending approvals and on deliverable-linked evidence. *Enforced by:* `0001_init.sql`.
- **INV-DATA-5 — Migrations are numbered, append-only and transactional.** `platform/src/db/migrations/NNNN_name.sql`; the runner takes `pg_advisory_lock(947123)`, records applied files in `schema_migrations(name PK, applied_at)`, applies each unapplied file in its own transaction in sorted order, and stops the process on failure. An applied migration is never edited. *Enforced by:* `db/migrate.ts`. *Tests:* every suite migrates a real database (`shipyards_test`); the runner has not been tested against a concurrently starting second instance.
- **INV-DATA-6 — A write is one transaction with its events.** Domain change + Logbook event(s) + idempotency record commit or roll back together (`docs/13-backend-api.md` INV-API-2). External calls happen outside transactions. *Enforced by:* `Api.handle`, `withTransaction`. *Tests:* `spine.test.ts`.

### 3.3 Security invariants

- **INV-SEC-1 — Passwords are scrypt hashes, verified in constant time.** `scrypt` with N=16 384, r=8, p=1, 64-byte key, 16-byte random salt per password; verification uses `timingSafeEqual`; a wrong password and an unknown email both run scrypt (a dummy hash equalises timing) and both answer `401 invalid_credentials` with the same message "Email or password is incorrect.". Password length 8–200. *Enforced by:* `platform/src/modules/helm/passwords.ts`, `helm/service.ts` `loginUser`. *Tests:* `helm.test.ts` (weak password 400, login lifecycle — timing is not measured).
- **INV-SEC-2 — Session tokens are random, returned once, stored hashed.** 32 random bytes, base64url, returned only in the register/login response; the database stores only `sha256(token)` in `sessions.token_hash` (unique); the raw token is never logged or stored. *Enforced by:* `helm/service.ts` `createSession`, `findSession`. *Review rule.*
- **INV-SEC-3 — Sessions expire and revoke.** `expires_at = now() + SESSION_TTL_DAYS` (default 30); `findSession` requires `revoked_at IS NULL AND expires_at > now()`; logout sets `revoked_at` on the current session only. An invalid presented bearer token is `401` even on public routes. *Enforced by:* `findSession`, `revokeSession`, `Api.handle`. *Tests:* `helm.test.ts` (login, `/me`, logout lifecycle).
- **INV-SEC-4 — One role ladder, checked before an object is revealed.** `owner > admin > supervisor > builder > reviewer` (`helm/rbac.ts`). `assertOrgRole` returns `404` for a missing organization, `403` for a non-member and `403` naming the minimum role otherwise. Yard-scoped routes resolve the Yard to its organization first (`assertYardAccess`), so an outsider cannot distinguish "not found" from "not yours" beyond the documented codes. Write actions need `builder`+ except members (admin) and approval decisions (supervisor); reads need `reviewer`+. *Enforced by:* `rbac.ts`, `keel.assertYardAccess`, per-route calls. *Tests:* `helm.test.ts`, `keel.test.ts`, `foundry.test.ts`, `evidence.test.ts`.
- **INV-SEC-5 — Two separations of duty in approvals.** Deciding an approval requires `supervisor`+; a requester who is only supervisor/builder/reviewer cannot decide their own approval (`403` "You cannot decide your own approval request."); an owner or admin may. A decided approval is final (`409 already_decided`). *Enforced by:* `foundry/service.ts` `decideApproval` (`FOR UPDATE OF a`). *Tests:* `foundry.test.ts`.
- **INV-SEC-6 — Secrets live only in server configuration and never in output.** `GEMINI_API_KEY`, `GITHUB_TOKEN` and all config come from environment variables (`config.ts`); `.env` is git-ignored; request logs contain only `requestId, method, path, status, ms` (no headers, no bodies, no tokens); error responses never include internals; the 500 handler logs message and stack server-side only; `GET /api/v1/meta` exposes only availability booleans and provider/model names; no secret value is ever written to `events`, `evidence`, `agent_runs`, `idempotency_keys` or error details. *Enforced by:* `middleware.ts`, `errors.ts`, `ops/routes.ts`, `config.ts`, `.gitignore`. *Review rule* — no automated secret-scan test exists.
- **INV-SEC-7 — Input is validated before it reaches the database.** Zod strict schemas; unknown keys rejected; body ≤ 1 MB; UUID path ids; SQL is parameterised everywhere (no string-built SQL from user input). *Enforced by:* `http/validate.ts`, `http/errors.ts`. *Tests:* every suite.
- **INV-SEC-8 — Baseline security headers, no caching.** Every response carries `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`, `cache-control: no-store`. Not present: `content-security-policy`, `strict-transport-security`, `permissions-policy`. *Enforced by:* `http/middleware.ts`. *Tests:* none.
- **INV-SEC-9 — Tenancy is proven per new object.** Every new table with org-owned data carries `org_id` (or a parent that carries it), every new route proves membership and minimum role before reading or writing, and its tests include an outsider of another organization. *Review rule* (§10).
- **INV-SEC-10 — No silent cross-tenant identifiers.** UUIDs are random; list endpoints select by organization or Yard id from an authorized path, never by a client-supplied org id without `assertOrgRole`. Counts, momentum and derived figures shown in a Yard come from rows of that Yard only. *Enforced by:* the "momentum" queries in `keel/service.ts`. *Tests:* `keel.test.ts`, `spine.test.ts`.

## 4. What exists today — the data model

One migration, `platform/src/db/migrations/0001_init.sql`. All ids are UUIDs (`gen_random_uuid()`), timestamps `timestamptz` defaulting to `now()`. `users.id` is the actor for every `created_by`, `requested_by`, `decided_by`, `actor_user_id`.

| Table | Owned by | Key columns | Rules and notes |
|---|---|---|---|
| `users` | Helm | `id`, `email`, `name`, `password_hash`, `created_at` | Unique index on `lower(email)`; email stored trimmed and lowercased; `name` 1–120 trimmed |
| `sessions` | Helm | `user_id` (CASCADE), `token_hash` UNIQUE, `created_at`, `expires_at`, `revoked_at` | Index on `user_id` |
| `organizations` | Helm | `id`, `name`, `slug` UNIQUE, `created_by` (RESTRICT), `created_at` | Creator gets an `owner` membership in the same transaction |
| `memberships` | Helm | PK `(org_id, user_id)`, `role` CHECK in `owner, admin, supervisor, builder, reviewer`, `created_at` | Both FKs CASCADE; index on `user_id` |
| `yards` | Keel | `org_id` (CASCADE), `slug`, `name`, `product_brief` default `''`, `status` CHECK `in_dry_dock, launched, refitting`, `version`, `created_by`, timestamps | `UNIQUE(org_id, slug)`; index `(org_id, created_at DESC)` |
| `deliverables` | Keel | `yard_id` (CASCADE), `title`, `contract_domain_constraint`, `contract_architectural_boundary`, `contract_definition_of_done` (all default `''`), `status` CHECK `scoped, executing, checks_passing, verified`, `position`, `version`, `source_run_id` → `agent_runs` SET NULL (added after `agent_runs`), `created_by`, timestamps | Index `(yard_id, position, created_at)` |
| `stages` | Keel | `deliverable_id` (CASCADE), `title`, `position`, `completed` default false, `completed_at` | `UNIQUE(deliverable_id, position)` |
| `agents` | Foundry | `slug` PK, `name`, `kind` CHECK `founder, builder, reviewer`, `capabilities` text[], `default_mode`, `enabled` | Seeded: `spec-writer`, `solution-architect`, `deliverable-auditor` |
| `agent_runs` | Foundry | `yard_id` (CASCADE), `deliverable_id` (SET NULL), `agent_slug` (FK), `mode` CHECK `draft-deliverable, audit-deliverable`, `provider`, `model`, `status` CHECK `queued, running, succeeded, failed`, `input` jsonb, `output` jsonb, `error`, `tokens_in`, `tokens_out`, `requested_by`, `created_at/started_at/finished_at` | Index `(yard_id, created_at DESC)` |
| `approvals` | Foundry | `yard_id` (CASCADE), `agent_run_id` (SET NULL), `deliverable_id` (SET NULL), `kind` CHECK `deliverable_draft, status_transition`, `summary`, `proposal` jsonb, `status` CHECK `pending, approved, rejected, applied`, `requested_by`, `decided_by`, `decision_note`, `decided_at`, `created_at` | Index `(yard_id, created_at DESC)`; partial index on pending |
| `evidence` | Evidence | `yard_id` (CASCADE), `deliverable_id` (CASCADE, nullable), `kind` CHECK `github_repo, ai_audit, manual_signoff`, `source`, `external_ref`, `url`, `summary` jsonb, `observed_at`, `created_by` | Index `(yard_id, observed_at DESC)`; partial index where `deliverable_id IS NOT NULL` |
| `events` | Logbook | `id` bigserial PK, `org_id` NOT NULL, `yard_id` nullable, `actor_user_id`, `actor_agent_slug`, `verb`, `subject_type`, `subject_id`, `payload` jsonb, `created_at` | No foreign keys (ids recorded as facts, no cascade); trigger `events_no_mutate` BEFORE UPDATE OR DELETE raises `check_violation`; indexes `(yard_id, id DESC)`, `(org_id, id DESC)` |
| `idempotency_keys` | http kit | PK `(user_id, key)`, `method`, `path`, `request_hash`, `status_code` default 0, `response_body` jsonb, `created_at` | **No expiry and no cleanup** — rows persist; `response_body` holds the stored success response of create-style POSTs |

The initial schema adds `deliverables.source_run_id` after `agent_runs` exists (forward reference resolved with `ALTER TABLE`). Test databases are reset per test with `TRUNCATE … RESTART IDENTITY CASCADE` (`platform/tests/helpers.ts`).

## 5. What exists today — authentication, sessions and passwords

- **Register** (`POST /api/v1/auth/register`): email (trim, max 254, regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, lowercased), name (1–120 trimmed), password (8–200). Hash computed with scrypt; the user is inserted, and a session is created in the same transaction. Duplicate email → `409 email_taken`. Returns `{user, token, tokenType:'Bearer', expiresAt}` — the only time the raw token is sent.
- **Login** (`POST /api/v1/auth/login`): email lookup by `lower(email)`; scrypt verify with dummy hash for unknown emails; both failure kinds → `401 invalid_credentials`; success creates a session.
- **Sessions:** `sessions` rows hold `token_hash = sha256(token)`; lookup joins `users` and requires `revoked_at IS NULL AND expires_at > now()`; TTL from `SESSION_TTL_DAYS` (default 30). Register and login set `sy_session` (`HttpOnly; SameSite=Lax; Path=/; Max-Age; Expires`, `Secure` via `COOKIE_SECURE=auto|true|false`) and `sy_csrf` (JS-readable `HMAC-SHA256(rawSessionToken, 'shipyards-csrf-v1')`, base64url). Non-safe cookie-authenticated requests must echo `sy_csrf` in `x-csrf-token` (constant-time `timingSafeEqual`), else `403 csrf_invalid`. Logout (`POST /auth/logout`, authenticated) sets `revoked_at = now()` on that session and clears both cookies. `Authorization: Bearer` takes precedence and is exempt from CSRF; an invalid bearer always returns `401`.
- **Rate limiting on auth:** register and login share a fixed-window bucket of `AUTH_RATE_LIMIT_PER_MIN` (default 30) per IP; 429 with `Retry-After`.
- **Password storage:** `scrypt$N$r$p$salt$key`; the stored parameters are read back on verify, so future parameter increases do not break old hashes.
- **Nothing else exists in identity:** no email verification, no password reset, no MFA, no session list or per-device revocation, no account lockout beyond the rate limit.

## 6. What exists today — authorization and tenant isolation

- **Who is an actor:** a user with a session, a membership in one or more organizations, and a role in each. Agent runs are attributed to `requested_by` (user) and recorded with `actor_agent_slug`.
- **Where the check happens:** inside each route handler and service, in the same transaction as the read or write, using `assertOrgRole` (org-scoped) or `assertYardAccess` (resolves the Yard's organization, then checks membership and role). A missing object → `404 not_found`; a present object the caller is not a member of → `403 forbidden` "You are not a member of this organization."; a role below the minimum → `403 forbidden` "This action requires the ${min} role or higher.".
- **Role matrix in effect:** reads (members, Yards, Yard detail, materials, approvals, evidence, Logbook, agent runs) → `reviewer`+; Yard and Deliverable writes, agent runs, GitHub checks → `builder`+; member add/change → `admin`; approval decisions → `supervisor`+ with the self-decision rule (INV-SEC-5); organization creation → any authenticated user (becomes owner). `GET /agents` → any authenticated user.
- **What the database does not do:** no `ROW LEVEL SECURITY`, no per-tenant database role, no per-tenant schema. Isolation is a code property; a missing `WHERE org_id = …` in a new query would be a tenant leak that only tests or review catch.
- **What is tested:** permission refusals and outsiders for members, Yards, Deliverables, runs, approvals, evidence and Logbook through the API (`helm`, `keel`, `foundry`, `evidence`, `spine` tests). No direct-SQL tenancy tests exist.

## 7. What exists today — secrets, logs, external data flows and transport posture

**Secrets inventory**

| Secret | Where it lives | Who can read it | Notes |
|---|---|---|---|
| User passwords | Only as `users.password_hash` (scrypt) | Nobody (not recoverable) | Plain password exists only in the request body, never logged |
| Session tokens | `sy_session` `HttpOnly` cookie (browser) or raw token returned once to API clients; server stores `sessions.token_hash` | Server + API caller (browser JS cannot read `sy_session`; no token in `localStorage`) | `HttpOnly` cookie + `x-csrf-token` (browser) or `Authorization: Bearer` (API) |
| CSRF tokens | `sy_csrf` JS-readable cookie derived via `HMAC-SHA256(rawSessionToken, 'shipyards-csrf-v1')` | Same-origin browser JS | One-way derivation; reveals no bits of `sy_session` |
| `GEMINI_API_KEY` | Server environment only | Server process | Unset → `503 ai_not_configured`, no run row; `GET /api/v1/meta` reports only `available`/`reason` |
| `GITHUB_TOKEN` | Server environment only | Server process | Optional; raises GitHub limits and reaches private repos; `meta` reports only `tokenConfigured` |
| `DATABASE_URL` (with password) | Server environment | Server process | Local default `shipyards:shipyards@127.0.0.1:54329/shipyards` is **development only** — embedded PostgreSQL, port 54329 |
| `.env` file | Developer machine | Developer | Git-ignored (`.gitignore` lists `.env`, `.pgdata/`, `node_modules/`, `dist/`, `*.log`) |

**What is logged**

- Request line per call: `{level:'info', msg:'request', requestId, method, path (originalUrl, includes query string), status, ms}`. No `userId` (see `docs/13-backend-api.md` §9), no body, no headers.
- Errors: structured `{level:'error', msg:'unhandled_error', requestId, path, error, stack}` server-side for unhandled errors only; the client receives `{code:'internal_error', message:'Unexpected server error.'}`.
- Lifecycle: `migrations_applied`, listen line, shutdown, `pg_pool_error`. Request logs can be disabled with `LOG_REQUESTS=false`.
- Not logged anywhere: passwords, tokens, secrets, request bodies, model prompts or outputs. (Prompt/output text is stored in `agent_runs.input`/`output` by design and is visible to the Yard's members.)

**What leaves the platform**

| Destination | Trigger | Data sent | Triggered by |
|---|---|---|---|
| Google Gemini (`@google/genai`, model `GEMINI_MODEL` default `gemini-3.1-flash-lite`) | A Foundry run with a real provider configured | Prompt and context: for drafts — Yard name and product brief, optional user prompt; for audits — the same plus Deliverable title, status, contract (domain constraint, architectural boundary, definition of done) and stages | Any `builder`+ in the Yard, rate limited 20/min per user |
| GitHub (`https://api.github.com/repos/{owner}/{repo}` and `/commits?per_page=1`) | A GitHub check | Repository slug; the server `GITHUB_TOKEN` if configured | Any `builder`+ in the Yard, rate limited 30/min per user; the returned public metadata (stars, issues, latest commit author/message) is stored in `evidence.summary` |
| Google Fonts (`fonts.googleapis.com`/`fonts.gstatic.com`) | Loading the console in a browser | The browser's IP and user agent | Any console visitor (`web/index.html`; self-hosting fonts is an open decision, `docs/11-design-system.md` §13) |

No other outbound calls exist. No data is sent to analytics, error trackers or third parties.

**Transport and browser posture**

- The Node server listens on plain HTTP (`PORT`, default 4100) and does not terminate TLS. TLS in front of it is a deployment concern that is not built (`docs/10-layer-6-hosting.md`).
- No CORS headers are sent. Same-origin cookie + CSRF (D16) is active: `sy_session` is `HttpOnly; SameSite=Lax; Path=/` and `sy_csrf` must be echoed in `x-csrf-token` on cookie-authenticated mutations; `Secure` is set when `COOKIE_SECURE=true` or when `COOKIE_SECURE=auto` sees `req.secure` or `X-Forwarded-Proto: https` (omitted on plain local HTTP). Bearer clients keep using `Authorization: Bearer`.
- Security headers on every response: `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`, `cache-control: no-store`. No CSP, HSTS or Permissions-Policy.
- `x-powered-by` is disabled in `app.ts`.
- Request bodies are capped at 1 MB; DB `statement_timeout` is 10 000 ms. The GitHub client has explicit timeouts (8 000 ms repo, 6 000 ms commits, `docs/09-layer-5-slipway.md` INV-SLIPWAY-5); **the Gemini call in `foundry/provider.ts` has no explicit timeout or abort signal** — a hung provider call holds the request until the socket gives up.
- All SQL is parameterised; user input never becomes SQL text.
- The database connection uses `DATABASE_URL` as given; no TLS options are set in code, so a managed PostgreSQL with TLS must supply them in the URL (deployment open decision).

## 8. What exists today — retention, deletion and recovery

- **No retention policy is implemented anywhere.** Rows persist indefinitely: `idempotency_keys` (including stored response bodies), `agent_runs` (including prompts and model outputs), `events`, `evidence`, `approvals`, `sessions` (expired rows are not cleaned).
- **No delete or export endpoint exists** for a user, an organization, a Yard or a Deliverable. Cascades in the schema describe what would happen at the database level, not a product capability.
- **No backup or point-in-time recovery exists.** The local development database is embedded PostgreSQL writing to `.pgdata/`; the local `db:start`/`db:stop` scripts manage it. There is no backup script, restore test or documentation of RPO/RTO.
- **The immutability the platform does have:** the Logbook (`events`) is append-only; agent runs and evidence are never updated after finish (runs are updated only from `running` to a terminal status).

## 9. What does not exist today

- **Identity lifecycle:** password reset, email verification, email change, MFA, session listing/revocation per device, account lockout beyond rate limiting, admin-initiated user suspension, account or organization deletion, data export (portability).
- **Production browser transport:** TLS termination / forced HTTPS (`Secure` verified via `X-Forwarded-Proto` header in tests, not yet deployed behind real TLS) and CORS policy (if console is hosted cross-origin). Same-origin `HttpOnly` cookie + CSRF + `SameSite=Lax` are built and verified on local HTTP (D16 / M1.1).
- **Secrets management:** a secret manager, key rotation procedure, separate credentials per environment, least-privilege database roles, encrypted environment storage.
- **Encryption beyond hashing:** database/disk encryption at rest, column-level encryption for sensitive content, encrypted backups; TLS is not terminated by the app and no deployment configuration exists.
- **Database hardening:** row-level security or equivalent defence-in-depth for tenancy, read-replica/read-only roles, audit of DDL, connection TLS options.
- **Headers:** Content-Security-Policy, Strict-Transport-Security, Permissions-Policy; removing `x-powered-by`.
- **Retention and deletion:** retention schedule, cleanup jobs for expired sessions and idempotency keys, erasure workflow per person/org, legal-hold handling.
- **Backups and recovery:** scheduled backups, restore drills, documented RPO/RTO, disaster recovery for the control plane.
- **Detection and assurance:** security event logging to a sink, alerting, dependency vulnerability scanning (`npm audit` or equivalent), static analysis, secret scanning, penetration testing, a vulnerability disclosure path.
- **Provider call timeout:** no explicit timeout or abort signal on the Gemini call; a hung provider leaves the request and the `running` run row open.
- **Privacy governance:** data classification, privacy policy/terms, DPA/subprocessor list (Gemini, GitHub, Google Fonts, future hosting providers), data-residency choices for AI calls, AI data-handling terms.
- **Agent identity and authorization:** agents act only on behalf of the requesting user's session; no separate agent credentials or capability tokens exist.
- **Tests for:** security headers, 500 path leaking internals, direct cross-tenant SQL, migration concurrency, cascade behaviour, secret leak scans.

## 10. Standard for new data and security work

**Every new table**
- Carries `org_id` or a parent row that carries it; cascades follow ownership (INV-DATA-2), with no delete that removes another organization's data.
- Has `CHECK` constraints for every enumerated state, `UNIQUE` where the domain demands it, and indexes for the access patterns it will serve (including newest-first lists).
- Is added in a new numbered migration; an existing migration is never edited.
- Has a stated retention answer (keep forever / TTL / cleanup job) recorded in `docs/17-decisions.md` if it is a new policy.
- Stores no secret value and no password/token in clear.

**Every new route or query path**
- Proves membership and minimum role before touching an object; resolves the object to its organization; never selects rows by an org id supplied without a check.
- Includes in its tests: success, role refusal, outsider of another organization, and a check that the response of org A contains nothing of org B.
- Never puts a secret, token, password, prompt with credentials, or stack trace into a response, event payload or log line.
- Applies the 404-vs-403 rule of its object's layer doc.

**Every new integration or external call**
- Declares, in the layer doc and here in §7, exactly what data leaves the platform, to whom, on what trigger.
- Uses server-side credentials from `config.ts`; fixed base URL; timeout; outside any transaction; failure recorded honestly.
- Exposes at most a boolean/name about its configuration in `GET /api/v1/meta`.

**Before any production customer data**
- The open decisions in §14 that are marked as blockers are decided and implemented: TLS termination, managed database with backups proven by a restore drill, cookie session transport or an explicit accepted risk with the console host, secret storage and rotation, CSP and HSTS headers, retention and deletion policy, dependency scanning in CI, privacy notice and AI subprocessor disclosure.

**Review question set (used on every slice)**
1. Can an outsider of org B learn that this object exists, or read any field of it?
2. Which role is the minimum, and is it enforced on the server before the read/write?
3. What does this write log, and does anything sensitive enter an event payload, error message or idempotency row?
4. What leaves the server on this path, and is it in §7?
5. What is the retention answer for the new data?
6. What happens if the same request arrives twice, or concurrently, or with a stale version?

## 11. Quality bar and anti-goals

- **Tenancy is a property of the code path, proven by an outsider test** — not a hope, not a client-side role check, not a UI that hides a button.
- **Secrets never need to be rotated in a panic** — they are not in the repository, not in logs, not in responses, not in database rows.
- **Honest about the gap.** A platform without backups or TLS is described as such, in one place (§9), so no one assumes otherwise.
- **Anti-goals:** storing tokens or passwords recoverably; logging bodies or headers; returning `err.stack` or database messages to clients; disabling validation "for now"; adding a table without a tenancy column; client-side-only permission checks presented as security; copying production data into tests or fixtures; committing `.env`; relying on an uncontracted "it's internal" network as the only control; claiming compliance or "enterprise-grade security" for what is a local development posture.

## 12. Boundaries and contracts

- **Owns:** the PostgreSQL schema and migrations, password and session cryptography, the role ladder and per-route authorization, the event immutability rule, the secrets/config boundary, the outbound data inventory (§7), security headers and error/log hygiene.
- **Does not own:** the HTTP contract shape (`docs/13-backend-api.md`); domain state machines (`05`–`10`); browser storage of the session (`docs/12-frontend.md`); hosted infrastructure, network, TLS, backups of customer deployments, incident response (`docs/10-layer-6-hosting.md`); proof standards (`docs/15-quality-verification.md`).
- **Decisions already recorded:** D2 (PostgreSQL 17 as system of record), D4 (opaque bearer tokens stored hashed), D5 (scrypt parameters), D8 (strict Zod), D9 (error envelope + request id), D10 (event in same transaction + append-only trigger) in `platform/docs/ARCHITECTURE.md`.
- **Source of truth:** `platform/src/db/migrations/0001_init.sql`, `platform/src/modules/helm/{passwords,rbac,service}.ts`, `platform/src/http/{errors,middleware,route,validate,rate-limit}.ts`, `platform/src/config.ts`.

## 13. How we prove it

- **Existing proof (verified 2026-12-26):** 27 tests in 5 suites (`docs/13-backend-api.md` §13) exercise the tenancy and role rules through the API: non-member 403 and reviewer read-only on members, Yards and Deliverables; outsiders rejected on Deliverables and approvals; reviewer cannot trigger a GitHub check; a supervisor cannot decide their own request but an owner can; a decided approval is final; the Logbook refuses database-level mutation; duplicate email and weak password are refused; login failures are uniform.
- **Proof recipes for the next security slices:**
  - **Authorization matrix test** — for every route: anonymous (401), member below minimum role (403), outsider of another organization (403/404 as designed), permitted role (200/201).
  - **Secret-leak scan test** — configure a recognisable fake value for every secret; run the suites; assert the value appears in no response body, no `events.payload`, no `evidence.summary`, no `idempotency_keys.response_body`, and in no captured log line.
  - **Header test** — every response carries the baseline headers; CSP/HSTS appear when added.
  - **Migration test** — apply `0001` to an empty database, re-run the runner (no-op), and verify constraints reject invalid enum values and that the events trigger fires.
  - **Backup-restore drill** — restore a backup into a fresh database and run `npm test` against it; the drill's record is the proof (as `docs/10-layer-6-hosting.md` §9 requires).
  - **Retention test** — after the chosen TTL, expired sessions and idempotency keys are removed by the cleanup job and only those.
  - **Dependency check** — `npm audit` (or the chosen scanner) run in CI with an agreed failure threshold.
- **Not verified:** any production deployment posture (no deployment exists); any penetration test; timing equalisation of login (implemented, not measured); migration behaviour with two processes starting at once; cascade behaviour through the API.

## 14. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder; items marked **[blocker]** must be settled before production customer data:

- **[blocker] Hosting and transport** — where the platform runs, who terminates TLS, HTTP-only/HSTS policy, managed PostgreSQL with TLS and private networking.
- **[blocker] Backups and recovery** — backup frequency, retention, restore-drill cadence, RPO/RTO for the platform database.
- **[blocker] Browser session transport** — `HttpOnly` cookie + CSRF protection vs bearer token in browser storage; changes D4.
- **[blocker] Secret management and rotation** — environment files on a host vs a secret manager; rotation procedure for `GEMINI_API_KEY`, `GITHUB_TOKEN`, database credentials.
- **Retention and deletion** — per-table retention (sessions, idempotency keys, runs, evidence, events, logs); erasure requests; export. Note: `events` has no FK cascade and its trigger blocks `DELETE` on every path, so erasing an organization's history requires a designed, sanctioned procedure (e.g. a controlled trigger bypass, crypto-shredding, or an explicit legal decision that the Logbook is retained).
- **Idempotency-key expiry and cleanup** (continues `docs/13-backend-api.md` §14).
- **Tenancy defence in depth** — keep application-level checks only, or add PostgreSQL row-level security / per-tenant roles; how they interact with the single pool.
- **Database least privilege** — a non-owner runtime role limited to DML, migrations run by a separate role.
- **Encryption at rest and field-level encryption** — provider-managed disk encryption vs application-level for specific columns (prompts, run outputs).
- **Data classification and privacy** — which fields are personal data; privacy policy, terms, DPA and subprocessor list (Google Gemini, GitHub, Google Fonts, hosting provider); data residency for AI calls; whether users can opt out of a provider per organization.
- **AI data handling** — which provider(s), zero-retention/enterprise terms, whether prompts/outputs are stored beyond the run (today they are kept in `agent_runs`), redaction before sending.
- **Identity hardening** — password reset and email verification delivery, password policy beyond length 8, MFA, session listing/revocation per device, account lockout, organization deletion, offboarding.
- **Logging and audit** — log sink and tamper-evidence, whether `userId` is added to request logs (privacy vs traceability), logging of sensitive reads (who viewed what), alerting on auth failures and 429s.
- **Security headers and browser isolation** — CSP for the console (inline styles from Tailwind/Vite, Google Fonts origin), HSTS, Permissions-Policy.
- **AI provider timeout and recovery** — a timeout/abort on the Gemini call, how a run stuck in `running` (process crash mid-call) is reconciled, retry policy.
- **CORS allow-list** when the console is hosted on a separate origin.
- **Assurance** — dependency scanning, static analysis, secret scanning, penetration test before launch, vulnerability disclosure contact.
- **Agent identities** — whether agents ever hold their own scoped credentials; today every run is attributed to the requesting user.
- **Rate-limit backend** — shared store when the platform runs on more than one instance (`docs/13-backend-api.md` §14).

## 15. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Application-level tenancy | One missing `WHERE org_id` is a cross-tenant leak | INV-SEC-4/9; outsider test on every slice; RLS is an open decision |
| Speed of development vs identity completeness | Password reset and email verification are missing; users cannot recover accounts | Listed in §9; scope for the first identity slice is an owner decision |
| Append-only Logbook vs deletion | `DELETE` on `events` is blocked by trigger and there is no FK from events to organizations, so an organization's history cannot be erased by cascade and would outlive a deleted organization unless designed | Retention/deletion decision must design how an organization is ever erased (sanctioned procedure, crypto-shredding, or explicit retention) |
| Prompts and outputs stored for traceability | Customer content persists indefinitely and may contain sensitive detail | Retention decision; AI data-handling decision |
| Data leaves to Gemini and GitHub | Founder's product idea sent to a third-party model provider | Declared in §7; subprocessor disclosure and opt-out are open decisions |
| Idempotency rows never expire | Stored response bodies accumulate; an old key replays stale data | Open decision; cleanup design |
| Token readable by page scripts | XSS on the console becomes session theft | D16 (built, M1.1): `HttpOnly` `sy_session` cookie + HMAC-derived `sy_csrf` header, no token in browser storage; CSP and production TLS still open |
| No backups or TLS | Loss of the database or interception in transit | Marked blockers before production data |
| Provider hangs | No timeout on the Gemini call; a request and its `running` run stay open | Open decision: timeout/abort + reconciliation of stuck runs |
| Single embedded database for dev | Production defaults (`shipyards:shipyards`) could be carried into a deployment | `.env.example` states the local default; deployment decision must require real credentials |
| Benchmark claims vs posture | Fast local numbers read as production readiness | Bench is a baseline (`docs/13-backend-api.md` §13); production readiness is gated by §14 |
| Documentation drift on security claims | `ARCHITECTURE.md` §7 says request logs include `userId`; the code does not | Stated in §7 and `docs/13-backend-api.md` §9; decision on enrichment is open |
