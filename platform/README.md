# ShipYards Platform

The backend for **ShipYards** — an AI-native software company operating environment: founders scope
work, AI agents draft it, humans approve it, evidence decides what ships.

TypeScript (strict) · Express 5 · PostgreSQL 17 · zod · modular monolith.
`docs/ARCHITECTURE.md` is the decision record — read it before changing behaviour.

## Modules

| Codename | Responsibility |
|---|---|
| **Helm** | accounts, sessions, organizations, membership & RBAC (`owner > admin > supervisor > builder > reviewer`) |
| **Keel** | Yards (products), Deliverables, Contracts, Stages, forward-only lifecycle, Verification Gate, server-computed Momentum |
| **Foundry** | agent registry, AI provider gateway (`gemini` / explicit `stub` / `unconfigured`), agent runs, Approval Gate |
| **Evidence** | GitHub repository live checks → immutable evidence rows; AI audit results; manual sign-off |
| **Logbook** | append-only event trail written in the same transaction as every mutation (DB trigger blocks UPDATE/DELETE) |
| **Ops** | `/api/health`, `/api/v1/meta` |

## Quickstart

Prerequisites: Node 22+ (developed on 26.15) and npm. No system Postgres needed — local dev uses
embedded PostgreSQL 17.12 started by `npm run db:start` (data dir `.pgdata`, port `54329`).

```bash
npm install
cp .env.example .env     # optional; every value has a working default
npm run db:start         # first run initialises .pgdata (~40 s), then serves until SIGINT
npm test                 # 27 integration tests against real Postgres (shipyards_test)
npm run dev              # http://127.0.0.1:4100
npm run bench            # autocannon; exits non-zero if a latency target is missed
```

For real AI runs, put `GEMINI_API_KEY` in `.env`. Without it the platform is fully functional except
agent runs, which answer `503 ai_not_configured` (and say so in `/api/health` and `/api/v1/meta`).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | `tsx watch src/index.ts` — auto-migrates, listens on `PORT` (4100) |
| `npm start` | `tsx src/index.ts` — production-style run |
| `npm run typecheck` | `tsc --noEmit` (strict, covers `src`, `scripts`, `tests`) |
| `npm run db:start` / `db:stop` / `db:status` | embedded PostgreSQL lifecycle |
| `npm run db:migrate` | apply `src/db/migrations/*.sql` |
| `npm test` | integration tests, one file at a time, real DB, real HTTP |
| `npm run bench` | autocannon benchmark on a dedicated `shipyards_bench` database |

## Environment

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `4100` | |
| `DATABASE_URL` | `postgres://shipyards:shipyards@127.0.0.1:54329/shipyards` | set to your managed Postgres in production |
| `SESSION_TTL_DAYS` | `30` | |
| `AI_PROVIDER` | `gemini` | `stub` is for offline demos/tests only; runs are recorded with provider `stub` |
| `GEMINI_API_KEY` | — | required for real agent runs |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | |
| `GITHUB_TOKEN` | — | optional; raises GitHub limits 60 → 5,000 req/h and unlocks private repos |
| `AUTH_RATE_LIMIT_PER_MIN` | `30` | per IP, register/login |
| `AI_RATE_LIMIT_PER_MIN` | `20` | per user, agent runs |
| `DB_POOL_MAX` | `20` | pg pool size per app process |
| `LOG_REQUESTS` | `true` | one JSON line per request |

`.env.example` has the annotated list.

## What is verified vs not

Verified by `npm test` (27 tests against real Postgres + real HTTP):

- register / login / logout / `/me`, session revocation, duplicate email, weak password
- org creation, member add/change, self-role guard, last-owner guard, non-member 403
- yard slugs (derived, suffixed, explicit, duplicate, invalid), momentum maths
- deliverable contracts, ordered stages, positions, `If-Match` optimistic concurrency (409 `version_conflict`)
- lifecycle is forward-only; `verified` refused with `422 evidence_required` unless deliverable-linked
  passing `ai_audit` or `manual_signoff` evidence exists
- agent runs (stub provider), approval gate (approve applies the draft, reject leaves no trace,
  self-approval forbidden for supervisors, double-decide 409), audit → evidence, rate limiting,
  `503 ai_not_configured` with zero rows written
- GitHub evidence: slug validation, live payload normalisation, 404 recorded as `not_found`,
  logbook events, reviewer cannot trigger checks
- idempotency: replay with `Idempotent-Replayed: true`, body mismatch → 422 `idempotency_key_reuse`,
  concurrent duplicates collapse to one resource
- logbook: ordered, cursor-paginated, append-only enforced by a DB trigger

Verified manually against a real server process (`tsx src/index.ts` on :4100, no AI key, live network):
health, full yard flow, `503 ai_not_configured` on agent run, a live GitHub check of
`expressjs/express`, graceful SIGTERM shutdown.

Measured by `npm run bench` (16 connections, 4 s per endpoint, server in its own process, local
Postgres): all GET endpoints p97.5 ≤ 15 ms, mutations p97.5 ≤ 41 ms, zero errors. Full table in
`docs/ARCHITECTURE.md` §8.

**Not yet verified:** real Gemini calls (no `GEMINI_API_KEY` here), GitHub with a token, behaviour
behind a load balancer / multiple replicas, and the frontend (not wired yet).

## Layout

```
src/
  config.ts            all env parsing in one place
  app.ts / index.ts    Express app factory; process entry (auto-migrate, graceful shutdown)
  deps.ts              injected dependencies (pool, config, ai, github)
  http/                errors, validation, request pipeline (auth, tx, idempotency, rate limit), middleware
  db/                  pool + transactions, migration runner, migrations/0001_init.sql
  modules/
    ops/               health + meta
    helm/              auth, orgs, members, RBAC, scrypt passwords
    keel/              yards, deliverables, stages, lifecycle, momentum
    foundry/           provider gateway (Gemini / Stub / Unconfigured), agent runs, approvals
    evidence/          GitHub client (ported from the prototype), evidence records
    logbook/           append-only events, yard timeline API
scripts/
  db.ts                embedded Postgres start/stop/status
  bench.ts             autocannon harness (seed via API, enforce targets)
tests/                 integration tests + helpers (real DB, stub AI, fake GitHub fetch)
docs/ARCHITECTURE.md   ADRs, invariants, API surface, perf numbers, build order
```

## Next layers

Per `docs/ARCHITECTURE.md` §10: wire the frontend (`../work-7pm` UI) to this API, then Slipway
(build/release + preview health probes → Logbook), Sonar (search/matching), and realtime SSE.
