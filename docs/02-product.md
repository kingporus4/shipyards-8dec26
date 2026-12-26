# 02 — Product

> **Orientation.** *Who ShipYards serves, what they need to get done, the journeys the product must carry end to end, and the thesis that makes it different.* This is the product-level *what*: the users and their jobs (§3), the truths and invariants the product experience must keep (§4), the journeys and capabilities with what exists today (§5), the product quality bar and anti-goals (§6), what this doc does not own (§7), how we prove it (§8), open decisions (§9), tensions and risks (§10).
>
> Read after `docs/01-aim.md`. Domain words and states: `docs/03-vocabulary.md`. Original intent: `docs/reference/vision.md` §§2–4, 6–15. System structure: `docs/04-system.md`. State as of 2026-12-26: the backend core loop is `built · verified`; the founder-facing UI is `built · unverified` (`web/`, frozen); talent, collaboration depth, delivery and hosting are `planned`.

## Contents

1. Purpose
2. Who and the job
3. The users and their jobs-to-be-done
4. Domain truths and invariants
5. Journeys and capabilities
6. Quality bar and anti-goals
7. Boundaries and contracts
8. How we prove it
9. Open decisions
10. Tensions and risks

## 1. Purpose

The aim (`docs/01-aim.md`) says *why* ShipYards exists. This doc says **what the product does for whom** — and how a founder moves through it from an idea to a running product.

It settles: the six users and their jobs; the truths about their work the product must respect; the journeys that must work end to end; what part of each journey exists today. It is the reference for deciding whether a proposed capability is in the product, out of it, or premature.

## 2. Who and the job

- **The owner** — confirms that a capability serves a real job, and settles open decisions (§9).
- **Every builder** — before building anything, names the user and the job it serves, and finds which journey in §5 it belongs to. A capability that cannot be traced to a job here is a feature without a purpose (AG-10).
- **A fresh agent** — uses §3 to know who it is building for and §5 to see what exists, so it neither rebuilds the built core loop nor pretends a planned capability works.

## 3. The users and their jobs-to-be-done

| User | What they need to accomplish | ShipYards must provide | Today |
|---|---|---|---|
| **Founder / company operator** — the coordinating user | Turn an idea into a product; coordinate the people and systems involved without needing every implementation detail | Company workspace, product brief, talent discovery, the Yard, agent controls, deployment and operating overview | Organization, roles, Yard, Deliverables with contracts and stages, evidence, agent runs with Approval Gate, Logbook — `built · verified` (API). Founder-facing console: `built · unverified` (`web/`, frozen). Talent discovery, allocation, deployment overview — `planned` |
| **AI-assisted developer / builder** | Show capability through real work, find meaningful work, contribute effectively | Evidence-led profile, verified project history, collaboration tools, deliverable context, Git integration, contribution record | Builder role and Yard work — `built · verified` (API). Evidence-led profile, portfolio, contribution record — `planned` |
| **Technical lead / supervisor** | Guide execution, review quality, manage risk | Deliverable assignment, review status, permission controls, agent approvals, change history, quality signals | Supervisor role, Approval Gate decisions (with self-approval guard), evidence review, Verification Gate, Logbook — `built · verified` (API). Code review and test status — `planned` |
| **Specialist / consultant** | Contribute expertise to a defined part of a product | Scoped access, relevant documentation, ownership of a deliverable, review workflow, clear handoff | Scoped by organization role — `built · verified`. Time-limited or per-Yard access, documentation, handoff — `planned` |
| **Agent creator / provider** | Publish an agent that performs a useful, bounded capability | Agent listing, capability description, integrations, permissions manifest, evaluation evidence, version management | Seeded agent registry only (three agents) — `built · verified`. Marketplace, manifests, evaluations — `planned` |
| **Business using the software** | Keep applications secure, reliable and useful after launch | Monitoring, incident context, backups, maintenance agents, deployment history, operational controls | `planned` (layer 6) |

Two jobs cut across all of them, and the product is judged on them:

