# 07 — Layer 3 · Yard Collaboration

> **Orientation.** *The shared workspace where people and agents work from one context instead of scattered messages: what the Yard holds, how collaboration works, and which parts exist today.* **Built and verified today:** the core collaboration surface — shared overview (name + product brief), work items with status, the evidence trail, the org-wide approvals inbox, run history, and the Yard's activity record (the Logbook). **Planned:** threads and comments, documents and shared knowledge, decisions as objects, reviews, mentions and notifications, realtime activity, Allocation (token/compute resource governance). **No separate module exists for this layer** — the built surface is delivered by Keel, Foundry, Evidence and Logbook.
>
> Read after `docs/06-layer-2-keel.md`. Product-level view: `docs/02-product.md` §5.6. System rules: `docs/04-system.md` §3, §6. Original intent: `docs/reference/vision.md` §6, §11–§12.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — the collaboration surface
5. What exists today — the Logbook in detail
6. Target shape — the Yard as the shared workspace
7. Quality bar and anti-goals
8. Boundaries and contracts
9. How we prove it
10. Open decisions
11. Tensions and risks

## 1. Purpose

A Yard is only worth using if the context a contributor needs is already in it — the brief, the work, the decisions, the evidence, the history. This doc records what the Yard shares today, how its activity record works, and the standard for the collaboration features still to be built.

## 2. Who and the job

- **A builder of collaboration features** — sees what the Yard already exposes and which layer owns each existing piece, so the new surface plugs in instead of duplicating.
- **A reviewer** — checks that new collaboration never becomes a second source of state and never turns inspectability into surveillance.
- **A fresh agent** — learns what the Logbook contains, how to page it, and which verbs exist.

## 3. Domain truths and invariants

### 3.1 Truths

- **Context belongs to the Yard, not to messages.** Anything a contributor needs to do the work lives in Yard objects that are queryable — not only in a conversation.
- **The Logbook is the activity record.** Every state change is an event, in the same database transaction as the change, append-only.
- **Humans and agents are both actors.** Events carry the acting user and, when an agent ran, the agent slug.
- **A decision that changes work lands on the work.** Threads and documents may explain a decision; a status change, contract change, approval or evidence row is what makes it true.
- **Collaboration is inspectable, not watched** (P10, T7). Activity exists for trust, handover and audit — never for scoring people.
- **The Yard is where the founder supervises** without reading every implementation detail, and where the technical reviewer reaches the detail behind any summary (`docs/02-product.md` §3).

### 3.2 Invariants (target bar — enforced today only where marked)

- **INV-YARD-1 — One Yard, one scope.** Every collaboration object belongs to exactly one Yard (hence one organization) and is visible only to members of that organization with the required role. *Built for today's objects* (Yard, Deliverable, evidence, approvals, runs, logbook — INV-HELM-6, INV-KEEL-10).
- **INV-YARD-2 — No parallel state.** Threads, documents and comments never hold the truth about status, evidence, approvals or assignment; those live in their own objects and events. *Built in principle* — none of those collaboration objects exist yet.
- **INV-YARD-3 — Attribution.** Every event and every future piece of shared content names its author — a user, and for agent-caused records also the agent slug. Agent-authored content is labelled as agent-authored. *Built in the Logbook* (`actorUserId`, `actorAgentSlug`).
- **INV-YARD-4 — Handover-ready work.** At any time a Yard shows who is responsible for each work item and the context a successor needs. *Partly built* — work items and history exist; per-Deliverable ownership does not (`docs/06-layer-2-keel.md` §11).
- **INV-YARD-5 — Inspectable, not watched.** No presence tracking, no time-online, no keystroke or activity leaderboard may be derived from Yard activity. *A standing review rule.*
- **INV-YARD-6 — Notifications respect visibility.** A mention or notification reaches only users who may already read the content it refers to, and carries nothing beyond what the recipient may read.
- **INV-YARD-7 — No silent edits of the record.** The Logbook stays append-only; edits and deletions of future shared content are recorded as events.

## 4. What exists today — the collaboration surface

