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
- **INV-QV-3 — A screen is proven in a real browser against the real backend.** Loading, empty, error, success and refusal states seen and recorded; keyboard traversal checked. *Evidence today:* partial — M1.1 verified auth/session, M1.2 walked the stub-AI spine, M1.3 verified live Gemini draft/audit, two-tab `409` UI refusal toast, keyboard traversal, `390×844` mobile drawer, and reload persistence, and M1.4 closed all three M1.3 minor findings (`409` toast displays server message + `code · ref`, focus stays inside `#deliverable-detail` across status transitions, mobile drawer closes on active Yard link click) in headless Chromium `155.0.8059.12`; M1.5 recorded visual states for the remaining screens and refusals (`docs/evidence/m1-5/`, 34 screenshots, owner accepted OD-73 on 2026-12-27). *Independent archive audit 2026-12-27 (reviewer, Mac host):* docs check, platform/web typecheck, 28 platform tests, 13 web tests, strict bench (8/8) and a full Chromium spine walk all green on the exported M1.3–M1.5 archive. Members, org-wide Approvals, contract edit, rejection, role refusal in UI, Logbook pagination, and screen-reader pass remain unverified interactively.
- **INV-QV-4 — Performance claims are numbers against a stated target.** A measurement from the project's own measurement tool, compared to a target; adjectives ("fast") are never evidence. *Evidence:* `scripts/bench.ts` targets (reads p97.5 < 20 ms, mutations < 50 ms) and the 2026-12-26 baseline in `docs/13-backend-api.md` §13; the script exits non-zero when a target is missed.
- **INV-QV-5 — Tests use real infrastructure and fake externals.** Tests run against a real PostgreSQL database (`shipyards_test`) through real HTTP; only external providers are faked (stub AI provider, fake GitHub fetch). Live network calls never occur in tests. *Evidence:* `platform/tests/helpers.ts` `setupTestApp` (defaults: stub AI, fake GitHub, high rate limits, no request logs, 10-connection pool; migrates then truncates all tables and re-enables agents). *Review rule.*
- **INV-QV-6 — Every proof that is claimed names its command and result.** In the report and in the build log: what was run, the outcome, the date. *Review rule.*
- **INV-QV-7 — The builder never signs off their own slice.** An independent adversarial review is part of done; its result (clean or findings) is stated in the report. *Process rule* (`docs/00-how-we-build.md` R2, §4.3).
- **INV-QV-8 — A stale record is corrected in the same increment it is found.** No increment ends with a doc or memory record contradicting verified reality (R7). *Evidence:* `docs/12-frontend.md` §12 and §6 below record the fixes made in Batch 4.
- **INV-QV-9 — Nothing temporary is presented as finished.** Scaffolding, fakes and stubs are named in the report's "Stubbed" line; a `planned` feature is never described as working (R6). *Review rule.*
- **INV-QV-10 — A refused or failed path is designed and proven as carefully as the happy path.** Error codes, rollbacks, conflict responses and provider failures each have tests or a recorded inspection. *Evidence:* lifecycle refusals (`keel.test.ts`), approval refusals (`foundry.test.ts`), idempotency reuse and race (`spine.test.ts`), AI not configured (`foundry.test.ts`), failed runs recorded (`foundry.test.ts`). *Gaps:* the 500 path, rate limit exhaustion in most buckets, and the full error catalogue are not each tested (`docs/13-backend-api.md` §13).

## 4. What exists today — the proof inventory

Honest state as of 2026-12-27:

| Area | Claim | Evidence | Status |
|---|---|---|---|
| Backend code soundness | TypeScript strict compiles | `npm --prefix platform run typecheck` (`tsc --noEmit`, tsc 7.1.2) → exit 0, no output — **re-run 2026-12-27 (M1.4)** | `verified` 2026-12-27 |
| Backend behaviour | 5 suites, 28 tests pass against a real PostgreSQL database | `npm --prefix platform test` → `tsx --test --test-concurrency=1 tests/*.test.ts` (28/28 pass, 0 fail, 15.85 s) — **re-run 2026-12-27 (M1.4)** | `verified` 2026-12-27 |
| Auth, org, members RBAC + D16 cookie/CSRF | 5 tests | `tests/helm.test.ts` (includes `cookie auth (D16)`) | `verified` 2026-12-27 |
| Yards, deliverables, lifecycle, concurrency | 5 tests | `tests/keel.test.ts` | `verified` 2026-12-27 |
| Agents, runs, approvals, AI not configured, run rate limit | 8 tests | `tests/foundry.test.ts` | `verified` 2026-12-27 |
| GitHub check + evidence | 6 tests | `tests/evidence.test.ts` | `verified` 2026-12-27 |
| End-to-end spine + idempotency + append-only Logbook + health/meta | 4 tests | `tests/spine.test.ts` | `verified` 2026-12-27 |
| Backend performance baseline & CI smoke | 8 endpoints measured; host strict PASS baseline (2026-12-27) stands; CI runs `BENCH_MODE=smoke` (0 errors / 0 non-2xx) | `npm --prefix platform run bench` (16 conns, 4 s each, stub AI) on the Mac host → exit 0, all 8 PASS (`health` p97.5 8.0 ms, `me` 8.0 ms, `yards list` 12.0 ms, `yard detail` 13.0 ms, `logbook page` 14.0 ms, `approvals list` 9.0 ms, `create deliverable` 21.0 ms, `draft agent run` 30.0 ms; 0 errors) — **2026-12-27 (review)**; strict re-run on the M1.3–M1.5 archive 2026-12-27 (reviewer): exit 0, 8/8 PASS (9.0, 8.0, 14.0, 14.0, 14.0, 8.0, 24.0, 32.0 ms; 0 errors); `BENCH_MODE=smoke BENCH_CONNECTIONS=8 BENCH_DURATION=2` → exit 0 (0 errors, 0 non-2xx; worst read `GET approvals list` p97.5=39.0 ms, worst mutation `POST draft agent run` p97.5=37.0 ms on shared container CPU) — **run 2026-12-27 (M1.4)** | `verified` 2026-12-27 (local host strict; smoke mode) |
| Console code soundness | TypeScript strict compiles | `npm --prefix web run typecheck` (`tsc --noEmit`) → exit 0 — **re-run 2026-12-27 (M1.4)** | `verified` 2026-12-27 |
| Console unit & SSR tests | 3 suites, 13 tests (`session`, `api`, `DeliverablesTab` + `ErrorState`) | `npm --prefix web test` (`tsx --test --test-concurrency=1 tests/*.test.ts`) → exit 0, 13/13 pass — **2026-12-27 (M1.4)** | `verified` 2026-12-27 |
| Console behaviour (auth/session — M1.1) | Register, onboarding org create (CSRF), reload persistence, sign-out, `/app` → `/signin` 401 redirect, wrong-password message+code+ref, sign-in again, no token in `localStorage`/`sessionStorage`/`document.cookie` | Real headless Chromium (`playwright-cli`) against `web` (`:5173`) + `platform` (`:4100`) + Postgres (`:54329`) on local HTTP — **2026-12-26** | `verified` 2026-12-26 (auth/session; local HTTP, Chromium) |
| Console behaviour (built spine walk — M1.2) | Register → org → Yard → AI draft (`stub`) → approve → `scoped→executing→checks_passing` → `422 evidence_required` refusal → audit `needs-work` → complete 3 stages → audit `pass` → live GitHub check (`expressjs/express`) → `verified` → Logbook (19/19 UI==API); `sy_csrf` only, empty web storage | Real headless Chromium (`HeadlessChrome/155.0.8059.12`) against `:5173` + `:4100` (`AI_PROVIDER=stub`), fresh DB `shipyards_m12`, 10 screenshots — **2026-12-26** | `verified` 2026-12-26 (spine walk on stub AI; local HTTP, Chromium) |
| Console behaviour (M1.3 live Gemini + UI checks) | `errorMeta` toast (`version_conflict · ref 691e3467` on stale-tab `Verify deliverable`), 1-indexed labels (`#01` / `Deliverable 01`), updated `EvidenceTab` copy, keyboard-only pass, `390×844` mobile drawer, end-of-walk reload persistence, Logbook `21/21` UI==API | Real headless Chromium (`HeadlessChrome/155.0.8059.12`) against `:5173` + `:4100` (`AI_PROVIDER=gemini`), fresh DB `shipyards_m13`, 13 screenshots in `docs/evidence/m1-3/` — **2026-12-27** | `verified` 2026-12-27 (local HTTP, Chromium) |
| Console behaviour (M1.4 Part A fixes) | `409` toast shows server message (`The deliverable was modified by someone else. Reload and retry.`) + `version_conflict · ref 9d961257` and reloads to `v4`; focus stays inside `#deliverable-detail` on `Enter` transitions; `390×844` mobile drawer closes on active Yard link click (`drawerStillOpen: 0`) | Real headless Chromium `155.0.8059.12` against `:5173` + `:4100` (`AI_PROVIDER=stub`), fresh DB `shipyards_m14`, 4 screenshots in `docs/evidence/m1-4/` — **2026-12-27** | `verified` 2026-12-27 (local HTTP, Chromium) |
| Console behaviour (remaining screens) | Members, org-wide Approvals, contract edit, rejection, role-refusal UI paths, Logbook pagination, screen-reader pass | Not walked interactively yet; visual states captured in `docs/evidence/m1-5/` (`26`–`35`: Members, org-wide Approvals, contract edit, rejection, 403 refusal, 404, network error) | `built · unverified` |
| Design checkpoint gallery (M1.5) | 34 ordered screenshots of every console screen/state (desktop 1440×900 + mobile 390×844) against the real stack, with `INDEX.md` and deviations list | `docs/evidence/m1-5/`, `reports/m1-5-design-checkpoint.md`; independent gallery review 2026-12-27; owner accepted OD-73 on 2026-12-27 (polish list carried to M2) | `verified` 2026-12-27 (visual review pack) |
| Real AI provider | Live Gemini `draft-deliverable` and `audit-deliverable` calls with `GEMINI_API_KEY` | M1.3 (`gemini · gemini-3.1-flash-lite`): draft `5673b9b5` (`succeeded`, 154/239 tok), audit `02993a04` (`needs-work`, 330/106 tok), audit `f03208b2` (`pass`, 330/38 tok) — **2026-12-27** | `verified` 2026-12-27 (`gemini-3.1-flash-lite`) |
| Real GitHub with token | Token raises limits / reaches private repo | **BLOCKED — `GITHUB_TOKEN` absent** (`tokenConfigured: false`); public repo `expressjs/express` verified live without token in M1.2 & M1.3 | `built · unverified` |
| Docs tree consistency | Cross-references resolve, section refs exist, status tags follow vocabulary | `node scripts/check-docs.mjs` → exit 0 (22 files, 720 doc refs, 408 section refs, 190 status tags); failing-gate demos verified exit 1 — **2026-12-27 (M1.4)**; re-run on the M1.3–M1.5 archive 2026-12-27 (reviewer) → exit 0 (22 files, 733 doc refs, 408 section refs, 195 status tags) | `verified` 2026-12-27 |
| CI workflow (`.github/workflows/ci.yml`) | Runs docs check, typechecks, `web` tests, `platform` migrate + tests, `bench` smoke on push/PR | Local replica of every step exit 0; remote GitHub Actions run not verified (no push access) | `built · unverified` (remote run pending push) |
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

