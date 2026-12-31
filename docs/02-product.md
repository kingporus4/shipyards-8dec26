# 02 — Product

> **Orientation.** *Who ShipYards serves, what they need to get done, the journeys the product must carry end to end, and the thesis that makes it different.* This is the product-level *what*: the users and their jobs (§3), the truths and invariants the product experience must keep (§4), the journeys and capabilities with what exists today (§5), the product quality bar and anti-goals (§6), what this doc does not own (§7), how we prove it (§8), open decisions (§9), tensions and risks (§10).
>
> Read after `docs/01-aim.md`. Domain words and states: `docs/03-vocabulary.md`. Original intent: `docs/reference/vision.md` §§2–4, 6–15. System structure: `docs/04-system.md`. State as of 2026-12-31: the backend core loop is `built · verified` (including editable yards, archive/restore, ownership, dependencies and stage editing — M2.1a/M2.1b; organization Logbook — M2.2; work objects — threads, documents, decisions and reviews — M2.3, as builder defaults `OD-32`–`OD-35`; notifications and live updates — M2.4, as builder defaults `OD-38`, `OD-40`, `OD-87`; handover snapshot — M2.5, as a builder default `OD-39`; allocation budgets, capacity requests and run admission — M2.6, as a builder default `OD-36`; agent runs that execute outside the request with cancel, provider timeout and crash recovery — M3.1, as builder defaults `OD-41`, `OD-48`; the autonomy table, `status_transition` approvals applied through Keel and approval assignment — M3.2, as builder defaults `OD-42`, `OD-47`; context contracts per task class with recorded manifests, redaction and provider data terms — M3.3, as builder defaults `OD-44`, `OD-10`; per-Yard agent installs with tool scopes and pinned versions, and the agent version recorded on every run — M3.4, as builder defaults `OD-20`, `OD-43`; provider routing over the approved-provider catalog (`gemini`, `openai`, explicit `stub`) and per-run evaluations stored per organization and Yard with audit-verdict regression flags — M3.5, as builder defaults `OD-45`, `OD-46`; three specialist agent roles installed by default — QA Engineer and Security Reviewer record advisory evidence that never satisfies the Verification Gate, and Documentation Engineer's draft waits as a `document_draft` approval and becomes a Document only when approved — M3.6, as a builder default `OD-5`, stub only; and one GitHub repository connected per Yard with a declared-path snapshot pinned to one commit, read by the five deliverable-bound task classes at context contract v2 — M4.1, as builder defaults `OD-49`, `OD-50`, `OD-56`, `OD-58` (public repo read live; private-repo token path against a fake GitHub only); the M3 exit owner checkpoint is awaiting the owner); the founder-facing console is `built · verified` (`web/`, browser-walked M1.5–M4.1); talent, collaboration depth (text mentions, notification email, automatic approval routing and assignment notifications, cost budgets, budget reservation, run retry/backoff), the rest of Slipway (environments, builds, previews, releases), delivery and hosting are `planned`.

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
| **Founder / company operator** — the coordinating user | Turn an idea into a product; coordinate the people and systems involved without needing every implementation detail | Company workspace, product brief, talent discovery, the Yard, agent controls, deployment and operating overview | Organization, roles, Yard, Deliverables with contracts and stages, ownership, dependencies, evidence, agent runs with Approval Gate, Logbook (per Yard and across the organization) — `built · verified` (API). Founder-facing console: `built · verified` (`web/`, browser-walked M1.5–M2.2). Talent discovery, allocation, deployment overview — `planned` |
| **AI-assisted developer / builder** | Show capability through real work, find meaningful work, contribute effectively | Evidence-led profile, verified project history, collaboration tools, deliverable context, Git integration, contribution record | Builder role and Yard work — `built · verified` (API). Evidence-led profile, portfolio, contribution record — `planned` |
| **Technical lead / supervisor** | Guide execution, review quality, manage risk | Deliverable assignment, review status, permission controls, agent approvals, change history, quality signals | Supervisor role, Approval Gate decisions (with self-approval guard and assigned deciders — `OD-47`, M3.2), the autonomy table (`OD-42`, M3.2), approving a status-transition proposal that moves a Deliverable through Keel, evidence review, Verification Gate, Logbook (per Yard and across the organization), in-app reviews (`OD-35`, M2.3), notifications for reviews they can decide (`OD-38`, M2.4), live updates and a frozen handover snapshot for taking over a Yard (`OD-39`, M2.5) — `built · verified` (API). PR-based code review and test status — `planned` |
| **Specialist / consultant** | Contribute expertise to a defined part of a product | Scoped access, relevant documentation, ownership of a deliverable, review workflow, clear handoff | Scoped by organization role — `built · verified`. Deliverable ownership label — `built · verified` (OD-7). Time-limited or per-Yard access, documentation, handoff — `planned` |
| **Agent creator / provider** | Publish an agent that performs a useful, bounded capability | Agent listing, capability description, integrations, permissions manifest, evaluation evidence, version management | Seeded agent registry only (four agents) — `built · verified`. Marketplace, manifests, evaluations — `planned` |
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
| 5 | Connect repositories and documents; assign work with context and acceptance criteria | Repository connections, documents; Deliverables with contracts and stages in the Yard | Deliverables with contract, stages, an owner label and informational dependencies inside the Yard — `built · verified`. Documents, threads, decisions and reviews inside the Yard — `built · verified` (M2.3; `OD-32`–`OD-35`). In-app repository connection and pinned read context — `built · verified` (M4.1, `OD-49`, `OD-50`, `OD-56`, `OD-58`; one GitHub repository per Yard, `admin`+ connect/disconnect, declared-path snapshot pinned to a commit; public repo live, private-repo token path against a fake GitHub only) |
| 6 | Install agents for review, testing, security, documentation — only the permissions each needs | Agent registry, install, scoped authorization | Seeded registry (4 agents), runs, Approval Gate (drafts and status transitions, with the autonomy table `OD-42` and approval assignment `OD-47`) — `built · verified`. Install/authorize/tool permissions — `planned` |
| 7 | Allocate and monitor AI resources by person, task or agent | Allocation: limits, requests, usage view | Monthly token limits per Yard, member and agent; usage this month from succeeded runs (by member and by agent); requests a supervisor decides; a new run refused `422 allocation_exceeded` when the first applicable limit is used up — `built · verified` (M2.6, `OD-36`); a run executes outside the request and can be cancelled — `built · verified` (M3.1, `OD-41`, `OD-48`). Cost or money budgets, per-task budgets and reservation — `planned` |
| 8 | Review implementation: pull requests, tests, quality signals, supervisor approval | Code review, test evidence, approvals | Approval Gate for agent-drafted plans, status-transition proposals and AI audit evidence — `built · verified`. In-app reviews (`requested → approved | changes_requested`, supervisor-decided, M2.3) — `built · verified`. PR-based review and test-run evidence — `planned` |
| 9 | Deploy to preview and staging, validate, release under controlled permissions | Environments, builds, previews, promotion, gates | `planned` (Slipway, layer 5) |
| 10 | Monitor, respond to incidents, maintain dependencies, plan improvements | Health, incidents, backups, maintenance | `planned` (layer 6) |

### 5.2 The built core loop — what works today, end to end

This loop is built and verified in `platform/` (API + database + Logbook). **Every later layer plugs into this loop; none bypasses it.**

1. **Sign up or sign in** — `POST /api/v1/auth/register` or `/auth/login` returns an opaque session token (Helm). `built · verified`
2. **Create an Organization** — the creator becomes `owner`; `organization.created` is logged. `built · verified`
3. **Open a Yard** — name and product brief; the Yard starts `in_dry_dock` with a slug unique in the organization; `yard.created`. `built · verified`
4. **Scope a Deliverable** — title, the three-part contract (Domain Constraint, Architectural Boundary, Definition of Done), ordered stages; it starts `scoped`; `deliverable.created`. `built · verified`
5. **Draft with AI (optional)** — a `draft-deliverable` run with `spec-writer` or `solution-architect`. The draft is not a Deliverable: it waits as a `pending` Approval (`approval.requested`). Without a model key the API answers `503 ai_not_configured` and records no run. `built · verified` with the stub provider; real Gemini calls `built · unverified`
6. **A human decides** — supervisor or above approves or rejects. Approving applies the draft: the Deliverable and its Stages are created with the source run linked, the Approval becomes `applied`, and `approval.approved` is logged — all in one transaction. Rejecting logs `approval.rejected` and leaves no Deliverable. The requester cannot decide their own request unless owner/admin; while an approval is assigned to one decider only that assignee may decide it (M3.2, `OD-47`), and a `status_transition` approval moves the Deliverable through Keel in the same transaction (M3.2, `OD-42`). `built · verified`
7. **Work the stages** — complete or reopen each Stage (`stage.completed` / `stage.reopened`); add, rename, reorder or remove stages while the Deliverable is not `verified` (OD-30; `stage.added` / `stage.renamed` / `stage.reordered` / `stage.removed`). `built · verified`
8. **Move the lifecycle** — `scoped → executing → checks_passing`, one step at a time; `deliverable.status_changed`. `built · verified`
9. **Record evidence** — one of: a live GitHub repository check (`github_repo`, `evidence.github_checked`); an `audit-deliverable` run producing an AI audit verdict (`ai_audit`, `evidence.recorded`); or a manual sign-off (`manual_signoff`). `built · verified` for GitHub checks (public repositories), AI audits (stub provider) and manual sign-off (`POST /api/v1/yards/:yardId/evidence/manual-signoff`, `admin`+, `evidence.manual_signoff`).
10. **Pass the Verification Gate** — `checks_passing → verified` is accepted only with deliverable-linked passing audit or manual sign-off evidence; otherwise `422 evidence_required`. `built · verified`
11. **See where things stand** — Momentum (counts, stage completion, readiness label) is computed server-side from persisted state and returned with the Yard and the Yard list; the Logbook shows the trail, cursor-paginated — per Yard, and across the whole organization at `/app/logbook` (`OD-37`, M2.2). Work objects (threads, documents, decisions, reviews) record their own events in the same Logbook (M2.3). A member is told what needs them in a private inbox (`/app/notifications`, `Mark read`, `Mark all read`), and open screens update without a reload over server-sent events with a visible Live / Reconnecting indicator and refetch after reconnect (M2.4, OD-38, OD-40, OD-87). A handover freezes the Yard's record — brief, momentum, deliverables with owners and evidence links, standing decisions, open threads, requested reviews, documents, the logbook position and an optional note — into an immutable snapshot the next owner can read (M2.5, OD-39). The Yard's `Allocation` tab sets, edits and removes monthly token limits for the whole Yard, a member or an agent, shows usage this month by member and by agent, and lets builders request more capacity for a supervisor to decide; a new agent run is refused server-side with `422 allocation_exceeded` when the first applicable limit (yard → member → agent) is used up, and runs in flight are never killed (M2.6, OD-36). `built · verified`

What the loop does **not** yet have: email invitations, cost or money budgets and budget reservation, the rest of Slipway (branches, pull requests, environments, builds, previews, releases), delivery and operations (see §5.9 and §9). Per-Deliverable ownership is a responsibility label only (OD-7) and dependencies are informative only (OD-8) — neither adds a gate.

### 5.3 The task loop (target shape)

Every work item follows: **Deliverable → execution → evidence → review → release.** Each has an owner, context, expected outcome, constraints and acceptance criteria (in the contract); a human or an agent does the work; the result is recorded as a reviewable change; checks provide evidence; an authorized person approves consequential changes; the release and the running service stay linked to the original Deliverable.

Today the loop's skeleton is the Deliverable lifecycle plus evidence; **release** arrives with layer 5. A Deliverable carries an owner label and informational dependencies (OD-7, OD-8); ownership grants no permissions and hard blockers do not exist.

### 5.4 The agent lifecycle (target shape)

| Phase | What it must do | Today |
|---|---|---|
| Discover | Find an agent by task, tools, domain, quality evidence, compatibility | `GET /api/v1/agents` lists the seeded registry with version, declared tools, source (`builtin` \| `catalog`) and review status: **Spec Writer** (`spec-writer`, drafts deliverables), **Solution Architect** (`solution-architect`, drafts deliverables with architectural boundaries), **Deliverable Auditor** (`deliverable-auditor`, audits deliverables), **Transition Planner** (`transition-planner`, proposes the next lifecycle status of a Deliverable — M3.2), and — M3.4 — two catalog agents: **Evidence Auditor** (`evidence-auditor` v1.0.0, `approved`, audits deliverables and evidence) and **Release Notes Drafter** (`release-notes-drafter` v0.9.0, `pending` review — not installable) — `built · verified`. Per-Yard install with tool scopes and the catalog are M3.4 (`OD-43`). Marketplace discovery — `planned` |
| Install & authorize | Add to a Yard; grant the minimum tools, repositories, environments, data scopes | `planned` |
| Assign | Give a task, context, constraints and a definition of done | Choose the agent and mode on a run (`draft-deliverable`, `audit-deliverable`) — `built · verified` |
| Execute | Work in an isolated, observable runtime; record actions, outputs, tool calls | Run recorded with provider, model, status, input, output, error, tokens — `built · verified`. Runs execute inline in the request; isolation, tools, sandbox — `planned` |
| Review | Tests, policy checks and human approval gates decide whether the result can be used | Approval Gate for drafts and status transitions (with the autonomy table and assigned deciders); AI audit evidence for audits — `built · verified` |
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
| Project overview: purpose, priorities, scope, milestones, status, important decisions | Name and product brief — editable after creation (OD-30) — and the Yard lifecycle status (`in_dry_dock → launched → refitting`) — `built · verified`. Archive and restore — `built · verified` (OD-30). Decisions as first-class records with supersession chains (OD-34, M2.3) — `built · verified`. Structured overview, milestones — `planned` |
| People and roles | Organization membership with roles — `built · verified`. Roles are per organization today, not yet per Yard — note for the collaboration layer (`docs/07-layer-3-yard.md`) |
| Work management: deliverables, owners, acceptance criteria, blockers, review states | Deliverables, contracts, stages (editable until verified, OD-30), lifecycle, statuses, owner label (OD-7), informational dependencies and derived review state (OD-8), bounded lists (OD-31) — `built · verified`. Blocking dependencies, acceptance-criteria objects, manual review states — `planned` |
| Source-code context: repositories, branches, pull requests, commits, reviews | Read-only GitHub repository check as evidence — `built · verified`; one connected GitHub repository per Yard with a declared-path snapshot pinned to one commit — `built · verified` (M4.1). Branches, pull requests, review links and writes — `planned` |
| Shared knowledge: requirements, decisions, API docs, runbooks, handovers | Versioned documents (kinds `requirements`, `architecture`, `api`, `runbook`, `handover`, `note`; immutable version history; conflict-guarded edits — OD-33, M2.3), threads with comments and resolve/reopen (OD-32, M2.3) and decision records (OD-34, M2.3) — `built · verified`. In-app notifications with a private inbox (OD-38) and live updates of the open Yard and inbox over server-sent events (OD-40, OD-87) — `built · verified` (M2.4). A handover snapshot of the Yard's record for the next owner (OD-39), immutable and with an optional note — `built · verified` (M2.5). Text mentions, email delivery — `planned` |
| Archived work: yards and deliverables that are set aside, not deleted | Archived yards stay readable and restorable; archived deliverables leave momentum and default lists, drop their dependency edges and are restorable; every write refuses while archived — `built · verified` (OD-30, OD-31) |
| AI workforce: installed agents, active runs, allowed tools, approvals, execution history | Registry, runs, approvals, evidence — `built · verified` (six seeded agents, three task classes, status-transition approvals and assignment — M3.2; per-Yard installs with pinned version and tool scopes, runs gated on the install, `agentVersion` on run rows — M3.4; provider routing over the approved-provider catalog and per-run evaluations with verdict, regression and review outcome — M3.5; three specialist roles installed by default — QA Engineer and Security Reviewer recording advisory evidence, Documentation Engineer drafting a Document behind an approval — M3.6; and the repository source in context contract v2 read at the pinned commit through the `read:repository` scope — M4.1, `OD-49`, `OD-50`, `OD-56`, `OD-58`). Third-party agent submission and review, executable tool enforcement, code-writing agents, repository writes and the rest of M4, deployment agents (M5), approval routing and assignment notifications — `planned` |
| Resource controls: allocation per person or agent, usage visibility, limits, requests | Monthly token budgets per Yard, member and agent; usage this month by member and by agent from succeeded runs; capacity requests with supervisor decisions; run admission (`422 allocation_exceeded`) — `built · verified` (M2.6, `OD-36`). Cost or money budgets and reservation — `planned` |
| Quality and delivery: test results, build status, review status, deployment state, unresolved issues | Evidence, Verification Gate, Momentum — `built · verified`. In-app reviews with a supervisor decision and self-decision lock (OD-35, M2.3) — `built · verified`. Tests, builds, deployments — `planned` |

**Supervisor visibility.** Progress is judged on accepted outcomes, review findings, test pass rates, unresolved defects, dependency health, security findings, deployment outcomes and whether work meets its contract — never on activity counters (§4 T6).

### 5.7 Delivery and operations (target shape)

**Partly built:** the repository connection and pinned read context — M4.1 (`docs/09-layer-5-slipway.md` §4.2). **Planned:** branches and pull requests, environments, builds, previews and releases (layer 5 — `docs/09-layer-5-slipway.md`) and hosting (layer 6 — `docs/10-layer-6-hosting.md`). What the journeys must be (`docs/reference/vision.md` §§9–10):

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
| Source control | Repositories, branches, pull requests, commits, issues, releases | GitHub read-only repository check → evidence — `built · verified` (public repositories; token/private path `built · unverified`); per-Yard repository connection and pinned read snapshot — `built · verified` (M4.1; private-repo connect/read proven against a fake GitHub only). Write flows — `planned` |
| AI model providers | Model APIs, routing, approved inference providers | Provider interface (`AiProvider`) with Gemini (real) and explicit stub — `built · verified`; real Gemini calls `built · unverified` |
| Development tools | Editors, coding environments, terminals, build systems, package registries | `planned` |
| Cloud and hosting | Compute, containers, managed databases, storage, DNS, CDN, deployment APIs | `planned` |
| Communication | Team chat, email notifications, alerts | Team chat and email — `planned`; in-app notifications are built on the Yard layer (M2.4, `OD-38`) |
| Identity | SSO, directories, authentication providers | `planned` |
| Monitoring and security | Logs, traces, metrics, error reporting, vulnerability scanners, incident systems | `planned` |
| Business services | Analytics, support, documentation, CRM, billing | `planned` |

**Third-party ecosystem (target):** external providers may offer agents, integrations, templates and workflows under a consistent install, permission, evaluation and versioning model. Every third-party component declares what data it accesses, what actions it can take and what it depends on.

**EarlyBirdHire:** a distinct product (opportunity and talent discovery). A person or company may discover an opportunity or talent there and move into ShipYards to execute. Never collapse the two into one product identity.

### 5.9 The product surface map

The surfaces the product must have, with their status. This is a product inventory, **not a layout or navigation spec** — visual direction and interface architecture belong to `docs/11-design-system.md` and `docs/12-frontend.md`.

| Surface | Job it serves | Today |
|---|---|---|
| Sign in, register, organization onboarding | Enter ShipYards; create the first organization | `built · verified` (`web/`, browser-walked M1.5–M2.2) over `built · verified` API |
| Overview — the founder's home | What is being built, how far along (Momentum), what needs attention (pending approvals) | `built · verified` (`web/`, browser-walked M1.5–M2.2; includes Archived yards) over `built · verified` API |
| Yard — Deliverables, Approvals, Evidence, Repository, Threads, Documents, Decisions, Reviews, Handover, Allocation, Agents, Evaluations, Logbook | The workspace: contract, stages, lifecycle, evidence, decisions, history | `built · verified` (`web/`, browser-walked M1.5–M4.1 — yard controls, ownership, dependencies, stage editing, bounded lists, work objects, live updates, handover, allocation, background agent runs with cancel and timeout, `Propose with AI` on a Deliverable and at the verification gate, status-transition approvals with the autonomy strip, assignment and assigned-only deciding, the run's `Audit context:` record, and the Yard `Agents` tab — installed agents with version and tool scopes, catalog with approval state, admin install/update/uninstall — and the Yard `Evaluations` tab — per-run evaluations with verdict and regression, the approved-provider catalog and routing rules, the Deliverable's `Specialist agents` panel — `Write test plan`, `Run risk review`, `Draft document` — advisory QA and risk evidence cards, `Document draft` approvals with `Approve & create document`, the created runbook in Documents, the Agents tab `7 installed · 9 in the registry` — M3.6 — and the `Repository` tab — admin connect form, pinned snapshot card, snapshot files with expandable content, `Disconnect repository`, reviewer read-only, `Repository @2b40687 ×2` in the QA context line — M4.1) over `built · verified` API |
| Approvals inbox (organization-wide) | Review and decide proposals that wait for a human | `built · verified` (`web/`, browser-walked M1.5–M3.3 — autonomy strip, status-transition cards with rationale and assign control, `Open to any decider` / `Assigned to …` lock, assigned-only deciding, decided-is-final, `Context & data` panel with contracts, redaction rules, isolated data and provider terms (M3.3), mobile `390`) over `built · verified` API |
| Members and roles | Who belongs to the organization and what each role can do | `built · verified` (`web/`, browser-walked M1.5–M2.2) over `built · verified` API |
| Organization Logbook | The founder's cross-Yard activity view: membership and organization events alongside Yard activity, with a scope switch and a link into each Yard's Logbook (`OD-37`) | `built · verified` (`web/`, browser-walked M2.2) over `built · verified` API |
| Talent discovery and profiles | Find contributors by evidence; show capability | `planned` |
| Collaboration — threads, documents, decisions, reviews | Keep context in the Yard instead of messages | `built · verified` (M2.3; `OD-32`–`OD-35`; `web/`, browser-walked M2.3) over `built · verified` API. Text mentions — `planned` |
| Notifications and live updates | Tell a member what needs them; keep an open screen current without a reload | `built · verified` (M2.4; `OD-38`, `OD-40`, `OD-87`; `web/`, browser-walked M2.4) over `built · verified` API — in-app inbox with unread badge, notification and Yard Logbook SSE streams, Live / Reconnecting indicator, reconnect catch-up. Email — `planned` |
| Handover | Freeze the Yard's record into one immutable snapshot the next owner can read, with evidence links | `built · verified` (M2.5; `OD-39`; `web/`, browser-walked M2.5) over `built · verified` API — generate with an optional note from the Yard `Handover` tab, read the frozen snapshot (deliverables, evidence links, decisions, threads, reviews, documents, logbook position); `builder`+ generates, `reviewer`+ reads; append-only |
| Allocation and usage | Monthly token budgets per Yard, member and agent, usage shown against limits, capacity requests with a supervisor decision, run admission | `built · verified` (M2.6; `OD-36`; `web/`, browser-walked M2.6) over `built · verified` API — the Yard `Allocation` tab shows usage tiles and per-member / per-agent breakdowns, budget cards (`Used up`, remaining, `Set by`), `Set allocation` / `Edit allocation` and `Request more capacity` dialogs, supervisor `Approve budget` / `Decline` with notes; a refused draft shows `422 allocation_exceeded` and creates nothing; approving sets the limit in the same step. Cost budgets and reservation — `planned` |
| Background agent runs | A draft or audit run keeps working after the request returns, can be cancelled by its requester or a supervisor, is stopped at the provider timeout, and is reconciled if the worker dies | `built · verified` (M3.1; `OD-41`, `OD-48`; `web/`, browser-walked M3.1) over `built · verified` API — `Draft with AI` and the audit button show `Run status: Queued`/`Running` with `Cancel run`, and surface the outcome (approval waiting, `Audit passed`, `The run was cancelled — nothing was proposed.`, or a failed run with its error code); the Logbook records `Agent run cancelled` and `Agent run failed — <code>`; retry/backoff and streaming run status — `planned` |
| Approval gate depth | The autonomy table says which task classes wait for approval; a status-transition proposal moves a Deliverable only through a human decision; a pending approval can be assigned to one supervisor, admin or owner who alone may decide it | `built · verified` (M3.2; `OD-42`, `OD-47`; `web/`, browser-walked M3.2) over `built · verified` API — the Approvals page shows the `Agent autonomy` strip; `Propose with AI` on a Deliverable waits as a `status_transition` approval (`Proposed move SCOPED → EXECUTING`, rationale, `Approve & move deliverable`); a supervisor assigns it from the card (`Assign decider`), the card locks for everyone else, and the assignee's decision moves the Deliverable in the same transaction; an autonomous audit run creates no approval; routing, assignment notifications and deployment kinds — `planned` |
| Context and data | What a run may send per task class is declared (sources, fields, limits, versions), secrets are redacted before anything is stored or sent, and the console states the provider data terms | `built · verified` (M3.3; `OD-44`, `OD-10`; `web/`, browser-walked M3.3) over `built · verified` API — each run records a manifest (`contextManifest`: contract version, sources and versions, bytes, redaction counts) next to the redacted input, a finished audit or transition shows `Audit context:` / `Proposal context:`, the Approvals page shows `Context & data`, and a context above 131 072 bytes is refused `422 context_too_large`; original rows are never rewritten; configurable contracts per organization, custom redaction rules, per-organization provider choice (deployment-level provider routing exists — M3.5) and a zero-retention tier — `planned` |
| Agent installs and versions | Agents are explicit attributes of a run, not principals; each Yard installs the agents it may use — pinned version, declared tool scopes — and every run records the version it ran at | `built · verified` (M3.4; `OD-20`, `OD-43`; `web/`, browser-walked M3.4) over `built · verified` API — the four built-ins are installed with the Yard and a catalog agent installs only when the registry marks it `approved`; a run with an agent not installed in the Yard is refused `422 agent_not_installed` (no run row, no event) and the `Run audit` button disables when no audit agent is installed; a grant missing a tool the task class needs is refused `422 tool_not_granted`; each run row carries `agentVersion` (run record line `… · deliverable-auditor v1.0.0`); install, update and uninstall are admin-only and recorded in the Logbook (`agent.installed`, `agent.updated`, `agent.uninstalled`); executable tool enforcement (no tools run yet), third-party submission and review, agent principals and per-agent budgets — `planned` |
| Provider routing and evaluation | Each task class routes to the first approved, configured provider in its order (Gemini, OpenAI-compatible, explicit stub); every finished run gets one evaluation row with its outcome, audit verdict, regression flag and review outcome, stored per organization and Yard | `built · verified` (M3.5; `OD-45`, `OD-46`; `web/`, browser-walked M3.5) over `built · verified` API — `GET /api/v1/providers` lists the approved-provider catalog, routing rules and active provider; `GET /api/v1/orgs/:orgId/evaluations` lists only the caller's organization's rows with filters (`yardId`, `agentSlug`, `mode`, `regressions=true`, `limit`) and a per-agent summary; an audit that falls `pass` → `needs-work` is stored `regression: true` with a reason naming the previous evaluation; approval-linked runs move `review pending` → `review applied` / `review rejected`; the console `Evaluations` tab shows all of it. Live Gemini and OpenAI calls (no key; routing is proved with fake providers and the OpenAI wire format with a fake `fetch`), per-organization routing, failover and a model-graded evaluator — `planned` |
| Specialist agent roles | QA Engineer, Security Reviewer and Documentation Engineer are installed by default in every Yard; test plans and risk reviews are recorded as advisory evidence that never satisfies the gate; a document draft waits in Approvals and creates a Document only when a supervisor, admin or owner approves | `built · verified` (M3.6; `OD-5`; `web/`, browser-walked M3.6; stub only) over `built · verified` API — each role has its spec, refusal-path tests and one recorded run; `platform/tests/agent-roles.test.ts` (14), `web/tests/agent-roles.test.ts` (11), `docs/evidence/m3-6/` (13 screenshots, 30 checks). Live provider runs, code-writing, repository writes and the rest of M4, deployment roles (M5) — `planned` |
| Repository connection and read context | A Yard connects one GitHub repository (`admin`+); its declared paths are snapshotted at one commit SHA and read by the five deliverable-bound task classes at context contract v2; `reviewer`+ reads; the token is never shown | `built · verified` (M4.1; `OD-49`, `OD-50`, `OD-56`, `OD-58` builder defaults; `web/`, browser-walked M4.1; public repo live, private-repo token path against a fake GitHub only) over `built · verified` API — `platform/tests/slipway-repository.test.ts` (14), `web/tests/repository.test.ts` (7), `docs/evidence/m4-1/` (9 screenshots, 32 checks). Branches, pull requests, environments, builds, secrets, releases — `planned` |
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

- **Which initial agent roles ship first** — the registry today holds Spec Writer, Solution Architect, Deliverable Auditor and Transition Planner (M3.2; the fourth exists because status transitions are a task class the autonomy table must cover) plus two catalog agents that are not installed by default — Evidence Auditor v1.0.0 (approved) and Release Notes Drafter v0.9.0 (pending) — M3.4. The vision names code review, QA, security triage, documentation, debugging as candidates for bounded, useful agents.
- **How acceptance criteria are set** — how a founder defines the Definition of Done and how much AI should assist in breaking a brief into Deliverables.
- **Per-Deliverable ownership** — decided 2026-12-27 (OD-7, builder default — owner may redirect): an optional owner label on the Deliverable, set to an organization member; it grants no permissions.
- **Export path** — how customers take code, deliverables, documentation, agent traces and deployment configuration with them (P7, AG-6).
- **What data may improve project-level context, and what must remain isolated and private.**
- **Which source-control providers and environments come first.**
- **Fate of the frontends** — decided 2026-12-26 (OD-11, owner delegated): `web/` is the console; `work-7pm/` is legacy and not extended.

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
