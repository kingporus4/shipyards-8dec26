# 18 — Build Log: Every Increment, What It Shipped, How It Was Proven

> **Orientation.** *The running record of what actually happened on ShipYards: every increment, what it shipped, the proof produced, what remained unverified, and what the owner needed to decide.* **Newest first; add new entries directly below §5's heading.** Facts come from the repository and recorded command output, not memory (R1, R7). Pre-platform prototypes (`work/`, `work-new/`, `work-7pm/`, the zips) have no increment record here — they are legacy, not a foundation. This file is the truth source that `docs/15-quality-verification.md` §4 points to and `docs/16-roadmap.md` §4 summarises. Status as of 2026-12-27: 14 recorded increments (one backend spine, one frontend attempt, five docs batches, one docs consistency pass, one M0 gate record, M1.1 session-in-the-browser, M1.2 full built-spine walk, M1.3 live providers + M1.2 carry-over fixes, M1.4 proof harness + M1.3 minor fixes, M1.5 first design checkpoint); the legacy prototypes are noted as not-an-increment.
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

### 2026-12-27 — m1.5-design-checkpoint · First design checkpoint (visual review pack for OD-73)

- **Slice:** roadmap slice M1.5 — produce a complete, ordered screenshot gallery of the ShipYards console against the real local stack (`AI_PROVIDER=stub`, fresh DB, no product code changes) so the owner can review the visual identity (`OD-73`) and screen states against `docs/11-design-system.md` (§3–§8, §12–§13) and `docs/12-frontend.md`.
- **Built:** no code changes in `platform/` or `web/`. Artifacts added: `docs/evidence/m1-5/` (34 screenshots, 3.0 MB total, numbered `01`–`24` and `26`–`35`), `docs/evidence/m1-5/INDEX.md`, and `reports/m1-5-design-checkpoint.md`.
- **Verified:** real stack run against fresh embedded PostgreSQL 17 (`shipyards_m15`, `0001_init.sql`), `platform` on `:4100` (`AI_PROVIDER=stub`, no `GEMINI_API_KEY` / `GITHUB_TOKEN`), `web` on `:5173`, headless Chromium. Every captured state reached through the real UI with no mocked data, including public GitHub check (`expressjs/express`), `409` stale-tab conflict, `403` downgraded-member refusal, `404` unknown yard & route, and `:4100`-stopped sign-in screen. Visual deviations documented in `docs/evidence/m1-5/INDEX.md` (hardcoded hex/HSL tokens, `"live"` snapshot wording, `"npm run dev"` dev copy, mobile tab clipping, dim `404` route, `Verified` stepper node `4`, `Edit contract` visible on closed deliverable, `ErrorState` ref separator, semantic color tension, stale `BUILDER` chip during `403`). Internal codenames confirmed absent from rendered UI copy.
- **Not verified:** Logbook pagination (`Load older entries`, `PAGE_SIZE = 50` — walk produced 24 events); authenticated `/app` network-error `ErrorState` card (`31-` covers `/signin` with `:4100` stopped); automated WCAG contrast measurements, reduced-motion, and 200% zoom (`docs/11-design-system.md` §12). Note: `07-overview-mobile-drawer-closed.png` and `33-mobile-overview.png` capture the same `390×844` state.
- **Stubbed:** `AI_PROVIDER=stub` for agent draft/audit runs (no API keys used).
- **Review:** gallery review 2026-12-27 (reviewer agent, Qoder) — no blockers: dark obsidian identity coherent across the 34 screenshots, deviations from `docs/11-design-system.md` documented honestly in `INDEX.md`; recommended accept of OD-73 with the polish list carried to M2. **Independent archive audit of M1.3–M1.5, 2026-12-27** (Mac host, fresh embedded PostgreSQL, exported archive extracted to `/tmp`): confirmed no code changes in M1.5 (diff vs `da1e64d` equals the M1.3+M1.4 reported files) and `.github/workflows/ci.yml` parses (1 job `verify`, 11 steps) with env parity (`TEST_DATABASE_URL`, `BENCH_DATABASE_URL`); `node scripts/check-docs.mjs` PASS (22 files, 733 doc refs, 408 section refs, 195 status tags); `platform` and `web` typecheck exit 0; `npm --prefix platform test` 28/28; `npm --prefix web test` 13/13; strict `npm --prefix platform run bench` exit 0, 8/8 PASS, 0 errors (p97.5: health 9.0, me 8.0, yards list 14.0, yard detail 14.0, logbook 14.0, approvals 8.0, create deliverable 24.0, draft agent run 32.0 ms); full Playwright spine walk passed (register → org → yard → Draft with AI on `stub` → approve → `Start executing` via `Enter` with focus kept inside `#deliverable-detail` → `checks_passing` verify disabled → audit `needs-work` → 3 stages → audit `pass` → stale-tab `Verify deliverable` → toast with server message + `version_conflict · ref 2d40b90c` → verify → reload persisted → live GitHub check `expressjs/express` recorded → Logbook UI 19 == API 19 → `sy_csrf` only, empty `localStorage`/`sessionStorage` → `390×844` drawer closes on the active Yard link); only non-2xx responses were the 2 expected `401 /api/v1/me` boot probes. Not re-verified: live Gemini and GitHub-with-token (no keys in this audit), CI on GitHub Actions (needs push).
- **Recorded:** `docs/evidence/m1-5/INDEX.md`; `reports/m1-5-design-checkpoint.md`; `docs/17-decisions.md` (OD-73 decided 2026-12-27: owner accepted — 9/130 decided); `docs/18-build-log.md` (this entry + §6 + §7).
- **For the owner:** none — OD-73 was accepted on 2026-12-27 and the non-blocking polish list in `docs/evidence/m1-5/INDEX.md` is carried into M2; one push runs CI on GitHub and closes M1.

