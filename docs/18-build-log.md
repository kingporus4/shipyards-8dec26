# 18 — Build Log: Every Increment, What It Shipped, How It Was Proven

> **Orientation.** *The running record of what actually happened on ShipYards: every increment, what it shipped, the proof produced, what remained unverified, and what the owner needed to decide.* **Newest first; add new entries directly below §5's heading.** Facts come from the repository and recorded command output, not memory (R1, R7). Pre-platform prototypes (`work/`, `work-new/`, `work-7pm/`, the zips) have no increment record here — they are legacy, not a foundation. This file is the truth source that `docs/15-quality-verification.md` §4 points to and `docs/16-roadmap.md` §4 summarises. Status as of 2026-12-26: 10 recorded increments (one backend spine, one frontend attempt, five docs batches, one docs consistency pass, one M0 gate record, one M1.1 session-in-the-browser slice); the legacy prototypes are noted as not-an-increment.
>
> Related: `docs/17-decisions.md` (what was decided / is open), `docs/16-roadmap.md` (what comes next), `docs/15-quality-verification.md` §9 (the report format every entry copies).

## Contents

1. Purpose
2. Who and the job
3. What this log records — and what it does not
4. How to add an entry
5. The log (newest first)
6. Running gaps — not verified, not built
7. Owner checkpoints and acceptance
8. Known limits of this log

## 1. Purpose

Progress claims are cheap; proof is not. This file prevents two failures: **work being forgotten** (what exists and how it was proven) and **unverified work being remembered as finished** (a clean typecheck read as a working screen). A fresh agent reads the newest entries and knows exactly what is true, what is not, and what was left open.

## 2. Who and the job

- **Every builder** — adds an entry when their increment has proof, using the fixed format (`docs/00-how-we-build.md` §4.5).
- **Reviewers** — check that every "Verified" claim names a command or observable artifact, and that "Not verified" is not empty without reason.
- **The owner** — reads §5 newest first and §7 for what awaits their word.
- **A fresh agent** — trusts nothing older than the code; treats every "Not verified" in §6 as still open until a newer entry closes it.

## 3. What this log records — and what it does not

- **INV-LOG-1 — Fixed fields, no omissions.** Every entry carries Slice, Built, Verified, Not verified, Stubbed, Review, Recorded, For the owner. An empty field says "none" — it is never deleted.
- **INV-LOG-2 — An increment is logged once it has proof.** Planned work, in-progress work and intentions are not entries; they live in `docs/16-roadmap.md`. An increment that has no proof yet is recorded under "Not verified", not hidden.
- **INV-LOG-3 — "Verified" names the proof; "Not verified" tells the truth.** A command, a test name, a measured number, an inspected artifact — or it is not claimed (R1). If something was not checked, the entry says so even when it looks harmless.
- **INV-LOG-4 — Corrections are appended, never rewritten.** When a later check finds an earlier entry wrong, add a `Correction (date):` line to that entry and fix the affected docs in the same increment (R7).
- **INV-LOG-5 — Newest first, stable.** New entries go immediately under the §5 heading; old entries are never renumbered or deleted.
- **INV-LOG-6 — No secrets, tokens, passwords or customer content.** Entries name what was proven, never the credential that proved it.

What it does not record: design rationale (`docs/17`), future intent (`docs/16`), code-level decision records (`platform/docs/ARCHITECTURE.md` for the backend), session chat history.

## 4. How to add an entry

Copy this block at the top of §5, fill every field:

```
### YYYY-MM-DD — <increment id> · <title>

- **Slice:** <one or two lines: what was attempted, named so a fresh agent knows the scope.>
- **Built:** <what now exists, with file paths, line counts or route/test counts.>
- **Verified:** <each proof: command + result, test + result, artifact inspected, owner checkpoint.>
- **Not verified:** <what was not checked or could not be checked, and why. "none" only when true.>
- **Stubbed:** <anything temporary, fake or partial, and where. "none" when true.>
- **Review:** <independent reviewer and outcome: "reviewed, no blockers" or findings; "not recorded" when none.>
- **Recorded:** <docs/memory updated in the same increment, truth fixes, ODs answered or raised.>
- **For the owner:** <decisions needed (OD ids), checkpoints, or "nothing".>
```

