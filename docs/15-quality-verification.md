# 15 — Craft · Quality & Verification: What "Done" Has to Show

> **Orientation.** *How ShipYards proves that work is done: what counts as evidence for each kind of claim, the test harness and measurements that exist today, the exact recipes a builder runs, the review and reporting rules with teeth, and the holes that are still open.* This is the operational companion to `docs/00-how-we-build.md` §4–§7 (the loop, the report, the standing rules R1–R9, the eight-point definition of done); it turns them into commands, inventories and checklists.
>
> Read after `docs/14-data-security.md`. Method and rules: `docs/00-how-we-build.md` §4, §6, §7. What exists to prove: `docs/13-backend-api.md` §13, `docs/12-frontend.md` §12. Layer-specific proof recipes: `docs/05`–`docs/10` §"How we prove it".

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — the proof inventory
5. What exists today — the test harness and measurement tools
6. What exists today — truth records, stale-record fixes and known discrepancies
7. What does not exist today
8. Proof recipes by change type
9. The slice checklist — done, reviewed, reported
10. Quality bar and anti-goals
11. Boundaries and contracts
12. Open decisions
13. Tensions and risks

## 1. Purpose

"Evidence or it didn't happen" (R1) only works if everyone means the same thing by evidence. This document fixes the meaning: which command, test, inspection or measurement proves which claim; how a slice is reviewed; how the report distinguishes verified from unverified; and where the platform's current assurance stops.

## 2. Who and the job

- **A builder about to call a slice done** — runs the recipes for what the slice touched (§8) and fills the report from what ran (§9).
- **A reviewer** — gets the bar (invariants, layer doc, anti-goals, rigid list), not the builder's conclusions; groups findings Blocker / Should fix / Suggestion with file or line evidence.
- **A fresh agent picking up work** — reads §4 to know what is already proven and what was never proven, instead of trusting adjectives in code comments or memory.
- **The owner** — at a checkpoint receives the report, the review result and the real artifact (running screen, diff, numbers, log) — not only a summary.

## 3. Domain truths and invariants

### 3.1 Truths

- **Proof is something that ran or something that was inspected.** A claim about what the code *should* do is not evidence. A typecheck is proof the code is sound, not proof the feature works.
- **Every "verified" has a date and an artifact behind it.** "Tests pass" without the command, count and result is an adjective. When evidence is not re-run, it is stated as previously verified on a date, not as verified today.
- **Verified vs unverified is a property of the claim, not of the code.** The same module can be `built · verified` for its API behaviour (tests) and `built · unverified` for its screen (never opened in a browser).
- **A doc can be stale; reality is checked first.** A claim in a doc, a report or a memory record is re-checked against the repository or a command before it is repeated (R7). Three such stale claims were found and fixed during Batch 4 (§6).
- **The independent review is a different actor from the builder** (R2). A clean review is recorded as "reviewed, no blockers" — because "reviewed clean" and "not reviewed" are different facts.
- **Missing proof goes in the report under "Not verified".** Unknown is written as unknown; it is not a failure of nerve.

### 3.2 Invariants