- **The founder's job: supervise without drowning in detail.** At any moment a founder must be able to answer: what is being built and why; who or what is responsible; what is complete, blocked, awaiting review or at risk; what passed checks; which agent runs are active and with what permissions; whether the running product is healthy. Technical users must always be able to reach the detail behind each answer.
- **The builder's job: contribute with context, not archaeology.** A contributor should not have to reconstruct project context from scattered messages every time they start work — the Yard holds it.

## 4. Domain truths and invariants

### 4.1 Product truths

These are true of ShipYards' users and work. A generic product does not know them; they are why our screens and flows differ from a template.

- **T1 — The founder is the coordinating user.** The founder supervises; the technical user inspects. Every founder-facing summary must be traceable to the detail a technical reviewer would need (AG-5).
- **T2 — Work is defined by its contract.** A Deliverable without a Domain Constraint, an Architectural Boundary and a Definition of Done is not work — it is a wish. The contract is a first-class part of the object, not a description field.
- **T3 — Evidence decides what ships.** `Verified` is not a state anyone sets by hand. It is a conclusion the system accepts only when evidence is on record (the Verification Gate).
- **T4 — Agents propose; humans decide.** An AI-drafted change to the plan waits as an Approval until a human decides it. The run that produced it is recorded with its provider and model.
- **T5 — Continuity is the product.** Work moves brief → deliverable → contributor or agent → evidence → verification → delivery → operations without anyone re-entering context. Anything that splits this chain is a product defect (the central bet, `docs/01-aim.md` §3.2).
- **T6 — Usage is a resource signal; outcomes measure quality.** No line of code, token count, hours online, keystrokes or commit count ever becomes a productivity measure (AG-3, P4).
- **T7 — Collaboration is inspectable, not watched.** Audit and history exist so work can be trusted and handed over — not to monitor people (P10).
- **T8 — Progressive complexity.** A solo founder runs one Yard with one Deliverable and a few stages; a team adds supervisors, approvals, evidence and budgets. Deeper controls never block the simple path (P8).
- **T9 — AI-assisted work is legitimate.** Using AI never reduces a contributor's credibility. The signal is whether the person can direct, evaluate and stand behind the result.
- **T10 — Verified and self-reported claims are labelled differently.** A signal carries its provenance and confidence; nothing self-reported is displayed as verified.
- **T11 — Context starts in people's heads.** The product's first job is to get the brief, the contract, the decisions and the evidence out of messages and into the Yard.

### 4.2 Product invariants

The layer docs state the enforcement detail (`docs/06-layer-2-keel.md`, `docs/08-layer-4-foundry.md`; `docs/14-data-security.md`). At product level these must always hold:

- **INV-PROD-1** — A Deliverable reaches `verified` only with deliverable-linked evidence that is an `ai_audit` with verdict `pass` or a `manual_signoff`. The server refuses otherwise (`422 evidence_required`).
- **INV-PROD-2** — No agent-proposed state change is applied without a human approval decision; the requester cannot approve their own request unless owner or admin.
- **INV-PROD-3** — Every state-changing action is recorded in the Logbook in the same transaction as the change.
- **INV-PROD-4** — Every figure shown to a user as truth (status, Momentum, counts) is derived from persisted server state — never computed optimistically by the client.
- **INV-PROD-5** — Nothing appears in the product as real data unless it is persisted data. Illustrative, temporary or sample content is labelled as such.
- **INV-PROD-6** — A user sees only their organization's data, and only what their role permits. The server enforces both.
- **INV-PROD-7** — Every AI run records the provider and model that served it. Missing AI availability is surfaced as `503 ai_not_configured`; there is no fabricated success.
- **INV-PROD-8** — Deliverable lifecycle states are server-enforced and move forward one step at a time; anything else is refused (`422 invalid_transition`).

## 5. Journeys and capabilities

Status tags mean what they mean everywhere (`docs/README.md` §5). "API" means the backend endpoint is verified; a screen over it counts separately.

### 5.1 The end-to-end company journey

The journey a founder must be able to complete — the product is the sum of these steps working. This is the vision's journey (`docs/reference/vision.md` §11) with today's honest state.

