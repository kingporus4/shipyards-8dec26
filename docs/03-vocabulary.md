# 03 — Vocabulary

> **Orientation.** The one canonical glossary for ShipYards. One concept, one word — in docs, code, API, UI copy, tests and prompts. When two words compete for one meaning, this doc decides. If a concept is not here, it is not yet named: name it here first (§11).
>
> Read this before writing any user-facing copy, naming any resource, or using a domain word in a doc or prompt. State as of 2026-12-30: the terms marked `built · verified` below are in the live schema and API (`platform/src/db/migrations/0001_init.sql`–`0009_approval_gate_depth.sql`); the rest are `planned` or reserved.

## Contents

1. Purpose
2. How to use this glossary
3. The company and its work
4. Evidence, gates and the record
5. AI and agents
6. People, members and roles
7. States and lifecycles
8. Engineering module codenames
9. Reserved vocabulary for planned layers
10. Retired words and required mappings
11. Naming rules
12. How we prove it
13. Open decisions
14. Tensions and risks

## 1. Purpose

Vocabulary is an invariant. A product where "task", "deliverable" and "work item" mean three things builds three things; a system where the UI says "Done" but the server says `checks_passing` is describing two different products.

This doc is the single source for:

- the canonical name of every domain object, action and state;
- the wire value (API/database) and the display label (UI) of every state;
- the engineering codenames that must never surface in the product;
- words that are retired and what to say instead;
- words reserved for layers not built yet — so nobody invents a competing name now.

## 2. How to use this glossary

- **Writing a doc, prompt or comment:** use the canonical term; if you need a word not here, add it here first (§11).
- **Writing code or an API:** the wire values in §3–§7 are binding. Resource names in the API are the plural English nouns already shipped (`/yards`, `/deliverables`, `/stages`, `/agent-runs`, `/approvals`).
- **Writing UI copy:** use the display labels in §7 exactly; never invent a synonym for a lifecycle state (`Done` is not `Verified`; `In progress` is not `Executing`).
- **Quoting `docs/reference/vision.md`:** quote it faithfully. Its spelling "ShipYard", its word "Task", and its "Workspace" are the original voice — the mappings in §10 apply to everything we write ourselves.
- **The test for a domain word:** could it be swapped into a different SaaS product without anyone noticing? Then it is generic industry language, not a ShipYards term — fine to use in prose, never as a domain object.

## 3. The company and its work