**Benchmark** (`platform/scripts/bench.ts`): spawns the real server as a child process on a free port (`AI_PROVIDER=stub`, `GEMINI_API_KEY=''`, `LOG_REQUESTS=false`), seeds data through the API, runs `autocannon` (default 4 s, 16 connections) on eight endpoints. In default `strict` mode (host runs), compares p97.5 to targets (reads 20 ms, mutations 50 ms) and exits non-zero on a miss. In `BENCH_MODE=smoke` (CI shared runners), fails only on `non2xx > 0` or errors while printing latencies against the host target. Baseline numbers: `docs/13-backend-api.md` §13.

**Console:** `web/package.json` runs `typecheck` (`tsc --noEmit`) and `test` (`tsx --test --test-concurrency=1 tests/*.test.ts`, zero extra deps using `node:test` + `react-dom/server` `renderToStaticMarkup` for `web/tests/{session,api,deliverables-tab}.test.ts`). No lint config yet (OD-120); `web/vite.config.ts` runs a dev server on 5173 with `/api` proxied to `SHIPYARDS_API_URL ?? http://127.0.0.1:4100`.

**Docs check:** `scripts/check-docs.mjs` (zero-dependency Node script, run by CI) checks every `docs/...md` (and prefixed `platform/docs/...md`) path exists, every `§N`/`§N.M` section reference resolves to a heading, and every backticked status tag uses only `built · verified`, `built · unverified`, or `planned`.

