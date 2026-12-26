# 03 — Vocabulary

> **Orientation.** The one canonical glossary for ShipYards. One concept, one word — in docs, code, API, UI copy, tests and prompts. When two words compete for one meaning, this doc decides. If a concept is not here, it is not yet named: name it here first (§11).
>
> Read this before writing any user-facing copy, naming any resource, or using a domain word in a doc or prompt. State as of 2026-12-26: the terms marked `built · verified` below are in the live schema and API (`platform/src/db/migrations/0001_init.sql`); the rest are `planned` or reserved.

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
| **Allocation** | A budget of tokens or compute granted to a Yard, a person or an agent, with limits, requests and an audit trail. Usage is a resource signal — never a measure of work quality. | **Retired: "escrow".** Not a wallet, not a payment | Term adopted in `platform/docs/ARCHITECTURE.md` §1; no schema yet · `planned` |
| **Product** | In the vision: a software product or initiative a company is building. In the built system the unit that holds work is the **Yard**; whether a separate Product object exists above Yards is open (§13). | Not a synonym for Yard until decided | — · reserved (§9) |

## 4. Evidence, gates and the record

| Term | Canonical meaning | Not this | Where it lives · status |
|---|---|---|---|
| **Evidence** | A verifiable signal recorded against a Yard (optionally against one of its Deliverables). Immutable rows. Kinds in §7. "Evidence over credentials" is the principle the machine enforces. | Not "proof of work", not a comment, not an opinion; an evidence row is a fact that was observed | `evidence`; `GET /api/v1/yards/:yardId/evidence` · `built · verified` |
| **GitHub evidence** (`github_repo`) | A live snapshot of a GitHub repository recorded by checking it: repo, branch, latest commit, stars, open issues, default branch, status. Source `github`. | Not a clone, not an import of code | via `POST /api/v1/yards/:yardId/evidence/github-check` · `built · verified` |
| **AI audit** (`ai_audit`) | The verdict of an `audit-deliverable` agent run, linked to one Deliverable: verdict, summary, gaps. Source `foundry`. | Not a code review of a diff; it judges the Deliverable against its contract | written automatically by an audit run · `built · verified` (provider per §5) |
| **Manual sign-off** (`manual_signoff`) | A human attesting that a Deliverable meets its contract. Accepted by the Verification Gate. | Not a comment, not an approval | Accepted by the gate in `platform/src/modules/keel/service.ts`; **no API writes one yet** · `planned` as a capability |
| **Verdict** | The result of an AI audit: `pass` or `needs-work` (also written "needs work" in UI copy). Only `pass` satisfies the Verification Gate. | Not "approved" — a verdict is evidence, an approval is a decision | `evidence.summary.verdict` · `built · verified` |
| **Verification Gate** | The enforced rule that a Deliverable can move `checks_passing → verified` only with deliverable-linked evidence that is an `ai_audit` with verdict `pass` or a `manual_signoff`. The server refuses otherwise with `422 evidence_required`. | Not a UI warning — the gate is server-enforced | `platform/src/modules/keel/service.ts` · `built · verified` |
| **Approval Gate** | The rule that an agent run proposing a state change never applies it: the proposal waits as a pending **Approval** until a human decides. | Not a formality; no run may write state directly | `platform/src/modules/foundry/service.ts` · `built · verified` |
| **Approval** | A recorded decision request with a kind (`deliverable_draft` \| `status_transition`), a proposal, a status (pending \| approved \| rejected \| applied) and a decider. Deciding needs role supervisor+; the requester cannot decide their own request unless owner/admin. | Not "request", not "ticket" | `approvals`; `GET /api/v1/orgs/:orgId/approvals` (filters `status`, `yardId`), `POST /api/v1/approvals/:approvalId/decide` · `built · verified` (`deliverable_draft` is the only kind currently produced; `status_transition` is reserved by the schema) |
| **Deliverable Draft** (`deliverable_draft`) | The structured proposal produced by a `draft-deliverable` run: title, contract, stages. Applying an approved draft creates the Deliverable and its Stages, links the source run, and records both events in one transaction. | Not a Deliverable until the approval is applied | `approvals.proposal` · `built · verified` |
| **Logbook** | The append-only event trail of everything that happens: written in the same transaction as every mutation; `UPDATE` and `DELETE` are blocked by a database trigger. | Not an analytics log, not request logs (those are separate structured JSON logs) | `events`; `GET /api/v1/yards/:yardId/logbook` (cursor `before`, `limit`) · `built · verified` |
| **Event** | One Logbook record: `verb`, actor (user or agent slug), subject (type + id), payload, time. Verbs are dotted domain facts (§7). | Not "activity", "audit log entry" | `events` · `built · verified` |
| **Acceptance criteria** | In the vision: the observable conditions for completion. In ShipYards they live inside the Contract's **Definition of Done**. | Not a separate field | — · folded into the Contract |

## 5. AI and agents