| Capability | What a member can do today | Where | Status |
|---|---|---|---|
| **Shared overview** | Read the Yard's name and product brief (set at creation; not editable) | `GET /yards/:yardId` | `built · verified` |
| **People and roles** | See who belongs to the organization and with what role | `GET /orgs/:orgId/members` | `built · verified` — organization-wide, not per Yard |
| **Work items** | See Deliverables with contract, stages, status; create, edit, complete stages, advance status | Keel routes | `built · verified` |
| **Progress** | Read Momentum (counts, stage completion, readiness label) — server-computed | `GET /yards/:yardId`, `GET /orgs/:orgId/yards` | `built · verified` |
| **Evidence trail** | List evidence recorded in the Yard, newest first (default 50, max 100) | `GET /yards/:yardId/evidence` | `built · verified` |
| **Approvals inbox** | List approvals organization-wide with filters `status`, `yardId` (default 50, max 100); decide pending ones | `GET /orgs/:orgId/approvals`, `POST /approvals/:approvalId/decide` | `built · verified` |
| **Agent runs** | List the Yard's runs, newest first (default 25, max 100); start runs | Foundry routes | `built · verified` |
| **Activity record** | Read the Yard's Logbook, newest first, cursor-paginated | `GET /yards/:yardId/logbook` | `built · verified` |
| **Threads and comments** | — | — | `planned` |
| **Documents / shared knowledge** | — | — | `planned` |
| **Decisions** | — | — | `planned` — decisions exist only as Logbook facts |
| **Reviews** | — | — | `planned` — only the Approval Gate exists |
| **Mentions and notifications** | — | — | `planned` |
| **Realtime activity** | — | — | `planned` — SSE is the recorded direction |
| **Presence** | — | — | Not planned; conflicts with INV-YARD-5 / AG-4 |
| **Allocation** (token/compute resource governance) | — | — | `planned` (§6.5) |

Interface: `web/` has the Yard screen with Deliverables, Evidence, Approvals and Logbook tabs (`built · unverified`, frozen).

## 5. What exists today — the Logbook in detail

**Read API.** `GET /api/v1/yards/:yardId/logbook` — `reviewer`+ in the Yard's organization. Query: `limit` (default 50, max 100), `before` (an event id; returns events with a smaller id). Response: `{ events, nextBefore }` — `nextBefore` is the id to pass as `before` for the next page, or `null` when there are no older events. Events are ordered newest first (by id descending).

**Event shape.** `id` (number), `orgId`, `yardId`, `actorUserId`, `actorAgentSlug` (when an agent ran), `verb`, `subjectType`, `subjectId`, `payload`, `createdAt`.

**The 17 verbs recorded today:**

| Area | Verbs |
|---|---|
| Organization | `organization.created`, `organization.member_added`, `organization.member_role_changed` |
| Yard | `yard.created` |
| Deliverables & stages | `deliverable.created`, `deliverable.updated`, `deliverable.status_changed`, `stage.completed`, `stage.reopened` |
| Agent runs | `agent_run.created`, `agent_run.succeeded`, `agent_run.failed` |
| Approvals | `approval.requested`, `approval.approved`, `approval.rejected` |
| Evidence | `evidence.recorded`, `evidence.github_checked` |

**Facts about what is and is not in a Yard's Logbook:**

- Events written with a `yard_id` appear in that Yard's Logbook; organization-level events (`organization.created`, `organization.member_added`, `organization.member_role_changed`) are stored with no `yard_id` — they are written but **not readable through any API today** (the read is Yard-scoped).
- Agent-caused records carry the agent slug: `agent_run.created`, `agent_run.succeeded`, `agent_run.failed`, and the `evidence.recorded` written by an audit run. `approval.requested` is attributed to the requesting user and its payload carries the run id (`agentRunId`).
- **Not recorded:** sign-up, sign-in, sign-out, any read, and any refused request (e.g. a `422` attempt or a `403`). There is no platform-wide feed; the organization index exists in the database (`events(org_id, id desc)`) but no route reads it.
- **Append-only** is enforced by a database trigger: `UPDATE` and `DELETE` on `events` raise. Tested in `spine.test.ts`.
- Payloads are small facts, e.g. status change `{from, to, version}`, approval decision `{deliverableId}` or `{note}`, GitHub check `{repo, ok, status}`.

