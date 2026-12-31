# 01 — Aim

> **Orientation.** What ShipYards is for, what winning looks like, and what it must never become. This is the top of the "why": the mission (§3), the principles that may not be traded away (§6), the anti-goals (§7), how success is measured (§8), and the honest distance between the aim and what exists today (§9). Every layer doc and every slice should trace back to a principle or an anti-goal here.
>
> Read after `docs/README.md`. Product details: `docs/02-product.md`. Full original intent: `docs/reference/vision.md`, `docs/reference/charter.md`. State as of 2026-12-31: a verified backend spine exists (`platform/`) covering identity, Yards and Deliverables, evidence, approvals, the Logbook (per Yard and per organization), work objects (threads, documents, decisions, reviews — M2.3), notifications and live updates over server-sent events (M2.4), handover snapshots (M2.5), allocation budgets, capacity requests and run admission (M2.6), background agent runs with cancel, timeout and crash recovery (M3.1, `OD-41`, `OD-48`), the autonomy table, `status_transition` approvals applied through Keel and approval assignment (M3.2, `OD-42`, `OD-47`), context contracts per task class with recorded manifests, redaction before storage or provider call and stated provider data terms (M3.3, `OD-44`, `OD-10`), and per-Yard agent installs with pinned versions and tool scopes and the agent version recorded on every run (M3.4, `OD-20`, `OD-43`), approved-provider routing (Gemini, OpenAI, stub) with a per-task-class routing rule plus one evaluation per finished run with audit-verdict regression flags, isolated per organization and Yard (M3.5, `OD-45`, `OD-46`), and three specialist agent roles installed by default — QA Engineer and Security Reviewer recording advisory evidence that never satisfies the gate, and Documentation Engineer drafting a Document that exists only after approval (M3.6, `OD-5`; stub only), and the first Slipway slice — per-Yard GitHub repository connection (`admin`+), a declared-path snapshot pinned to one commit, the `repository` source in context contract v2 for the five deliverable-bound task classes, and `read:repository` on the six repository-reading built-ins (M4.1, `OD-49`, `OD-50`, `OD-56`, `OD-58` builder defaults; public repository read live, private-repo token path proven against a fake GitHub only); the M3 technical proofs are recorded but the M3 exit owner checkpoint is awaiting the owner; the console in `web/` covers the built routes, has 175 tests in 34 suites and is browser-walked (M1.5–M4.1); text mentions, notification email, cost or money budgets, budget reservation, run retry/backoff, the rest of Slipway, hosting and talent are not built.

## Contents

1. Purpose
2. Who and the job
3. The mission and the central bet
4. The people the aim serves
5. What "world-class" means at ShipYards
6. The non-negotiables
7. Anti-goals
8. Success measures
9. Where we are against the aim
10. Open decisions at the level of the aim
11. Tensions and risks

## 1. Purpose

This doc answers one question for every builder and for the owner: **what are we trying to achieve, and what would count as success?** Everything else — the layer docs, the design system, the roadmap — is downstream of it.

Where this doc and a layer doc seem to pull apart, this doc wins, and the layer doc gets corrected.

## 2. Who and the job

- **The owner** is the custodian of the aim: the one who says whether the product is still pointing at it.
- **Every builder** — human or AI — must be able to state the aim in half a minute and recognise when a decision moves toward it or away from it. A builder who cannot say what ShipYards is for will produce generically correct code for the wrong product.

## 3. The mission and the central bet

**ShipYards is the infrastructure for creating, building, and operating the next generation of software companies.** More precisely: an AI-native software company *operating environment* — a connected place where founders, AI-assisted developers, specialist AI agents and software infrastructure work together, so a company can go from an idea to a working, deployed, maintained product without stitching together a disconnected collection of tools.

The shortest statement of the built spine, and the model for everything after it:

> **Founders scope work, AI agents draft it, humans approve it, evidence decides what ships.**

### 3.1 The problem it solves