Rules: run every verification you claim in this session; never mark a slice done on a typecheck alone; close a row in §6 only when the new entry's "Verified" proves it; if the increment changed a doc, fix cross-references the same increment (R7).

## 5. The log (newest first)

---

### 2026-12-26 — m1.1-session-in-the-browser · HttpOnly cookie + CSRF session auth (D16) in `platform/` and `web/`

- **Slice:** roadmap slice M1.1 — carry the browser session in an `HttpOnly` cookie with CSRF protection on cookie-authenticated mutations (D16 / OD-82), keeping `Authorization: Bearer` unchanged for API clients, and prove register → onboarding → reload → sign-out → 401 redirect → wrong-password error → sign-in again in a real browser.
- **Built:**
  - Server (`platform/`): `src/http/cookies.ts` (`sy_session` opaque `HttpOnly; SameSite=Lax; Path=/` cookie + `sy_csrf` JS-readable `HMAC-SHA256(rawSessionToken, 'shipyards-csrf-v1')` cookie, `timingSafeEqual` verification, `COOKIE_SECURE=auto|true|false` checking `req.secure` / first `X-Forwarded-Proto`); `src/config.ts` (`cookieSecure`); `src/http/errors.ts` (`403 csrf_invalid`); `src/http/route.ts` (bearer precedence with invalid bearer → 401 on any route; stale cookie ignored on public routes; CSRF enforced on cookie-authenticated non-safe methods); `src/modules/helm/routes.ts` (`Set-Cookie` on register/login, clear cookies on logout; JSON body unchanged); `.env.example` (`COOKIE_SECURE=auto`); `tests/helpers.ts`; new test in `tests/helm.test.ts`.
  - Console (`web/`): `src/lib/session.ts` (removed `localStorage` session persistence; added `clearLegacyStoredSession()` and `getCsrfToken()`); `src/lib/api.ts` (`credentials: 'same-origin'`, `x-csrf-token` on non-safe methods, removed bearer header and `token` params); `src/state/auth.tsx` (in-memory session, boot `api.me({ skipAuthHandler: true })`, `meError` with code/requestId); `src/state/resource.ts` (keyed on `session?.user.id`); `src/components/ui/States.tsx` (`ErrorState` shows code + short request id); `src/App.tsx`; `src/features/auth/AuthPages.tsx` (`FormAlert` displays `ApiError` message, code, and short request id); removed `token` prop plumbing across `NewYardDialog.tsx`, `DraftWithAiDialog.tsx`, `NewDeliverableDialog.tsx`, `ApprovalsPage.tsx`, `OverviewPage.tsx`, `MembersPage.tsx`, `AppShell.tsx`, `YardPage.tsx`, `LogbookTab.tsx`, `ApprovalsTab.tsx`, `DeliverablesTab.tsx`, `DeliverableDetail.tsx`, `EvidenceTab.tsx`.