| # | Step | What it means | Today |
|---|---|---|---|
| 1 | Create a company workspace and describe the product | Organization + a Yard with its product brief (the customer problem, users, intended outcome) | Organization and Yard with a product brief — `built · verified` (API) |
| 2 | Turn the description into a brief, features, constraints, open questions | AI-assisted structuring of the brief into scoped work | Partial: a `draft-deliverable` run drafts one Deliverable from a prompt — `built · verified`. Brief structuring — `planned` |
| 3 | Invite an initial supervisor or technical collaborator | Add a member by email with a role | `built · verified` (existing accounts only; email invitations `planned`) |
| 4 | Discover AI-assisted developers through evidence and select contributors | Evidence-led profiles, contribution verification, shortlists | `planned` |
| 5 | Connect repositories and documents; assign work with context and acceptance criteria | Repository connections, documents; Deliverables with contracts and stages in the Yard | Deliverables with contract and stages, assigned inside the Yard — `built · verified`. In-app repository connection and documents — `planned` (a read-only GitHub check exists as evidence) |
| 6 | Install agents for review, testing, security, documentation — only the permissions each needs | Agent registry, install, scoped authorization | Seeded registry (3 agents), runs, Approval Gate — `built · verified`. Install/authorize/tool permissions — `planned` |
| 7 | Allocate and monitor AI resources by person, task or agent | Allocation: limits, requests, usage view | `planned` (Allocation). Per-run token counts are recorded — `built · verified` |
| 8 | Review implementation: pull requests, tests, quality signals, supervisor approval | Code review, test evidence, approvals | Approval Gate for agent-drafted plans and AI audit evidence — `built · verified`. PR-based review and test-run evidence — `planned` |
| 9 | Deploy to preview and staging, validate, release under controlled permissions | Environments, builds, previews, promotion, gates | `planned` (Slipway, layer 5) |
| 10 | Monitor, respond to incidents, maintain dependencies, plan improvements | Health, incidents, backups, maintenance | `planned` (layer 6) |

### 5.2 The built core loop — what works today, end to end

This loop is built and verified in `platform/` (API + database + Logbook). **Every later layer plugs into this loop; none bypasses it.**

1. **Sign up or sign in** — `POST /api/v1/auth/register` or `/auth/login` returns an opaque session token (Helm). `built · verified`
2. **Create an Organization** — the creator becomes `owner`; `organization.created` is logged. `built · verified`
3. **Open a Yard** — name and product brief; the Yard starts `in_dry_dock` with a slug unique in the organization; `yard.created`. `built · verified`
4. **Scope a Deliverable** — title, the three-part contract (Domain Constraint, Architectural Boundary, Definition of Done), ordered stages; it starts `scoped`; `deliverable.created`. `built · verified`
5. **Draft with AI (optional)** — a `draft-deliverable` run with `spec-writer` or `solution-architect`. The draft is not a Deliverable: it waits as a `pending` Approval (`approval.requested`). Without a model key the API answers `503 ai_not_configured` and records no run. `built · verified` with the stub provider; real Gemini calls `built · unverified`
6. **A human decides** — supervisor or above approves or rejects. Approving applies the draft: the Deliverable and its Stages are created with the source run linked, the Approval becomes `applied`, and `approval.approved` is logged — all in one transaction. Rejecting logs `approval.rejected` and leaves no Deliverable. The requester cannot decide their own request unless owner/admin. `built · verified`
7. **Work the stages** — complete or reopen each Stage; `stage.completed` / `stage.reopened`. `built · verified`
8. **Move the lifecycle** — `scoped → executing → checks_passing`, one step at a time; `deliverable.status_changed`. `built · verified`
9. **Record evidence** — one of: a live GitHub repository check (`github_repo`, `evidence.github_checked`); an `audit-deliverable` run producing an AI audit verdict (`ai_audit`, `evidence.recorded`); or a manual sign-off (`manual_signoff`). `built · verified` for GitHub checks (public repositories) and AI audits (stub provider). Manual sign-off is accepted by the gate but **no API records one yet**.
10. **Pass the Verification Gate** — `checks_passing → verified` is accepted only with deliverable-linked passing audit or manual sign-off evidence; otherwise `422 evidence_required`. `built · verified`
11. **See where things stand** — Momentum (counts, stage completion, readiness label) is computed server-side from persisted state and returned with the Yard and the Yard list; the Logbook shows the trail, cursor-paginated. `built · verified`