- **Founder side.** A founder may understand a customer problem but lack the technical team to turn it into software; cannot confidently judge a developer from a résumé or a short interview; and after hiring, loses sight of quality, safety and operational health. Work scatters across repositories, chat, issue trackers, cloud accounts and deployment systems.
- **Builder side.** Capable AI-assisted builders often have strong project evidence but no conventional credentials; they need teammates, review, context and a clear way to show what they personally contributed. Their tools are fragmented, and handover is weak.
- **System level.** The tools to create and operate software are distributed across many products. The gaps create repeated setup, fragmented context, unclear ownership and weak continuity.

The opportunity: make the software-production lifecycle feel like **one continuous environment** — from finding the right contributors to maintaining the deployed product — while integrating external tools and letting customers keep control of their code and data.

### 3.2 The central bet: integration

ShipYards is not a bundle of tabs. Its bet is that if the project brief, the people, the source code, the work, the agent context, the deployment environments and the operational history **share one workspace and one model**, the coordination gaps disappear.

The experience that proves the bet is **traceability**: a founder can follow a feature request → the deliverable → the contributor or agent → the code change → the tests → the approval → the deployment → the running service's behaviour, from one place, with the history intact. That continuity is the product experience to build toward. A feature that does not strengthen it is a candidate for *not building*.

### 3.3 The six connected layers

The platform is six layers sharing identity, project context, permissions, events and activity history. One line each (full detail: `docs/04-system.md`):

| # | Layer | Responsibility | Today |
|---|---|---|---|
| 1 | Identity and talent | Companies and contributors; evidence, skills and trust | accounts, organizations, roles `built · verified`; talent marketplace & profiles `planned` |
| 2 | Project and planning | Translate an idea into a brief, scope and work plan | Yards, Deliverables, Contracts, Stages `built · verified`; product briefs & planning depth `planned` |
| 3 | Yard collaboration | Coordinate people, agents, code and decisions in one persistent workspace | basics (Momentum, Logbook, evidence, approvals) `built · verified`; threads, documents, decisions, reviews `built · verified` (M2.3, `OD-32`–`OD-35`); notifications, live updates (SSE) `built · verified` (M2.4, `OD-38`, `OD-40`, `OD-87`, single-process); handover snapshots `built · verified` (M2.5, `OD-39`); allocation budgets, capacity requests and run admission `built · verified` (M2.6, `OD-36`); background agent runs with cancel, timeout and crash recovery `built · verified` (M3.1, `OD-41`, `OD-48`); autonomy table, `status_transition` approvals and approval assignment `built · verified` (M3.2, `OD-42`, `OD-47`); text mentions, notification email `planned` |
| 4 | AI development and agent runtime | Give agents bounded tools and context to do engineering work | registry, runs, approval gate (drafts and status transitions, with the autonomy table and assignment), evidence via AI audit `built · verified` (stub AI); richer runtime `planned` |
| 5 | Build and delivery | Connect source code, environments, builds, tests, releases | partly built (Slipway — repository connection and pinned read context, M4.1); environments, builds, tests, releases `planned` |
| 6 | Hosting and operations | Run applications and manage reliability, security, maintenance | `planned` |

### 3.4 The bet on how software gets made

AI lets more people and smaller teams build software; the most capable builders will not necessarily be the most credentialed, but those who can define problems, direct AI effectively, reason about architecture, validate outputs, debug failures and maintain what they ship. Companies will increasingly combine human judgment with specialised AI execution. ShipYards is the infrastructure around that way of working — and AI usage never counts against a builder: the signal is whether they can direct, evaluate and stand behind the result.

## 4. The people the aim serves

Six users and their jobs (full jobs-to-be-done: `docs/02-product.md`):

- **Founder / company operator** — turn an idea into a product, coordinating people and systems. Needs to see what is being built and why, who or what is responsible, what passed review, what is blocked, what needs approval, and whether the running product is healthy — without reading every implementation detail.
- **AI-assisted developer / builder** — show capability through evidence, find meaningful work, contribute effectively. Needs the context, not the archaeology.
- **Technical lead / supervisor** — guide execution, review quality, manage risk: assignments, review status, permission controls, agent approvals, change history, quality signals.
- **Specialist / consultant** — contribute expertise to a defined part of a product with scoped access and a clear handoff.
- **Agent creator / provider** — publish a bounded capability with declared permissions, evaluation evidence and versions.
- **The business using the software** — keep it secure, reliable and useful after launch: monitoring, incidents, backups, maintenance, deployment history.