---

### 2026-12-27 — m1.4-proof-harness · Proof harness (CI workflow, docs check, web tests, Linux `db.ts`, bench smoke mode) + M1.3 minor console fixes

- **Slice:** roadmap slice M1.4 — close M1.3's three minor console findings (`409` toast server message, focus survival across status advances, mobile drawer close on active link) and build the first automated proof harness: `.github/workflows/ci.yml` (scoped to `platform/`, `web/`, `docs/`, `scripts/check-docs.mjs`), platform-aware `platform/scripts/db.ts`, `BENCH_MODE=smoke` in `platform/scripts/bench.ts`, zero-dependency `scripts/check-docs.mjs`, first console tests under `web/tests/`, and builder-default decisions for OD-85, OD-108, OD-118, OD-120.
- **Built:** `web/src/components/ui/Button.tsx` (optional React 19 `ref` forwarding); `web/src/features/yard/DeliverableDetail.tsx` (`409` toast shows server `e.message` + `code · ref`, deliberate focus restoration to next primary button / audit button / gate heading / verified banner); `web/src/features/shell/AppShell.tsx` (`onNavigate` closes mobile drawer on any nav link click including active links); `platform/scripts/db.ts` (`resolvePgCtl()` replaces hardcoded `darwin-x64` path); `platform/scripts/bench.ts` (`BENCH_MODE=smoke` checks `0` errors / `0` non-2xx while host `strict` remains latency gate); `scripts/check-docs.mjs` (zero-dependency doc/section/status-tag checker); `web/tests/session.test.ts` (4 tests), `web/tests/api.test.ts` (5 tests), `web/tests/deliverables-tab.test.ts` (4 SSR render tests); `.github/workflows/ci.yml` (Node 22, Postgres 17 service, full gate chain); 4 screenshots under `docs/evidence/m1-4/`.
- **Verified:** local replica of every CI step against real embedded PostgreSQL 17 on `linux-x64` (`db:start` → `db:status` exit 0 → `db:migrate` exit 0 → `db:stop` exit 0): `node scripts/check-docs.mjs` exit 0 (22 files, 720 doc refs, 408 section refs, 190 status tags); `npm --prefix platform run typecheck` exit 0; `npm --prefix web run typecheck` exit 0; `npm --prefix web test` exit 0 (3 suites, 13/13 pass); `npm --prefix platform test` exit 0 (5 suites, 28/28 pass, 15 852.40 ms); `BENCH_MODE=smoke BENCH_CONNECTIONS=8 BENCH_DURATION=2 npm --prefix platform run bench` exit 0 (0 errors, 0 non-2xx across 8 endpoints). Deliberately broken gates verified and reverted: type error exit 2 (`TS2322`), failing web assertion exit 1 (`AssertionError`), docs check missing file / broken `§99` / bad status tag `` `built · done` `` each exit 1. Part A browser checks in headless Chromium `155.0.8059.12` against `:5173` + `:4100` (`AI_PROVIDER=stub`, fresh DB `shipyards_m14`): `409` toast displays exact server message (`The deliverable was modified by someone else. Reload and retry.`) + `version_conflict · ref 9d961257` and reloads to `v4`; keyboard focus stays inside `#deliverable-detail` on `Enter` transitions (`Start executing` → `Move to checks passing` → `Run audit`, `tab2` verify → verified banner `DIV`, `Tab` stays inside panel); `390×844` mobile drawer closes on active Yard link click (`drawerStillOpen: 0`); stores `sy_csrf` only, empty web storage; 0 unexpected non-2xx (1 expected `409`).
- **Not verified:** CI execution on GitHub Actions remote runner (no git repo, no push access, no `gh` CLI, no `GITHUB_TOKEN`); YAML schema validation of `.github/workflows/ci.yml` (`yaml` Python module and `ruby` not installed in container); private-repo GitHub check (`GITHUB_TOKEN` absent, OD-117 still open); lint/format (deferred, OD-120); remaining unwalked console screens (Members, org-wide Approvals, contract edit, rejection, reviewer role refusal, Logbook pagination); production build & HTTPS deployment.
- **Stubbed:** `AI_PROVIDER=stub` for platform tests, bench smoke, and M1.4 Part A browser walk (live Gemini was verified in M1.3); fake GitHub fetch inside `platform/tests/helpers.ts`.
- **Review:** report-only review 2026-12-27 (reviewer agent, Qoder; code and docs not yet pushed to the repository, so judged from the report): honest and consistent — the failing-gate demos, bench smoke numbers and 13 web tests matched the report; not blockers. Independent re-run on the exported archive 2026-12-27 (with M1.5 review above): docs check PASS, both typechecks exit 0, 28/28 platform tests, 13/13 web tests, strict bench 8/8 PASS on the Mac host, and `.github/workflows/ci.yml` parses with 1 job `verify` / 11 steps and matching `TEST_DATABASE_URL` / `BENCH_DATABASE_URL` on port 5432. CI on GitHub Actions itself still not run (no push access from the builder workspace).
- **Recorded:** `docs/17-decisions.md` (OD-85, OD-108, OD-118, OD-120 decided as builder defaults; 8/130 decided); `docs/15-quality-verification.md` (INV-QV-3, §4, §5, §7, §12); `docs/12-frontend.md` (§8, §12, §13); `docs/13-backend-api.md` (§8, §13); `docs/18-build-log.md` (this entry + §6).
- **For the owner:** push `.github/workflows/ci.yml`, `scripts/check-docs.mjs`, `platform/`, `web/`, and `docs/` to GitHub to run CI remotely; confirm or redirect builder defaults OD-85, OD-108, OD-118, OD-120; provide `GITHUB_TOKEN` to close private-repo parity (OD-117).