What the loop does **not** yet have: per-Deliverable ownership, a founder-facing console that is verified, email invitations, allocations, in-app repository connection, delivery and operations (see §5.9 and §9).

### 5.3 The task loop (target shape)

Every work item follows: **Deliverable → execution → evidence → review → release.** Each has an owner, context, expected outcome, constraints and acceptance criteria (in the contract); a human or an agent does the work; the result is recorded as a reviewable change; checks provide evidence; an authorized person approves consequential changes; the release and the running service stay linked to the original Deliverable.

Today the loop's skeleton is the Deliverable lifecycle plus evidence; **release** arrives with layer 5. Per-Deliverable assignment does not exist in the schema yet (open, §9).

### 5.4 The agent lifecycle (target shape)

| Phase | What it must do | Today |
|---|---|---|
| Discover | Find an agent by task, tools, domain, quality evidence, compatibility | `GET /api/v1/agents` lists the seeded registry: **Spec Writer** (`spec-writer`, drafts deliverables), **Solution Architect** (`solution-architect`, drafts deliverables with architectural boundaries), **Deliverable Auditor** (`deliverable-auditor`, audits deliverables) — `built · verified`. Marketplace discovery — `planned` |
| Install & authorize | Add to a Yard; grant the minimum tools, repositories, environments, data scopes | `planned` |
| Assign | Give a task, context, constraints and a definition of done | Choose the agent and mode on a run (`draft-deliverable`, `audit-deliverable`) — `built · verified` |
| Execute | Work in an isolated, observable runtime; record actions, outputs, tool calls | Run recorded with provider, model, status, input, output, error, tokens — `built · verified`. Runs execute inline in the request; isolation, tools, sandbox — `planned` |
| Review | Tests, policy checks and human approval gates decide whether the result can be used | Approval Gate for drafts; AI audit evidence for audits — `built · verified` |
| Learn | Preserve task outcomes and evaluations without exposing confidential data across tenants | `planned` |

Standing requirements for this layer, from the vision (`docs/reference/vision.md` §8): isolated execution for untrusted code; secrets out of prompts, logs and agent-visible context unless scoped; confirmation for destructive operations, production changes, permission changes and sensitive data access; a full trace of instructions, context, tool calls, outputs, approvals and resulting changes; support for stop, cancel, timeout, retry, rollback and escalation; evaluation on task success, regression rate, security, cost efficiency and review outcomes — not only speed. Autonomy increases only when reliability has been demonstrated for a specific task class (P6).

### 5.5 Talent: discovery, proof and hiring (target shape)

`planned` beyond organization membership. What the product must eventually offer (`docs/reference/vision.md` §7):