The founder is the **coordinating** user: they must never need every implementation detail, and technical users must always be able to reach it.

## 5. What "world-class" means at ShipYards

This is the bar. It is not a mood; it is what the product is judged on.

In one sentence: a thoughtfully engineered product where every layer — experience, design, frontend, backend, API, data, security, reliability — is built with the care of people who deeply understand what they are creating. It must not feel like a quickly generated application, a generic SaaS template, a prototype disguised as a finished product, or a pile of independently generated features.

### 5.1 Product

- Every meaningful feature has a clear purpose tied to a real job. Nothing is built because it is technically possible.
- Coherent, deeply developed experiences beat a broad collection of shallow features.
- State is legible: a founder can see what is being built and why, who or what is responsible, what is complete, blocked, awaiting review or at risk, what passed checks, which agent runs are active and with what permissions, and whether the running product is healthy.
- The product keeps its promises **in the machine, not in the copy**: what the interface claims is enforced by the server. *Evidence over credentials* is enforced by the Verification Gate refusing `verified` without evidence — not by a sentence on a page.
- The Yard makes collaboration inspectable, not people watched: measure the quality and completion of work; keep monitoring proportional to the project and the role.

### 5.2 Design and experience

- A distinctive, coherent identity that belongs to ShipYards — not a restyled template. Typography, hierarchy, spacing, proportion, colour and surfaces, depth, iconography and motion are deliberate and consistent.
- Every component's whole lifecycle is designed: default, hover, focus, active/pressed, loading, disabled, success, error, empty, and constrained layouts. Unfinished states are never hidden behind a beautiful first screen.
- **Inspect the actual rendered product, iteratively.** Code that looks right is not evidence that it renders right.
- Excellent to use, not merely attractive in a screenshot. Intuitive navigation, keyboard usability, accessibility, refined transitions where they help.

### 5.3 Frontend

- Reflects real application state — never hardcoded demonstrations, never placeholder data dressed as real.
- Integrated with the real backend; maintainable, consistent, responsive, accessible, performant, predictable, easy to extend.
- Forms, routing, data fetching, error boundaries and loading states are deliberate; duplicated business logic and inconsistent behaviour are defects.

### 5.4 Backend and API

- A production system's discipline: clear domain boundaries, consistent contracts, server-side validation, authentication and authorization, transaction safety and data integrity, idempotency where duplicate execution hurts, pagination, rate limits where appropriate, honest error handling, background processing where needed, webhook verification where relevant.
- Designed for unusual input, repeated requests, partial failures and change — not just the happy path from the screens.
- An API exists because the domain needs a boundary, not merely because a screen needs an endpoint.

### 5.5 Security and data

- Security shapes the architecture from the start: correct server-side authorization, role boundaries, secure sessions, input validation, injection and XSS/CSRF defence, secret management, auditability.
- **Hiding a UI control is not access control.**
- Secrets never appear in source, logs, prompts or agent-visible context unless access is necessary and scoped.
- Sensitive project data is tenant-isolated and not silently reused to improve systems for other customers. Data retention, export and deletion are explicit.
- Never weaken security to make a feature easier.

### 5.6 Performance and reliability