- **Verified:**
  - `npm --prefix platform run typecheck` → exit 0.
  - `npm --prefix web run typecheck` → exit 0.
  - `grep -rnE 'useToken|session\.token|shipyards\.session\.v1|Authorization|Bearer|localStorage|sessionStorage' web/src/` → only legacy key removal in `web/src/lib/session.ts` (plus comment in `auth.tsx` and response type field `tokenType: 'Bearer'` in `types.ts`).
  - `npm --prefix platform test` → 5 suites, 28 tests, 28 pass, 0 fail (14 752 ms) against real PostgreSQL 17 (`shipyards_test`).
  - `curl -sS -D - -o /dev/null -X POST http://127.0.0.1:5173/api/v1/auth/login …` → `HTTP/1.1 200 OK`, `sy_session=<redacted>; Path=/; SameSite=Lax; Max-Age=2591999; Expires=Mon, 25 Jan 2027 17:47:30 GMT; HttpOnly`, `sy_csrf=<redacted>; Path=/; SameSite=Lax; Max-Age=2591999; Expires=Mon, 25 Jan 2027 17:47:30 GMT`; `sy-api.log` contained no cookie/CSRF/password strings.
  - Real-browser walk (`playwright-cli`, headless Chromium against `web` on `:5173` + `platform` on `:4100` + Postgres on `:54329`): seeded `localStorage['shipyards.session.v1']` wiped on boot; `/register` created `m1-founder@shipyards.local` → landed on `/onboarding`; onboarding created `Northwind Labs` (CSRF-protected `POST /api/v1/orgs`) → landed on `/app`; reload kept `Maya Chen` signed in; `document.cookie` had `sy_csrf` and NOT `sy_session`; `localStorage` and `sessionStorage` empty; sign out cleared cookies and navigating to `/app` redirected to `/signin`; `fetch('/api/v1/me', {credentials:'same-origin'})` returned `401` (`unauthenticated`, no user data); wrong-password login rendered `Email or password is incorrect.` / `invalid_credentials · ref 92a4e699` and stayed signed out; correct password signed back in to `/app`. Screenshots saved in `.playwright-cli/m1-01-register-onboarding.png` through `m1-06-signed-in-again.png`.
  - `npm --prefix platform run bench` (re-run on container CPU, 16 connections, 4 s each, stub AI) → exited 1 with **0 errors and 0 non-2xx responses** across all 8 endpoints (`health` p97.5=34.0 ms, `me`=25.0 ms, `yards list`=38.0 ms, `yard detail`=35.0 ms, `logbook page`=33.0 ms, `approvals list`=28.0 ms, `create deliverable`=62.0 ms, `draft agent run`=67.0 ms); even unauthenticated `health` exceeded 20 ms and was slower than `me`, showing container CPU baseline rather than auth overhead.
- **Not verified:** production HTTPS/TLS termination (`Secure` flag verified via `X-Forwarded-Proto: https` header in automated test only); cross-origin CORS (not built); browsers other than headless Chromium; the remaining console screens (Yard, Deliverables, AI draft, Approvals, Evidence, Logbook, Members — slice M1.2); same-hardware re-bench against the original latency targets; automated `web/tests` (directory does not exist).
- **Stubbed:** none.
- **Review:** not recorded.
- **Recorded:** `docs/12-frontend.md`, `docs/13-backend-api.md`, `docs/14-data-security.md`, `docs/15-quality-verification.md`, `docs/17-decisions.md`, `platform/docs/ARCHITECTURE.md` (D4 line only), and this entry. Unrelated issues noticed and not fixed in M1.1: `platform/scripts/db.ts` hardcodes `@embedded-postgres/darwin-x64/native/bin` for `PG_BIN` (breaks `npm run db:stop` on Linux); `web/package.json` `test` script points to missing `web/tests`; sidebar bottom `AI gateway` label wraps onto 2 lines beside `gemini · gemini-3.1-flash-lite`; React StrictMode double-mounts the boot `/api/v1/me` probe in dev (two expected `401` console entries while signed out).
- **For the owner:** review M1.1 (no independent review recorded); answer OD-1, OD-2, OD-128, OD-129, OD-130 when ready; next slice is M1.2 (full built-spine browser walk).

---

### 2026-12-26 — m0-gate-partial · Four M0 gate decisions recorded (owner delegated); first hand-off prompt (M1.1) prepared

- **Slice:** the four M0 gate questions put to the owner before M1 (OD-127 order, OD-11 fate of `web/`, OD-3 first walk, OD-82 browser session transport) and the first slice prompt (M1.1 "Session in the browser").
- **Built:** `docs/17-decisions.md` — D16 recorded (browser session transport: `HttpOnly` cookie + CSRF); OD-3, OD-11, OD-82, OD-127 marked `Decided 2026-12-26`; §19 blocker note, §20 D4 gap line, §21 tension row updated. `docs/16-roadmap.md` — order confirmed via OD-127 (orientation, INV-RM-5, §6 M0 row, §7.1 decided/open note, §8 M0.1 + exit proof, §11, §13, §14, §15). M1.1 hand-off prompt handed to the owner for a fresh builder.
- **Verified:** owner answers as received on 2026-12-26 — "no preference" on all four questions; the recommended option was taken for each. Cross-reference / OD-register check re-run after the edits (0 unresolved doc paths; OD-1–OD-130 intact).
- **Not verified:** D16 is not implemented (that is slice M1.1); no code was run in this increment; OD-1, OD-2, OD-128, OD-129, OD-130 remain open and unanswered.
- **Stubbed:** none.
- **Review:** no independent review recorded; docs 16–18 still awaiting owner review.
- **Recorded:** `docs/17-decisions.md`, `docs/16-roadmap.md`, this entry; project memory updated (D16; four decided ODs; docs awaiting review).
- **For the owner:** paste the M1.1 prompt into a fresh builder; answer OD-1, OD-2, OD-128, OD-129, OD-130 before the slices that need them (`docs/16-roadmap.md` §7.1).