| Term | Canonical meaning | Not this | Where it lives · status |
|---|---|---|---|
| **ShipYards** | The platform. Always plural, always capital S, capital Y. | Never "ShipYard" outside `docs/reference/` and direct quotes; never "the platform" when a proper name is needed | All docs, code, UI · — |
| **User** | An account holder (authentication identity): name, email, password hash. | Not a synonym for a Yard contributor; "user" is never how the product addresses people in copy | `users` table; `/api/v1/me` · `built · verified` |
| **Session** | A logged-in bearer of a user's identity: opaque random token, stored hashed, revocable, expires. | Not "login token", not JWT | `sessions` table · `built · verified` |
| **Organization** | The company or business boundary: the tenancy unit. Membership and roles exist inside it; everything belongs to it. | Not "tenant" in user-facing copy; "workspace" is a UI word for the organization's home, not a domain object (§10) | `organizations`, `memberships`; `/api/v1/orgs` · `built · verified` |
| **Member** | A user who belongs to an organization with exactly one role. | Not "employee", "teammate", "seat" | `memberships`; `/api/v1/orgs/:orgId/members` · `built · verified` |
| **Role** | One of five organization roles: `owner`, `admin`, `supervisor`, `builder`, `reviewer` (hierarchy in §6). | Not "permission" (a permission is a specific capability a role has) | `memberships.role` · `built · verified` |
| **Yard** | A persistent collaborative workspace for a product, team or workstream — the unit that holds deliverables, evidence, agent runs, approvals and its Logbook. Every Yard belongs to one organization and has a unique slug within it. | Not "project" (not a domain object), not "board", not "room" | `yards`; `/api/v1/orgs/:orgId/yards`, `/api/v1/yards/:yardId` · `built · verified` |
| **Deliverable** | A unit of scoped work inside a Yard, defined by its title, its contract and its stages, and moved through the lifecycle in §7. | **Retired: "Task".** Not "ticket", "issue", "item" | `deliverables`; `/api/v1/yards/:yardId/deliverables` · `built · verified` |
| **Deliverable Contract** | The three commitments of a Deliverable, stored as three fields: **Domain Constraint** (`contract.domainConstraint`), **Architectural Boundary** (`contract.architecturalBoundary`), **Definition of Done** (`contract.definitionOfDone`). | Not a legal document; not "acceptance criteria" (the acceptance criteria live inside the Definition of Done field) | `deliverables.contract_*` · `built · verified` |
| **Domain Constraint** | What must be true of this Deliverable's domain — the rule a correct solution cannot break. | — | part of the Contract · `built · verified` |
| **Architectural Boundary** | Where the work must and must not reach in the system — the limits a solution cannot cross. | — | part of the Contract · `built · verified` |
| **Definition of Done** | The observable conditions under which the Deliverable counts as complete; what the audit is judged against. | Not a restatement of the title | part of the Contract · `built · verified` |
| **Stage** | An ordered checklist item of a Deliverable (`stages`), each completable and reopenable; stage progress feeds Momentum. | Not "step", "subtask", "checklist item" | `stages`; `POST /api/v1/stages/:id/complete` · `built · verified` |
| **Momentum** | The server-computed progress summary of a Yard, derived only from persisted state: counts per status, stage completion (steps done / total, percentage), and a readiness label (§7). The client never computes it. | Not a score, not a ranking, not a productivity metric | `platform/src/modules/keel/momentum.ts`; included in yard and yard-list responses · `built · verified` |
| **Thread** | A discussion in a Yard: title, body, an optional Deliverable, status `open` \| `resolved`, and replies (append-only comments). A resolved thread refuses new replies until reopened. | Not realtime chat; not a decision | `threads`, `thread_comments`; `/api/v1/yards/:yardId/threads`, `/api/v1/threads/:threadId` · `built · verified` (M2.3, `OD-32`) |
| **Comment** | One append-only reply on a Thread or a Review, authored by a member. Never edited or deleted. | Not an Approval note, not a Decision rationale | `thread_comments`, `review_comments` · `built · verified` (M2.3) |
| **Document** | A versioned text document in a Yard with a kind (§7). Each save that changes title, kind or body stores a new immutable version; the document row carries the current version. | Not an uploaded file; not a wiki page outside the Yard | `documents`, `document_versions`; `/api/v1/yards/:yardId/documents`, `/api/v1/documents/:documentId` · `built · verified` (M2.3, `OD-33`) |
| **Decision** | A choice a Yard made and why: title, rationale, optional Deliverable and source Thread; `active` or `superseded` (a newer Decision supersedes it once). Distinct from an Approval decision. | Not an Approval; not a Logbook verb on its own | `decisions`; `/api/v1/yards/:yardId/decisions` · `built · verified` (M2.3, `OD-34`) |
| **Review** | A human inspection request in a Yard: title, summary, optional Deliverable; `requested` → `approved` \| `changes_requested` (terminal), with a decider and optional note; comments while requested. Distinct from an AI audit and from an Approval. | Not the Approval Gate; not an AI audit | `reviews`, `review_comments`; `/api/v1/yards/:yardId/reviews`, `/api/v1/reviews/:reviewId` · `built · verified` (M2.3, `OD-35`) |
| **Supersede** | To replace an active Decision with a newer one in the same transaction: the older becomes `superseded` and points to its successor; a decision can be superseded once. | Not an edit of the old decision | `decisions.supersedes_id` / `superseded_by_id` · `built · verified` (M2.3, `OD-34`) |
| **Notification** | A private in-app message to one member telling them something needs them: a review they can decide, a decision on a review they requested, a comment on a review they requested, a reply / resolution on a thread they opened, a capacity request waiting for a supervisor to decide, or a decision on a capacity request the member made (M2.6, `OD-36`). Written in the same transaction as the action that causes it; carries only what the recipient may already read (INV-YARD-6); read state is private and never a Logbook event (INV-YARD-5). | Not an email or digest; not a chat message; not a shared feed; not a Logbook verb | `notifications`; `/api/v1/notifications` · `built · verified` (M2.4, `OD-38`) |
| **Notification inbox** | The member's own list of notifications in the console at `/app/notifications`: All / Unread tabs, `Mark read` on a row, `Mark all read`; unread count shown as the sidebar badge. | Not a team feed; not visible to anyone else | `web/src/features/notifications/NotificationsPage.tsx` · `built · verified` (M2.4) |
| **Live updates** | Server-sent events that tell an open console state changed: the caller's notification stream and a Yard's Logbook stream, each with a `ready` frame and replay from a cursor (`?since=` / `Last-Event-ID`); statuses Connecting / Live / Reconnecting / Offline. An enhancement, never the source of truth. | Not a WebSocket; not presence; not a source of truth | `platform/src/http/sse.ts`, `web/src/state/live.tsx`; `GET /api/v1/notifications/stream`, `GET /api/v1/yards/:yardId/stream` · `built · verified` (M2.4, `OD-40`, `OD-87`) |
| **Handover** | A frozen, immutable snapshot of a Yard's record for the next owner (`OD-39`): the brief, momentum, every active Deliverable with owner, stages and evidence links, the evidence rows, standing decisions, open threads, requested reviews, documents, counts, the Logbook position at generation, and an optional note (≤ 4 000 chars). Built deterministically from persisted rows, never AI-written; a later handover is a new row. | Not an AI-written summary; not editable or deletable; not a report export; a hand-written `handover` Document is not a Handover | `handovers`; `POST/GET /api/v1/yards/:yardId/handovers`, `GET /api/v1/handovers/:handoverId`; console `Handover` tab · `built · verified` (M2.5, `OD-39`) |
| **Allocation** | A monthly token budget for a Yard, one member or one agent (`allocations`; UTC calendar month; `0` to `1 000 000 000` tokens), with usage measured from `succeeded` agent runs (tokens in + out), capacity requests (`allocation_requests`) a supervisor decides, and an audit trail in the Logbook. A new agent run is refused `422 allocation_exceeded` when the first applicable limit (yard → member → agent) is used up; runs in flight are never killed. Usage is a resource signal — never a measure of work quality. | **Retired: "escrow".** Not a wallet, not a payment, not a score, not a per-person productivity metric, not a reserved balance | `allocations`, `allocation_requests`; `/api/v1/yards/:yardId/allocations`, `/api/v1/yards/:yardId/allocation-requests`, `/api/v1/allocation-requests/:requestId/decide`; console `Allocation` tab · `built · verified` (M2.6, `OD-36`) |
| **Product** | In the vision: a software product or initiative a company is building. In the built system the unit that holds work is the **Yard**; whether a separate Product object exists above Yards is open (§13). | Not a synonym for Yard until decided | — · reserved (§9) |