- Measure; do not claim. Numbers compared against stated targets, with regressions caught by a repeatable run (the platform's `npm run bench` is the pattern; `platform/docs/ARCHITECTURE.md` §8).
- Do not claim scalability because of a framework or cloud provider. Name the actual bottleneck.
- Important failures never disappear silently: structured logs, request ids, error envelopes, health checks, graceful shutdown.

### 5.7 Evidence and honesty

- Every "done" has proof (`docs/00-how-we-build.md` §4.1). Honest reporting is part of the craft, not a courtesy.
- Communication is direct and technically honest: the problem, the solution, the trade-offs, how it was verified. Uncertainty and incomplete work are stated, never concealed.
- Do not claim a feature is tested when the tests were not run.

### 5.8 How world-class fails: the tells of "AI-generated"

The bar is easier to recognise from its opposite. Any of these in a slice is a defect:

1. **Template shapes** — the dashboard grid, the card soup, marketing words that could sell any product. Nothing in it is specific to ShipYards.
2. **Feature-demo behaviour** — it shows the idea instead of doing the job; data is illustrative; the flow ends at the screenshot.
3. **Happy-path-only engineering** — loading, empty, error, disabled, conflict and permission states are missing or defaulted.
4. **Placeholder data presented as real**, or an output that is never persisted but looks persisted.
5. **Breadth without depth** — many half-built things, nothing finished to the bar.
6. **Domain confusion** — screens that do not know the difference between an organization and a Yard, between a stage and a deliverable, between usage and quality.
7. **Unkept promises** — the copy claims a guarantee (verified with evidence, approved by a human, role-restricted) that the code does not enforce.

## 6. The non-negotiables

Ten principles. They are binding on every layer, every screen and every agent run. Where a principle can be enforced by the machine, it must be.

- **P1 — Evidence over credentials.** Evaluate and ship by what can be verified. In talent: projects, contributions, quality signals with provenance — not résumés alone, and not a public portfolio taken at face value. In work: the Verification Gate — `verified` requires deliverable-linked passing `ai_audit` or `manual_signoff` evidence; the server refuses it otherwise (`platform/src/modules/keel/service.ts`).
- **P2 — Human judgment remains central.** AI accelerates; people stay responsible for goals, architecture, acceptance and consequential decisions. Agent runs that propose state changes never apply them; a human decision at the Approval Gate does.
- **P3 — Shared context.** Requirements, code, decisions, deliverables, agent context, deployment and operational history stay connected. No one should have to reconstruct project context from scattered messages.
- **P4 — Quality over activity.** Correctness, reliability and accepted outcomes. Lines of code, tokens consumed, time online, keystrokes and commit counts are never measures of work quality; usage is a resource signal, not a score.
- **P5 — Least privilege.** People and agents receive only the access their work needs; agent identities are separate from human identities with their own scoped credentials; external access expires.
- **P6 — Reviewable autonomy.** Agents explain what they did and leave traces (run records, Logbook); they respect approval boundaries. Autonomy grows only when reliability has been demonstrated for a specific task class.
- **P7 — Portability.** Customers keep control of code, data and deployment choices: exports, standard Git workflows, transparent data handling. The value comes from orchestration and continuity — not from making departure expensive.
- **P8 — Progressive complexity.** A solo builder can start simply; larger teams can adopt deeper controls as they grow. The power exists for those who need it; it does not block those who do not.
- **P9 — Composable infrastructure.** Integrate mature external providers (source control, models, cloud, identity, monitoring) before rebuilding them. Build proprietary where it clearly differentiates: identity and evidence, the Yard, deliverable-to-code traceability, agent governance, unified context.
- **P10 — Inspectable, not watched.** Audit the quality and history of work; never surveil people.

## 7. Anti-goals

What ShipYards must never become. Each is a real temptation, not a straw man.

- **AG-1 — Not a point product.** ShipYards is not a freelance listing site, not a dashboard that links unrelated tools, not an AI coding tool, not a project-management app, not a hosting provider. Each of those is a component of a larger system. A feature that makes ShipYards look more like one of them instead of more connected is off-aim.
- **AG-2 — Not a claim that AI replaces every specialist or engineering role.** Agents are bounded workers with declared capabilities, scope, permissions, execution records and review.
- **AG-3 — No productivity theatre.** Lines of code, tokens consumed, hours online, keystrokes and commit volume never become productivity metrics. High token use can mean hard work or waste; more code can mean more complexity.
- **AG-4 — No surveillance.** Audit trails exist so work is inspectable and accountable — not to watch people or encourage performative activity.
- **AG-5 — No false green.** A green status indicator may not hide architectural or security problems. Show evidence, express uncertainty, and let technical reviewers reach the detail.
- **AG-6 — No lock-in.** Customers retain control of their code, data and deployment choices. Value must come from orchestration and continuity, not from making leaving costly.
- **AG-7 — No generic AI product feel.** No template-shaped screens, no demo-only features, no placeholder data posing as real, no unfinished states behind a nice first screen.
- **AG-8 — No unverified claims.** Not "done" because it compiles; not "scalable" because of a framework; not "secure" because the button is hidden; not "tested" if the tests were not run.
- **AG-9 — No building everything at once.** Sequence around one complete workflow; integrate commodity infrastructure first; add proprietary depth where usage shows the real constraint.
- **AG-10 — No features because they are technically possible.** Every meaningful feature has a clear purpose connected to a real job.
- **AG-11 — No unchecked autonomy.** No destructive, production or permission-changing action by an agent without a gate. Secrets never enter prompts, logs or agent-visible context unless access is necessary and scoped.

## 8. Success measures

The measures that would show ShipYards is achieving its aim. They are product and quality indicators, not commercial forecasts. **Honest state:** no product analytics are instrumented yet (2026-12-26). What exists that measures something true today: 27 integration tests proving the backend invariants, the benchmark targets (`platform/docs/ARCHITECTURE.md` §8), and the Logbook.

| Area | What would show success |
|---|---|
| Activation | Time from signup to first useful Yard; percentage of new founders who create a project, invite a contributor or connect a repository |
| Talent trust | Percentage of profiles with verifiable project evidence; accuracy of ownership claims; rate of successful matches; dispute frequency |
| Collaboration | Deliverables with clear owners and acceptance criteria; handoff success; review turnaround; repeat collaboration within a Yard |
| Engineering quality | Test pass rate; escaped defect rate; regression frequency; review findings resolved; dependency and security issue status |
| Agent reliability | Task completion with accepted results; human rework required; tool failure rate; policy violations; rollback and escalation frequency |
| Delivery | Time from approved change to preview; deployment success rate; rollback rate; release traceability |
| Operations | Service availability; incident detection and resolution time; backup success; recovery test success; recurring incident rate |
| User experience | Founder confidence in project status; contributor clarity about ownership; setup friction; usability of permissions and approvals |

## 9. Where we are against the aim (2026-12-28)

| Area | State | Evidence / note |
|---|---|---|
| Verified backend spine — Helm (auth, orgs, members, RBAC), Keel (Yards, Deliverables, Contracts, Stages, lifecycle, Verification Gate, Momentum), Evidence (GitHub check, AI audit), Foundry (registry, provider gateway, runs, Approval Gate), Logbook, Ops | `built · verified` | `platform/docs/ARCHITECTURE.md` §10; `platform/README.md`: 27 integration tests on real PostgreSQL and real HTTP; benchmark measured 2026-12-26 |
| Foundry with a real model (Gemini or OpenAI-compatible) | `built · unverified` | Code exists for Gemini and OpenAI-compatible providers (`OpenAiProvider` added in M3.5); no `GEMINI_API_KEY` or `OPENAI_API_KEY` has been used here — real model calls not yet verified |
| GitHub private repositories / token path | `built · unverified` | Public repository checks and the public `expressjs/express` snapshot verified live (M4.1); private-repo connect/read with a token proven only against a fake GitHub (no `GITHUB_TOKEN`) |
| Fresh frontend `web/` | `built · verified` (local; M2.1b–M4.1 self-built — independent review due) | Covers every built backend route; typechecks clean; 175 unit/SSR tests in 34 suites (2026-12-31); browser-walked in headless Chromium from M1.1 through M4.1 (`docs/evidence/`); never deployed; no production build verified; not run in CI |
| Frontend wiring of the old prototype (`work-7pm`) | `planned` | Untouched legacy prototype |
| Collaboration depth — threads, documents, decisions, reviews | `built · verified` (M2.3, `OD-32`–`OD-35`) | Layer 3 |
| Collaboration depth — in-app notifications and live updates (SSE) | `built · verified` (M2.4, `OD-38`, `OD-40`, `OD-87`; single-process) | Layer 3 |
| Collaboration depth — handover snapshots | `built · verified` (M2.5, `OD-39`; append-only `handovers`) | Layer 3 |
| Collaboration depth — allocation budgets, capacity requests and run admission | `built · verified` (M2.6, `OD-36`; `allocations`, `allocation_requests`; self-built — independent review due at M2 end) | Layer 3 |
| Collaboration depth — text mentions, notification email | `planned` | Layer 3 |
| Delivery — environments, builds, checks, previews, releases (Slipway) | `planned` | Layer 5 |
| Hosting and operations | `planned` | Layer 6 |
| Talent — evidence-led profiles, discovery, hiring | `planned` | Layer 1 beyond identity |
| Allocation — token budgets per Yard, member or agent; requests and limits | `built · verified` (M2.6, `OD-36`; monthly token limits, usage from succeeded runs, capacity requests, admission gate) | `docs/13-backend-api.md` §7.10 — cost or money budgets, reservation and stopping running agents `planned` |
| Sonar (search and matching) | `planned` | Later steps per `platform/docs/ARCHITECTURE.md` §10 |
| Realtime (SSE notification stream and Yard Logbook stream) | `built · verified` (M2.4, `OD-40`, `OD-87`; single-process, 300 ms poll) | `docs/13-backend-api.md` §7.8 |
| Handover (frozen Yard snapshot) | `built · verified` (M2.5, `OD-39`; append-only `handovers`) | `docs/13-backend-api.md` §7.9 |
| Allocation (token budgets and run admission) | `built · verified` (M2.6, `OD-36`; migration `0007_allocation.sql`) | `docs/13-backend-api.md` §7.10 |
| Run lifecycle (background runs, cancel, provider timeout, crash recovery) | `built · verified` (M3.1, `OD-41`, `OD-48`; migration `0008_run_lifecycle.sql`; single-process worker) | `docs/13-backend-api.md` §7.4 |
| Approval gate depth (autonomy table, `status_transition` approvals applied through Keel, approval assignment) | `built · verified` (M3.2, `OD-42`, `OD-47`; migration `0009_approval_gate_depth.sql`; manual assignment only — no routing or notifications) | `docs/13-backend-api.md` §7.4; `docs/08-layer-4-foundry.md` §5.3–§5.4 |
| Context and data (context contract per task class, redaction, recorded manifest, provider data terms) | `built · verified` (M3.3, `OD-44`, `OD-10`; migration `0010_context_and_data.sql`; pattern-based redaction; stub provider proved, live Gemini with an assembled context not exercised) | `docs/13-backend-api.md` §7.4; `docs/08-layer-4-foundry.md` §5.1; `docs/14-data-security.md` §7 |
| Agent identities, installs, versions (agents as explicit run attributes, per-Yard installs with tool scopes and pinned versions, `agent_version` on runs) | `built · verified` (M3.4, `OD-20`, `OD-43`; migration `0011_agent_installs.sql`; tool scopes are declared and checked against the task class's contract — no executable tools yet; catalog agents are migration-seeded, no third-party submission or review flow) | `docs/13-backend-api.md` §7.4; `docs/08-layer-4-foundry.md` §4.4; `docs/14-data-security.md` §7 |
| Provider routing and evaluation (approved-provider catalog with a per-task-class routing rule, one evaluation per finished run, audit-verdict regression flags) | `built · verified` (M3.5, `OD-45`, `OD-46`; migration `0012_routing_and_evaluations.sql`; the routing rule and the OpenAI/Gemini wire paths are covered by tests with fake providers — the stub provider is the one proved in the walk, live Gemini and OpenAI calls not exercised; the evaluator is deterministic `rules-v1`, no model-graded evaluation) | `docs/13-backend-api.md` §7.4; `docs/08-layer-4-foundry.md` §4.3, §5.5; `docs/14-data-security.md` §7 |
| Next agent roles — QA Engineer, Security Reviewer, Documentation Engineer | `built · verified` (M3.6, `OD-5`; migration `0013_next_agent_roles.sql`; three approved built-ins installed by default; advisory evidence never satisfies the gate; a `document_draft` approval creates the Document only when a supervisor, admin or owner approves; stub only — live provider runs not exercised; no code-writing or repository access) | `docs/13-backend-api.md` §7.4; `docs/08-layer-4-foundry.md` §5.6; `docs/evidence/m3-6/` |
| Repository connection and read context (Slipway) — one GitHub repository per Yard, declared-path snapshot pinned to one commit, context contract v2 repository source, `read:repository` | `built · verified` (M4.1, `OD-49`, `OD-50`, `OD-56`, `OD-58` builder defaults — owner may redirect; migration `0014_slipway_repository.sql`; public repo read live, private-repo token path proven against a fake GitHub only; self-built — independent review due) | `docs/13-backend-api.md` §7.11; `docs/09-layer-5-slipway.md` §4.2; `docs/evidence/m4-1/` |

**In one paragraph.** The backend spine already demonstrates the core loop: an organization and a Yard exist; a Deliverable is scoped with a three-part contract and ordered stages; an agent can draft a Deliverable, which waits as a pending approval until a human decides; a human completes stages, records evidence (a live GitHub snapshot, an AI audit verdict, or a manual sign-off); the Verification Gate refuses `verified` without evidence; Momentum is computed from persisted state; and every step lands in the append-only Logbook. What the aim still needs: a founder-facing product that meets §5, the collaboration, delivery and hosting layers, and the talent layer the vision opens with. That is everything a founder would actually touch.

## 10. Open decisions at the level of the aim

These belong to the owner and are tracked in `docs/17-decisions.md` as `OD-<n>`. Until they are settled they stay open — builders may not assume an answer. The remaining open product decisions are listed in `docs/reference/vision.md` §18.

- **First customer segment** — solo founders, early-stage startups, agencies, or small established businesses?
- **What a Yard is organised around** — one product, one company, one team, or a defined project? Should one company have several Yards by default?
- **Minimum verification standard for a contributor profile** — which signals are verified, which are self-reported, how are they labelled?
- **The smallest end-to-end workflow** that proves ShipYards is more valuable than separate tools.
- **Hosting approach** — a deployment orchestration layer over external providers, or a narrower managed hosting product?
- **Fate of the frozen frontends** — `web/` (fresh; built and browser-walked locally, never deployed) and `work-7pm/` (legacy) — finish, replace, or retire?

## 11. Tensions and risks

The honest risks of the aim, and the product response (full original list: `docs/reference/vision.md` §17):

| Risk | Why it matters | Response |
|---|---|---|
| Trying to build everything at once | The vision spans several product categories and can lose focus | Sequence around one complete core workflow; integrate commodity infrastructure first |
| Weak talent verification | A profile or repository can misrepresent ownership and ability | Show provenance; label self-reported vs verified; correction and dispute flows |
| AI-generated code quality | Output can be incorrect, insecure or hard to maintain | Tests, review, security checks, documented acceptance criteria, accountable ownership |
| Agent permissions and data exposure | Agents may touch sensitive code, credentials or production systems | Isolation, least privilege, scoped secrets, audit logs, approval gates |
| Token metrics become productivity scores | Consumption is misleading and invites waste | Usage is a resource signal; outcomes and quality are evaluated separately (AG-3) |
| Founder dashboard oversimplifies engineering | Green indicators can hide architectural or security problems | Show evidence, express uncertainty, let technical reviewers inspect detail (AG-5) |
| Hosting reliability expectations | Running customer production software is a serious reliability obligation | Mature providers first; clear service boundaries; backups and tested recovery |
| Vendor lock-in concerns | Companies hesitate to put code and production in a new platform | Export, standard Git workflows, portable deployments, transparent data handling (P7) |
| Marketplace trust and conduct | Fake portfolios, poor collaboration, abusive reviews | Moderation, verified evidence, dispute resolution, fair review controls |
| Too much monitoring | Surveillance damages trust and invites gaming | Role-appropriate, transparent, focused on work outcomes (AG-4) |
| Process vs taste | A clean process can still produce a mediocre product | `docs/00-how-we-build.md` §3.6: checkpoints on the real artifact; the owner's judgment is the last word on taste |