- **Evidence-led profile** — skills and preferences; portfolio of applications, repositories, documentation, deployments; contribution evidence (commits, pull requests, ownership, responsibilities); the execution story (the problem, the person's role, the decisions, the AI tools used, what they personally validated); quality evidence (tests, docs, security practice, maintenance history); structured references with safeguards.
- **Verification how it works** — connect source control with explicit permission and verify ownership or contribution access; the developer explains their own role (ownership is never inferred from repository visibility); contribution evidence is inspected; optional practical work sample; collaborators can confirm responsibilities, with the source and confidence of every signal labelled.
- **Fair evaluation of the AI-era builder** — problem-solving, specification quality, context management, architecture, debugging, critical review of AI outputs, testing, security awareness, ability to maintain; AI usage never counts against a builder.
- **Hiring workflow** — founder describes the work; recommendations from capability evidence, relevance, availability, collaboration signals; portfolio and evidence review; agreed scope, acceptance criteria, access, communication; the contributor joins the appropriate Yard with the minimum access; the work becomes part of the documented history subject to permissions.
- **Trust and abuse prevention** — verified facts distinguished from self-reported claims; copied portfolios and fabricated ownership detected; a correction and dispute process; never a ranking by popularity, followers or raw activity; configurable profile visibility and connected-account permissions.

### 5.6 Yard collaboration (what the Yard holds)

The vision's inventory of a Yard (`docs/reference/vision.md` §6) with today's state:

| The Yard holds | Today |
|---|---|
| Project overview: purpose, priorities, scope, milestones, status, important decisions | Name and product brief — `built · verified`. Structured overview, milestones — `planned` |
| People and roles | Organization membership with roles — `built · verified`. Roles are per organization today, not yet per Yard — note for the collaboration layer (`docs/07-layer-3-yard.md`) |
| Work management: deliverables, owners, acceptance criteria, blockers, review states | Deliverables, contracts, stages, lifecycle, statuses — `built · verified`. Per-Deliverable owner, blockers, review states — `planned` |
| Source-code context: repositories, branches, pull requests, commits, reviews | Read-only GitHub repository snapshot as evidence — `built · verified`. Connected repositories and review — `planned` |
| Shared knowledge: requirements, decisions, API docs, runbooks, handovers | `planned` |
| AI workforce: installed agents, active runs, allowed tools, approvals, execution history | Registry, runs, approvals, evidence — `built · verified`. Install, tool permissions — `planned` |
| Resource controls: allocation per person or agent, usage visibility, limits, requests | `planned` (Allocation); per-run token counts recorded — `built · verified` |
| Quality and delivery: test results, build status, review status, deployment state, unresolved issues | Evidence, Verification Gate, Momentum — `built · verified`. Tests, builds, deployments — `planned` |

**Supervisor visibility.** Progress is judged on accepted outcomes, review findings, test pass rates, unresolved defects, dependency health, security findings, deployment outcomes and whether work meets its contract — never on activity counters (§4 T6).

### 5.7 Delivery and operations (target shape)

`planned` (layers 5 and 6; `docs/09-layer-5-slipway.md`, `docs/10-layer-6-hosting.md`). What the journeys must be (`docs/reference/vision.md` §§9–10):

- **Development** — repository connections with explicit permissions; branches and pull requests linked to Deliverables; development, preview, staging and production environments; builds and tests with readable logs and repeatable results; secrets and environment variables with role-based access; shared context for people and agents; technical documentation and change history; a clear handoff.
- **AI context management** — task-specific context assembled from approved sources, scoped to the task and the caller's permissions, and version-aware, so an agent never unknowingly works on stale requirements or code.
- **Human-in-the-loop** — AI-generated code enters normal engineering controls: diff inspection, automated tests, static analysis, dependency checks, review, acceptance criteria.
- **Deployment** — connect a repository and select the service; configure build and runtime; preview deployments for changes; build, test, security checks and required approvals; promote to staging or production; monitor health, logs, errors, performance, usage; roll back or redeploy safely.
- **Hosting capabilities (target set)** — application and container hosting; managed databases; object and file storage; domains and TLS; CDN and delivery; serverless and scheduled execution; preview and staging environments; logs, metrics, traces; backups and recovery; secrets and configuration; scaling and reliability.
- **Operational loop** — an incident creates a Deliverable, attaches the logs, identifies the last deployment, can ask an agent to investigate, routes findings to a developer and tracks the fix through tests and release — feeding back into planning.
- **Infrastructure stance** — ShipYards may orchestrate established cloud providers through a control plane before owning physical infrastructure; proprietary infrastructure is added only where it clearly improves reliability, control or portability (P9).

### 5.8 Integrations and the ecosystem

Integration is a foundation, not an add-on (vision §13). Today and target:

| Integration area | What connects | Today |
|---|---|---|
| Source control | Repositories, branches, pull requests, commits, issues, releases | GitHub read-only repository check → evidence — `built · verified` (public repositories; token/private path `built · unverified`). Connected repositories and write flows — `planned` |
| AI model providers | Model APIs, routing, approved inference providers | Provider interface (`AiProvider`) with Gemini (real) and explicit stub — `built · verified`; real Gemini calls `built · unverified` |
| Development tools | Editors, coding environments, terminals, build systems, package registries | `planned` |
| Cloud and hosting | Compute, containers, managed databases, storage, DNS, CDN, deployment APIs | `planned` |
| Communication | Team chat, email notifications, alerts | `planned` |
| Identity | SSO, directories, authentication providers | `planned` |
| Monitoring and security | Logs, traces, metrics, error reporting, vulnerability scanners, incident systems | `planned` |
| Business services | Analytics, support, documentation, CRM, billing | `planned` |

**Third-party ecosystem (target):** external providers may offer agents, integrations, templates and workflows under a consistent install, permission, evaluation and versioning model. Every third-party component declares what data it accesses, what actions it can take and what it depends on.

**EarlyBirdHire:** a distinct product (opportunity and talent discovery). A person or company may discover an opportunity or talent there and move into ShipYards to execute. Never collapse the two into one product identity.

### 5.9 The product surface map

The surfaces the product must have, with their status. This is a product inventory, **not a layout or navigation spec** — visual direction and interface architecture belong to `docs/11-design-system.md` and `docs/12-frontend.md`.

| Surface | Job it serves | Today |
|---|---|---|
| Sign in, register, organization onboarding | Enter ShipYards; create the first organization | `built · unverified` (`web/`, frozen) over `built · verified` API |
| Overview — the founder's home | What is being built, how far along (Momentum), what needs attention (pending approvals) | `built · unverified` (`web/`) over `built · verified` API |
| Yard — Deliverables, Evidence, Approvals, Logbook | The workspace: contract, stages, lifecycle, evidence, decisions, history | `built · unverified` (`web/`) over `built · verified` API |
| Approvals inbox (organization-wide) | Review and decide proposals that wait for a human | `built · unverified` (`web/`) over `built · verified` API |
| Members and roles | Who belongs to the organization and what each role can do | `built · unverified` (`web/`) over `built · verified` API |
| Talent discovery and profiles | Find contributors by evidence; show capability | `planned` |
| Collaboration — threads, documents, decisions | Keep context in the Yard instead of messages | `planned` |
| Allocation and usage | Budgets, limits, requests | `planned` |
| Delivery — environments, builds, previews, releases | Take a verified change to a running product | `planned` |
| Hosting and operations | Health, incidents, backups, maintenance | `planned` |

## 6. Quality bar and anti-goals

A capability is "in the product" only when:

1. it serves a user and a job in §3;
2. it works end to end against real persisted state — not a demonstration;
3. every state of its flow is designed: loading, empty, error, disabled, success, and the unhappy paths (§5 of `docs/01-aim.md` is the bar);
4. its proof exists (`docs/00-how-we-build.md` §4.1), and its capability row here carries the tag.

Product-specific tests of quality:

- **The founder's six questions** (§3) are answerable from the product at any time, and each answer can be traced to its detail.
- **The continuity test** — from a Deliverable a user can reach its contract, its stages, its evidence, the approvals and agent runs that touched it, and its Logbook events.
- **The progressive-complexity test** — a solo founder can go from organization to Yard to Deliverable to evidence to `verified` with no role beyond owner and no AI; nothing requires the full apparatus.
- **The distinctiveness test** — the screen, the words and the flow carry ShipYards' truths (§4). If the same screen could be dropped into any project tool, it is AG-7.

Product anti-goals (the full list is `docs/01-aim.md` §7): no feature outside the shared model (AG-1); no productivity metric (AG-3); no false green — a summary never replaces the evidence below it (AG-5); no state owned by the client (INV-PROD-4); no step that creates data the system does not own; no generic template surface (AG-7); no unverified claim (AG-8).

## 7. Boundaries and contracts

- **Words and states** — `docs/03-vocabulary.md` is binding: concepts, wire values, display labels, retired words.
- **System structure, cross-cutting rules, contracts** — `docs/04-system.md` (this batch).
- **Layer internals** — each layer's objects, invariants, endpoints and proof live in its layer doc: `docs/05-layer-1-helm-talent.md` … `docs/10-layer-6-hosting.md`.
- **Interface standards** — the design system and frontend standards (`docs/11-design-system.md`, `docs/12-frontend.md`), API conventions (`docs/13-backend-api.md`), data and security (`docs/14-data-security.md`), proof detail (`docs/15-quality-verification.md`).
- **This doc does not decide** layout, navigation structure, copy, component design, database schema or API shapes. It defines the jobs, the journeys and the truths — the builder decides the how (`docs/00-how-we-build.md` §3).

## 8. How we prove it

- **The golden path is executable.** `platform/tests/spine.test.ts` walks an integration flow against real PostgreSQL and real HTTP: organization → Yard → Deliverable and stages → Lifecycle and the Verification Gate refusing `verified` without evidence → agent run → Approval Gate → evidence → `verified` → Logbook. A change that breaks the loop breaks this suite.
- **Every journey claim has evidence.** A capability is tagged `built · verified` only with the proof named; screens count only when driven in a real browser against the real backend, their states seen (`docs/00-how-we-build.md` §4.2).
- **Founder walkthrough at checkpoints.** At an owner checkpoint the founder walks the six questions (§3) on the real artifact; anything that cannot be answered from the product is a gap, not a documentation item.
- **Product measures** — `docs/01-aim.md` §8. No product analytics are instrumented yet; instrumentation is itself a planned slice and a decision for the roadmap.
- **Tags are kept honest.** When a journey row changes state, the row and its proof change in the same increment (R7).

## 9. Open decisions

Product-shaping decisions that belong to the owner. The register is `docs/17-decisions.md` (`OD-<n>`); the aim-level ones are already listed in `docs/01-aim.md` §10. Until settled, none of these may be assumed by a builder:

- **Which initial agent roles ship first** — the registry today holds Spec Writer, Solution Architect and Deliverable Auditor. The vision names code review, QA, security triage, documentation, debugging as candidates for bounded, useful agents.
- **How acceptance criteria are set** — how a founder defines the Definition of Done and how much AI should assist in breaking a brief into Deliverables.
- **Per-Deliverable ownership** — no assignee exists in the schema; whether ownership is a field on a Deliverable, tied to memberships, or something else is a Foundry/Keel-layer decision.
- **Export path** — how customers take code, deliverables, documentation, agent traces and deployment configuration with them (P7, AG-6).
- **What data may improve project-level context, and what must remain isolated and private.**
- **Which source-control providers and environments come first.**
- **Fate of the frontends** — `web/` (fresh, unverified) and `work-7pm/` (legacy).

## 10. Tensions and risks

| Tension | What goes wrong | Response |
|---|---|---|
| Founder simplicity vs engineering depth | A clean dashboard hides the problem it should reveal | Every summary traces to evidence; technical detail is reachable (T1, AG-5) |
| Breadth vs depth | Many half-built capabilities, none finished | Sequences and tags: a capability is "in" only when proven (§6); nothing is built because it is technically possible (AG-10) |
| AI speed vs quality | Drafts and audits look authoritative and are accepted unread | Contracts, Approval Gate, evidence, Verification Gate; AI proposes, humans decide (T4) |
| Openness vs trust in talent | Requiring credentials or formal proof shuts out capable AI-assisted builders; accepting everything admits fraud | Evidence-led signals with labelled provenance; AI usage never penalised (T9, T10) |
| Monitoring vs surveillance | Visibility features drift into watching people | P10, T7, AG-4 |
| Integration vs lock-in | Convenience becomes captivity | P7, AG-6: export paths, standard Git, transparent data handling |
| Autonomy vs control | Agents doing more is useful until it is dangerous | Reviewable autonomy (P6); approval gates; autonomy grows only with demonstrated reliability per task class |
| Continuity vs scope creep | "While we're here" features expand past the shared model | The continuity test; a capability with no job in §3 is not built (AG-1, AG-10) |