---

### 2026-12-26 — docs-consistency-pass · Stale `web/` status wording and build-log corrections

- **Slice:** consistency pass across `docs/` after Batch 5 — stale `web/` status wording (the console was completed after the mid-segment freeze) and two build-log record corrections.
- **Built:** corrected claims in `docs/README.md` (orientation line, §4 repository table), `docs/01-aim.md` (orientation line, §9) and the `docs/11-design-system.md` orientation; correction lines on the `frontend-attempt` and `docs-batch-4` entries of this log; this entry.
- **Verified:** `cd web && ./node_modules/.bin/tsc --noEmit` → exit 0 (2026-12-26); `web/src` file inventory covers every route in `docs/12-frontend.md` §5; doc-path scan 0 unresolved; section-reference scan 354 refs, 0 unresolved (after this pass); every `OD-n` reference within OD-1–OD-130.
- **Not verified:** the console was not run in a browser (unchanged: `built · unverified`); no independent review recorded.
- **Stubbed:** none.
- **Review:** no independent review recorded.
- **Recorded:** this entry; corrections above; `docs/README.md`, `docs/01-aim.md`, `docs/11-design-system.md` updated.
- **For the owner:** nothing new — the M0 gate set (`docs/16-roadmap.md` §7.1) is still the next decision.

---

### 2026-12-26 — docs-batch-5 · Execution docs: roadmap, decisions register, build log