---

### 2026-12-27 — m1.3-live-providers · Live Gemini proof + M1.2 carry-over UI fixes and browser checks (`GITHUB_TOKEN` absent)

- **Slice:** roadmap slice M1.3 — run real Gemini (`AI_PROVIDER=gemini`, `gemini-3.1-flash-lite`) `draft-deliverable` and `audit-deliverable` calls through the console UI, check GitHub token parity (blocked: `GITHUB_TOKEN` absent), fix error toast `code · ref <8>` formatting across console views (INV-FE-4), 1-index deliverable labels, update `EvidenceTab` GitHub-check copy, and complete the three browser checks missing from M1.2 (UI refusal toast, keyboard-only pass, narrow viewport drawer, end-of-walk reload).
- **Built:**
  - `web/src/lib/describe.ts` — added `errorMeta(err: { code: string; requestId?: string | null }): string` returning `${code}${requestId ? ` · ref ${requestId.slice(0, 8)}` : ''}`.
  - `web/src/state/toast.tsx` — added optional `meta?: string` field/param to `ToastItem`, `ToastApi`, `push`, and `error`; rendered monospace `toast.meta` line inside `ToastCard`.
  - `web/src/features/yard/DeliverableDetail.tsx` — passed `errorMeta(e)` on all 4 `advance()` error toast branches (`evidence_required` now uses `e.message` directly) and `runAudit()` catch; changed header label from 0-indexed `Deliverable 00` to 1-indexed `Deliverable 01`.
  - `web/src/features/yard/DeliverablesTab.tsx` — changed list label from `#00 · vN` to `#01 · vN`.
  - `web/src/features/yard/EvidenceTab.tsx` — passed `errorMeta(e2)` in `toast.error`; updated description copy to cover public repositories or private ones when the server token has access.
  - `web/src/features/yard/ApprovalsTab.tsx`, `web/src/features/yard/LogbookTab.tsx`, `web/src/features/members/MembersPage.tsx` — passed `errorMeta(...)` on remaining error toasts.