- **INV-QV-1 — Every invariant has a test that fails when the invariant breaks.** Allowed path and rejected path. An invariant with no test is `built · unverified` until its layer's proof recipe is run. *Evidence today:* the 27 backend tests map to the invariants of `04`–`09`; `docs/11`–`14` invariants are mostly review rules without tests (`docs/12` §12, `docs/14` §13). *Review rule.*
- **INV-QV-2 — A permission boundary is proven by the server, not the UI.** A refused request from a role that must not pass, asserted at the HTTP level. *Evidence:* `helm.test.ts` (non-member 403, self-role, last owner), `keel.test.ts` (reviewers read not mutate, outsiders rejected), `foundry.test.ts` (self-decision, decided final), `evidence.test.ts` (reviewer cannot trigger).
- **INV-QV-3 — A screen is proven in a real browser against the real backend.** Loading, empty, error, success and refusal states seen and recorded; keyboard traversal checked. *Evidence today:* **none** — no `web/` screen has been driven in a browser; the whole console is `built · unverified`.
- **INV-QV-4 — Performance claims are numbers against a stated target.** A measurement from the project's own measurement tool, compared to a target; adjectives ("fast") are never evidence. *Evidence:* `scripts/bench.ts` targets (reads p97.5 < 20 ms, mutations < 50 ms) and the 2026-12-26 baseline in `docs/13-backend-api.md` §13; the script exits non-zero when a target is missed.
- **INV-QV-5 — Tests use real infrastructure and fake externals.** Tests run against a real PostgreSQL database (`shipyards_test`) through real HTTP; only external providers are faked (stub AI provider, fake GitHub fetch). Live network calls never occur in tests. *Evidence:* `platform/tests/helpers.ts` `setupTestApp` (defaults: stub AI, fake GitHub, high rate limits, no request logs, 10-connection pool; migrates then truncates all tables and re-enables agents). *Review rule.*
- **INV-QV-6 — Every proof that is claimed names its command and result.** In the report and in the build log: what was run, the outcome, the date. *Review rule.*
- **INV-QV-7 — The builder never signs off their own slice.** An independent adversarial review is part of done; its result (clean or findings) is stated in the report. *Process rule* (`docs/00-how-we-build.md` R2, §4.3).
- **INV-QV-8 — A stale record is corrected in the same increment it is found.** No increment ends with a doc or memory record contradicting verified reality (R7). *Evidence:* `docs/12-frontend.md` §12 and §6 below record the fixes made in Batch 4.
- **INV-QV-9 — Nothing temporary is presented as finished.** Scaffolding, fakes and stubs are named in the report's "Stubbed" line; a `planned` feature is never described as working (R6). *Review rule.*
- **INV-QV-10 — A refused or failed path is designed and proven as carefully as the happy path.** Error codes, rollbacks, conflict responses and provider failures each have tests or a recorded inspection. *Evidence:* lifecycle refusals (`keel.test.ts`), approval refusals (`foundry.test.ts`), idempotency reuse and race (`spine.test.ts`), AI not configured (`foundry.test.ts`), failed runs recorded (`foundry.test.ts`). *Gaps:* the 500 path, rate limit exhaustion in most buckets, and the full error catalogue are not each tested (`docs/13-backend-api.md` §13).

## 4. What exists today — the proof inventory

Honest state as of 2026-12-26:

| Area | Claim | Evidence | Status |
|---|---|---|---|
| Backend code soundness | TypeScript strict compiles | `npm --prefix platform run typecheck` (`tsc --noEmit`, tsc 7.1.2) → exit 0, no output — **re-run 2026-12-26 (M1.1)** | `verified` 2026-12-26 |
| Backend behaviour | 5 suites, 28 tests pass against a real PostgreSQL database | `npm --prefix platform test` → `tsx --test --test-concurrency=1 tests/*.test.ts` (28/28 pass, 0 fail, 14.8 s) — **re-run 2026-12-26 (M1.1)** | `verified` 2026-12-26 |
| Auth, org, members RBAC + D16 cookie/CSRF | 5 tests | `tests/helm.test.ts` (includes `cookie auth (D16)`) | `verified` 2026-12-26 |
| Yards, deliverables, lifecycle, concurrency | 5 tests | `tests/keel.test.ts` | `verified` 2026-12-26 |
| Agents, runs, approvals, AI not configured, run rate limit | 8 tests | `tests/foundry.test.ts` | `verified` 2026-12-26 |
| GitHub check + evidence | 6 tests | `tests/evidence.test.ts` | `verified` 2026-12-26 |
| End-to-end spine + idempotency + append-only Logbook + health/meta | 4 tests | `tests/spine.test.ts` | `verified` 2026-12-26 |
| Backend performance baseline | 8 endpoints measured; earlier local baseline passed, M1.1 container re-run missed latency targets with 0 errors | `npm --prefix platform run bench` (16 conns, 4 s each, stub AI) → exit 1 on container CPU (even `health` p97.5=34 ms vs ≤20 ms; `me` p97.5=25 ms; 0 non-2xx / 0 errors); exact table in `docs/13-backend-api.md` §13 — **re-run 2026-12-26 (M1.1)** | `measured · missed targets on container` |
| Console code soundness | TypeScript strict compiles | `npm --prefix web run typecheck` (`tsc --noEmit`) → exit 0 — **re-run 2026-12-26 (M1.1)** | `verified` 2026-12-26 |
| Console behaviour (auth/session only — M1.1) | Register, onboarding org create (CSRF), reload persistence, sign-out, `/app` → `/signin` 401 redirect, wrong-password message+code+ref, sign-in again, no token in `localStorage`/`sessionStorage`/`document.cookie` | Real headless Chromium (`playwright-cli`) against `web` (`:5173`) + `platform` (`:4100`) + Postgres (`:54329`) on local HTTP — **2026-12-26** | `verified` 2026-12-26 (auth/session only; local HTTP, Chromium) |
| Console behaviour (other spine screens — M1.2+) | Yard, Deliverables, AI draft, Approvals, Evidence, Logbook, Members in a browser; `web/tests` automated suite | Not walked yet; `web/tests` does not exist; `npm test` script points at missing directory | `built · unverified` |
| Real AI provider | Gemini call works with `GEMINI_API_KEY` | stub only in tests; no live smoke recorded | `built · unverified` |
| Real GitHub with token | Token raises limits / reach private repo | fake fetch only; no live smoke recorded | `built · unverified` |
| Docs tree consistency | Cross-references resolve, section refs exist | reference/section check script run after each batch (no unresolved references; checked at the end of Batch 5) | `verified` per batch |
| Hosting layer (10) | — | nothing built to prove | `planned` |
| Security posture | Only what `docs/14` §7 describes; no penetration test, no scanning | — | local-development posture |

## 5. What exists today — the test harness and measurement tools