- **Slice:** `docs/16-roadmap.md`, `docs/17-decisions.md`, `docs/18-build-log.md`; README and cross-doc links updated so every reference to the execution docs is live.
- **Built:** `docs/17-decisions.md` (D1–D15 table from `platform/docs/ARCHITECTURE.md` §2; D16+ decision-log format; OD-1–OD-130 open-decisions register in 12 area registers; blocker summary; gaps-between-decision-and-code section); `docs/16-roadmap.md` (true state, sequencing principles, M0–M6 + production gate P, decision gates by OD id, exit proofs, cross-cutting triggers, risks, non-promises); `docs/18-build-log.md` (this file). README §3 rows 16–18 updated to `written 2026-12-26`; "(pending)" markers for 16/17/18 removed across `docs/00`–`docs/15`.
- **Verified:** every fact in 16–18 read from its source (D1–D15 from `ARCHITECTURE.md` §2; state claims from `docs/15` §4 and the backend README; OD questions extracted from each source doc's open-decisions section); cross-reference + section-reference check run after writing: 22 files, 0 unresolved doc paths, 630 section references checked, 2 hits verified manually as valid self-references (06-layer-2-keel.md:38, 17-decisions.md:102); OD register rows checked OD-1…OD-130 with no gaps and every referenced OD resolves.
- **Not verified:** independent review of 16–18 (none recorded); the roadmap is a proposal until OD-127 is answered; no code was run in this batch.
- **Stubbed:** none.
- **Review:** awaiting owner review.
- **Recorded:** this entry; README updates; pending markers removed; project memory updated (docs complete, awaiting owner review).
- **For the owner:** review `docs/16`–`docs/18`; the M0 gate set (OD-1, OD-2, OD-3, OD-11, OD-82, OD-127, OD-128, OD-129, OD-130) is the first set of answers the roadmap needs.

---

### 2026-12-26 — docs-batch-4 · Craft docs: design system, frontend, backend API, data & security, quality & verification

- **Slice:** `docs/11-design-system.md` (226), `docs/12-frontend.md` (219), `docs/13-backend-api.md` (320), `docs/14-data-security.md` (267), `docs/15-quality-verification.md` (253); truth-record fixes discovered while writing.
- **Built:** the five craft-standard docs from source (`web/` code and types for 11–12; `platform/` source, schema, tests, bench, smoke record for 13–15); both typechecks run fresh.
- **Verified:** both typechecks exit 0 on 2026-12-26 (`platform` and `web`, `tsc --noEmit`); every endpoint, error code, table, cascade and constraint in 13–14 re-read from source; 13 factual errors in the first drafts corrected after source re-check (foundry test names, yard detail response shape, org slug rule 3–48 not 2–48, three filename references to `05-layer-1-helm-talent.md`); 14 factual errors corrected (`x-powered-by` is disabled; `events` has no FKs, so no cascade and the append-only trigger blocks deletes; only GitHub calls have timeouts — the Gemini call has none); cross-reference/section check re-run — unresolved non-pending references: none (only false-positive hits inside `platform/docs/ARCHITECTURE.md` code spans); stale records fixed across `docs/00`–`docs/06`, `docs/README.md`, `docs/01`, `docs/02`, `docs/04` (web row; idempotency no 24 h expiry; request log has no `userId`; typecheck wording).
- **Not verified:** 27 backend tests were not re-run during Batch 4 (last full run earlier, recorded in `docs/15` §4); the `web/` console was not run in a browser; no independent review recorded.
- **Stubbed:** none.
- **Review:** not independently reviewed; owner GO to proceed to Batch 5 received.
- **Recorded:** this entry; corrections listed above; `docs/15` §4 truth table and §6 stale-record list.
- **For the owner:** four production blockers surfaced as [blocker] ODs (OD-82 session transport, OD-109 hosting/TLS, OD-110 backups, OD-111 secrets); `platform/docs/ARCHITECTURE.md` still carries three stale claims (left untouched for its owner — OD-82, OD-91, OD-98).
- **Correction (2026-12-26):** `docs/15-quality-verification.md` is 252 lines, not 253 (line counts drift with edits — §8).

---

### 2026-12-26 — docs-batch-3 · Layer docs 1–6

- **Slice:** `docs/05-layer-1-helm-talent.md` (220), `docs/06-layer-2-keel.md` (195), `docs/07-layer-3-yard.md` (185), `docs/08-layer-4-foundry.md` (279), `docs/09-layer-5-slipway.md` (185), `docs/10-layer-6-hosting.md` (196).
- **Built:** six layer docs, each with purpose, truths and invariants, what exists (`built · verified` / `built · unverified` / `planned`), what does not exist, the standard for new work, quality bar, boundaries, proof recipe, open decisions.
- **Verified:** built-surface claims read from `platform/` source and the verified test/bench/smoke record; filename corrections applied to references; cross-reference/section check run after writing — only not-yet-written docs 11–18 listed as unresolved pending.
- **Not verified:** independent review (none recorded); no code run in this batch.
- **Stubbed:** none.
- **Review:** not independently reviewed; owner GO to proceed to Batch 4 received.
- **Recorded:** this entry; open decisions per layer for consolidation into `docs/17`.
- **For the owner:** review docs 05–10.

---

### 2026-12-26 — docs-batch-2 · Product and system docs

- **Slice:** `docs/02-product.md` (269), `docs/04-system.md` (239).
- **Built:** product doc (users, jobs-to-be-done, end-to-end journey, thesis, surface map) and system doc (six layers and their connections, cross-cutting concerns).
- **Verified:** cross-reference/section check run — only not-yet-written docs listed as pending.
- **Not verified:** independent review (none recorded); no code run in this batch.
- **Stubbed:** none.
- **Review:** not independently reviewed; owner GO to proceed to Batch 3 received.
- **Recorded:** this entry.
- **For the owner:** review docs 02 and 04.

---

### 2026-12-26 — docs-batch-1 · Foundations: README, references, method, aim, vocabulary

- **Slice:** `docs/README.md` (118), `docs/reference/vision.md` (608), `docs/reference/charter.md` (556), `docs/00-how-we-build.md` (293), `docs/01-aim.md` (240), `docs/03-vocabulary.md` (227).
- **Built:** the docs map and conventions; faithful Markdown conversion of the vision docx; verbatim charter; the build method (R1–R9, decision tiers, report format, DoD); aim and non-negotiables P1–P10 / AG-1–AG-11; canonical vocabulary.
- **Verified:** `vision.md` and `charter.md` generated from the provided docx sources and inspected for completeness; cross-reference/section check run — only not-yet-written docs listed as pending.
- **Not verified:** independent review (none recorded); line counts reflect later truth-fix edits.
- **Stubbed:** none.
- **Review:** not independently reviewed; owner GO to proceed to Batch 2 received.
- **Recorded:** this entry.
- **For the owner:** review the foundations.

---

### 2026-12-26 — frontend-attempt · `web/` console (backend step 9 attempt) — built, frozen unverified

- **Slice:** the browser console over the platform API — an attempt at step 9 "Frontend wiring" of `platform/docs/ARCHITECTURE.md` §10; abandoned mid-segment and frozen; its fate is OD-11.
- **Built:** `web/` — React 19.3 + Vite 8.4 (port 5173, strict) + TypeScript 7.1.2 strict + Tailwind v4.3 + lucide-react 1.96; hand-rolled router; session in `localStorage` (`shipyards.session.v1`); `api.ts` client; `useResource`; types (345 lines) and `describe.ts` / `format.ts`; routes `/`, `/signin`, `/register`, `/onboarding`, `/app`, `/app/approvals`, `/app/members`, `/app/yards/:yardId`; screens: AuthPages (477), AppShell (376), YardPage (294), DeliverableDetail (627), DeliverablesTab (150), NewYardDialog (129), ApprovalsTab (322), ApprovalsPage (66), MembersPage (286), OverviewPage (152), NewDeliverableDialog (205), DraftWithAiDialog (187), EvidenceTab (173), EvidenceCard (155), LogbookTab (215); screen inventory: `docs/12-frontend.md` §7.
- **Verified:** `tsc --noEmit` exit 0 (re-run 2026-12-26, TypeScript 7.1.2); source re-read against `docs/11`–`docs/12` claims (routes, components, states, error handling).
- **Not verified:** never run in a browser; never built (no production bundle produced); never exercised against the running API; no tests (`web/tests` does not exist though `npm test` names it); no lint; cookies/CSRF transport absent (token in `localStorage`); no error boundary; no realtime; no telemetry; no cookie session.
- **Stubbed:** the `test` script points at a missing `tests/*.test.ts` — running it fails; noted as absent, not as a stub.
- **Review:** no review recorded.
- **Recorded:** described in `docs/11-design-system.md`, `docs/12-frontend.md`; status `built · unverified` in README, `docs/01-aim.md`, `docs/15-quality-verification.md` §4.
- **For the owner:** OD-11 (fate of `web/` — finish, replace, retire); OD-82 (session transport before any browser is real).
- **Correction (2026-12-26):** the console was completed after the mid-segment freeze — `web/src` now has a screen for every built backend route and `tsc --noEmit` exits 0 (`docs/12-frontend.md` §7, §12). It remains `built · unverified` (never run in a browser, never built, no tests). The "half-built / frozen mid-build" wording in `docs/README.md`, `docs/01-aim.md` and `docs/11-design-system.md` was corrected in the docs-consistency-pass entry.

---

### 2026-12-26 — backend-steps-1-8 · Platform spine — built, verified

- **Slice:** `platform/` backend, build steps 1–8 of `platform/docs/ARCHITECTURE.md` §10: skeleton/config/db runner/migrations; HTTP kit; Helm; Keel; Logbook; Evidence + GitHub check; Foundry (stub AI; live Gemini provider code, key absent); tests + bench.
- **Built:** `platform/` TypeScript modular monolith — Express 5, PostgreSQL 17 (embedded-postgres 17.12 for dev), zod strict, `node:test`; modules Ops, Helm, Keel, Foundry, Evidence, Logbook; 14 tables (users, sessions, organizations, memberships, yards, deliverables, deliverable_stages, approvals, agents, runs, evidence, events, idempotency_keys, schema_migrations) with migrations under advisory lock 947123; 24 routes (`/api/health`, `/api/v1/meta`; Helm 7; Keel 7; Foundry 5; Evidence 2; Logbook 1); uniform error envelope and full error-code catalogue; request-id, security headers (`x-powered-by` disabled), request log `{requestId, method, path, status, ms}`; opaque session tokens (SHA-256 stored); scrypt passwords; ETag / `If-Match` on deliverables; idempotency on the three create routes (no expiry); fixed-window in-memory rate limits (auth 30/min/IP, agent-run 20/min/user, github-check 30/min/user); Logbook events in the same transaction with append-only trigger; Foundry gateway with explicit `StubProvider` / `GeminiProvider` (`AI_PROVIDER=stub` or key → `503 ai_not_configured`, never fake success); Evidence over credentials with the Verification Gate (`evidence_required`); GitHub repo check client (timeouts 8000/6000 ms); 5 test suites (helm 4, keel 5, foundry 8, evidence 6, spine 4 = 27 tests) on real `shipyards_test` with real HTTP, stub AI and fake GitHub; bench script; `platform/README.md` and `platform/docs/ARCHITECTURE.md` (D1–D15).
- **Verified:** `npm test` — 5 suites, 27 tests pass (recorded in `platform/README.md`; last full run earlier, not re-run during docs Batches 4–5); bench 2026-12-26 — 8 endpoints all inside targets with zero errors (health 2653 rps / 12 ms, me 3717 / 8, yards list 1648 / 15, yard detail 1683 / 13, logbook 1806 / 13, approvals 3168 / 9, create deliverable 1326 / 25, draft run stub 686 / 41; targets reads p97.5 < 20 ms, mutations < 50 ms; exits non-zero on miss); real-process smoke (`tsx src/index.ts` on `:4100`, no AI key, live network): health, register, org, yard, deliverable, stage, transitions — gate refuses `verified` with `evidence_required`, agent run → `503 ai_not_configured`, live GitHub check of `expressjs/express` → `live on master · 43fca52`, logbook trail read, logout → 401, SIGTERM graceful shutdown; `tsc --noEmit` exit 0 (2026-12-26).
- **Not verified:** a real Gemini call (no `GEMINI_API_KEY`); a GitHub check with `GITHUB_TOKEN` (private repo parity); more than one instance or any real network latency; any frontend client; no test for the 500 path, response headers, full permission matrix, or most rate-limit buckets (`docs/15-quality-verification.md` §7).
- **Stubbed:** none in the running product; tests use the explicit `StubProvider` and a fake GitHub fetch; `AI_PROVIDER=stub` is a real, explicit configuration, never a silent fallback (missing key = 503).
- **Review:** no independent review recorded in the repository.
- **Recorded:** `platform/README.md`; `platform/docs/ARCHITECTURE.md` (D1–D15, build order §10, open owner items §11); surfaced in `docs/04-system.md`, `docs/13-backend-api.md`, `docs/14-data-security.md`, `docs/15-quality-verification.md` §4.
- **For the owner:** `GEMINI_API_KEY` and optional `GITHUB_TOKEN` to close the two live-provider gaps (OD-117); a deployment target with managed PostgreSQL (OD-103, OD-109); three recorded claims in `platform/docs/ARCHITECTURE.md` predate the code — cookies (D4 → OD-82), 24 h idempotency window (D7 → OD-91), `userId` in request logs (§7 → OD-98).

---

### Before platform — legacy prototypes (not an increment)

`work/`, `work-new/`, `work-7pm/` and the three `shipyards-dec-*.zip` snapshots predate the platform. They were not logged as increments, are untouched since, and are never a source of truth for behaviour. The only live descendant question is OD-11 (`web/` vs `work-7pm/`).

## 6. Running gaps — not verified, not built

Current as of 2026-12-26 after slice M1.1. Each line stays open until a newer entry proves it closed.

| Gap | State | Closes when | Decision |
|---|---|---|---|
| Real Gemini run | Not verified (no `GEMINI_API_KEY`) | A recorded run with `provider: gemini` | OD-117 |
| GitHub check with token | Not verified | A recorded private-repo check with `GITHUB_TOKEN` | OD-117 |
| `web/` console in a browser | **Partial (M1.1 verified auth/session on local HTTP, Chromium)**; Yard/Deliverables/Approvals/Evidence/Logbook/Members not walked; no `web/tests` | M1.2 spine walk + automated tests | OD-11, OD-85 |
| Platform multi-instance / real latency | Not verified (single process, local); M1.1 container bench missed p97.5 targets (0 errors) | Same-hardware re-bench + deploy bench | OD-103, OD-92 |
| Backend tests re-run | **Closed in M1.1** — `npm --prefix platform test` 28/28 pass (2026-12-26) | — | — |
| 500 path, headers, full role matrix, most rate-limit buckets untested | Not verified | Dedicated tests | OD-106 |
| CI, lint, coverage, console perf budgets, staging, flake policy, evidence archive | Do not exist | Roadmap M1 slice 1.4 + gate P | OD-118–OD-124 |
| Security posture (TLS, CORS, backups, secret manager, scanning) | Same-origin cookie + CSRF (D16) built & verified on local HTTP; TLS/CORS/backups/secrets/scanning still unbuilt | Gate P closed | OD-101, OD-109–OD-111, OD-116 |
| Real retention/deletion/erasure path | Does not exist; `events` append-only | Design + implementation | OD-112 |
| Independent review of any slice or doc batch | Not recorded | Review model decided; first review recorded | OD-125 |
| Owner acceptance of the docs set | No explicit accept/redirect recorded after Batch 5; owner moved on to "build next" and the first prompt | Owner review note | — |
| `platform/docs/ARCHITECTURE.md` stale claims (D7 24 h, §7 `userId`) | D4 cookie line updated in M1.1; D7 and §7 left untouched | Owner or a delegated fix | OD-91, OD-98 |

## 7. Owner checkpoints and acceptance

Recorded owner responses to date (verbatim paraphrases of the GO messages). Formal accept/redirect/reject per artifact is not yet recorded elsewhere — this table is where it goes (`docs/15-quality-verification.md` §12, OD-126).

| Date | Checkpoint / artifact | Owner response | Outcome recorded |
|---|---|---|---|
| 2026-12-26 | After docs Batch 1 (README, references, 00, 01, 03) | "start batch 2 okay" — GO to proceed | Proceeded; no redirect recorded |
| 2026-12-26 | After docs Batch 2 (02, 04) | "start batch 3 okay" — GO to proceed | Proceeded; no redirect recorded |
| 2026-12-26 | After docs Batch 3 (05–10) | "start batch 4 okay" — GO to proceed | Proceeded; no redirect recorded |
| 2026-12-26 | After docs Batch 4 (11–15) | "start batch 5 okay" — GO to proceed | Proceeded; no redirect recorded |
| 2026-12-26 | After docs Batch 5 (16–18) | "build next" / "please give mee first prompt" | Proceeded to the M0 gate questions and the M1.1 prompt; no redirect recorded |
| 2026-12-26 | M0 gate questions OD-127, OD-11, OD-3, OD-82 | "No preference" on all four — delegated | Recommended options recorded: order as written; finish `web/`; full built-spine walk; `HttpOnly` cookie + CSRF (D16) |
| — | M0 gate remaining (OD-1, OD-2, OD-128, OD-129, OD-130) | Not yet asked | — |

## 8. Known limits of this log

- **Pre-platform history is not reconstructed.** Prototypes and the earlier sessions' chat are not a record here; the docs set is the durable memory.
- **Entries for Batches 1–3 record file sets and proof kinds more briefly than later ones** — they were written retroactively in Batch 5 from the batch reports and the docs on disk.
- **Line counts** are as of the entry's date; later truth-fix edits change them, and the entries are not rewritten (INV-LOG-4).
- **A log entry is not a review.** "Review: not recorded" means exactly that — an increment can be logged with proof and still lack its independent review (R2).