- **Verified:**
  - `npm --prefix platform run typecheck` → exit 0.
  - `npm --prefix web run typecheck` → exit 0.
  - `npm --prefix platform test` → 5 suites, 28 tests, 28 pass, 0 fail (14 981.38 ms).
  - `npm --prefix platform run bench` (shared container CPU, 16 conns, 4 s each, stub AI) → exit 1 with 0 errors / 0 non-2xx / 0 timeouts / 0 resets (`GET health` p97.5=28.0 ms, `GET me`=20.0 ms PASS, `GET yards list`=40.0 ms, `GET yard detail`=59.0 ms [worst read], `GET logbook page`=35.0 ms, `GET approvals list`=19.0 ms PASS, `POST create deliverable`=50.0 ms PASS, `POST draft agent run`=62.0 ms [worst mutation]). Host baseline PASS (2026-12-27) stands unchanged.
  - Live Gemini runs via console UI (`HeadlessChrome/155.0.8059.12`, `:5173` + `:4100`, fresh DB `shipyards_m13`, `provider: 'gemini'`, `model: 'gemini-3.1-flash-lite'`):
    - Draft `5673b9b5-e105-4533-8b9c-e678cd956afb` (`solution-architect` / `draft-deliverable` / `succeeded` / 154 in, 239 out / 1.88 s) → pending approval `"Session Expiry Warning and Recovery Workflow"`, 5 stages; approved with note `"Approved for M1.3 live run"` → displayed `#01 · v1` and `Deliverable 01`.
    - Audit 1 `02993a04-b3e6-445e-9a90-7e3458075596` (`deliverable-auditor` / `audit-deliverable` / `succeeded` / 330 in, 106 out / 0.57 s) → `needs-work` (1/5 stages complete; flagged the exact 4 remaining stages as gaps).
    - Audit 2 `f03208b2-6109-4f9b-a4bc-f0d83f1ad9fa` (`deliverable-auditor` / `audit-deliverable` / `succeeded` / 330 in, 38 out / 0.44 s) → `pass` (5/5 stages complete; unlocked verification gate).
  - Public GitHub check without token (`github.tokenConfigured: false`): `expressjs/express` → `GitHub · live`, `isPrivate: false`, `master`, 69 917 stars, 296 open issues, commit `43fca52` (`lazerg`, Nov 2, 2026). Updated `EvidenceTab` copy confirmed visible.
  - Two-tab real UI refusal toast proof: Tab 1 verified Deliverable 01 (`v3 → v4`); Tab 0 (stale `v3`) clicked `Verify deliverable` → server `409 Conflict` → toast rendered `"Conflict — something changed"` / `"The deliverable changed since you loaded it. Showing the latest version."` / `"version_conflict · ref 691e3467"`, and Tab 0 reloaded to `#01 · v4` `Verified`.
  - Keyboard-only pass (`Tab` / `Shift+Tab` / `Enter` / `Space` / `Escape`): all tested controls had visible `2px solid` focus ring; toggled stage 5 via `Space`, activated `Start executing` and `Move to checks passing` and `Run audit` via `Enter`, opened `Draft with AI` dialog via `Enter` (auto-focused `TEXTAREA`) and closed with `Escape`. Minor finding: clicking `Start executing` via `Enter` drops focus to `BODY` while the button remounts/disables during transition.
  - Narrow viewport (`390×844`): opened mobile drawer (`Open navigation`), rendered cleanly, closed via `Close navigation` and on navigating to `/app` (`Overview`). Minor finding: clicking the already-active Yard link does not close the drawer (`useEffect([path])` in `AppShell.tsx:51-53` fires only on path change).
  - End-of-walk reload: hard reload preserved `#01 · v4`, `Verified`, `5/5` stages, `100%`, `Evidence 3` (`2 records` linked), and Logbook `21/21` (`UI === API`).
  - Stores: `document.cookie` names `["sy_csrf"]`; `localStorage` `[]`; `sessionStorage` `[]`.
  - Network/console: 0 unexpected non-2xx; expected console entries only (2× `401` `/api/v1/me` boot probe, 1× intentional `409` `/status` refusal). API log key hygiene: 0 key, cookie, CSRF, or bearer leaks.
  - Screenshots: `docs/evidence/m1-3/01-register-onboarding.png` through `13-logbook.png` (13 captures, 29 KB–99 KB each).
