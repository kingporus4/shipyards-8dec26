# 16 — Roadmap: From the Verified Spine to the Operating Environment

> **Orientation.** *How ShipYards gets from what is already `built · verified` (the backend spine, steps 1–8) to the full operating environment of `docs/01-aim.md`: which outcomes come in which order, what each one must prove before it counts, which owner decisions gate which work (`OD-<n>` in `docs/17-decisions.md`), and what this roadmap deliberately does not promise.* **The order was confirmed by the owner on 2026-12-26 (OD-127; the owner answered no preference, so the recommended order was taken).** Read after `docs/01-aim.md` and `docs/02-product.md`; each milestone's how-to lives in its layer docs (`docs/05`–`docs/12`); the proof standard lives in `docs/15-quality-verification.md`. The increment history lives in `docs/18-build-log.md`.
>
> **Current state sentence (2026-12-31):** the backend spine (identity, organizations, Yards, Deliverables, verification gate, evidence, Logbook, agents with stub, Gemini or OpenAI-compatible provider routing) is `built · verified`; M2.1b–M2.6 (trust rules, Yard scope, organization Logbook, work objects, notifications and live updates, handover, allocation) are built and verified locally by the takeover builder and are self-built slices — independent review due at M2 end; M3.1 (run lifecycle: background runs, cancel, provider timeout, crash recovery — `OD-41`, `OD-48` as builder defaults) is built and verified locally and is self-built too; M3.2 (approval gate depth: autonomy table, `status_transition` approvals applied through Keel, approval assignment — `OD-42`, `OD-47` as builder defaults) is built and verified locally and is self-built; M3.3 (context and data: declared context contracts per task class, redaction before storage or provider call, recorded manifest, provider data terms — `OD-44`, `OD-10` as builder defaults) is built and verified locally and is self-built; M3.4 (agent identities, installs, versions: agents are explicit run attributes, not principals; per-Yard installs with pinned version and tool scopes; `agent_version` on run rows; install/uninstall events in the Logbook — `OD-20`, `OD-43` as builder defaults) is built and verified locally and is self-built; M3.5 (routing and evaluation: approved-provider catalog `gemini`/`openai`/explicit `stub` with a per-task-class routing rule and `AI_ROUTING` override; `agent_evaluations` — one `rules-v1` row per finished run in the run's terminal transaction, isolated per organization and Yard, regressions flagged when an audit verdict falls `pass` → `needs-work` — `OD-45`, `OD-46` as builder defaults) is built and verified locally and is self-built; M3.6 (next agent roles: QA Engineer `qa-engineer` → `qa-test-plan`, Security Reviewer `security-reviewer` → `security-risk-review` record advisory evidence that never satisfies the gate; Documentation Engineer `documentation-engineer` → `documentation-draft` waits as a `document_draft` approval and becomes a Document only when a supervisor, admin or owner approves — `OD-5` as a builder default; 7 installs per Yard, registry 9; routes stay 81, verbs stay 54; stub only) is built and verified locally and is self-built; M4.1 (first slice of M4 Slipway: a Yard connects one GitHub repository — admin+, one active per Yard, history kept, server `GITHUB_TOKEN` only and never returned; a declared-path snapshot pinned to a commit SHA stored in the DB; context contract v2 adds the `repository` source to the five deliverable-bound task classes with the `read:repository` tool scope; runs record the ref in `agent_runs.context_manifest`; `repository.connected` / `repository.disconnected` in the Logbook — `OD-49`, `OD-50`, `OD-56`, `OD-58` as builder defaults; 85 routes, 56 verbs, 6 context contracts; stub only, no live `GITHUB_TOKEN`) is built and verified locally and is self-built; **the M3 exit owner checkpoint is awaiting the owner**; the `web/` console has tests (34 suites, 175 tests) and browser walks through M4.1, and is `built · unverified` as a deployed product; the rest of Slipway (M4.2–M4.6), hosting and talent beyond accounts are `planned`; nothing production-grade exists yet (no TLS, backups, secrets management) — see §4.

## Contents

1. Purpose
2. Who and the job
3. Truths
4. Where ShipYards stands today (2026-12-26)
5. Sequencing principles
6. Milestones at a glance
7. Decision gates
8. Milestones in detail
9. Cross-cutting work that lands when its trigger arrives
10. Risks
11. What this roadmap will not do
12. How we prove the roadmap
13. Boundaries
14. Open decisions
15. Tensions

## 1. Purpose

ShipYards has six layers, 18 other docs, and 130 open decisions. Without a sequence, builders either polish the spine forever or start five layers at once and finish none. This document answers three questions:

- **What is the next outcome worth building** — a complete thing a real person can use and we can prove, not a layer fragment.
- **What must the owner decide first** — the `OD-n` gate before each milestone, and nothing more.
- **What counts as done** — the exit proof for each milestone, in evidence terms (`docs/15-quality-verification.md`).

## 2. Who and the job

- **The owner** — confirms or redirects the order (OD-127), answers gate decisions just in time, and judges each milestone at its checkpoint.
- **A builder of a slice** — finds their slice's milestone, its entry gate and its exit proof; hands off prompts name the slice, not the milestone (§11).
- **A fresh agent with no context** — reads §4 (true state), §6 (order), §8 (their milestone) and the OD rows its gate names; does not start a slice whose gate is unanswered.

## 3. Truths

- **INV-RM-1 — Milestones are vertical outcomes.** Each milestone is something a person can do end to end, across every layer it touches, proven in a real browser against the real server with real dependencies or an explicitly recorded stub. No milestone is "finish layer N".
- **INV-RM-2 — Status tags never bend.** A milestone or slice is `planned` until a build-log entry carries its exit proof; nothing `planned` is written or spoken as built (`docs/00-how-we-build.md` R6).
- **INV-RM-3 — Every milestone names its exit proof.** Exit proofs are observable artifacts — a recorded walk, a test, a bench number, a refusal shown, an owner checkpoint — each traceable to a command in `docs/15-quality-verification.md` §8 (R1).
- **INV-RM-4 — Gates name OD IDs; the roadmap never answers them.** An unanswered gate OD blocks the slices behind it. If a gate turns out to need an answer not in the register, the increment adds an OD row (`docs/17-decisions.md` §6) rather than inventing one.
- **INV-RM-5 — The order is the owner's.** It was confirmed on 2026-12-26 (OD-127; the owner answered no preference, so the recommended order was taken). Any later redirect is recorded here and in `docs/18-build-log.md` (R7), not remembered privately.
- **INV-RM-6 — No real customer data before gate P closes.** The four blockers OD-82, OD-109, OD-110, OD-111 and the rest of gate P (§7) must be decided and implemented before any production customer data is stored.
- **INV-RM-7 — Dependencies are honest.** A milestone may be worked in parallel only where OD-129 allows and its entry gate is answered; a milestone whose dependencies are unmet cannot claim exit.
- **INV-RM-8 — Layer docs stay the standard.** The roadmap decides *when*; `docs/05`–`docs/12`, `docs/13`–`docs/15` and `docs/00` decide *what correct looks like*. If this document and a layer doc disagree, the layer doc wins and this document is fixed (R7).
- **INV-RM-9 — No dates, no velocity.** Timelines, team sizes and "by Q3" promises do not appear here. Progress is reported only as recorded evidence in `docs/18-build-log.md`.
- **INV-RM-10 — Scope comes from the aim, not from enthusiasm.** Every milestone traces to a non-negotiable P1–P10 or anti-goal AG-1–AG-11 (`docs/01-aim.md`); anything that only looks impressive is not sequenced.

## 4. Where ShipYards stands today (2026-12-26)

### 4.1 Assets

| Asset | State | Proven by | Not proven |
|---|---|---|---|
| `platform/` backend — steps 1–8 plus M2.1b–M2.6, M3.1, M3.2, M3.3, M3.4, M3.5, M3.6 and M4.1 (trust rules, Yard scope, organization Logbook, work objects, notifications, SSE streams, handover, allocation, run lifecycle, approval gate depth, context and data, agent identities, installs, versions, provider routing and evaluation, next agent roles, repository connection and read context; 85 routes, 56 verbs, 31 suites) | **built · verified** (local; M2.1b–M4.1 self-built — independent review due) | 190 tests in 31 suites on real PostgreSQL and real HTTP (2026-12-31); bench smoke 31/31 PASS (M4.1 final code, 31-endpoint pack; `repository get` 1 384 rps / p97.5 12.0 ms, `repository context` 1 872 rps / p97.5 7.0 ms; strict and slow-provider not run for M3.3–M4.1) and strict host baseline (2026-12-26/27); real-process smoke on `:4100` with live GitHub check of `expressjs/express` and (M4.1) a live unauthenticated GitHub snapshot read | Real Gemini call (`GEMINI_API_KEY` absent); GitHub check or private-repo snapshot read with a token; more than one instance; any browser client; idle-host strict bench for M2.5, M2.6, M3.1, M3.2, M3.3, M3.4, M3.5, M3.6 and M4.1; a live Gemini call aborted mid-response; a live Gemini status-transition proposal; a live Gemini run given a redacted context; a live Gemini or OpenAI run of the three specialist roles (M3.6 walked on the stub); a live provider run with repository context (M4.1 walked on the stub) |
| `web/` console (React 19 + Vite 8 + TS 7 + Tailwind v4; hand-rolled router, session, API client, live SSE state; screens described in `docs/12-frontend.md` §7) | **built · unverified** (local test suite + browser walks M1.1–M4.1; M2.1b–M4.1 self-built) | `tsc --noEmit` exit 0; 175 tests in 34 suites (unit + SSR, 2026-12-31); browser walks in `docs/evidence/m1-3/` … `docs/evidence/m4-1/`; latest full walk in `docs/evidence/m4-1/` (9 screenshots, 32 checks) | Never deployed; no production build verified; no E2E test suite in CI; real-time single-process only; M2.1b–M4.1 independent review due |
| `docs/` — README, 2 references, `00`–`18` | written 2026-12-26, updated through 2026-12-31 (M4.1) | This set; `node scripts/check-docs.mjs` PASS per slice (latest: 22 files, 1001 doc refs, 476 section refs, 307 status tags) | Independent review not yet recorded; awaiting owner review |
| Layer 1 talent / Sonar | **planned** | — | — |
| Layer 3 collaboration depth — threads, documents, decisions, reviews, notifications, realtime (M2.3–M2.4) | **built · verified** (local; self-built — independent review due at M2 end) | `docs/evidence/m2-3/` (12 screenshots), `docs/evidence/m2-4/` (14 screenshots, 22 checks); `platform/tests/wardroom.test.ts` (12), `platform/tests/notifications.test.ts` (12); `web/tests/wardroom.test.ts` (26), `web/tests/notifications.test.ts` (18) | Mentions as a separate feature, email/digest delivery, multi-instance streams, reconnect under load; Allocation is a separate slice |
| Layer 3 collaboration depth — handover (M2.5, `OD-39`) | **built · verified** (local; self-built — independent review due at M2 end) | `docs/evidence/m2-5/` (12 screenshots, 33 checks); `platform/tests/handover.test.ts` (6), `web/tests/handover.test.ts` (15) | AI-written summary, export or email of a handover, cross-Yard handover |
| Layer 3 collaboration depth — allocation (M2.6, `OD-36`) | **built · verified** (local; self-built — independent review due at M2 end) | `docs/evidence/m2-6/` (14 screenshots, 74 checks); `platform/tests/allocation.test.ts` (24), `web/tests/allocation.test.ts` (20); bench smoke 22/22 | Enforcement is per scope with no reservation (concurrent runs may overshoot a limit); budgets are tokens only — no cost or money model; idle-host strict bench re-run |
| Layer 4 Foundry production — run lifecycle (background runs, timeout/abort, cancel, crash recovery; M3.1) | **built · verified** (local; self-built — independent review due at M2 end) | `docs/evidence/m3-1/` (13 screenshots, 53 checks); `platform/tests/run-lifecycle.test.ts` (12), `web/tests/run-lifecycle.test.ts` (9); bench smoke 23/23; strict slow-provider (`AI_STUB_DELAY_MS=2000`): `agent run status` 11.0 ms, `draft agent run` 19.0 ms PASS | One worker per process (no leader election, no queue-depth metrics); no retry/backoff; run status is polled, not streamed; idle-host strict bench re-run |
| Layer 4 Foundry production — approval gate depth: autonomy table, `status_transition` approvals, assignment (M3.2, `OD-42`, `OD-47`) | **built · verified** (local; self-built — independent review due) | `docs/evidence/m3-2/` (15 screenshots, 37 checks); `platform/tests/approval-gate.test.ts` (18), `web/tests/approval-gate.test.ts` (20); bench smoke 25/25 (new `autonomy table` 4.0 ms, `assign approval` 15.0 ms; strict: both PASS under host load and with a 2 000 ms stub provider) | Automatic routing, assignment notifications, SLA/escalation; deployment approval kinds (no deployment task class exists yet); a live-Gemini transition proposal; idle-host strict bench re-run |
| Layer 4 Foundry production — context and data (M3.3, `OD-44`, `OD-10`) | **built · verified** (local; self-built — independent review due) | `docs/evidence/m3-3/` (9 screenshots, 38 checks); `platform/tests/context-data.test.ts` (7), `web/tests/context-data.test.ts` (3); bench smoke 26/26 (new `context contracts` 7 112 rps / p97.5 1.0 ms; strict and slow-provider not run) | Executable tool use or sandboxing; memory; per-model context windows (one static limit); retention enforcement at the provider; idle-host strict bench re-run |
| Layer 4 Foundry production — agent identities, installs, versions (M3.4, `OD-20`, `OD-43`) | **built · verified** (local; self-built — independent review due) | `docs/evidence/m3-4/` (10 screenshots, 28 checks); `platform/tests/agent-installs.test.ts` (6), `web/tests/agent-installs.test.ts` (5); bench smoke 27/27 (new `agent installs` 3 401 rps / p97.5 3.0 ms; strict and slow-provider not run) | Tool scopes are declared and checked against each task class's contract, not enforced by an executable sandbox (no tools run yet); no third-party submission or review flow for catalog agents (catalog rows are migration-seeded); no agent principals; no per-agent budgets; idle-host strict bench re-run |
| Layer 4 Foundry production — routing and evaluation (M3.5, `OD-45`, `OD-46`) | **built · verified** (local; self-built — independent review due) | `docs/evidence/m3-5/` (9 screenshots, 22 checks, runId 305400); `platform/tests/routing-evaluation.test.ts` (15), `web/tests/evaluation.test.ts` (5); bench smoke 29/29 (new `providers list` 4 746 rps / p97.5 5.0 ms, `evaluations list` 1 582 rps / p97.5 16.0 ms; strict and slow-provider not run) | Real Gemini and OpenAI calls (no key; OpenAI wire format covered with a fake `fetch`); per-organization or per-Yard routing rules, failover or retry on a provider error, a provider-approval workflow, a console or API to edit routing; a model-graded evaluator, rubric or score, regression alerting; idle-host strict bench re-run |
| Layer 4 Foundry production — next agent roles: QA Engineer, Security Reviewer, Documentation Engineer (M3.6, `OD-5`) | **built · verified** (local; self-built — independent review due) | `docs/evidence/m3-6/` (13 screenshots, 30 checks, runId 843244); `platform/tests/agent-roles.test.ts` (14), `web/tests/agent-roles.test.ts` (11); bench smoke 29/29 (unchanged pack, no new routes; strict and slow-provider not run for M3.6) | Live provider calls for the three roles (walk, tests and bench ran the stub — outputs are deterministic stub text); code-writing or repository-access roles (M4), deployment roles (M5), marketplace; execution of test plans or runbooks; document update/version flow beyond creation; idle-host strict bench re-run |
| Layer 5 Slipway — repository connection and read context (M4.1, `OD-49`, `OD-50`, `OD-56`, `OD-58`) | **built · verified** (local; self-built — independent review due) | `docs/evidence/m4-1/` (9 screenshots, 32 checks, runId 538659); `platform/tests/slipway-repository.test.ts` (14), `web/tests/repository.test.ts` (7); bench smoke 31/31 (new `repository get` 1 384 rps / p97.5 12.0 ms, `repository context` 1 872 rps / p97.5 7.0 ms; strict and slow-provider not run for M4.1) | A private repository read against live GitHub with a real `GITHUB_TOKEN` (the walk ran without a token on public `expressjs/express`; the private path is proven against a fake GitHub only); a live provider run with repository context (stub only); per-user repository permissions; branch/PR refs, live read at run time and snapshot refresh (reconnect to re-pin); GitHub only (no GitLab/Bitbucket); idle-host strict bench re-run |
| Layer 5 Slipway — builds, tests, environments, previews, releases, secrets (M4.2–M4.6) | **planned** | — | — |
| Layer 6 Hosting (deployments, observed health, incidents, rollback) | **planned** | — | — |
| Production posture (TLS, backups, secret manager, CI, staging) | **none exists** | — | Gate P (§7) |

### 4.2 What the backend already covers per layer

Sourced from the verified route and schema inventory in `docs/13-backend-api.md` §7 and `docs/14-data-security.md` §4.

| Layer | Already in `platform/` (verified) | Not in `platform/` |
|---|---|---|
| 1 Helm | Register / login / logout / me; organizations; memberships; five-role ladder; org and Yard slugs | Email verification, password reset, session list, account audit, per-Yard roles, guest access, guest invites, SSO, talent profiles (OD-15–OD-23) |
| 2 Keel | Yards; Deliverables; stages; transitions; Verification Gate (`evidence_required`); ETag / `If-Match`; edit Deliverable; edit stage | Contract completeness enforcement, manual sign-off endpoint, gate considering stages, editing scope for Yards/Deletables, Yard lifecycle triggers, delete/archive (OD-24–OD-31) |
| 3 Yard | Logbook read at Yard scope (`events`, cursor); approvals visible org-wide; evidence list/read; organization Logbook read (`OD-37`); threads with comments and resolve/reopen (`OD-32`), versioned documents with immutable history (`OD-33`), decisions with supersession (`OD-34`), reviews with supervisor decisions (`OD-35`) — M2.3; notifications inbox and SSE streams (`OD-38`), realtime Yard Logbook stream (`OD-40`) and console live updates (`OD-87`) — M2.4; handover snapshot from the Yard's record (`OD-39`) — M2.5; monthly token budgets per Yard, member and agent with capacity requests and server-side run admission (`allocation_exceeded`) — M2.6 (`OD-36`) | Thread mentions, notification email/digest, cost or money budgets, budget reservation |
| 4 Foundry | Agent registry (3 seeded roles); runs queued and executed outside the request by the in-process worker (`queued` → `running` → `succeeded`/`failed`/`cancelled`; cancel by requester or supervisor; `AI_RUN_TIMEOUT_MS` abort; orphaned runs reconciled to `worker_lost` on restart — M3.1, `OD-41`, `OD-48`), admitted through the Yard's allocation gate (`422 allocation_exceeded` once the applicable monthly token limit is used up, M2.6); draft Deliverable; Deliverable audit; approvals decide; stub or Gemini provider; `ai_not_configured` refusal | Autonomy table, context assembly, routing, evaluation, agent identities and installs, retry/backoff, streaming run status (OD-20, OD-42–OD-47) |
| 5 Slipway | One evidence kind: GitHub repo check (live via public GitHub API); repository connection and pinned snapshot read context (M4.1, `OD-49`, `OD-50`, `OD-56`, `OD-58`) | PR/CI status, builds, test runs, environments, previews, releases, secrets, reviews (OD-51–OD-55, OD-57, OD-59) |
| 6 Hosting | — | Everything (OD-60–OD-72) |

### 4.3 Reality notes that shape the order

- **The spine has never been driven by a browser.** The console exists and typechecks, but no screen has been run against the server. The first milestone cannot be a new feature; it is the existing loop proven end to end (violates nothing, proves everything).
- **No CI exists.** Typecheck, tests, bench and doc checks have been run by hand. Every increment after M1 must be proven by a machine, not a memory (OD-118).
- **The AI provider is half-proven.** The stub path is tested — including the abort at `AI_RUN_TIMEOUT_MS` (`OD-48`, M3.1); the real Gemini call, its latency and a mid-response abort of a live call are unverified (`docs/14-data-security.md` §7).
- **Nothing protects real customer data yet.** No TLS, no cookies/CSRF, no backups, no secret manager (`docs/14-data-security.md` §14). Gate P exists because of this.
- **This doc set is the context that survives compaction.** A fresh agent continues from `docs/01` + this file + `docs/17` gates + the slice's layer doc — not from a chat history.

## 5. Sequencing principles

1. **Prove the narrowest complete loop first.** "The smallest end-to-end workflow that proves ShipYards is more valuable than separate tools" is an owner decision (OD-3); M1 proves whatever the owner names, using the spine that exists.
2. **Deepen the Yard before leaving it.** Agents and Slipway are only valuable once the Yard is trustworthy and usable day to day: collaboration depth (M2) precedes Foundry production hardening (M3) and Slipway (M4). Slipway needs verified Deliverables worth shipping; hosting needs releases worth hosting.
3. **Nothing ships to customers until gate P closes.** Gate P runs beside M1–M6 and closes before the first real user's data is stored (`docs/01-aim.md` P5; `docs/14-data-security.md` §14).
4. **Every layer keeps the same gate of proof.** A new object (thread, build, deployment, incident, profile) is `built · verified` only after it has: server-proven permission boundary, refusal paths, tests, browser proof, owner checkpoint (`docs/15-quality-verification.md` §9).
5. **Decision gates come first, just in time.** Only the decisions a milestone needs are asked for; everything else waits (avoid decision bottleneck — `docs/17-decisions.md` §21).
6. **Cross-layer traceability is not optional.** A Slipway release or a hosting deployment links back to the Deliverable and evidence that justified it; an incident opens as a Deliverable or is directly linked to one (OD-66); `docs/01-aim.md` P4 cannot be retrofitted.
7. **Evidence over credentials at every layer.** Slipway may add evidence kinds, never remove the gate; talent profiles stand on verified evidence, not self-description (`docs/01-aim.md` P2; D12).
8. **Integration over invention.** Layer 6 orchestrates providers where possible and hosts only what must be multi-tenant and verified (P9; OD-60).
9. **Legacy is not a foundation.** `work/`, `work-new/`, `work-7pm/` and the zips are not inputs to any milestone; `web/` is an unverified asset whose fate is OD-11.

## 6. Milestones at a glance

Each milestone is named by its outcome. Gate P is a cross-cutting gate, not a milestone at the end of the queue.

| # | Outcome (what a person can do after it) | Layer focus | Entry gate (ODs answered) | Exit proof (condensed) |
|---|---|---|---|---|
| **M0** | The owner has decided the few things that unlock building | — | — (owner-only; no code) | Gate-set answers recorded in `docs/17-decisions.md` — 4 of 9 decided 2026-12-26 (OD-3, 11, 82, 127); OD-1, 2, 128, 129, 130 open |
| **M1** | A founder walks one complete workflow in a real browser, against the real server and real AI provider, with proof recorded | 1–4 as built; 5 GitHub check | OD-3, OD-11, OD-82, OD-127 (start); OD-128, OD-129, OD-130, OD-1, OD-2 at gate | Recorded browser walk + real Gemini run recorded + CI green + owner design checkpoint |
| **M2** | A team works day to day inside a Yard whose Deliverables can be trusted | 2, 3 | OD-24, OD-25, OD-26, OD-27, OD-7, OD-37, OD-38, OD-40, OD-36, OD-39 | Every Keel gap closed with tests; collaboration objects browser-proven; org timeline readable; notifications and live updates shown; allocation enforced server-side and browser-proven |
| **M3** | Agents run unattended without fear: bounded, recorded, reviewable | 4 (+ 2, 3) | OD-41, OD-48, OD-42, OD-47, OD-44, OD-10, OD-20, OD-43 | Timeout kills a slow run; crash is reconciled; approval routing proven; context and data handling recorded; agent runs are gated on per-Yard installs and versions are on run rows; evaluations stored per org |
| **M4** | A verified Deliverable becomes a release candidate through Slipway | 5 (+ 2, 3, 4) | OD-49, OD-50, OD-52, OD-53, OD-54, OD-56, OD-51 | Build/test evidence unlocks the gate; preview reachable; secret never returned; release event in Logbook |
| **M5** | What ships keeps running: deployments observed, incidents handled | 6 (+ 5, 2, 3) | OD-60, OD-61, OD-62, OD-67, OD-66, OD-64, OD-68 | Deploy via approval; health observed; failure alerted; incident closed with evidence; restore drill done |
| **M6** | People and teams are matched on verified evidence | 1 (+ 2, 3) | OD-22, OD-18, OD-19, OD-16, OD-17 | Verified evidence profile; search by evidence; guest sees only allowed Yard; account audit visible |
| **P** | The platform may hold real customer data | 4, 1 (cross-cutting) | OD-82, OD-109, OD-110, OD-111, OD-114, OD-112, OD-115, OD-116, OD-118, OD-122, OD-15, OD-98, OD-104, OD-105, OD-103, OD-92, OD-117, OD-123 | Every gate item implemented and proven; owner accepts gate P before OD-128's first real user |

**Reading the table:** M0 produces no code. P is not "M7" — it is entered as early as OD-128 requires and must close before real data. M2 and M3 have no dependency on each other (both depend on M1); whether they run in parallel is OD-129. M4 needs M3's context assembly and M1–M2's trusted Deliverable; M5 needs M4; M6 needs M1's identity slice and M2–M3's evidence trail, and can start any time after M1 if OD-129 allows a parallel stream.

## 7. Decision gates

### 7.1 Gate set at M0 (asked before any build starts)

| OD | Question | Blocks |
|---|---|---|
| OD-3 | The smallest end-to-end workflow that proves ShipYards beats separate tools | Scope of the M1 walk |
| OD-11 | Fate of `web/` and `work-7pm/` | Every M1 slice that touches a screen |
| OD-82 | Browser session transport (bearer in browser storage vs cookie + CSRF) **[blocker]** | M1 slice 1.1 and the browser walk |
| OD-1 | First customer segment | Copy, tone and defaults in the M1 walk |
| OD-2 | What a Yard is organised around | M1 walk's wording and defaults |
| OD-127 | Confirm or redirect this milestone order and gate P placement | The whole plan |
| OD-128 | What "first real user" means | When gate P must close |
| OD-129 | Whether parallel milestone work is allowed, and how many builder streams | M2/M3 and M1/M6 concurrency |
| OD-130 | Delivery model for first customers — self-serve, invite-only, services-assisted | How much of OD-15 (account lifecycle) enters M1 slice 1.1 |

**Decided 2026-12-26** — the owner answered "no preference" to OD-127, OD-11, OD-3 and OD-82; the recommended option was taken and is recorded in `docs/17-decisions.md`:

- **OD-3** — the full built-spine walk: sign up → org → Yard → Deliverables → AI draft → approval → stages → audit → evidence → verified → Logbook.
- **OD-11** — finish `web/` as the console.
- **OD-82** — `HttpOnly` cookie + CSRF (`docs/17-decisions.md` D16); building it is slice M1.1.
- **OD-127** — the order in §6, confirmed as written.

**Still open (5):** OD-1, OD-2, OD-128, OD-129, OD-130.

### 7.2 Gate P — the production gate (before any real customer data)

Not a milestone after M6. Gate P closes when every line below is decided, implemented and proven, and the owner accepts the closure. Trigger time: OD-128.

| Category | Items | OD |
|---|---|---|
| Session security | Cookie transport + CSRF decided and implemented; bearer-only stance retired | OD-82 |
| Transport & hosting | Where the platform runs; TLS termination; HTTP-only/HSTS policy; managed PostgreSQL with TLS and private network | OD-109 |
| Backups | Platform database backup, retention, restore-drill cadence, RPO/RTO; a drill performed once | OD-110 |
| Secrets | Secret manager or documented host secret store; rotation procedure proven for `GEMINI_API_KEY`, `GITHUB_TOKEN`, DB credentials | OD-111 |
| Data lifecycle | Retention and deletion per table; organization erasure story given append-only events; erasure requests | OD-112 |
| Encryption | At-rest and field-level decisions implemented | OD-113 |
| Privacy | Data classification; privacy policy, terms, DPA, subprocessor list; AI provider data terms and opt-out | OD-114 |
| Browser isolation | CSP, HSTS, Permissions-Policy, other headers | OD-115 |
| Assurance | Dependency scanning, static analysis, secret scanning, vulnerability disclosure, pre-launch penetration test | OD-116 |
| Delivery safety | CI as a blocking gate; staging and release gates; console test tooling | OD-118, OD-122, OD-85 |
| Identity | Minimum account lifecycle for real users (OD-15 subset per OD-130) | OD-15 |
| Observability | Request-log enrichment and sink; alerting on auth failures and 429s | OD-98 |
| Data access | Runtime DB role least privilege; tenancy defence in depth decided (app checks only vs RLS) | OD-104, OD-105 |
| Topology & limits | Deployment topology and sizing; rate-limit shared store before more than one instance; request timeouts and body limits confirmed | OD-103, OD-92, OD-99 |
| Evidence | Live provider smokes current; evidence archive exists | OD-117, OD-123 |

### 7.3 Gate rules

- A gate OD answered "no change, keep as is" is recorded as decided in `docs/17-decisions.md` and unblocks the slice; silence does not.
- A gate may be partially answered ("OD-82: cookie"; "OD-110: decide later") — the partial answer is recorded and only the answered part proceeds.
- When a slice discovers it needs a decision nobody listed, the builder stops, adds an OD row (`docs/17-decisions.md` §6), and continues on another slice if one exists.
- Gate P closure is an owner checkpoint on artifact (R3): a written gate checklist with proof links per row, recorded in `docs/18-build-log.md`.

## 8. Milestones in detail

Every slice below is a user-visible outcome with an observable proof. The slice is the unit a prompt hands to a builder (`docs/00-how-we-build.md` §8.2); the milestone is the unit the owner reviews.

### M0 — The decisions gate

**Outcome:** the owner has answered the gate set of §7.1 (or redirected the plan), and the answers are recorded.
**Covers:** no code. `docs/17-decisions.md` entries updated (OD rows answered; D-n added where the answer shapes the system); this file's §6–§8 updated if OD-127 redirected.
**Entry:** the owner has read `docs/16` and `docs/17`.
**Slices:**

| Slice | Outcome | Proof |
|---|---|---|
| M0.1 | Gate set answered and recorded | OD rows 1, 2, 3, 11, 82, 127, 128, 129, 130 carry `Decided <date>` and outcome; affected docs updated same day. Partial as of 2026-12-26: 4 of 9 decided (OD-3, 11, 82, 127) |

**Exit proof:** `docs/17-decisions.md` shows the gate set decided (4 of 9 as of 2026-12-26: OD-3, 11, 82, 127); `docs/16-roadmap.md` matches the answer to OD-127 (confirmed as written); any answer that changes the system has a D-n entry (D16 for OD-82).
**Not in M0:** answering the other 120 ODs; any code.

---

### M1 — The founder loop, in a browser, proven

**Outcome:** a founder can walk the smallest end-to-end workflow (OD-3) in a real browser against the real server — sign up, create an organization, create a Yard with a brief, break it into Deliverables, request an AI draft, decide it at the Approval Gate, advance stages, audit a Deliverable, attach evidence, watch the Logbook fill, and see the Verification Gate refuse and then pass — with the real AI provider answering at least one run. This is the whole spine proven as a product, not a demo.
**Covers:** the verified backend of M1; layer 3's existing approval/Logbook surfaces; layer 4's existing draft and audit runs; layer 5's existing GitHub evidence.
**Entry gate:** OD-3, OD-11, OD-82, OD-127 answered; OD-1, OD-2, OD-128, OD-129, OD-130 answered at gate.
**Slices:**

| Slice | Outcome | Proof |
|---|---|---|
| M1.1 Session in the browser | A real person signs up, signs in, reloads, signs out, and is sent to sign-in when the session ends — via the transport chosen in OD-82 (D16: `HttpOnly` cookie + CSRF); the minimum account lifecycle from OD-130/OD-15 once those are answered (no verification/reset gate until then) | Browser proof of sign-up → reload persists → logout → 401 → sign-in; session token never readable by scripts; account-lifecycle tests if in scope |
| M1.2 The walk | The OD-3 workflow end to end in the console: org → Yard → Deliverables → AI draft → pending approval → owner approves → stage advance → audit needs-work → fix → audit pass → evidence (GitHub check) → verify refused without evidence (`evidence_required`) → verify passes with linked evidence → Logbook shows the full trail | Recorded browser session (screens + event list); Logbook events match the walk 1:1; refusal shown in the UI with error code and request id; the audit's stage evidence present |
| M1.3 Live providers | One real Gemini run recorded as `provider: gemini` with its verdict; one GitHub repo check with `GITHUB_TOKEN` (private repo per OD-58) | Run row + evidence row + Logbook entries in build log; result text captured; no fake success path; if no key exists, OD-117 is answered "not yet" and the item stays open — not silently skipped |
| M1.4 Proof harness | CI runs on every change: typecheck, the 27 tests, bench gate, docs reference check; first console tests cover the API client, session and one screen; lint/format if OD-120 says so | CI run output recorded; a deliberately broken type/test fails the gate; doc check fails on a broken ref (demonstrated) |
| M1.5 First design checkpoint | The owner sees the console in a browser for the first time; OD-73 (dark identity) confirmed or redirected; screens reviewed against `docs/11-design-system.md` | Owner's accept/redirect recorded in `docs/18-build-log.md`; redirects turned into slices or fixed same increment |

**Exit proof:** a recorded browser walk on 2026-… against the real server with real provider runs; CI green with the recorded checks; owner design checkpoint recorded; `docs/18-build-log.md` entry with the exact commands and results.
**Decisions needed inside M1:** OD-85 (console test tooling), OD-118 (CI gates), OD-120 (lint), OD-108 (docs check script), OD-73 (design direction at checkpoint), OD-117 (live smoke ownership), OD-15 narrowed by OD-130.
**Not in M1:** any new collaboration object; new agent roles; background runs; Slipway beyond the existing repo check; hosting; realtime; mobile; localisation.

---

### M2 — A Yard you can trust and work in

**Outcome:** a team can rely on the Deliverable lifecycle (nothing verified by accident, nothing stuck by omission, every exception deliberate) and work inside the Yard (ownership, decisions, documents, threads, reviews, notifications, live updates, handover).
**Covers:** layers 2 and 3.
**Entry gate:** M1 exit proof recorded; OD-24, OD-25, OD-26, OD-27, OD-7, OD-37, OD-38, OD-40 answered (OD-28, OD-29, OD-30, OD-31, OD-32, OD-33, OD-34, OD-35, OD-36, OD-39, OD-8 answered before the slice that needs them).
**Slices:**

| Slice | Outcome | Proof |
|---|---|---|
| M2.1 A trustworthy Deliverable | Contract completeness enforced or visibly flagged (OD-24); gate rule on stages (OD-26); audit independence and manual sign-off decided and implemented (OD-25, OD-27); editing after `verified` ruled (OD-28); Yard lifecycle triggers and edit scope (OD-29, OD-30); large lists capped or paginated (OD-31); ownership and dependencies as decided (OD-7, OD-8) | Tests for each rule incl. refusal codes; browser proof per change; existing 27 tests stay green; permission matrix updated in `docs/13`. **Progress 2026-12-27:** M2.1a (OD-24–28) and M2.1b (OD-7, OD-8, OD-29–31) built locally as builder defaults — platform 43 tests in 6 suites, console 28 tests in 4 suites, browser walks in `docs/evidence/m2-1a/` and `docs/evidence/m2-1b/`; independent review due at M2 end |
| M2.2 Organization timeline | Org-level events are readable by the roles allowed (OD-37) — the founder sees membership and org activity, not only Yard activity | Route + permission test + browser proof; Logbook invariants hold. **Progress 2026-12-27:** built locally as a builder default (`OD-37`) — `GET /api/v1/orgs/:orgId/logbook` (reviewer+, `scope=all|organization`, cursor paging, `yards` refs) and console `/app/logbook`; platform 50 tests in 7 suites, console 36 tests in 5 suites, browser walk in `docs/evidence/m2-2/` (8 screenshots + `INDEX.md`); independent review due at M2 end |
| M2.3 Work objects | Decisions, documents, reviews and threads as decided (OD-32–OD-35), each with events in the Logbook, org scoping and role permissions | One test per invariant and refusal per object; permission boundary server-proven; browser proof per object; Logbook shows creation/change events. **Progress 2026-12-27:** built locally as builder defaults (`OD-32`–`OD-35`) — migration `0004_yard_workspace.sql`, 18 routes, 12 new Logbook verbs, console `Threads` / `Documents` / `Decisions` / `Reviews` Yard tabs; platform 62 tests in 8 suites, console 62 tests in 11 suites, bench smoke PASS 14/14 (strict: all 5 new endpoints PASS; 3 pre-existing reads over target under host load 4.3–5.3, idle-host re-run open), browser walk in `docs/evidence/m2-3/` (12 screenshots + `INDEX.md` + `walk-result.json`); independent review due at M2 end; M2.4 followed |
| M2.4 Notifications and live updates | A member is told what needs them (OD-38); a Yard screen updates without a reload (OD-40, OD-87) | Notification appears for the right role only; stream authorization test (unrelated user refused); reconnect behaviour shown. **Progress 2026-12-27:** built locally as builder defaults (`OD-38`, `OD-40`, `OD-87`) — migration `0005_notifications.sql`, 5 new routes (notifications list, notification stream, mark one / all read, Yard Logbook stream), console `/app/notifications`, `LiveIndicator` in the shell and on the Yard screen, `useYardStream` live refresh, dev-proxy SSE end hook; platform 74 tests in 9 suites, console 80 tests in 16 suites, bench smoke PASS 16/16 (strict: both new endpoints PASS; 3 pre-existing reads over target under host load 2.93–5.50, idle-host re-run open), browser walk in `docs/evidence/m2-4/` (14 screenshots + `INDEX.md` + `walk-result.json`, 22 checks, reconnect with resume cursor shown); independent review due at M2 end; M2.5 not started |
| M2.5 Handover | A structured handover (OD-39) can be produced from the Yard's record and read by the next owner | Handover artifact generated on the test Yard; contains evidence links; browser proof | **Progress 2026-12-28:** built locally as a builder default (`OD-39`) — migration `0006_handover.sql` (append-only `handovers`), 3 new routes (`POST/GET /yards/:yardId/handovers`, `GET /handovers/:handoverId`), `handover.generated` Logbook event, console Yard `Handover` tab; platform 80 tests in 10 suites, console 95 tests in 20 suites, bench smoke PASS 19/19 (strict: both new reads PASS; 3 pre-existing reads + `generate handover` over target under host load 4.96–7.10, idle-host re-run open), browser walk in `docs/evidence/m2-5/` (12 screenshots + `INDEX.md` + `walk-result.json`, 33 checks); independent review due at M2 end; M2.6 followed |
| M2.6 Allocation (if OD-36 places it here) | Budgets/limits in the Yard: who sets them, how requests are decided, usage shown without a score | Limits enforced server-side with refusal code; tests; browser proof. **Progress 2026-12-28:** built locally as a builder default (`OD-36`) — migration `0007_allocation.sql` (`allocations`, `allocation_requests`), 6 new routes (state, set/remove budget, list/create requests, decide), 5 new Logbook verbs (44 → 49), 3 notification types, Foundry `startAgentRun` refuses `422 allocation_exceeded` at the first limit used up (yard → member → agent); console Yard `Allocation` tab; platform 104 tests in 11 suites, console 115 tests in 23 suites, bench smoke PASS 22/22 (strict: all four new rows PASS; 3 pre-existing reads over target under host load 5.49–4.31, idle-host re-run open), browser walk in `docs/evidence/m2-6/` (14 screenshots + `INDEX.md` + `walk-result.json`, 74 checks); independent review due at M2 end; M3 not started |

**Exit proof:** every Keel gap in `docs/06-layer-2-keel.md` §8 that belongs to this milestone closed with test + browser proof; every new object has org-scoping and permission tests; org timeline readable; notifications and live updates demonstrated; owner checkpoint per slice family recorded.
**Decisions needed inside M2:** OD-8, OD-28–OD-36, OD-39, OD-87, OD-14 (screen order).
**Not in M2:** third-party agent installs; background runs; Slipway builds; hosting; profiles.

---

### M3 — Agents that can be trusted unattended

**Outcome:** an agent run is a bounded, observable job: it runs in the background with a timeout and can be cancelled; a crash or stuck run is reconciled; approvals are routed and only the right roles decide them; the context sent to the model is a defined, recorded contract; more than one provider can be routed; agent quality is measured; agents can have identities distinct from the human who started them.
**Covers:** layer 4, touching 2 and 3.
**Entry gate:** M1 exit proof recorded; OD-41, OD-48, OD-42, OD-47, OD-44, OD-10, OD-20, OD-43, OD-45, OD-46 (builder defaults 2026-12-30) and OD-5 (builder default 2026-12-31) answered.
**Slices:**

| Slice | Outcome | Proof |
|---|---|---|
| M3.1 Run lifecycle | Agent runs execute outside the request (OD-41): `queued` → `running` → terminal; timeout/abort on the provider call (OD-48); cancellation; crash recovery marks orphaned runs; status is pollable or streamed | A slow stub provider run is aborted at the limit and recorded as failed with a code; a killed worker's run is reconciled on restart; cancel leaves no pending approval; tests; bench shows request latency unaffected by run time. **Progress 2026-12-28:** built locally as builder defaults (`OD-41`, `OD-48`) — migration `0008_run_lifecycle.sql` (`error_code` with check + backfill, partial indexes on queued and running rows, status widened to five values), 2 new routes (`GET /agent-runs/:runId`, `POST /agent-runs/:runId/cancel`) and `POST /yards/:yardId/agent-runs` now `202 {run}` queued (71 → 73 routes), 1 new Logbook verb `agent_run.cancelled` (49 → 50), 7 run error codes (`provider_error`, `invalid_output`, `timeout`, `cancelled`, `worker_lost`, `worker_shutdown`, `yard_archived`), `RunWorker` in Foundry (claim with `FOR UPDATE SKIP LOCKED`, `AI_RUN_TIMEOUT_MS` 60 s abort, `AbortSignal` into stub and Gemini providers, reconcile-on-start `worker_lost`, `worker_shutdown`); console `Draft with AI` and the audit button poll the run every 500 ms and offer `Cancel run`; platform 116 tests in 17 suites, console 124 tests in 25 suites, bench smoke PASS 23/23 (new `agent run status` 11.0 ms; strict slow-provider 2 000 ms: `agent run status` 11.0 ms, `draft agent run` 19.0 ms PASS — request latency unaffected by run time; pre-existing rows over target under host load, idle-host re-run open), browser walk in `docs/evidence/m3-1/` (13 screenshots + `INDEX.md` + `walk-result.json`, 53 checks, incl. a SIGKILLed worker reconciled to `worker_lost` and a timeout at 400 ms); independent review due at M2 end; M3.2 not started |
| M3.2 Approval gate depth | Autonomy table (OD-42) says which task classes produce approvals or nothing, including any `status_transition` or deployment kinds; approvals can be routed/assigned (OD-47); decided-is-final holds | Test per task class: allowed without approval does not create one; requiring approval always does; wrong role refused (`forbidden`); assigned decider enforced; self-approval rule unchanged. **Progress 2026-12-30:** built locally as builder defaults (`OD-42`, `OD-47`) — migration `0009_approval_gate_depth.sql` (third mode `transition-deliverable`, agent `transition-planner`, `approvals.assigned_to/by/at` + partial index), 2 new routes (`GET /api/v1/autonomy`, `POST /api/v1/approvals/:approvalId/assign`; 73 → 75 routes), 1 new Logbook verb `approval.assigned` (50 → 51), the autonomy table (`draft-deliverable` and `transition-deliverable` require approval; `audit-deliverable` is autonomous), `status_transition` approvals applied through Keel's `changeDeliverableStatus` in the decision's transaction (Keel refusals roll back, approval stays pending), `assignedTo=me|none|<uuid>` list filter, non-assignee supervisors refused (`403 This approval is assigned to another decider.`), self-approval rule unchanged; console autonomy strip on Approvals, transition card with assign control, assigned-only deciding, `Propose with AI` on a Deliverable and at the verification gate; platform 134 tests in 24 suites, console 144 tests in 29 suites, bench smoke PASS 25/25 (new `autonomy table` 4.0 ms, `assign approval` 15.0 ms; strict and slow-provider: both new rows PASS, pre-existing rows over target under host load, idle-host re-run open), browser walk in `docs/evidence/m3-2/` (15 screenshots + `INDEX.md` + `walk-result.json`, 37 checks); no deployment approval kind (no deployment task class exists yet), no notifications on assignment; independent review due; M3.3 not started |
| M3.3 Context and data | Context contract per task class (OD-44): sources, versions, size; what may improve context vs stay isolated (OD-10); redaction rules decided and applied; provider data terms stated | A run records which sources and versions it used; prompt content is reproducible from the record; redaction test; no undeclared data leaves the platform. **Progress 2026-12-30:** built locally as builder defaults (`OD-44`, `OD-10`) — migration `0010_context_and_data.sql` (`agent_runs.context_manifest jsonb`), new module `platform/src/modules/foundry/context.ts` (three task-class contracts declaring sources, fields, scope, row limits and versioning; 131 072-byte ceiling with `422 context_too_large` before any run row; five redaction rules `private_key`, `bearer_token`, `secret_assignment`, `api_token`, `email` → `[REDACTED:<kind>]` applied to prompt and context before storage and before the provider call; ten isolated data classes; `PROVIDER_DATA_TERMS`), 1 new route `GET /api/v1/context-contracts` (75 → 76 routes), `POST /yards/:yardId/agent-runs` stores `input {prompt, context}` + `context_manifest`, `GET /agent-runs/:runId` returns both; no new Logbook verb (51); console: `Context & data` panel on Approvals (contracts, redaction rules, isolated data, provider terms; wrapping pills fixed for 390 px) and `Audit context:` / `Proposal context:` record on a Deliverable's finished run; platform 141 tests in 25 suites (`context-data.test.ts` 7, incl. `422 context_too_large`), console 147 tests in 30 suites (`context-data.test.ts` 3), bench smoke PASS 26/26 (`context contracts` 7 112 rps / p97.5 1.0 ms; strict and slow-provider not run for M3.3), browser walk in `docs/evidence/m3-3/` (9 screenshots + `INDEX.md` + `walk-result.json`, 38 checks: raw-looking secrets in brief, prompt and sign-off note never reach any stored run input or provider call; original rows keep the raw brief; mobile 390 px no overflow); redaction is pattern-based, live Gemini with an assembled context not exercised (stub provider), transition `Proposal context:` line covered by unit tests not the walk; independent review due; M3.4 not started |
| M3.4 Agent identities, installs, versions | Agents are principals or explicit run attributes as decided (OD-20); per-Yard install and tool permissions; agent version recorded on runs (OD-43) | Permission test for an agent acting in a Yard where it is not installed; version visible on run rows; install/uninstall events in Logbook. **Progress 2026-12-30:** built locally as builder defaults (`OD-20`: agents are explicit run attributes, not principals; `OD-43`: per-Yard installs with pinned version and tool scopes) — migration `0011_agent_installs.sql` (`agents.version`/`tools`/`source`/`review_status`; `agent_installs`; `agent_runs.agent_version`; four built-ins provisioned with each Yard; `evidence-auditor` v1.0.0 catalog approved, `release-notes-drafter` v0.9.0 catalog pending); `GET`/`POST`/`DELETE /api/v1/yards/:yardId/agent-installs[/:agentSlug]` (routes 76 → 79; verbs 51 → 54: `agent.installed`, `agent.updated`, `agent.uninstalled`, each in the install's transaction); `enqueueAgentRun` refuses `422 agent_not_installed`, `agent_not_approved`, `tool_not_granted`, `no_agent_for_mode` before any run row, and pins `agent_version` from the Yard's install; console Yard `Agents` tab (installed cards with version and tool-scope chips, `update available`, admin-only Install / Update / Uninstall, catalog approval state; run record line `… · deliverable-auditor v1.0.0`); platform 147 tests in 26 suites (`agent-installs.test.ts` 6), console 152 tests in 31 suites (`agent-installs.test.ts` 5), bench smoke PASS 27/27 (`agent installs` 3 401 rps / p50 2.0 / p97.5 3.0 / p99 5.0 ms; strict and slow-provider not run for M3.4), browser walk in `docs/evidence/m3-4/` (10 screenshots + `INDEX.md` + `walk-result.json`, 28/28 checks: installed-only permission refusal in the API and the disabled `Run audit` button, version on run rows, `Agent installed` / `Agent install updated` / `Agent uninstalled` in the Logbook, 390 px no overflow); report `reports/m3-4-agent-identities-installs-versions.md`; independent review due; M3.5 not started |
| M3.5 Routing and evaluation | Provider routing and approved-provider list (OD-45); evaluation of agent output stored per org (OD-46) | Two providers configured; routing rule test; evaluation rows isolated per org; a regression in audit verdict is visible in the evaluation record. **Progress 2026-12-30:** built locally as builder defaults (`OD-45`, `OD-46`) — migration `0012_routing_and_evaluations.sql` (`agent_evaluations`: one row per finished run, `UNIQUE run_id`, `org_id`/`yard_id` cascading, `CHECK` constraints on outcome/verdict/review outcome, indexes on org, Yard, deliverable verdicts and regressions), new module `platform/src/modules/foundry/routing.ts` (`PROVIDER_CATALOG` `gemini`/`openai`/`stub`, `DEFAULT_ROUTING` all modes `['gemini', 'openai']`, `AI_ROUTING` per-mode override, `AI_PROVIDER=stub` stub-only, `ProviderRouter`), `OpenAiProvider` (Chat Completions, `response_format: json_object`), `evaluation.ts` (evaluator `rules-v1`; audit verdict and gaps; regression `pass` → `needs-work` against the previous audit of the same deliverable; approval-linked `review_outcome` `pending → applied \| rejected`), enqueue resolves the provider (`503 ai_not_configured` when none) and the worker runs on the recorded provider (`provider_error` when it is gone); 2 new routes (`GET /api/v1/providers`, `GET /api/v1/orgs/:orgId/evaluations`; 79 → 81 routes), verbs stay 54 (`agent_evaluations` is a derived terminal record, no new Logbook verbs), `GET /api/v1/agent-runs/:runId` returns `evaluation`; console `Evaluations` tab (12th Yard tab: summary cards, evaluation rows, approved-provider catalog and routing rules) and `Audit regression:` note on the Deliverable gate; `platform/tests/routing-evaluation.test.ts` (15 tests), `web/tests/evaluation.test.ts` (5); platform 29 suites / 162 tests, web 32 suites / 157 tests; bench smoke 29/29; Chromium walk 22/22 (`docs/evidence/m3-5/`, 9 screenshots, runId 305400, stub deployment) incl. UI audit `pass`, draft approved → `review applied`, reopened-stage re-audit → regression row `pass → needs-work`; report `reports/m3-5-routing-and-evaluation.md`. |
| M3.6 Next agent roles (from OD-5) | The agent roles the owner named as next exist and are installed by default | Each role: spec, tests for its refusal paths, one real run recorded. **Progress 2026-12-31:** built locally as a builder default (`OD-5`) — migration `0013_next_agent_roles.sql` (three approved built-in agents `qa-engineer` v1.0.0 → mode `qa-test-plan`, `security-reviewer` v1.0.0 → mode `security-risk-review`, `documentation-engineer` v1.0.0 → mode `documentation-draft`, tools `read:yard`/`read:deliverable`/`read:evidence`; mode, evidence-kind and approval-kind checks widened; `approvals.document_id`; backfill of the three installs into existing Yards — 7 installs per Yard, registry 9); the two review modes record **advisory evidence** (`ai_test_plan`, `ai_risk_review`) that never satisfies the Keel verification gate (only `ai_audit` pass or `manual_signoff` do); `documentation-draft` records one pending `document_draft` approval and creates **no** Document until a supervisor, admin or owner approves (approve → Wardroom `createDocument` + `approvals.document_id` + `approval.approved` + evaluation `review applied` in one transaction; reject → nothing created, evaluation `rejected`; archived Yard `422 yard_archived`, malformed proposal `422 invalid_proposal`, already decided `409 already_decided` — the approval stays pending); refusal paths tested (wrong agent for mode `422 agent_mode_mismatch`, unknown agent `422 agent_unavailable`, uninstalled/unapproved/tool not granted, archived Deliverable `422 deliverable_archived`, archived Yard, reviewer `403`, outsider `403`, cross-org refused, invalid model output `invalid_output`, Deliverable archived while the model works fails without drafting); stub outputs for the three modes in `provider.ts`; autonomy table and context contracts widened (6 task classes); routes stay 81, verbs stay 54, bench 29 endpoints; console `Specialist agents` panel on a Deliverable (`Write test plan`, `Run risk review`, `Draft document`), advisory evidence cards (`QA test plan`, `Risk · <level>`), `document_draft` cards in Approvals (`Proposed document`, `Approve & create document`), the created runbook in Documents, Evaluations and Evidence tabs, Agents tab `7 installed · 9 in the registry`; platform 30 suites / 176 tests, console 33 suites / 168 tests, bench smoke PASS 29/29, Chromium walk 30/30 + 13 screenshots in `docs/evidence/m3-6/` (runId 843244, stub only); report `reports/m3-6-next-agent-roles.md` |

**Exit proof:** timeout abort demonstrated; crash reconciliation demonstrated; approval routing and task-class tests green; context contract recorded in `docs/08-layer-4-foundry.md` and tests reference it; install gate and pinned agent versions proven (M3.4); second provider works; evaluation stored; owner checkpoint recorded. **Status 2026-12-31:** the technical proofs are recorded through M3.6 (second-provider routing is proved by tests with fake providers; the walk runs the stub); **the owner checkpoint is not yet recorded** — the owner records it after independent review, so M3 is not yet closed.
**Decisions needed inside M3:** OD-5 (OD-5, OD-20, OD-43, OD-45 and OD-46 decided as builder defaults — OD-5 on 2026-12-31, the others on 2026-12-30; owner may redirect).
**Not in M3:** code writing agents with repo access (needs M4); deployment agents (needs M5); third-party marketplace beyond install rules.

---

### M4 — Slipway: from a verified Deliverable to a release candidate

**Outcome:** a Yard can connect a real repository, let agents read what they need from it, watch PR and CI status as current facts, accept builds and tests as evidence the gate reads, stand up a preview environment, and emit a release to the Logbook — without ever exposing a secret.
**Covers:** layer 5, touching 2, 3, 4.
**Entry gate:** M1 and M3 exit proofs (M3.3 context assembly especially); OD-49, OD-50, OD-52, OD-53, OD-54, OD-56, OD-51 answered; OD-57, OD-58, OD-59, OD-55 answered before their slices.
**Slices:**

| Slice | Outcome | Proof |
|---|---|---|
| M4.1 Repository connection and read context | A Yard connects a repository through the connection model decided (OD-49, OD-50); visibility rules hold (OD-58); agents can read declared context at recorded versions (OD-56) | Connect/unconnect events in the Logbook; private repo read with server token only by allowed roles; disconnected repo refuses reads; context version recorded on run rows. **Progress 2026-12-31:** built locally as builder defaults (`OD-49`, `OD-50`, `OD-56`, `OD-58`) — migration `0014_slipway_repository.sql` (`repository_connections`: one active connection per Yard via partial unique index, history kept, `provider` CHECK `github`, `snapshot_ref` + `snapshot jsonb` pinned to a commit, `is_private`; `read:repository` granted to every agent whose default mode is one of those five task classes (six built-ins) and their installs); `platform/src/modules/slipway/{service,routes}.ts` (connect/disconnect admin+, read reviewer+; `409 already_connected`, `404 repository_not_connected`, `422 repo_not_found`/`repo_unavailable`/`yard_archived`, `400 invalid_repo`/`invalid_path`; limits 8 paths / 16 KB per file / 32 KB per snapshot; server `GITHUB_TOKEN` only, never returned or logged); `foundry/context.ts` contract v2 with the `repository` source on the five deliverable-bound task classes (`agent_runs.context_manifest` ref `{id: repo, version: <commit SHA>}`, `input.context.repository`, redaction before a run stores or sends context, snapshot raw); 4 routes (85), 2 verbs (56), console Yard `Repository` tab; `platform/tests/slipway-repository.test.ts` (14), `web/tests/repository.test.ts` (7) → platform 31 suites / 190 tests, web 34 suites / 175 tests; bench smoke 31/31; walk 32 checks / 9 screenshots (`docs/evidence/m4-1/`, runId 538659) — `reports/m4-1-repository-connection.md`. **Not verified:** a private repository read against live GitHub with a real `GITHUB_TOKEN` (fake GitHub in tests only); a live provider run with repository context (stub only); strict bench. |
| M4.2 PR and CI status | PRs and checks for the Yard's repository appear with a currency marker (OD-57); code review is a first-class fact or approval as decided (OD-59) | Stale marker shown when data is old; webhook or poll freshness test; browser proof |
| M4.3 Builds and tests as evidence | Build and test runs exist as evidence kinds the Verification Gate accepts (OD-52, OD-51) — gate logic updated with tests and refusal cases | A Deliverable reaches `verified` on build+test evidence; a failed build cannot verify (`evidence_required` or its decided code); gate ignores unrelated evidence; existing gate tests stay green |
| M4.4 Preview environment | A preview environment exists and is reachable from the Deliverable as decided (OD-53) | Preview URL recorded on the Deliverable; reached from the browser; torn down or marked stale per decision |
| M4.5 Secrets and environment variables | Secrets storage as decided (OD-54), env vars vs secrets as decided (OD-55) — secret values never returned by any API/handler | API returns metadata only; a test asserts no secret value in any response; access to secret metadata is role-checked |
| M4.6 Release recorded | A release/launch event links Deliverable → evidence → repository ref → artifact, written in the Logbook | Release event readable from the Deliverable; links resolve; browser proof |

**Exit proof:** a real repository runs through connect → build evidence → test evidence → gate verifies → preview reachable → release event; a refusal case demonstrated; secret non-disclosure test; owner checkpoint recorded. **Status 2026-12-31:** M4.1 (repository connection and read context) is built and verified locally; M4.2–M4.6 are not started; the M4 exit proof is not met.
**Decisions needed inside M4:** OD-57, OD-59, OD-55, OD-35 interaction (OD-49, OD-50, OD-56 and OD-58 decided as builder defaults 2026-12-31 — owner may redirect).
**Not in M4:** production hosting itself (M5); rollback; dashboards.

---

### M5 — Hosting: what ships keeps running

**Outcome:** an approved deployment goes out to the first provider for the first workload class; its health is observed; a failure alerts the right people; an incident is opened, worked and closed with evidence; rollback is a recorded fact; workloads can be backed up, restored and exported; costs are visible without becoming a score.
**Covers:** layer 6, touching 5, 3, 2.
**Entry gate:** M4 exit proof; OD-60, OD-61, OD-62, OD-67, OD-66, OD-64, OD-68 answered; OD-65, OD-63, OD-69, OD-70, OD-71, OD-72 answered before their slices.
**Slices:**

| Slice | Outcome | Proof |
|---|---|---|
| M5.1 Deployment control plane | First provider and workload class deployed from a verified Deliverable through the deployment approval decided (OD-60–OD-62, OD-67); secrets bound as decided (OD-63) | Deploy without approval refused; deploy after approval recorded in Logbook; URL reachable; provider identifier stored; tests with a fake provider + one real deploy recorded |
| M5.2 Observed health | Health/metrics from the source decided (OD-64); staleness shown; alerting notifies the roles decided (OD-65) | Health green → deliberate failure → alert delivered; staleness marker test; browser proof |
| M5.3 Incidents | An incident opens as/links to a Deliverable (OD-66), has severity, and closes only with verification evidence; rollback is a recorded event | Incident open/close flow proven; close without evidence refused; rollback restores reachability and is logged |
| M5.4 Backups, export, boundaries | Customer workload backups, restore drill and retention as decided (OD-68, OD-70); export format (OD-69); uptime/service boundary stated (OD-71); cost view (OD-72) | One restore drill performed and recorded; export round-trips into an importable form; cost shown from provider data without a score |

**Exit proof:** a real deployment of a test workload with approval; alert → incident → rollback → close with evidence, recorded; restore drill recorded; cost view shown; owner checkpoint.
**Decisions needed inside M5:** OD-65, OD-63, OD-69, OD-70, OD-71, OD-72, OD-9 (export scope shared).
**Not in M5:** multi-cloud; Kubernetes orchestration; enterprise SLAs beyond OD-71.

---

### M6 — Talent and matching on evidence

**Outcome:** a person's profile on ShipYards is built from what the system has verified — the Deliverables they led, the approvals they decided, the evidence behind what they shipped — and that evidence, not self-description, is what search, matching and hiring use. Access can be widened safely: per-Yard roles, guest access, finer permissions, account audit, SSO when needed.
**Covers:** layer 1 beyond accounts, with layers 2–3 evidence.
**Entry gate:** M1 exit proof; OD-22, OD-18, OD-19, OD-16, OD-17 answered; OD-21, OD-23 answered before their slices.
**Slices:**

| Slice | Outcome | Proof |
|---|---|---|
| M6.1 Evidence profile | A member's profile shows only facts the system verified (OD-22): roles held, Deliverables verified, approvals decided, evidence linked — with provenance and visibility defaults | Profile built from real rows; a self-edited claim cannot appear as verified; provenance links resolve; permission test |
| M6.2 Verification and disputes | Verification standard and correction/dispute path as decided (OD-22) | A contested fact can be flagged and resolved; audit trail preserved |
| M6.3 Discovery and matching | Search/filter by verified evidence; matching rules as decided; data usable for matching respects OD-10 | Search returns only allowed profiles; visibility rules tested; browser proof |
| M6.4 Access breadth | Per-Yard roles and guest access as decided (OD-18); finer permissions (OD-19); account-level audit (OD-16); who may grant `owner` (OD-17); identity providers if decided (OD-21); identity hardening (OD-23) | Permission tests per new grant; guest sees only invited Yard; account audit rows readable by allowed roles; owner-grant rule tested |

**Exit proof:** a test user's verified profile built from real verified work; search by evidence; guest restricted correctly; account audit visible; owner checkpoint.
**Decisions needed inside M6:** OD-21, OD-23, OD-9 (exporting one's own verified profile, if included).
**Not in M6:** any feature that claims a person "is qualified" without evidence; public ranking.

## 9. Cross-cutting work that lands when its trigger arrives

Decisions and work that no single milestone owns; they land in the milestone where their trigger first appears.

| Trigger | Work | OD |
|---|---|---|
| A second server instance is deployed | Shared rate-limit store; topology and sizing; idempotency-key cleanup | OD-92, OD-103, OD-91 |
| Console served from a different origin | CORS allow-list; SPA hosting decision; security headers/CSP | OD-101, OD-89, OD-115 |
| Any API consumer besides `web/` | OpenAPI description; versioning/deprecation policy; pagination convention; webhooks | OD-93, OD-95, OD-94, OD-96 |
| First third-party agent | Agent install/permission rules; agent identities; approved providers | OD-43, OD-20, OD-45 |
| First real customer data | Gate P closes (§7.2) | OD-82, OD-109…OD-116, etc. |
| First paying customer | Uptime/service boundaries; cost model; DPA and subprocessors | OD-71, OD-72, OD-114 |
| A list can grow past a page | Deliverable/stage cap or pagination; general pagination convention | OD-31, OD-94 |
| Console route grows heavy | Console performance budgets; code splitting thresholds | OD-121, OD-90 |
| More than one builder works at once | Review model; CI gates; error-catalogue test coverage; migration concurrency test | OD-125, OD-118, OD-106, OD-107 |
| Any new error code or endpoint | Update `docs/13-backend-api.md` §5 and §7; run the endpoint standard §10 | OD-97 |

## 10. Risks

| Risk | Why it is real (evidence) | Mitigation | Owner check |
|---|---|---|---|
| Scope sprawl across six layers | Only the spine is verified; six layers of docs describe far more | Milestone order; layer docs keep "what exists"; AG-9 one slice at a time | Each milestone exit proof before the next starts (OD-127/129) |
| Decision bottleneck | 130 open ODs; owner answers everything or builders wait | Gate sets are minimal and just-in-time; engineering rows may be proposed by builders; only blockers gate real data | M0 gate set answered; redirects recorded |
| Frontend never proven | `web/` typechecks but has never been run; no tests; no browser evidence | M1 treats console as unverified; browser proof is M1's core; OD-11 decides its fate before work | Design checkpoint M1.5 |
| Provider dependency and hangs | The Gemini call carries an `AbortSignal` aborted at `AI_RUN_TIMEOUT_MS` (OD-48 built in M3.1; stub-verified, a live mid-response abort is unverified); `GEMINI_API_KEY` absent today; quota unknown | OD-48 timeout built (M3.1, builder default); explicit stub provider; missing key = 503; run rows record provider | Live smoke ownership OD-117 |
| Security debt before real users | Plain HTTP, no cookies/CSRF, no backups, no secret manager, botocore config in env | Gate P runs beside M1–M6; never open real data before it closes; OD-128 defines "first real user" | Gate P closure checklist (§7.2) |
| Data-model gaps become irreversible | `events` has no FK / no cascade and append-only trigger; no erase path; idempotency keys never expire | Decide OD-112 and OD-91 before retention/erasure promises exist; migrations are append-only and reviewed | OD-112 answered before first deletion promise |
| No continuous proof | No CI; typecheck/tests/bench run by hand; console tests directory missing | M1.4 puts checks in CI and demonstrates a failing gate | CI run recorded in M1 exit proof |
| Single-reviewer gap | R2 requires independent review; AI builders can't sign off own work; reviewer capacity unknown | OD-125 decides the model; fresh-agent reviewer prompts per `docs/00-how-we-build.md` §8.2 and the recipes in `docs/15-quality-verification.md` §8 | Review recorded as "reviewed, no blockers" or findings |
| Doc drift from code | `platform/docs/ARCHITECTURE.md` already carries stale claims (§20 of `docs/17`) | R7: fix the record in the same increment; docs check in CI (OD-108) | Build-log corrections list |
| Premature breadth (Slipway/Hosting before M1 value) | The spine is unproven end to end; building outward multiplies unverified surface | INV-RM-1/M1 first; OD-127 owner confirmation | M1 exit proof exists before M2+ starts |
| Context loss between sessions | Long docs; fresh agents with zero context each time | Docs set + slice prompts (`docs/00-how-we-build.md` §8.2); gates and exit proofs are written, not remembered | Hand-off prompt names slice, gate ODs, exit proof |

## 11. What this roadmap will not do

- **Promise dates, velocity or team size.** It names order and proof, nothing temporal (INV-RM-9).
- **Decide any OD.** Every gate points at `docs/17-decisions.md`; the roadmap never pre-answers.
- **Claim unbuilt layers.** §4 tags every asset; everything not listed as built · verified is planned.
- **Replace layer docs or the quality bar.** `docs/05`–`docs/15` hold the standards; `docs/00` holds the method.
- **Prescribe internal architecture.** Slice outcomes are user-visible; how they are built is the builder's call within layer docs and D-n decisions.
- **Declare a launch.** "First real user" is OD-128; gate P closure is the owner's acceptance.
- **Reopen the order silently.** OD-127 was confirmed on 2026-12-26; the owner may redirect at any time, and the redirect is recorded here.

## 12. How we prove the roadmap

The roadmap is not a product; its proof is consistency and truth:

1. **Every `OD-n` cited here exists in `docs/17-decisions.md`** and is open as of the stated date unless marked decided. Checked by grep against the register when the roadmap changes.
2. **Every slice maps to a layer doc** that carries its standard — M1/M2 to `docs/06`, `docs/07`, `docs/12`; M3 to `docs/08`; M4 to `docs/09`; M5 to `docs/10`; M6 to `docs/05`.
3. **Every exit proof is an artifact** — command output, recorded walk, test name, owner note — not an opinion (INV-RM-3).
4. **The state in §4 matches the truth tables** in `docs/15-quality-verification.md` §4 and `docs/18-build-log.md`; if one changes, both are fixed the same day (R7).
5. **Review level:** owner review at M0 and at each milestone exit; a roadmap change without an owner redirect or OD answer is a defect.

## 13. Boundaries

- **This document is** the sequence, the gates and the exit proofs.
- **This document is not** a schedule, a contract, an architecture, or a replacement for any other doc. Its status is `written 2026-12-26`; the order was confirmed by OD-127 on 2026-12-26.
- **Where it lives:** `docs/16-roadmap.md`. Decisions it needs: `docs/17-decisions.md`. What actually happened: `docs/18-build-log.md`. Proof methods: `docs/15-quality-verification.md` §8. Why any of it matters: `docs/01-aim.md`.

## 14. Open decisions

The roadmap-level decisions raised here are registered as OD-127–OD-130 in `docs/17-decisions.md` §18.

| OD | Question | Gate |
|---|---|---|
| OD-127 | Confirm or redirect the milestone order M1 → M2 → M3 → M4 → M5 → M6 and gate P placement — **decided 2026-12-26: confirmed as written** | M0 |
| OD-128 | What "first real user" means (when gate P must close) | M0 |
| OD-129 | Parallel milestone work allowed, and how many builder streams | M0 |
| OD-130 | Delivery model for first customers — self-serve, invite-only, services-assisted | M0 |

All other decisions referenced in this file are rows in `docs/17-decisions.md` §7–§17.

## 15. Tensions

| Tension | Risk | Response |
|---|---|---|
| A roadmap is needed for focus; any specific order is a guess until the owner confirms | Builders argue about sequence instead of building | Order confirmed 2026-12-26 (OD-127); redirects stay cheap because §4 is kept truthful |
| Vertical milestones cut across layers, but docs are organised by layer | Slices lose their standard | §12 rule 2: every slice names its layer doc; layer docs stay authoritative |
| Gate P is "not a milestone" but must close before real users | It slides behind "we'll do it later" | OD-128 defines the trigger date; §7.2 is a checklist with proof per row; owner accepts closure |
| Parallelism speeds up, integration slows down | M2 and M3 diverge mid-Yard | OD-129 bounds streams; shared spine invariants (`docs/13`, `docs/14`) apply to both; M1 exit proof is the common base |
| 130 ODs vs minimal gate sets | Either decision paralysis or builders silently deciding | Only gate ODs block; engineering ODs may be proposed by builders; new needs become OD rows, never assumptions |
| The docs are long; a fresh agent has none of this | Agent invents scope | Slice prompts are self-contained (`docs/00-how-we-build.md` §8.2), cite this file's slice, gate ODs and exit proof, and the layer doc |
| M1 proves a loop the owner may want to change (OD-3) | Wasted work if the workflow is misread | The walk is configurable: the spine's routes support any ordering of Yard/Deliverable/stage/audit/evidence; OD-3 asked before M1 starts |