## 4. Evidence, gates and the record

| Term | Canonical meaning | Not this | Where it lives · status |
|---|---|---|---|
| **Evidence** | A verifiable signal recorded against a Yard (optionally against one of its Deliverables). Immutable rows. Kinds in §7. "Evidence over credentials" is the principle the machine enforces. | Not "proof of work", not a comment, not an opinion; an evidence row is a fact that was observed | `evidence`; `GET /api/v1/yards/:yardId/evidence` · `built · verified` |
| **GitHub evidence** (`github_repo`) | A live snapshot of a GitHub repository recorded by checking it: repo, branch, latest commit, stars, open issues, default branch, status. Source `github`. | Not a clone, not an import of code | via `POST /api/v1/yards/:yardId/evidence/github-check` · `built · verified` |
| **Repository connection** | A Yard's one active GitHub repository connection (M4.1): provider, repo, declared read paths, and a read-only snapshot of those files pinned to one commit SHA (`snapshot_ref`), stored in `repository_connections` (migration `0014_slipway_repository.sql`). `admin`+ connects and disconnects (history rows are kept); `reviewer`+ reads. A private repo is connectable only when the server's `GITHUB_TOKEN` can read it; the token is never returned or logged (`OD-50`, `OD-58`). | Not a clone, not a mirror, not evidence, not a live link — a pinned snapshot; agents read it at the recorded commit (`OD-56`) | `GET` / `POST` / `DELETE /api/v1/yards/:yardId/repository`, `GET …/repository/context` · `built · verified` (`OD-49`, `OD-50`, `OD-56`, `OD-58`, M4.1) |
| **AI audit** (`ai_audit`) | The verdict of an `audit-deliverable` agent run, linked to one Deliverable: verdict, summary, gaps. Source `foundry`. | Not a code review of a diff; it judges the Deliverable against its contract | written automatically by an audit run · `built · verified` (provider per §5) |
| **Manual sign-off** (`manual_signoff`) | A human attesting that a Deliverable meets its contract. Accepted by the Verification Gate. | Not a comment, not an approval | Accepted by the gate in `platform/src/modules/keel/service.ts`; **no API writes one yet** · `planned` as a capability |
| **Verdict** | The result of an AI audit: `pass` or `needs-work` (also written "needs work" in UI copy). Only `pass` satisfies the Verification Gate. | Not "approved" — a verdict is evidence, an approval is a decision | `evidence.summary.verdict` · `built · verified` |
| **Verification Gate** | The enforced rule that a Deliverable can move `checks_passing → verified` only with deliverable-linked evidence that is an `ai_audit` with verdict `pass` or a `manual_signoff`. The server refuses otherwise with `422 evidence_required`. | Not a UI warning — the gate is server-enforced | `platform/src/modules/keel/service.ts` · `built · verified` |
| **Approval Gate** | The rule that an agent run proposing a state change never applies it: the proposal waits as a pending **Approval** until a human decides. | Not a formality; no run may write state directly | `platform/src/modules/foundry/service.ts` · `built · verified` |
| **Approval** | A recorded decision request with a kind (`deliverable_draft` \| `status_transition`), a proposal, a status (pending \| approved \| rejected \| applied), a decider and — since M3.2 — an optional assignee (`assignedTo`, `assignedBy`, `assignedAt`). Deciding needs role supervisor+; the requester cannot decide their own request unless owner/admin; an approval assigned to one decider can be decided by that assignee only until a supervisor reassigns it or returns it to the pool (assignment narrows, never widens). Any supervisor+ may assign a pending approval to a supervisor, admin or owner in the organization (`OD-47`). | Not "request", not "ticket"; "assignment" is a field of an approval, not a separate object | `approvals`; `GET /api/v1/orgs/:orgId/approvals` (filters `status`, `yardId`, `assignedTo=me\|none\|<uuid>`), `POST /api/v1/approvals/:approvalId/decide`, `POST /api/v1/approvals/:approvalId/assign` · `built · verified` (`OD-42`, `OD-47`, M3.2) |
| **Deliverable Draft** (`deliverable_draft`) | The structured proposal produced by a `draft-deliverable` run: title, contract, stages. Applying an approved draft creates the Deliverable and its Stages, links the source run, and records both events in one transaction. | Not a Deliverable until the approval is applied | `approvals.proposal` · `built · verified` |
| **Status Transition** (`status_transition`) | The structured proposal produced by a `transition-deliverable` run: `from`, `to`, `rationale`, `deliverableTitle`. The run also records a pending approval; nothing moves until it is approved. Approving calls Keel's lifecycle move as the decider in the same transaction (every Keel rule applies — `invalid_transition`, `contract_incomplete`, `stages_incomplete`, `evidence_required`, frozen/archived — and a refusal rolls back so the approval stays pending) and marks the approval applied. | Not a status change by itself, not a "suggestion" | `approvals.proposal` · `built · verified` (`OD-42`, M3.2) |
| **Autonomy table** | The one list of agent task classes and what each may do without a human: `draft-deliverable` and `transition-deliverable` are `approval_required` (a succeeded run always leaves one pending approval of its kind); `audit-deliverable` is `autonomous` (writes `ai_audit` evidence only, never an approval). | Not a permission model — roles (`docs/05-layer-1-helm-talent.md`) are separate; not a policy DSL | `AUTONOMY_TABLE` in `platform/src/modules/foundry/autonomy.ts`; `GET /api/v1/autonomy` · `built · verified` (`OD-42`, M3.2) |
| **Context contract** | What one task class may read and send: its declared sources with fields, scope, row limit and versioning (`yards.version`, `deliverables.version`, `evidence.observedAt`; since M4.1 and contract v2 the `repository` source, versioned by `repository_connections.snapshot_ref` — the pinned commit SHA, `OD-56`), capped at 131 072 bytes of context. `assembleRunInput` reads only the declared sources and redacts every string before the run row exists; the run stores a **context manifest** (sources with versions, bytes, redaction counts) so the prompt can be reproduced from the record. | Not the prompt itself; not free-form retrieval; not the Yard's data as a whole | `CONTEXT_CONTRACTS` in `platform/src/modules/foundry/context.ts`; `GET /api/v1/context-contracts`; `agent_runs.context_manifest` · `built · verified` (`OD-44`, `OD-10`, M3.3; v2 `OD-56`, M4.1) |
| **Agent install** | One agent installed in one Yard: `(yard_id, agent_slug)` → pinned `version`, granted tool `tools`, who installed it and when. A run may select an agent only if it is installed in that Yard and `approved`; otherwise it is refused `422 agent_not_installed` / `422 agent_not_approved` (M3.4, `OD-43`). The four built-ins are installed with the Yard; a catalog agent installs only after the registry marks it `approved`. | Not a subscription, not billing; not an agent principal | `agent_installs`; `GET/POST/DELETE /api/v1/yards/:yardId/agent-installs[/:agentSlug]` · `built · verified` |
| **Tool scope** | A declared permission an agent may be granted for its reads: `read:yard`, `read:deliverables`, `read:deliverable`, `read:evidence`, and since M4.1 `read:repository` (granted by migration 0014 to the six built-in agents whose default mode reads the repository). Each task class's context contract fixes the tools a run needs (`requiredTools(mode)`); an install whose grant misses one is refused `422 tool_not_granted` with `{missing, granted}`. | Not an executable tool or sandbox — tools are declared scopes checked before a run, not code that runs (M3.4) | `AGENT_TOOLS` / `requiredTools` in `platform/src/modules/foundry/installs.ts` · `built · verified` |
| **Logbook** | The append-only event trail of everything that happens: written in the same transaction as every mutation; `UPDATE` and `DELETE` are blocked by a database trigger. | Not an analytics log, not request logs (those are separate structured JSON logs) | `events`; `GET /api/v1/yards/:yardId/logbook` (cursor `before`, `limit`) · `built · verified` |
| **Event** | One Logbook record: `verb`, actor (user or agent slug), subject (type + id), payload, time. Verbs are dotted domain facts (§7). | Not "activity", "audit log entry" | `events` · `built · verified` |
| **Acceptance criteria** | In the vision: the observable conditions for completion. In ShipYards they live inside the Contract's **Definition of Done**. | Not a separate field | — · folded into the Contract |