## 6. What exists today — truth records, stale-record fixes and known discrepancies

Found and corrected in Batch 4 (R7):

- **Console typecheck is clean.** `docs/01-aim.md:202` and `docs/README.md:66` previously said "5 known typecheck errors"; the actual result is exit 0 (tsc 7.1.2). Both corrected to "typechecks clean; never run in a browser; no tests — `built · unverified`".
- **Request logs do not carry `userId`.** `docs/04-system.md` §6 listed it; `middleware.ts` logs `requestId, method, path, status, ms`. Corrected in `04`; noted in `docs/13-backend-api.md` §9 and `docs/14-data-security.md` §7 (the matching line in `platform/docs/ARCHITECTURE.md` §7 is left untouched — `platform/` is read-only for documentation work).
- **Idempotency has no 24 h window in code.** `ARCHITECTURE.md` D7/§5 and `docs/04-system.md` §6–§7 claimed a 24 h window; `http/route.ts` never filters by time and nothing cleans the table. `04` corrected to state the code's behaviour; recorded as an open decision in `docs/13-backend-api.md` §9, §14.
- **`docs/11`–`15` pending notes** removed from earlier docs where they appeared; `docs/README.md` §3 rows updated to "written 2026-12-26".

Known discrepancies still standing (not fixed here because `platform/` is untouched):

- `platform/docs/ARCHITECTURE.md` §7 "userId" in logs and D7/§5 "24 h window" — code differs as above. (D4 cookie transport was updated in M1.1 on 2026-12-26.)

## 7. What does not exist today

- **Remote CI run not yet executed.** `.github/workflows/ci.yml` is delivered and every step passed locally, but has not run on GitHub Actions (no push access).
- **No coverage measurement** and no coverage target.
- **No automated interactive component/E2E test suite in `web/tests`** — current `web/tests/` covers `session`, `api`, and SSR `renderToStaticMarkup` states; interactive browser flows run via headless Chromium (`playwright-cli`).
- **No lint/format configuration** (ESLint/Prettier) for `web/` or `platform/` (deferred by OD-120).
- **No live provider smoke test with `GITHUB_TOKEN`** (live Gemini verified in M1.3; private-repo GitHub check blocked by absent token).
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

- **CI platform and gates** — **Decided 2026-12-27 (OD-118, builder default):** GitHub Actions (`.github/workflows/ci.yml`), docs check + typechecks + web tests + platform migrate/tests + `BENCH_MODE=smoke` (host strict latency baseline preserved).
- **Coverage expectation** — none today; whether a target is set and measured.
- **Console test tooling** — **Decided 2026-12-27 (OD-85, builder default):** `node:test` + `tsx` + `react-dom/server` in `web/tests/*.test.ts`, paired with headless Chromium (`playwright-cli`).
- **Lint and format** — **Decided 2026-12-27 (OD-120, builder default):** none yet — deferred; strict `tsc --noEmit` + tests are the floor.
- **Performance budgets for the console** — first render and interaction numbers per route; the tool that measures them.
- **Security tooling** — dependency scanning, SAST, secret scanning, penetration test timing (`docs/14-data-security.md` §14).
- **Live smoke discipline** — who owns the `GEMINI_API_KEY` / `GITHUB_TOKEN` checkpoint, how often, against which resource, where recorded.
- **Staging and release gates** — does a staging environment exist before launch; what must pass to release.
- **Evidence archive** — where reports, screenshots, bench output and smoke records are stored beyond the build log.
- **Flaky-test policy** — retry rules, quarantine, maximum tolerated flake rate.
- **Review model** — who performs independent review for human vs AI builders; when a fresh agent reviewer is required.
- **Automated docs checks** — **Decided 2026-12-27 (OD-108, builder default):** committed zero-dependency `scripts/check-docs.mjs` run by CI.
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