- **Not verified:** private-repo GitHub check with `GITHUB_TOKEN` (**BLOCKED — `GITHUB_TOKEN` absent**, `github.tokenConfigured: false`); `Members` screen, org-wide `/app/approvals`, `New Deliverable` dialog, contract edit, approval rejection, viewer/reviewer role refusals, Logbook pagination beyond 21 events; `web/tests` (directory does not exist); production HTTPS/TLS; browsers other than headless Chromium; same-hardware bench re-run.
- **Stubbed:** none (real Gemini API and real public GitHub API; private-repo check blocked on missing `GITHUB_TOKEN`).
- **Review:** report-only review 2026-12-27 (reviewer agent, Qoder; code and docs not yet pushed, judged from the report): live Gemini item met (`gemini-3.1-flash-lite` draft + two audits recorded), public GitHub check met, private-repo check blocked and recorded honestly (OD-117 open), 28/28 tests. Notes: the stale-tab `409` toast showed the friendly description rather than the server message (aligned in M1.4); keyboard focus dropped to `BODY` on status-advance remount and the mobile drawer stayed open on clicking the active Yard link (both fixed in M1.4). Not independently re-run for this slice; the archive audit of 2026-12-27 re-ran the code (stub AI; live Gemini was not re-run — no key in the reviewer session).
- **Recorded:** `docs/12-frontend.md`, `docs/15-quality-verification.md`, and this entry. review M1.1–M1.3 (no independent review recorded); optionally decide on the two minor UX findings (focus drop on status-advance remount; mobile drawer staying open when clicking the active Yard link).

---

### 2026-12-26 — m1.2-the-walk · Full built-spine browser walk in Chromium (`AI_PROVIDER=stub`, live GitHub check)

- **Slice:** roadmap slice M1.2 — walk the full built spine in headless Chromium against `web` (`:5173`) + `platform` (`:4100`, `AI_PROVIDER=stub`, `GEMINI_API_KEY=""`) + fresh PostgreSQL 17 database (`shipyards_m12`): register → org → Yard → AI draft → approval → lifecycle transitions → `evidence_required` refusal → audit (`needs-work`) → stages → audit (`pass`) → GitHub evidence check → verified → Logbook.
- **Built:** no code changes (`platform/` and `web/` walked as built after M1.1; docs updated only).
- **Verified:**
  - `npm --prefix platform run typecheck` → exit 0.
  - `npm --prefix web run typecheck` → exit 0.
  - `npm --prefix platform test` → 5 suites, 28 tests, 28 pass, 0 fail (14 829.95 ms).
  - `npm --prefix platform run bench` (shared container CPU, 16 conns, 4 s each, stub AI) → exit 1 with 0 errors / 0 non-2xx / 0 timeouts / 0 resets (`GET health` p97.5=29.0 ms, `GET me`=21.0 ms, `GET yards list`=31.0 ms, `GET yard detail`=32.0 ms [worst read], `GET logbook page`=31.0 ms, `GET approvals list`=26.0 ms, `POST create deliverable`=63.0 ms, `POST draft agent run`=88.0 ms [worst mutation]); host baseline remains PASS (2026-12-27) — do not treat container CPU numbers as a regression.
  - Browser walk (`playwright-cli`, `HeadlessChrome/155.0.8059.12` against `:5173` + `:4100`, fresh DB `shipyards_m12`): registered `Maya Chen` → created org `Northwind Labs` → created Yard `Core Platform` (`/app/yards/9ba54ac3-a04d-4fd9-a331-0db4023db142`) → drafted deliverable with AI (`Draft: Add cookie-safe session refresh`, run `2d2e4dca`, pending approval `1`, deliverables `0`) → approved with note `Approved for M1.2 walk` (moved to `Decided`, deliverables `1`, status `Scoped`) → advanced `Scoped → Executing → Checks passing` (`v3`, gate `Waiting for evidence`, `Verify deliverable` button disabled with `title="Needs passing evidence first"`) → proved `422 evidence_required` via cookie+CSRF `POST /api/v1/deliverables/689fb21b-92b9-456d-b3f3-deb9cc0d168b/status` (`ref 8feca459`, message `"A deliverable can only be verified with passing audit evidence or a manual sign-off."`, status unchanged `checks_passing` v3) → ran audit with 0/3 stages (`Audit · needs work`, 3 gaps, gate remained closed) → completed 3/3 stages (100% momentum) → ran audit again (`Audit · pass`, gate `Satisfied`, button enabled) → checked GitHub repo `expressjs/express` (`GitHub · live`, `master`, 69 916 stars, 296 open issues, commit `43fca52`) → verified deliverable (`Verified`, `v4`, closed gate banner) → Logbook UI listed 19 events matching `GET /api/v1/yards/:id/logbook?limit=100` (`events.length === 19`, `nextBefore: null`).
  - Stores at end of walk: `document.cookie` names `["sy_csrf"]` (`sy_session` absent — HttpOnly); `localStorage` `[]`; `sessionStorage` `[]`.
  - Network/console: 0 unexpected non-2xx; 3 expected console errors (2× `401` boot probe on `/api/v1/me` from React StrictMode while signed out; 1× intentional `422` refusal probe on `/status`).
  - Screenshots (builder workspace at `.playwright-cli/` — not present in this repository): `m12-01-register-onboarding.png` through `m12-10-logbook.png` (10 captures; Overview right after org creation and Logbook below-the-fold not captured separately).