## 5. AI and agents

| Term | Canonical meaning | Not this | Where it lives · status |
|---|---|---|---|
| **Agent** | A specialised AI worker from the registry: slug, name, kind, capabilities, default mode, enabled flag, and — since M3.4 — `version`, declared `tools` (the tool scopes it may be granted), `source` (`builtin` \| `catalog`) and `reviewStatus` (`approved` \| `pending` \| `rejected`). An agent is an explicit attribute of a run, not a principal: it never authenticates or acts on its own (M3.4, `OD-20`). Treated as a worker with declared capabilities — never as an unconstrained chatbot. | Not "bot", "assistant", "copilot"; not a principal | `agents`; `GET /api/v1/agents` · `built · verified` (registry seeded by migration `0001`, extended by `0011`) |
| **Agent Run** | A recorded execution of an agent: mode, agent slug, `agent_version` (the Yard's pinned install version at enqueue — M3.4, `OD-43`), provider, model, status, input, output, error, error code, tokens in/out, requester, timestamps. Every run records which provider served it. Since M3.1 a run executes outside the request (`OD-41`, `OD-48`): `POST /api/v1/yards/:yardId/agent-runs` answers `202 {run}` queued, the worker runs it, and `GET /api/v1/agent-runs/:runId` is the single read (`{run, approval?, evidence?, evaluation?}` — `evaluation` since M3.5); `POST /api/v1/agent-runs/:runId/cancel` stops it. | Not "job", "invocation" | `agent_runs`; `/api/v1/yards/:yardId/agent-runs`, `/api/v1/agent-runs/:runId`, `/api/v1/agent-runs/:runId/cancel` · `built · verified` |
| **Mode** | What a run is asked to do: `draft-deliverable` (propose a Deliverable — waits for approval), `audit-deliverable` (judge a Deliverable against its Definition of Done — writes AI audit evidence) or `transition-deliverable` (propose the Deliverable's next lifecycle status — waits for approval; M3.2). Display labels: **Deliverable draft**, **Deliverable audit**, **Status transition**; plus the three specialist modes since M3.6 (`OD-5`): `qa-test-plan` (QA test plan — writes advisory `ai_test_plan` evidence), `security-risk-review` (Security risk review — writes advisory `ai_risk_review` evidence), `documentation-draft` (Documentation draft — waits as a `document_draft` approval; approving creates a Document). Display labels: **QA test plan**, **Security risk review**, **Documentation draft**. | No other modes exist | `AGENT_MODES` in `platform/src/modules/foundry/provider.ts` · `built · verified` |
| **Provider** | The AI backend that serves a run, from the approved-provider catalog: `gemini` (Google Gemini, `GEMINI_API_KEY`), `openai` (OpenAI-compatible Chat Completions, `OPENAI_API_KEY`; `OPENAI_MODEL` default `gpt-4o-mini`, `OPENAI_BASE_URL`), or `stub` (explicit offline determinant — tests and offline demos only; runs are recorded with provider `stub`). Since M3.5 a **routing rule** gives every task class an ordered list of approved providers (`DEFAULT_ROUTING`: `['gemini', 'openai']` for every class; `AI_ROUTING` `mode=slug,slug;mode=slug` overrides per mode; `AI_PROVIDER=stub` is stub-only); a run is served by the first approved, configured provider in that order, recorded on the run, and refused `503 ai_not_configured` when none is configured. | Never a silent fallback: a run's provider is a recorded fact | `PROVIDER_CATALOG` / `ProviderRouter` in `platform/src/modules/foundry/routing.ts`; `GET /api/v1/providers` · `built · verified` (M3.5, `OD-45`; the routing rule and the OpenAI wire format are tested with fake providers — the stub is the one walked); live Gemini and OpenAI calls `built · unverified` (no key exercised here) |
| **Agent evaluation** | One `agent_evaluations` row per finished run, written in the run's terminal transaction (succeeded, failed or cancelled): outcome, error code, the audit `verdict` and `gaps` when there is one, the deliverable's `previousVerdict`, `regression` / `regressionReason`, `reviewOutcome` for approval-linked draft runs (`pending` → `applied` \| `rejected`), provider, model, agent slug and version, mode, evaluator `rules-v1` and tokens. Isolated per organization and Yard; read via `GET /api/v1/orgs/:orgId/evaluations` (filters `yardId`, `agentSlug`, `mode`, `regressions`, `limit`) and on `GET /api/v1/agent-runs/:runId`. A **regression** is an audit verdict `needs-work` after a previous `pass` of the same deliverable. | Not a model-graded review, not a quality score or trend; not a Logbook event — it is a derived terminal record with no verb of its own (M3.5, `OD-46`) | `evaluation.ts`; `agent_evaluations` · `built · verified` |
| **Specialist agent role** | One of the three built-in roles installed by default in every Yard since M3.6 (`OD-5`): **QA Engineer** (`qa-engineer`, builder, mode `qa-test-plan`, autonomous), **Security Reviewer** (`security-reviewer`, reviewer, mode `security-risk-review`, autonomous) and **Documentation Engineer** (`documentation-engineer`, builder, mode `documentation-draft`, approval required) — all v1.0.0, approved, tools `read:yard` / `read:deliverable` / `read:evidence` | Bounded to the Yard brief, the Deliverable contract and stages and evidence; no repository access, no code writing | `agents` (migration `0013_next_agent_roles.sql`); `agent-roles.test.ts` · `built · verified` (stub only) |
| **Advisory evidence** | Deliverable-linked evidence of kind `ai_test_plan` (QA Engineer) or `ai_risk_review` (Security Reviewer): recorded, shown on the Deliverable and in the Evidence tab, **never** counted by the Verification Gate (only `ai_audit` pass or `manual_signoff` satisfy it) | Not executed tests, not enforced controls, not a gate proof | `evidence` (`kind` check, migration `0013`); `provider.ts` stub outputs · `built · verified` (stub only) |
| **Document draft approval** | A `document_draft` approval produced by a `documentation-draft` run: proposal `{title, kind, body, deliverableTitle}`; only a supervisor, admin or owner decides; **approve** creates the Document through Wardroom in the same transaction (`approvals.document_id` records it, `approval.approved` + `document.created` written, linked evaluation `review applied`); **reject** creates nothing (evaluation `review rejected`) | Not a Document until approved; archived Yard `422 yard_archived`, malformed proposal `422 invalid_proposal`, already decided `409 already_decided` | `approvals` (`document_id`, migration `0013`); `foundry/service.ts` · `built · verified` (stub only) |
| **Run status** | `queued` → `running` → `succeeded` \| `failed` \| `cancelled`. `queued` and `running` are the only non-final states; a `cancelled` run is final and neither an approval nor evidence is ever written for it afterwards. Display labels: Queued, Running, Succeeded, Failed, Cancelled. | Not "pending", not "done" | `agent_runs.status` · `built · verified` (M3.1) |
| **Run worker** | The loop inside the platform process (`platform/src/modules/foundry/worker.ts`) that claims the oldest queued run (`FOR UPDATE SKIP LOCKED`), executes it with an abort deadline (`AI_RUN_TIMEOUT_MS`) and, on start, marks every run left `running` by a dead worker as `failed` / `worker_lost`. | Not a separate service, not a job queue product | env `RUN_WORKER`, `RUN_WORKER_POLL_MS` (200), `RUN_WORKER_CONCURRENCY` (4), `AI_RUN_TIMEOUT_MS` (60 000) · `built · verified` (M3.1) |
| **Context** | (reserved) The approved project material assembled for a task — requirements, code, decisions, issues, contracts, prior changes, tests, conventions — scoped to the task and the caller's permissions, version-aware. | Not the chat history | reserved for the runtime layer · `planned` |
| **Tool** | (reserved) A bounded capability an agent is permitted to invoke, granted per agent. | — | `planned` |
| **Sandbox** | (reserved) An isolated execution environment for untrusted code and tool calls. | — | `planned` |
| **Skill** | (reserved) A declared ability an agent or a person offers. | — | `planned` |

## 6. People, members and roles

Roles are per organization. Hierarchy, strongest first: **owner > admin > supervisor > builder > reviewer**. The built permissions (from `platform/docs/ARCHITECTURE.md` §5): read anything in the org — reviewer+; create/update Yards, Deliverables, stages, evidence checks, agent runs — builder+; decide approvals — supervisor+ (not one's own request unless admin+); manage members — admin+.

| Role (wire value) | Product-language name | What it means | Not this | Where |
|---|---|---|---|---|
| `owner` | **Founder** | Full control, including ownership and members; an organization always keeps at least one owner (`last_owner` guard). | — | `built · verified` |
| `admin` | — | Manages members and settings; can decide approvals. | — | `built · verified` |
| `supervisor` | **Supervisor** | Decides approvals; can build and move work. The role the vision calls technical lead / reviewer of quality. | — | `built · verified` |
| `builder` | **Builder** | Creates Yards, Deliverables, runs agents, records evidence. The AI-assisted developer. | Not "developer" in code or API | `built · verified` |
| `reviewer` | **Reviewer** | Reads everything; changes nothing. | — | `built · verified` |
| `guest` | — | Vision role for limited external access (temporary, expiring). | No such role exists in the schema | reserved · `planned` |

- **Founder / Supervisor / Builder / Reviewer** are the product-language names for the four active roles; in code, API and tests use the wire values (`owner`, `admin`, `supervisor`, `builder`, `reviewer`).
- **Agent identity** is distinct from human identity: an agent's actions are recorded by `agent_slug` on events and runs, never as a user.

## 7. States and lifecycles

Wire values are binding in the API, database and tests. Display labels are the only ones UI copy may use.

**Deliverable lifecycle** — forward-only, one step at a time; skipping a step is `422 invalid_transition`. Transition to `verified` is the **Verification Gate** (§4).

| # | Wire value | Display label | Meaning |
|---|---|---|---|
| 1 | `scoped` | Scoped | Contract is set; work has not started |
| 2 | `executing` | Executing | Build is in progress |
| 3 | `checks_passing` | Checks passing | Checks are green — waiting for sign-off |
| 4 | `verified` | Verified | Signed off with evidence on record |

**Yard lifecycle** — stored on every Yard; `in_dry_dock` is the initial value.

| Wire value | Display label | Note |
|---|---|---|
| `in_dry_dock` | In dry dock | Initial state |
| `launched` | Launched | No transition API exists yet |
| `refitting` | Refitting | No transition API exists yet |

**Approval** — status: `pending` → (`approved` → `applied`) or `rejected`. Display labels: Pending, Approved, Applied, Rejected. Kind: `deliverable_draft` (Deliverable draft, produced by `draft-deliverable` runs), `status_transition` (Status transition, produced by `transition-deliverable` runs; M3.2). A pending approval may be assigned to one eligible decider (a supervisor, admin or owner) or left open to any decider; `assignedTo=me` / `none` / `<uuid>` filter the list.

**Thread status** — `open` (Open) → `resolved` (Resolved); a resolved thread can be reopened to `open`. Comments are refused on a resolved thread (`422 thread_resolved`).

**Document kinds** — `requirements` (Requirements), `architecture` (Architecture), `api` (API), `runbook` (Runbook), `handover` (Handover), `note` (Note).

**Decision status** — `active` (Active) → `superseded` (Superseded); terminal, never edited back.

**Review status** — `requested` (Requested) → `approved` (Approved) or `changes_requested` (Changes requested); terminal, comments closed (`422 review_decided`).

**Notification types** — `review.requested` (Review requested), `review.approved` (Review approved), `review.changes_requested` (Changes requested), `review.comment_added` (Review comment), `thread.comment_added` (Thread reply), `thread.resolved` (Thread resolved), `allocation.requested` (Capacity request), `allocation.approved` (Capacity approved), `allocation.rejected` (Capacity declined — shown as `Declined` on the request card).

**Allocation scopes** — `yard` (Whole yard), `member` (Member), `agent` (Agent). **Allocation request statuses** — `pending` (Pending), `approved` (Approved), `rejected` (Declined). Usage words: `used this month`, `left`, `Used up` (over limit), `no new runs` (limit `0`).

**Live statuses** — `connecting` (Connecting…), `live` (Live), `reconnecting` (Reconnecting…), `offline` (Offline).

**Agent Run states** — `queued` (Queued), `running` (Running), `succeeded` (Succeeded), `failed` (Failed), `cancelled` (Cancelled).

**Run error codes** — stored in `agent_runs.error_code` when a run ends `failed` or `cancelled`: `provider_error` (Provider error), `invalid_output` (Invalid model output), `timeout` (Timed out), `cancelled` (Cancelled), `worker_lost` (Worker lost), `worker_shutdown` (Worker stopped), `yard_archived` (Yard archived).

**Evidence kinds** — `github_repo` (GitHub repo), `ai_audit` (AI audit), `manual_signoff` (Manual sign-off).

**Momentum readiness labels** — `Ready to scope`, `All verified`, `{n} awaiting sign-off`, `{n} in build`, `{n} scoped` (`platform/src/modules/keel/momentum.ts`).

**Logbook verbs** — the dotted facts recorded today (56): the organization, Yard, Deliverable, stage, agent-run, approval and evidence verbs — `organization.created`, `organization.member_added`, `organization.member_role_changed`, `yard.created`, `deliverable.created`, `deliverable.updated`, `deliverable.status_changed`, `stage.completed`, `stage.reopened`, `agent_run.created`, `agent_run.succeeded`, `agent_run.failed`, `agent_run.cancelled`, `approval.requested`, `approval.approved`, `approval.rejected`, `evidence.recorded`, `evidence.github_checked` — plus the M2.3 work-object verbs `thread.created`, `thread.comment_added`, `thread.resolved`, `thread.reopened`, `document.created`, `document.updated`, `decision.recorded`, `decision.superseded`, `review.requested`, `review.comment_added`, `review.approved`, `review.changes_requested` — the M2.5 handover verb `handover.generated` — the M2.6 allocation verbs `allocation.budget_set`, `allocation.budget_removed`, `allocation.requested`, `allocation.request_approved`, `allocation.request_rejected` — and the M3.1 run-cancel verb `agent_run.cancelled` — plus the M3.2 approval-assignment verb `approval.assigned` — the M3.4 agent-install verbs `agent.installed`, `agent.updated`, `agent.uninstalled`, and the M4.1 repository verbs `repository.connected`, `repository.disconnected`. The full verb table is `docs/07-layer-3-yard.md` §5.

## 8. Engineering module codenames

Codenames name modules in code, docs about code, and engineering conversation. **They are never user-facing** — not in UI copy, emails, error messages shown to people, or marketing. The product's words are the domain terms above.

| Codename | Module | Responsibility | Status |
|---|---|---|---|
| **Helm** | identity & access | accounts, sessions, organizations, membership, RBAC, passwords | `built · verified` |
| **Keel** | Yard core | Yards, Deliverables, Contracts, Stages, lifecycle, Verification Gate, Momentum | `built · verified` |
| **Foundry** | AI gateway & agent runs | agent registry, provider gateway (Gemini / Stub / Unconfigured), agent runs, Approval Gate | `built · verified` (stub AI; live Gemini pending key) |
| **Evidence** | evidence | GitHub live checks → evidence rows; evidence records | `built · verified` |
| **Logbook** | audit / events | append-only events, yard timeline API | `built · verified` |
| **Wardroom** | Yard workspace | threads, documents, decisions, reviews and notifications inside a Yard (layer 3) | `built · verified` (M2.3–M2.4; `OD-12` still open for the hosting-layer codename and the remaining codename questions — rename here if the owner prefers another word) |
| **Allocation** *(module name, no separate codename)* | token resource governance | monthly token budgets per Yard, member and agent, usage, capacity requests, run admission gate (`platform/src/modules/allocation/`) | `built · verified` (M2.6, `OD-36`) |
| **Ops** | platform operations | `/api/health`, `/api/v1/meta` | `built · verified` |
| **Slipway** | build & release | repository connection and pinned read-only context (`platform/src/modules/slipway/`); environments, builds, previews, releases | `built · verified` (M4.1 — repository connection only; the rest `planned`) |
| **Sonar** | search & matching | semantic search / matching over deliverables and builders | `planned` |
| **Realtime** | live updates | server-sent events: notification stream, Yard Logbook stream (`http/sse.ts`; single-process, 300 ms poll, 15 s heartbeat) | `built · verified` (M2.4, `OD-40`; single-process only) |
| *(none yet)* | hosting & operations | layer 6 has no codename | open (§13) |

## 9. Reserved vocabulary for planned layers

These words come from the vision and are **reserved**: when the capability is built, the vision's meaning is canonical and the name is not to be re-invented. They do not exist in the schema today. **Thread, Document, Decision and Review left this table in M2.3** **Notification, Notification inbox and Live updates were built in M2.4**, **Handover was built in M2.5**, and **Allocation was built in M2.6** — they are defined in §3; **Mention** stays reserved (mentions inside text are not built).

| Term | Reserved meaning |
|---|---|
| **Product / Project** | A software product or initiative. Whether a Product object sits above Yards is open (§13). |
| **Requirement, Milestone, Dependency** | Planning objects in layer 2 (problems, dates, blocked-by links) |
| **Mention** | A reference to a person inside shared content (layer 3) |
| **Repository, Branch, Pull request, Commit** | Source-code objects connected to a Yard in layer 5 (`Repository connection` built in M4.1; branches, pull requests and commits as objects are `planned`) |
| **Environment** | Development, preview, staging or production target (`Execution environment` = an isolated place code, tests or agent tasks run) |
| **Build, Test run, Artifact** | Records of executing checks and what they produce |
| **Deployment** | A release of an application or service into a target environment |
| **Service** | A running deployed component |
| **Secret** | A stored credential, scoped and role-restricted |
| **Metric, Incident, Backup, Rollback** | Operational objects in layer 6 |
| **Control plane** | The layer that manages configuration, permissions, integrations, deployment and operational workflows across underlying providers |
| **Project context** | The approved requirements, code, documentation, decisions, issues and history needed to perform work |
| **Marketplace listing** | A published agent or integration with declared capabilities, permissions, evidence and versions |

## 10. Retired words and required mappings

| Retired / ambiguous word | Say instead | Why |
|---|---|---|
| **ShipYard** (singular) | **ShipYards** | The platform is plural, always. The singular survives only in `docs/reference/vision.md` and direct quotes. As of 2026-12-26 neither `platform/src` nor `web/src` contains the singular. |
| **Task** | **Deliverable** | Retired in the product with the backend's terminology decision (`platform/docs/ARCHITECTURE.md` §1). The vision doc predates the change; when reading it, "task" maps to Deliverable. Never introduce a Task object. |
| **escrow** | **Allocation** | Replaced in the backend; survives only in the legacy prototypes (`work-7pm/`, `work-new/`, `work/`) as demo labels, which are not a source of truth. No occurrence in `platform/src` or `web/src` as of 2026-12-26. |
| **project** | **Yard** when you mean the unit of work; "product" in product-vision prose | "Project" is not a domain object and has no API resource. Whether a Product/Project object exists above Yards is open (§13). |
| **Done** (as a state) | **Verified** (or whichever state in §7 is meant) | "Done" has no wire value; using it in UI copy would invent a sixth state for a four-state lifecycle. |
| **workspace** | **Organization** in domain language; "workspace" is allowed in UI copy only for the organization's home | The vision uses "Workspace" as an organization-level object; the built system has Organization. Do not introduce a Workspace object. |
| **prompt** | Qualify it: the run's **prompt** (`agent-runs` input for `draft-deliverable`) vs. the **hand-off prompt** (what the owner pastes into a fresh agent, `docs/00-how-we-build.md` §8) | Two different things share one word — say which one is meant. |
| **stub / mock** | Say exactly what is injected and why: the **stub provider** (explicit, recorded on the run), the **fake GitHub fetcher** (tests only), a **test database** | "Stub" never means "pretend it is real". Anything temporary or fake is named in the report. |

## 11. Naming rules

1. **One concept, one word.** If two words mean the same thing, one is retired here. If one word means two things, qualify it.
2. **Wire values are binding.** Code, API, database constraints and tests use the exact values in §3–§7. Display labels are the only synonym allowed — and only in UI copy.
3. **Codenames stay inside the engine.** Helm, Keel, Foundry, Evidence, Logbook, Wardroom, Ops, Slipway, Sonar, Realtime never appear in UI copy, user-facing errors or marketing. The product speaks Yard language: Yard, Deliverable, Contract, Stage, Evidence, Verification, Approval, Logbook, In dry dock / Launched / Refitting.
4. **Adding a term.** Check this glossary; check §9's reservations; then add the term here with its definition and status in the same change that introduces it. A word that is not here is not yet part of the product.
5. **Renaming a canonical term** is a decision, not a refactor: it changes docs, code, API, tests and UI together, in one increment, and leaves a row in §10. A term's meaning changes only by the owner's decision (`docs/00-how-we-build.md` §5).
6. **New states are server-enforced.** A lifecycle state exists only when the server's state machine defines it and a test proves the rejected paths. The UI never invents intermediate states ("saving…", "almost done") as domain states — those are interaction states (`docs/11-design-system.md`).

## 12. How we prove it

- **Retired words do not occur in product code.** Check: `grep -rni "escrow" platform/src web/src` and `grep -rnE "ShipYard([^s]|$)" platform/src web/src` return nothing (verified 2026-12-26). Legacy prototypes (`work-7pm/`, `work-new/`, `work/`) are exempt — they are not the product.
- **Wire values match this doc.** Lifecycle values and rejected transitions are asserted in `platform/tests/keel.test.ts`; roles and permission boundaries in `platform/tests/helm.test.ts`; run/approval states in `platform/tests/foundry.test.ts`. If a value changes, the test and this doc change in the same increment.
- **Review checklist item** (`docs/00-how-we-build.md` §4.3): does the slice introduce a term that is not in this glossary, or a synonym for one that is?

## 13. Open decisions

- **Does a Product/Project object exist above Yards?** The vision leaves it open (§18 of `docs/reference/vision.md`: "Is a Yard primarily organized around one product, one company, one team or a defined project?"). Until the owner decides, "project" is not a domain word.
- **Guest access** — the vision's limited, expiring external access has no role in the schema; whether it becomes a role or a separate mechanism is open.
- **Workspace in UI copy** — convention today: UI may say "workspace" for the organization's home; domain language stays Organization. Whether the UI should drop it entirely is a copy decision for the design system (`docs/11-design-system.md`).
- **Codenames (OD-12)** — layer 6 has no module codename yet, Sonar scope is unset and Slipway's scope beyond the M4.1 repository connection is open (engineering convenience only; never user-facing). **Wardroom** is the layer-3 module name used in code since M2.3 (builder default — owner may rename).
- **`status_transition` approvals** — closed 2026-12-30 (`OD-42`, slice M3.2): produced by `transition-deliverable` runs and applied through Keel on approval. Any further task class (a deployment, a bulk edit) is still open and must get a row in the autonomy table before it can run.
- **Allocation beyond tokens** — **Allocation was decided 2026-12-28 (OD-36, builder default — owner may redirect)** as monthly token budgets per Yard, member and agent with `422 allocation_exceeded` admission (`docs/07-layer-3-yard.md` §6.5). Still open under OD-36: cost or money budgets, reservation, per-task budgets, threshold alerts.

## 14. Tensions and risks

| Tension | What goes wrong | Response |
|---|---|---|
| Vision vocabulary vs built vocabulary | `reference/vision.md` says "ShipYard", "Task", "Workspace"; the platform says ShipYards, Deliverable, Organization | §10 mappings; reference is never edited; our own writing follows this doc |
| Product-language roles vs wire roles | "Founder" in prose, `owner` in code | Fixed mapping in §6; both are canonical for their context |
| Codename leakage | "Foundry" appears in a user-facing error or screen | §11 rule 3; review checklist |
| Vocabulary bloat | Every feature coins a term | §11 rule 4: check here first; prefer an existing term |
| State drift | UI shows "Done", server says `checks_passing` | §7 display labels are the only allowed synonyms; states are server-enforced; missing states are fixed by decision, not copy |
| Vision "Task" stays in older code or docs | Two words for one object reappear | Retired-word greps in §12; corrections in the same increment |