| Term | Canonical meaning | Not this | Where it lives · status |
|---|---|---|---|
| **Agent** | A specialised AI worker from the registry: slug, name, kind, capabilities, default mode, enabled flag. Treated as a worker with declared capabilities — never as an unconstrained chatbot. | Not "bot", "assistant", "copilot" | `agents`; `GET /api/v1/agents` · `built · verified` (registry seeded by migration 0001) |
| **Agent Run** | A recorded execution of an agent: mode, agent slug, provider, model, status, input, output, error, tokens in/out, requester, timestamps. Every run records which provider served it. | Not "job", "invocation" | `agent_runs`; `POST`/`GET /api/v1/yards/:yardId/agent-runs` · `built · verified` |
| **Mode** | What a run is asked to do: `draft-deliverable` (propose a Deliverable — waits for approval) or `audit-deliverable` (judge a Deliverable against its Definition of Done — writes AI audit evidence). Display labels: **Deliverable draft**, **Deliverable audit**. | No other modes exist | `AGENT_MODES` in `platform/src/modules/foundry/provider.ts` · `built · verified` |
| **Provider** | The AI backend that served a run: `gemini` (real model), `stub` (explicit offline determinant — tests and offline demos only; runs are recorded with provider `stub`), `unconfigured` (no key — the API answers `503 ai_not_configured` and records no run). | Never a silent fallback: a run's provider is a recorded fact | `AiProvider` in `provider.ts` · `built · verified`; real Gemini calls `built · unverified` (no `GEMINI_API_KEY` exercised here) |
| **Run status** | `queued` \| `running` \| `succeeded` \| `failed`. | — | `agent_runs.status` · `built · verified` |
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

**Approval** — status: `pending` → (`approved` → `applied`) or `rejected`. Display labels: Pending, Approved, Applied, Rejected. Kind: `deliverable_draft` (Deliverable draft, produced today), `status_transition` (Status transition, reserved).

**Agent Run** — `queued`, `running`, `succeeded`, `failed`.

**Evidence kinds** — `github_repo` (GitHub repo), `ai_audit` (AI audit), `manual_signoff` (Manual sign-off).

**Momentum readiness labels** — `Ready to scope`, `All verified`, `{n} awaiting sign-off`, `{n} in build`, `{n} scoped` (`platform/src/modules/keel/momentum.ts`).

**Logbook verbs** — the dotted facts recorded today: `organization.created`, `organization.member_added`, `organization.member_role_changed`, `yard.created`, `deliverable.created`, `deliverable.updated`, `deliverable.status_changed`, `stage.completed`, `stage.reopened`, `agent_run.created`, `agent_run.succeeded`, `agent_run.failed`, `approval.requested`, `approval.approved`, `approval.rejected`, `evidence.recorded`, `evidence.github_checked`.

## 8. Engineering module codenames

Codenames name modules in code, docs about code, and engineering conversation. **They are never user-facing** — not in UI copy, emails, error messages shown to people, or marketing. The product's words are the domain terms above.

| Codename | Module | Responsibility | Status |
|---|---|---|---|
| **Helm** | identity & access | accounts, sessions, organizations, membership, RBAC, passwords | `built · verified` |
| **Keel** | Yard core | Yards, Deliverables, Contracts, Stages, lifecycle, Verification Gate, Momentum | `built · verified` |
| **Foundry** | AI gateway & agent runs | agent registry, provider gateway (Gemini / Stub / Unconfigured), agent runs, Approval Gate | `built · verified` (stub AI; live Gemini pending key) |
| **Evidence** | evidence | GitHub live checks → evidence rows; evidence records | `built · verified` |
| **Logbook** | audit / events | append-only events, yard timeline API | `built · verified` |
| **Ops** | platform operations | `/api/health`, `/api/v1/meta` | `built · verified` |
| **Slipway** | build & release | repositories, environments, builds, previews, releases | `planned` |
| **Sonar** | search & matching | semantic search / matching over deliverables and builders | `planned` |
| **Realtime** | live activity | SSE Yard activity feed | `planned` |
| *(none yet)* | hosting & operations | layer 6 has no codename | open (§13) |

## 9. Reserved vocabulary for planned layers

These words come from the vision and are **reserved**: when the capability is built, the vision's meaning is canonical and the name is not to be re-invented. They do not exist in the schema today.

| Term | Reserved meaning |
|---|---|
| **Product / Project** | A software product or initiative. Whether a Product object sits above Yards is open (§13). |
| **Requirement, Milestone, Dependency** | Planning objects in layer 2 (problems, dates, blocked-by links) |
| **Decision** | A recorded choice in a Yard with context and rationale (distinct from an Approval decision) |
| **Thread, Document, Mention** | Collaboration objects in layer 3: a conversation, a living document, a reference to a person |
| **Review** | A human inspection of a change or deliverable with findings |
| **Repository, Branch, Pull request, Commit** | Source-code objects connected to a Yard in layer 5 |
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
3. **Codenames stay inside the engine.** Helm, Keel, Foundry, Evidence, Logbook, Ops, Slipway, Sonar, Realtime never appear in UI copy, user-facing errors or marketing. The product speaks Yard language: Yard, Deliverable, Contract, Stage, Evidence, Verification, Approval, Logbook, In dry dock / Launched / Refitting.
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
- **Codenames for hosting & operations** — layer 6 has no module codename yet (engineering convenience only; never user-facing).
- **`status_transition` approvals** — reserved in the schema; no run mode produces one yet. Whether a lifecycle transition can ever be proposed by an agent (and gated) is open for the Foundry layer doc.

## 14. Tensions and risks

| Tension | What goes wrong | Response |
|---|---|---|
| Vision vocabulary vs built vocabulary | `reference/vision.md` says "ShipYard", "Task", "Workspace"; the platform says ShipYards, Deliverable, Organization | §10 mappings; reference is never edited; our own writing follows this doc |
| Product-language roles vs wire roles | "Founder" in prose, `owner` in code | Fixed mapping in §6; both are canonical for their context |
| Codename leakage | "Foundry" appears in a user-facing error or screen | §11 rule 3; review checklist |
| Vocabulary bloat | Every feature coins a term | §11 rule 4: check here first; prefer an existing term |
| State drift | UI shows "Done", server says `checks_passing` | §7 display labels are the only allowed synonyms; states are server-enforced; missing states are fixed by decision, not copy |
| Vision "Task" stays in older code or docs | Two words for one object reappear | Retired-word greps in §12; corrections in the same increment |