- **Not verified:** UI refusal toast showing `code` + `ref` on `evidence_required` (and sibling `409` / `invalid_transition` / default branches in `DeliverableDetail.tsx:79-88`); keyboard-only pass; narrow-viewport/mobile drawer state; reload persistence at end of walk; real Gemini provider (`AI_PROVIDER=stub`, no `GEMINI_API_KEY`); GitHub check with `GITHUB_TOKEN` (private repos); Members page and org-wide `/app/approvals`; New Deliverable dialog; contract edit / `409` conflict path; approval rejection path; viewer/reviewer role refusals in UI; Logbook pagination beyond 19 events; production HTTPS / TLS (`COOKIE_SECURE=auto` on local HTTP); browsers other than headless Chromium; automated `web/tests` (directory does not exist).
- **Stubbed:** `AI_PROVIDER=stub` (`stub · stub-1`) for draft and audit agent runs. GitHub check (`expressjs/express`) ran live against GitHub API without a token.
- **Review:** report-only review 2026-12-27 (reviewer agent, Qoder — the builder workspace was not pushed to this repository, so the walk was judged from the builder's report and its internal consistency: 19 events vs API, timestamps, expected non-2xx, stores, and two code claims matched against source): **no blocker to the walk**; should-fix carried to M1.3 and closed there — the UI refusal toast lacked `code` + `ref` (the slice's written "refusal shown in the UI with error code and request id" was met only at the HTTP/DOM level), and the keyboard-only pass, narrow-viewport/mobile-drawer state and end-of-walk reload were required but not verified. Not independently re-run at the time.
- **Recorded:** `docs/12-frontend.md`, `docs/15-quality-verification.md`, and this entry — merged on top of the 2026-12-27 M1.1 review state (host bench PASS row kept; container bench noted as container CPU). Minor UI gaps identified and carried to M1.3: (1) `web/src/features/yard/DeliverableDetail.tsx:79-88` drops `e.code` and `ref ${e.requestId.slice(0,8)}` on `evidence_required`, `409`, `invalid_transition`, and default toasts; (2) deliverable position displays 0-indexed (`#00` / `Deliverable 00`).
- **For the owner:** OD-117 and provider keys answered for M1.3; OD-1, OD-2, OD-128, OD-129, OD-130 remain open.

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
  - Real-browser walk (`playwright-cli`, headless Chromium against `web` on `:5173` + `platform` on `:4100` + Postgres on `:54329`): seeded `localStorage['shipyards.session.v1']` wiped on boot; `/register` created `m1-founder@shipyards.local` → landed on `/onboarding`; onboarding created `Northwind Labs` (CSRF-protected `POST /api/v1/orgs`) → landed on `/app`; reload kept `Maya Chen` signed in; `document.cookie` had `sy_csrf` and NOT `sy_session`; `localStorage` and `sessionStorage` empty; sign out cleared cookies and navigating to `/app` redirected to `/signin`; `fetch('/api/v1/me', {credentials:'same-origin'})` returned `401` (`unauthenticated`, no user data); wrong-password login rendered `Email or password is incorrect.` / `invalid_credentials · ref 92a4e699` and stayed signed out; correct password signed back in to `/app`. Screenshots were saved in the builder container as `.playwright-cli/m1-01-register-onboarding.png` through `m1-06-signed-in-again.png`; in this repository the six PNGs are under `.aistudio/artifacts/brain/ca19f95b-a0fd-48d2-9631-770a97cf48e5/.tempmediaStorage/`.
  - `npm --prefix platform run bench` (re-run on container CPU, 16 connections, 4 s each, stub AI) → exited 1 with **0 errors and 0 non-2xx responses** across all 8 endpoints (`health` p97.5=34.0 ms, `me`=25.0 ms, `yards list`=38.0 ms, `yard detail`=35.0 ms, `logbook page`=33.0 ms, `approvals list`=28.0 ms, `create deliverable`=62.0 ms, `draft agent run`=67.0 ms); even unauthenticated `health` exceeded 20 ms and was slower than `me`, showing container CPU baseline rather than auth overhead. **Host re-run 2026-12-27 (independent review, same code):** `npm --prefix platform run bench` on the Mac host → exit 0, all 8 PASS (`health` 8.0 ms, `me` 8.0 ms, `yards list` 12.0 ms, `yard detail` 13.0 ms, `logbook page` 14.0 ms, `approvals list` 9.0 ms, `create deliverable` 21.0 ms, `draft agent run` 30.0 ms; 0 errors) — the misses were container CPU, not the slice.