## 6. Target shape — the Yard as the shared workspace

### 6.1 What a Yard contains (vision §6)

| Part of the Yard | Owner | Status |
|---|---|---|
| Project overview — purpose, priorities, scope, milestones, status, important decisions | Layer 3 (with Keel for status) | Name + brief `built · verified`; the rest `planned` |
| People and roles — founder, administrator, supervisor, builder, specialist, reviewer, guest | Helm | Org roles `built · verified`; per-Yard, guest, expiry `planned` |
| Work management — deliverables, owners, acceptance criteria, blockers, review states | Keel | Deliverables, contract, stages `built · verified`; owner, blockers, dependencies, review states `planned` |
| Source-code context — repositories, branches, pull requests, commits, review links | Slipway | Read-only GitHub snapshot `built · verified`; connections `planned` |
| Shared knowledge — requirements, architecture notes, product decisions, API docs, runbooks, handover notes | Layer 3 | `planned` |
| AI workforce — installed agents, runs, allowed tools, approvals, execution history | Foundry | Registry, runs, approvals `built · verified`; install and tools `planned` |
| Resource controls — per-person / per-agent allocation, usage, limits, approval requests | Open (§10) | `planned` (Allocation) |
| Quality and delivery — test results, build status, review status, deployment state, unresolved issues | Slipway / hosting | Evidence, gate, Momentum `built · verified`; tests, builds, deployments `planned` |

### 6.2 Collaboration model (vision §6)

A founder creates a Yard and invites contributors, each with access appropriate to their role. Work is organized as Deliverables with clear outcomes and acceptance criteria. Contributors work in parallel while shared context keeps implementation aligned. Supervisors see which work is complete, blocked, awaiting review or dependent on another item — answers the Yard must be able to give from its own objects.

### 6.3 Shared knowledge and decisions (target)

- **Documents** — requirements, architecture notes, product decisions, API documentation, runbooks, handover notes; each tied to the Yard, editable under a role rule, with edit history recorded as events (INV-YARD-7).
- **Decisions** — a decision that changes work is recorded and linked to what it changed (Deliverable, contract, evidence). Whether decisions are a first-class object or a labelled event is open (§10).
- **Threads** — discussion attached to a Deliverable or the Yard, resolvable, with the author named; agent comments labelled. A thread can point to the decision it produced, but never *be* the decision (INV-YARD-2).
- **Reviews** — a structured request for a human to look at something, with comments and an outcome, distinct from the automated checks. Whether reviews are a new object or a new approval kind is open.

### 6.4 Activity, notifications, realtime (target)

- **Activity** — the existing Logbook is the backbone; an organization-level view is needed (org events currently unreadable, §5).
- **Notifications and mentions** — in-app first; email is an integration (vision §13). They obey INV-YARD-6 and stay proportional: default to silence, summarize rather than stream.
- **Realtime** — SSE for Yard activity is the recorded direction (D3); today clients refresh resources or read the Logbook cursor. Realtime is an enhancement, never the source of truth: after a reconnect a client fetches state.

### 6.5 Allocation — token and compute resource governance (target)

A founder or supervisor can allocate tokens or AI-compute capacity to contributors and agents, set limits, approve exceptions and inspect usage by project, task or agent; a contributor or agent can request additional capacity (vision §6). The vision is explicit that this is **resource governance, not a measure of work quality** (AG-3). Inputs already recorded: per-run `tokens_in` / `tokens_out` on `agent_runs` (`built · verified`). Nothing else is built; which layer owns it is open (§10).

### 6.6 Supervisor visibility (target)

Judge progress on accepted outcomes, review findings, test pass rates and coverage, unresolved defects, dependency health, security findings, deployment outcomes and whether work meets its acceptance criteria. **Never** use lines of code, tokens consumed, time online or keystrokes, or commit count alone as productivity (vision §6; AG-3, AG-4).

## 7. Quality bar and anti-goals