**Backend tests** (`platform/tests/`, run with Node's test runner via `tsx`):

- **Real database:** `TEST_DB_URL` points at `shipyards_test` on the local embedded PostgreSQL (`npm run db:start`, port 54329). Migrations run at app setup; each test starts from a clean database: `TRUNCATE TABLE idempotency_keys, events, evidence, approvals, agent_runs, stages, deliverables, yards, memberships, sessions, organizations, users RESTART IDENTITY CASCADE` then `UPDATE agents SET enabled = true`.
- **Real HTTP:** each suite boots the real Express app on an ephemeral port and calls it with `fetch` — no mocked request objects.
- **Fake externals only:** `setupTestApp({ai, github, config})` defaults to the stub AI provider, a fake GitHub fetch (a live `vercel/next.js`-shaped payload with a latest commit; `acme/private-thing` → 404), auth/ai rate limits at 10 000/min, `logRequests: false`, `dbPoolMax: 10`.
- **Helpers:** register, create organization, create Yard, add member — so each test states its scenario in product terms.
- **Concurrency:** `--test-concurrency=1` — suites share one test database.
- **Commands:** `npm test`; `npm run db:start` / `db:stop` / `db:status`; `npm run db:migrate`; `npm run typecheck`; `npm run bench` (`BENCH_DATABASE_URL` default `…/shipyards_bench`).

**Benchmark** (`platform/scripts/bench.ts`): spawns the real server as a child process on a free port (`AI_PROVIDER=stub`, `GEMINI_API_KEY=''`, `LOG_REQUESTS=false`), seeds data through the API, runs `autocannon` for 4 s at 16 connections on eight endpoints, compares p97.5 to targets (reads 20 ms, mutations 50 ms) and exits non-zero on a miss. Baseline numbers: `docs/13-backend-api.md` §13.

**Console:** typecheck only (`web/package.json` `typecheck`). No test runner configured; no lint config; `web/vite.config.ts` runs a dev server on 5173 with `/api` proxied to `SHIPYARDS_API_URL ?? http://127.0.0.1:4100`.

**Docs check:** the Batch review runs a script from `/Users/apple/ShipYards` that resolves every referenced doc path and every `§n` section reference against the headings actually present; unresolved references are listed explicitly.

## 6. What exists today — truth records, stale-record fixes and known discrepancies

Found and corrected in Batch 4 (R7):

- **Console typecheck is clean.** `docs/01-aim.md:202` and `docs/README.md:66` previously said "5 known typecheck errors"; the actual result is exit 0 (tsc 7.1.2). Both corrected to "typechecks clean; never run in a browser; no tests — `built · unverified`".
- **Request logs do not carry `userId`.** `docs/04-system.md` §6 listed it; `middleware.ts` logs `requestId, method, path, status, ms`. Corrected in `04`; noted in `docs/13-backend-api.md` §9 and `docs/14-data-security.md` §7 (the matching line in `platform/docs/ARCHITECTURE.md` §7 is left untouched — `platform/` is read-only for documentation work).
- **Idempotency has no 24 h window in code.** `ARCHITECTURE.md` D7/§5 and `docs/04-system.md` §6–§7 claimed a 24 h window; `http/route.ts` never filters by time and nothing cleans the table. `04` corrected to state the code's behaviour; recorded as an open decision in `docs/13-backend-api.md` §9, §14.
- **`docs/11`–`15` pending notes** removed from earlier docs where they appeared; `docs/README.md` §3 rows updated to "written 2026-12-26".

Known discrepancies still standing (not fixed here because `platform/` is untouched):

- `platform/docs/ARCHITECTURE.md` §7 "userId" in logs and D7/§5 "24 h window" — code differs as above. (D4 cookie transport was updated in M1.1 on 2026-12-26.)

## 7. What does not exist today

- **No CI.** Nothing runs typecheck, tests, bench or docs checks automatically on a change; every run is manual.
- **No coverage measurement** and no coverage target.
- **No console tests of any kind** — no unit, component, accessibility or browser/E2E tests. The `test` script points at a missing `web/tests` directory.
- **No lint/format configuration** (ESLint/Prettier) for `web/` or `platform/`.
- **No live provider smoke tests** recorded for Gemini (with a key) or GitHub (with a token).
- **No load test beyond the 4-second bench** — no soak, spike or degradation test; no multi-instance test.
- **No backup/restore drill, no migration concurrency test, no disaster-recovery exercise.**
- **No security tooling:** dependency audit (`npm audit`), static analysis, secret scanning, penetration test, vulnerability disclosure path.
- **No test for** the 500 error path, security headers, the full permission matrix route-by-route (tests cover the main refusals, not every route × role), rate-limit exhaustion for most buckets (foundry covers agent-run limiting), direct-SQL cross-tenant access, cascade behaviour.
- **No automated accessibility or visual-regression checks** for the console.
- **No staging environment, no release gate, no rollback practice.**
- **No bug tracker, severity policy tied to Blocker/Should fix/Suggestion, or flaky-test log.**
- **No evidence archive** — reports live in conversation/build log; screenshots and logs are not stored in a fixed place.

## 8. Proof recipes by change type

Run the ones a slice touches; a recipe it cannot run goes in "Not verified".

**Backend code soundness (any backend change)**
```
cd platform && npm run typecheck          # tsc --noEmit → expect exit 0
```

**Invariant or behaviour (domain rule, route, lifecycle, approval, evidence)**
```
cd platform && npm run db:start && npm test   # 5 suites / 27+ tests against shipyards_test
```
- New invariant → new test asserting the allowed path and the rejected path (error code + status).
- New route → at least: allowed path, validation refusal, role refusal, outsider refusal, event/state assertion; no live network.
- **Fails when the invariant breaks:** confirm the new test fails if the rule is removed (mentally or by a quick mutation run) before reporting it passing.
- Rerun the suites touched by the change (regression, `docs/00-how-we-build.md` §4.2 "Nothing regressed").

**Database change**
- Add a new numbered migration in `platform/src/db/migrations/`; never edit an applied one.
- Apply to an empty database and re-run the runner: second run is a no-op (`migrations_applied` with nothing pending).
- Run the full test suite (every suite migrates a fresh test database).
- Verify constraints by test: invalid enum values rejected; append-only trigger still fires (`spine.test.ts`).

**Performance-sensitive route**
```
cd platform && npm run bench             # exits non-zero if a p97.5 target is missed
```
- Add the endpoint to `scripts/bench.ts` if it is on a hot path; cite the numbers vs target in the report.

**Screen / interaction (any `web/` change)**
1. Start the backend: `cd platform && npm run db:start && npm run dev` (API `127.0.0.1:4100`).
2. Start the console: `cd web && npm run dev` (5173, proxies `/api`).
3. Drive the path in a real browser against the real backend; record for each screen: loading, empty, error (kill the API to see the network-error state, retry), success, and at least one refusal (a role that cannot act, or a 409 conflict from two tabs).
4. Keyboard-only pass; screen-reader pass on the changed screen; narrow viewport where layout changes.
5. Rerun `cd web && npm run typecheck`.
- Until steps 1–4 are done the screen is `built · unverified`.

**External provider call (Gemini, GitHub, future hosting)**
- Fake provider tests for success and every failure branch (unauthorized, rate-limited, timeout, provider error, missing resource, malformed output) — no live network in tests.
- An owner checkpoint running the real call once against a test resource; record it as "live smoke, date" or leave it "Not verified: needs key".
- Secrets-leak assertion: the configured fake secret appears in no response, event payload, evidence summary or idempotency row.

**Docs and decisions**
- Cross-reference and section-reference check resolves (no unresolved references).
- Every fact stated was read from the repository or a tool output in this session, not from memory.
- Every status tag matches the proof inventory in §4.

**Release / deployment (when hosting exists)**
- The hosting layer's recipes apply (`docs/10-layer-6-hosting.md` §9): fake-provider, state-machine, rollback, backup-restore drill, isolation, secrets leak, real-provider smoke, browser walkthrough.
- No release is claimed without a restore drill and a rollback record.

## 9. The slice checklist — done, reviewed, reported

**Done (all eight, proportional to risk — `docs/00-how-we-build.md` §7):**
1. Function — does what the layer doc says, inside the real product, no parallel fake path.
2. Rigid correctness — `docs/00-how-we-build.md` §3.5 item by item; error paths tried, not imagined.
3. Permissions — enforced on the server; negative paths tested.
4. UI (if any) — states designed and inspected in a real browser; keyboard, focus, labels, contrast; responsive.
5. Tests — invariants proven on allowed and rejected paths; typecheck clean.
6. Code quality — readable, typed, no dead scaffolding, comments only for non-obvious why.
7. Verified — proof recipe ran; result in the report.
8. Recorded — build log, decisions (`docs/17-decisions.md`), docs and status tags updated.

**Review (`docs/00-how-we-build.md` §4.3):** independent reviewer given the bar; checklist — invariants, rigid correctness, quality bar vs anti-goals, AI-product tells, honesty of the report, regression. Findings grouped **Blocker / Should fix / Suggestion** with file or line evidence. Blockers fixed before the owner checkpoint or surfaced in the report.

**Report (fixed format — `docs/00-how-we-build.md` §4.5):**
```
Slice:         <one line — what was built>
Built:         <what exists now; where>
Verified:      <what was run and the result>
Not verified:  <what was not proven and why — or "none">
Stubbed:       <anything temporary, fake or injected — named — or "none">
Review:        <independent review result: clean, or findings summary>
Recorded:      <decisions (D-n), build-log entry, docs updated>
For the owner: <judgment calls needed, open decisions reached — or "none">
```

**Status tags:** `built · verified` (proof exists and is named), `built · unverified` (code exists, proof missing), `planned`. A tag changes only when the proof behind it is named.

## 10. Quality bar and anti-goals

- **Honest beats flattering.** A truthful "not verified" is worth more than a confident sentence nobody ran.
- **Proportional process.** A one-line internal fix does not get an auth-system process; an auth change does not get a one-line process.
- **Anti-goals:** claiming "done" from compilation; tests that assert only the happy path; tests that hit the network or mock the database; a review that reads the builder's description instead of the bar; a report with an adjective that no "Verified" line supports; leaving a stale doc standing because fixing it is out of scope; silently skipping a recipe; treating the bench baseline as a production capacity claim.

## 11. Boundaries and contracts

- **Owns:** the meaning of proof, the proof inventory (§4), the recipes (§8), the done/review/report checklist (§9), the test and measurement harness description, and the discrepancy register (§6).
- **Does not own:** the method and standing rules (`docs/00-how-we-build.md` — this doc operationalises them); layer-specific invariants and recipes (`05`–`10` §"How we prove it"); API contract (`docs/13`); security posture (`docs/14`); what was built when (`docs/18-build-log.md`); decisions (`docs/17-decisions.md`).
- **Tooling facts:** Node's test runner via `tsx` (D14), `autocannon` for bench, embedded PostgreSQL 17 (D13), real HTTP and real DB in tests, fake providers (`docs/13-backend-api.md` §13).

## 12. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **CI platform and gates** — what runs on every change (typecheck, tests, bench, docs link check, lint, dependency audit) and which failures block.
- **Coverage expectation** — none today; whether a target is set and measured.
- **Console test tooling** — unit/component (e.g. Vitest + Testing Library) and browser/E2E (the project's local tooling already includes Playwright, per `docs/12-frontend.md` §13); where the first tests live.
- **Lint and format** — ESLint/Prettier or none; enforced in CI.
- **Performance budgets for the console** — first render and interaction numbers per route; the tool that measures them.
- **Security tooling** — dependency scanning, SAST, secret scanning, penetration test timing (`docs/14-data-security.md` §14).
- **Live smoke discipline** — who owns the `GEMINI_API_KEY` / `GITHUB_TOKEN` checkpoint, how often, against which resource, where recorded.
- **Staging and release gates** — does a staging environment exist before launch; what must pass to release.
- **Evidence archive** — where reports, screenshots, bench output and smoke records are stored beyond the build log.
- **Flaky-test policy** — retry rules, quarantine, maximum tolerated flake rate.
- **Review model** — who performs independent review for human vs AI builders; when a fresh agent reviewer is required.
- **Automated docs checks** — a committed script for reference/section resolution and status-tag sanity.
- **Coverage of the error catalogue** — whether every error code in `docs/13` §5 gets a dedicated test.
- **Migration concurrency testing** — how the advisory lock is exercised.
- **Owner acceptance log** — where accept/redirect/reject outcomes are recorded (likely `docs/18-build-log.md`).

## 13. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Honest reporting vs pressure to call it done | `built · unverified` feels like failure and gets skipped | Invariants INV-QV-3/9; the report format makes "Not verified" a normal line |
| No CI | A change that breaks a test is merged because nobody ran it | Recipes are manual and named; CI is the first tooling decision |
| Real DB vs `--test-concurrency=1` | Slow suite; a forgotten truncate leaks state between tests | Per-test truncation in `helpers.ts`; keep suites focused |
| Fake providers vs real behaviour | Tests pass while the real Gemini or GitHub call breaks | Live smoke checkpoint is a named "Not verified" gap and an owner decision |
| Typecheck-only console | `web/` compiles and is broken | Console stays `built · unverified`; browser recipe mandatory for any web slice |
| Bench vs production | 686 rps on stub AI read as real capacity | Baseline labelled single-process/local/stub; re-measure at deployment target |
| Review by the same person/agent | Self-sign-off misses what the bar would catch | R2; reviewer gets the bar, not the builder's conclusions |
| Stale documentation | Readers trust claims code contradicts | §6 register; R7 fixes in the same increment; `platform/` docs flagged for their owner |
| Proportional process vs rigor | Auth change treated like a typo fix | Proportionality is explicit (§7 of `00`); the rigid list never bends |
| Invariant without a test | A rule that exists only in a doc | INV-QV-1: untested invariants are recorded as review rules, not verified |