- **Not verified:** production HTTPS/TLS termination (`Secure` flag verified via `X-Forwarded-Proto: https` header in automated test only); cross-origin CORS (not built); browsers other than headless Chromium; the remaining console screens (Yard, Deliverables, AI draft, Approvals, Evidence, Logbook, Members — slice M1.2); automated `web/tests` (directory does not exist).
- **Stubbed:** none.
- **Review:** independently reviewed 2026-12-27 (reviewer agent, Qoder) — **no blockers**. Re-verified on the Mac host against a fresh clone and a fresh database: both typechecks exit 0; `npm --prefix platform test` 28/28 pass; `npm --prefix platform run bench` exit 0 with all 8 endpoints passing (table in `docs/13-backend-api.md` §13); a fresh headless-Chromium walk of the full flow passed (legacy `localStorage` session wiped on boot, register → `/onboarding`, org create → `/app`, cookie attributes `HttpOnly`/`SameSite=Lax`/`Path=/`/no `Secure` on HTTP, `document.cookie` exposes only `sy_csrf`, `localStorage`/`sessionStorage` empty, reload stays signed in, in-page `POST /api/v1/orgs` → 403 `csrf_invalid` without header and 201 with `x-csrf-token`, sign-out clears both cookies, `/app` signed-out → `/signin`, `GET /api/v1/me` → 401 `unauthenticated`, wrong-password alert shows message + code + `ref`, sign-in → `/app`); builder screenshots m1-01 and m1-05 inspected and genuine. Should-fix truth drift corrected in `docs/12-frontend.md` (×2), `docs/05-layer-1-helm-talent.md`, `docs/15-quality-verification.md` (INV-QV-3 evidence row, bench row), `docs/13-backend-api.md` §13, `docs/17-decisions.md` (D16 status) and this entry. Suggestions (not blockers, for M1.2 or owner): `activeOrgId` is in-memory only so the active organization resets to the first on reload — persist it (non-secret, e.g. `localStorage`) or select from the URL; `OnboardingPage` returns `null` while the boot `/me` loads (blank flash — use a spinner); `shouldUseSecureCookie` in `auto` mode trusts `X-Forwarded-Proto` from any client — restrict to a known proxy at production (OD-109); `platform/scripts/db.ts` hardcodes the `darwin-x64` Postgres binary path (breaks on Linux CI); the export commit also carries an unrelated root-level AI Studio app and `web/package-lock.json` `libc`-field churn — owner should decide whether those belong in the repository.
- **Recorded:** `docs/12-frontend.md`, `docs/13-backend-api.md`, `docs/14-data-security.md`, `docs/15-quality-verification.md`, `docs/17-decisions.md`, `platform/docs/ARCHITECTURE.md` (D4 line only), and this entry. Unrelated issues noticed and not fixed in M1.1: `platform/scripts/db.ts` hardcodes `@embedded-postgres/darwin-x64/native/bin` for `PG_BIN` (breaks `npm run db:stop` on Linux); `web/package.json` `test` script points to missing `web/tests`; sidebar bottom `AI gateway` label wraps onto 2 lines beside `gemini · gemini-3.1-flash-lite`; React StrictMode double-mounts the boot `/api/v1/me` probe in dev (two expected `401` console entries while signed out).
- **For the owner:** review the M1.1 review record above; answer OD-1, OD-2, OD-128, OD-129, OD-130 when ready; next slice is M1.2 (full built-spine browser walk).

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

Current as of 2026-12-27 after slice M1.5, the independent archive audit and owner acceptance of OD-73. Each line stays open until a newer entry proves it closed.