- **Today's surface is real data.** Every panel on a Yard reads persisted rows — no placeholders, no derived numbers the client makes up.
- **New collaboration surfaces must answer a job.** A thread, document or notification that does not improve the handover, the decision record or the founder's ability to supervise is not built (AG-10).
- **Anti-goals:** a chat product competing with Slack; a wiki detached from work; a status system in parallel with Keel; read receipts, presence or activity scores; unlogged edits; a realtime-only source of truth; client-side activity counters.

## 8. Boundaries and contracts

- **Today layer 3 has no module of its own.** Its surface is: Keel (Yard, Deliverables, stages, Momentum), Foundry (runs, approvals), Evidence (evidence rows), Logbook (events). Any doc or code that says "the Yard module" is imprecise.
- **When the layer is built** it becomes its own module with its own tables, and follows the system checklist (`docs/04-system.md` §8): org/Yard access through `assertYardAccess`, Logbook events in every mutating transaction, strict validation, rates on anything repeatable, allowed+refused tests. Its codename is open.
- **Event naming** continues the existing pattern: subject + past-tense verb (`thread.created`, `document.updated`, `decision.recorded` would be examples of the shape, not settled names — new verbs enter `docs/03-vocabulary.md` §7 when built).
- **Who owns what:** work state → Keel; AI → Foundry; builds/releases → Slipway; runtime → hosting; people and roles → Helm; Allocation → open; activity record → Logbook.

## 9. How we prove it

- **Today:** the collaboration surface is proven by the existing suites — `keel.test.ts` (work items, progress), `foundry.test.ts` (runs, approvals), `evidence.test.ts` (evidence trail, logbook events), `spine.test.ts` (the trail end to end, append-only at the database level). UI claims remain `built · unverified` until the interface is driven in a browser.
- **For a new collaboration surface:** its own module tests for allowed + refused access; an event-trail test for every mutating action; a visibility test for notifications (INV-YARD-6); a browser walkthrough for the owner checkpoint; and the review question "does this let anyone watch people instead of work?" (INV-YARD-5).
- **Handover proof:** a contributor who has never seen a Yard can read its brief, Deliverables, evidence and Logbook and state what is going on — an owner-checkpoint walkthrough, not an automated test.

## 10. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Threads in ShipYards or link-out?** The vision lists communication tools as integrations. Is discussion a Yard object, or does the Yard link to external chat threads and keep only decisions and context?
- **Documents** — model (versioned documents vs uploaded files), storage, editing rights, history granularity.
- **Decisions** — first-class object or labelled event with a link to the work it changed?
- **Reviews** — a new object, or a new approval kind, or comments on a Deliverable?
- **Allocation** — which layer owns it (Yard capability vs Foundry resource control), who sets limits, how requests and exceptions are approved, and how usage is displayed without becoming a score.
- **Organization timeline** — the org-level events are stored but unreadable; a route (and role rule) is needed for the founder's organization-wide view.
- **Per-Yard membership and roles; guest access** (with `docs/05-layer-1-helm-talent.md`).
- **Notifications** — channels (in-app only first?), digests, defaults; email provider.
- **Realtime scope and transport details** (SSE direction recorded; payloads, reconnect, authorization of streams open).
- **Handover format** — structured note, generated summary, or both.
- **Module codename** for the collaboration layer.

## 11. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Inspectable vs watched | Activity features drift into surveillance | INV-YARD-5, P10, AG-4; no presence or activity metrics; visibility proportional to role |
| Shared context vs chat gravity | Discussion moves to Slack and the Yard goes stale | The Yard must hold decisions and links to threads; context lives in objects, not messages (T11) |
| Documents vs drift | Written notes contradict the work | Documents link to objects; the Logbook and objects remain the truth; edits are events |
| Realtime vs simplicity | Streaming adds failure modes for little gain | Realtime is an enhancement; state is always fetchable; SSE comes last |
| Notifications vs noise | Constant pings train people to ignore them | Default to silence; summarize; visibility rules (INV-YARD-6) |
| Allocation vs productivity | Token limits and usage views become a scoreboard | Explicitly resource governance (AG-3); usage is shown against limits, not as performance |
| Broad vision vs depth | Collaboration layer becomes a dozen shallow features | Only surfaces that improve handover, decisions or supervision get built; owner checkpoints on the real artifact |