| Gap | State | Closes when | Decision |
|---|---|---|---|
| Real Gemini run | **Closed in M1.3** — `draft-deliverable` (`5673b9b5`) and `audit-deliverable` (`02993a04` `needs-work`, `f03208b2` `pass`) verified live with `provider: gemini`, `model: gemini-3.1-flash-lite` | — | OD-117 (partial; GitHub token open) |
| GitHub check with token | **Blocked / Not verified** — `GITHUB_TOKEN` absent (`tokenConfigured: false`); public repo `expressjs/express` verified live without token in M1.2 & M1.3 | A recorded private-repo check with `GITHUB_TOKEN` | OD-117 |
| `web/` console in a browser | **Partial (M1.1 auth/session; M1.2 stub spine; M1.3 live Gemini, toast `code · ref`, 1-indexed labels, `409` UI refusal toast, keyboard pass, `390×844` drawer, reload persistence; M1.4 `409` server message, focus survival across status advances, active-link drawer close, first `web/tests` 13/13; M1.5 gallery `docs/evidence/m1-5/` captures visual states of Members, org-wide Approvals, contract edit, rejection, 403 refusal, 404 and network error; archive audit 2026-12-27 re-walked the full spine on stub AI + live GitHub check, green)**; Members, org-wide Approvals, contract edit, reject/role-refusal UI paths and Logbook pagination not walked interactively | Remaining screens walked in browser | OD-11, OD-85 |
| Platform multi-instance / real latency | Not verified (single process, local); CI runs `BENCH_MODE=smoke` (0 errors / 0 non-2xx); host strict PASS baseline (2026-12-27) stands and was re-run on the archive 2026-12-27: 8/8 PASS, 0 errors | Same-hardware re-bench + deploy bench | OD-103, OD-92 |
| Backend tests re-run | **Closed in M1.1, re-run in M1.2, M1.3 & M1.4** — `npm --prefix platform test` 28/28 pass (2026-12-27) | — | — |
| 500 path, headers, full role matrix, most rate-limit buckets untested | Not verified | Dedicated tests | OD-106 |
| CI, docs check, console tests | **Built in M1.4; reviewer archive audit 2026-12-27 re-ran docs check (PASS, 22 files / 733 refs / 408 sections / 195 tags), typechecks, `web/tests` 13/13, `platform` tests 28/28, strict bench 8/8 and validated the workflow YAML (1 job `verify`, 11 steps) with env parity. GitHub Actions remote run not verified (pending owner push).** `scripts/check-docs.mjs`, `web/tests` (13/13), `.github/workflows/ci.yml` delivered | Push and green run on GitHub Actions | OD-85, OD-108, OD-118 |
| Lint, coverage, console perf budgets, staging, flake policy, evidence archive | Do not exist (lint deferred by OD-120; `docs/evidence/` holds M1.3/M1.4 screenshots) | Future slices + gate P | OD-119–OD-124 |
| Security posture (TLS, CORS, backups, secret manager, scanning) | Same-origin cookie + CSRF (D16) built & verified on local HTTP; TLS/CORS/backups/secrets/scanning still unbuilt | Gate P closed | OD-101, OD-109–OD-111, OD-116 |
| Real retention/deletion/erasure path | Does not exist; `events` append-only | Design + implementation | OD-112 |
| Independent review of any slice or doc batch | M1.1 independently reviewed 2026-12-27 (no blockers); M1.2–M1.4 reviewed from report only 2026-12-27; M1.5 gallery reviewed and the M1.3–M1.5 archive independently audited 2026-12-27 (all green, no blockers); the review model itself is still open | Review model decided (OD-125) | OD-125 |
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
| 2026-12-27 | Working agreement after M1.4 — "ship mode" | Asked for prompts only, one full independent audit per milestone on the exported archive; `GITHUB_TOKEN`/OD-117, lint and OD-1/2/125/128–130 parked | Adopted: no mid-stream review; builder reports to `reports/<slice>.md`; reviewer audits the archive once per milestone |
| 2026-12-27 | M1.5 design checkpoint — `docs/evidence/m1-5/` (OD-73) | "accept" | **OD-73 decided:** dark obsidian identity and screens as captured accepted; the non-blocking polish list in `docs/evidence/m1-5/INDEX.md` is carried into M2 |
| 2026-12-27 | Builder defaults OD-85, OD-108, OD-118, OD-120 | No redirect (owner accepted the M1.5 archive after the audit) | Recorded as decided; owner may still redirect |
| — | M0 gate remaining (OD-1, OD-2, OD-128, OD-129, OD-130) | Not yet asked | — |

## 8. Known limits of this log

- **Pre-platform history is not reconstructed.** Prototypes and the earlier sessions' chat are not a record here; the docs set is the durable memory.
- **Entries for Batches 1–3 record file sets and proof kinds more briefly than later ones** — they were written retroactively in Batch 5 from the batch reports and the docs on disk.
- **Line counts** are as of the entry's date; later truth-fix edits change them, and the entries are not rewritten (INV-LOG-4).
- **A log entry is not a review.** "Review: not recorded" means exactly that — an increment can be logged with proof and still lack its independent review (R2).
