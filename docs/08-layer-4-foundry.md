# 08 — Layer 4 · Foundry: AI Development & Agent Runtime

> **Orientation.** *How AI work happens in ShipYards: the agent registry, the two modes, the provider gateway, how a run is recorded, and the Approval Gate that keeps machines from changing the plan.* **Built and verified today:** the three-agent registry, modes `draft-deliverable` and `audit-deliverable`, the `AiProvider` gateway (Gemini, explicit stub, unconfigured), synchronous recorded agent runs, the Approval Gate for drafts, AI-audit evidence, rate limiting. **Not built:** tools, sandboxes, agent installation and permissions, queued or cancellable execution, agent identities, evaluation, memory, context versioning. Real Gemini calls exist in code but are `built · unverified` (no key yet).
>
> Read after `docs/06-layer-2-keel.md` (the Deliverable and the gate). System rules: `docs/04-system.md` §3, §6. Words and states: `docs/03-vocabulary.md` §5, §7. Code-level record: `platform/docs/ARCHITECTURE.md` (D11, D12). Original intent: `docs/reference/vision.md` §8.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — registry, modes and the provider gateway
5. What exists today — runs and the Approval Gate
6. What exists today — API and behaviours
7. What does not exist today
8. Target shape
9. Quality bar and anti-goals
10. Boundaries and contracts
11. How we prove it
12. Open decisions
13. Tensions and risks

## 1. Purpose

This is where the platform touches a model. The layer's job is not "call an LLM" — it is to make AI work **attributable, bounded, recorded and reviewable**: every run records who asked, which agent and model served it, what context it saw, what came back, what failed, and what was done with the result. Nothing an agent produces changes state without a human decision.

## 2. Who and the job

- **A builder adding an agent mode, a tool or a provider** — must use the same gateway, output validation, run record and gate rules.
- **A reviewer** — checks that no path lets model output write state directly or silently fall back to a stub.
- **A fresh agent** — learns the run lifecycle, the approval rules, the refusal codes and what "AI audit" actually inspects today.

## 3. Domain truths and invariants

### 3.1 Truths

- **Agents are workers, not chatbots.** Each has a slug, a name, a kind, declared capabilities, a default mode and an enabled flag. The registry is seeded by migration `0001_init.sql` and is read-only through the API today.
- **A mode defines the contract of a run.** The mode names the task (`draft-deliverable`, `audit-deliverable`), which agent can serve it, the output schema the model's answer must satisfy, and the system instruction sent to the model.
- **Model output is untrusted input.** It is parsed as JSON and validated against the mode's strict schema before anything is stored or applied. Unknown fields, wrong types or missing parts fail the run — they never reach the database as structured data.
- **Drafts never land.** A `draft-deliverable` run produces a pending Approval and nothing else. A human with the right role applies or rejects it.
- **Audits produce evidence, not status.** An `audit-deliverable` run records an `ai_audit` evidence row with a verdict (`pass` or `needs-work`), a summary and gaps. It never changes the Deliverable; the gate in Keel reads the evidence when someone tries to verify.
- **What an AI audit actually inspects today:** the Yard's name and product brief, the Deliverable's title, status, contract and stages. It does **not** inspect code, tests or any repository — it is a checklist-level audit of recorded state. (Code-aware auditing needs the context layer of Slipway.)
- **The provider is an explicit, recorded fact.** Runs record provider and model. There is no silent fallback to the stub: `AI_PROVIDER=stub` must be set on purpose; with neither a stub setting nor a key the API answers `503 ai_not_configured` and records no run.
- **Runs execute inline.** The POST that starts a run waits for the model and returns the finished run. There is no queue.
- **Every run is attributable.** Run records name the requesting user; the Logbook events for a run also carry the agent slug (`actorAgentSlug`).

### 3.2 Invariants

- **INV-FOUNDRY-1 — Honest availability.** Without an available provider, starting a run answers `503 ai_not_configured` and creates no `agent_runs` row. Every created run records the provider name and model that served it.
  *Enforced by:* `startAgentRun` availability check before the insert; `createAiProvider`. *Tests:* `foundry.test.ts` (AI not configured); `spine.test.ts`.
- **INV-FOUNDRY-2 — Agent resolution.** An unknown mode is refused at the boundary as `400 validation_failed` (the request schema enumerates the modes; the service's internal `invalid_mode` is unreachable through HTTP). An explicit `agentSlug` must be enabled (`422 agent_unavailable`) and must serve the requested mode (`422 agent_mode_mismatch`). Without a slug, the first enabled agent for the mode (by slug) is used; if none → `422 no_agent_for_mode`.
  *Enforced by:* `startAgentRun`. *Tests:* `foundry.test.ts` (run validation).
- **INV-FOUNDRY-3 — Every run is recorded, including failures.** A run is inserted as `running` with `started_at`, provider, model and input `{prompt, context}`. Success → `succeeded` with the validated output, token counts and `finished_at`. A provider error or schema-invalid output → `failed` with the error and `finished_at`, with no approval and no evidence created. A failed run is still a recorded run (`agent_run.created` + `agent_run.failed`).
  *Enforced by:* `startAgentRun`, `markFailed`. *Tests:* `foundry.test.ts` (run validation, needs-work audit).
- **INV-FOUNDRY-4 — Drafts are proposals.** A succeeded `draft-deliverable` run creates exactly one `pending` Approval of kind `deliverable_draft` whose proposal is the validated draft, plus `approval.requested`. No Deliverable or Stage is created by the run.
  *Enforced by:* `startAgentRun` (draft branch). *Tests:* `foundry.test.ts` (draft run produces a pending approval; nothing lands until a supervisor approves).
- **INV-FOUNDRY-5 — Audits are evidence.** A succeeded `audit-deliverable` run creates exactly one `evidence` row: kind `ai_audit`, source `foundry`, `deliverable_id` = the audited Deliverable, `external_ref` = the run id, summary `{verdict, summary, gaps, model, provider}`, plus `evidence.recorded`. It changes no status.
  *Enforced by:* `startAgentRun` (audit branch). *Tests:* `foundry.test.ts` (needs-work until stages complete, then pass; passing evidence unlocks verification).
- **INV-FOUNDRY-6 — The Approval Gate.** Only a `pending` approval can be decided (`409 already_decided` otherwise). Deciding needs `supervisor`+. The requester cannot decide their own request unless `owner` or `admin` (`403`).
  - Reject → status `rejected`, `approval.rejected`, nothing is applied.
  - Approve a `deliverable_draft` → the Deliverable and its Stages are created in the same transaction, with `sourceRunId` = the run that drafted, the approval becomes `applied`, and `approval.approved` is written. The Deliverable's creator is the decider.
  - Approving any other kind → `422 unsupported_approval_kind`; a stored proposal that no longer parses → `422 invalid_proposal`.
  *Enforced by:* `decideApproval`. *Tests:* `foundry.test.ts` (self-approval refused for a supervisor, allowed for an owner; reject leaves the Yard untouched; decided approvals are final).
- **INV-FOUNDRY-7 — Context is scoped to the run's Yard.** Every context read is by `yard_id`; an audit's Deliverable must belong to that Yard (`404` otherwise). No row from another Yard or organization can enter a run's context.
  *Enforced by:* `startAgentRun` context queries. *Tests:* `foundry.test.ts`, `spine.test.ts`.
- **INV-FOUNDRY-8 — The model call runs outside any transaction.** The run row is committed before the provider is called; the result is written in a separate transaction.
  *Enforced by:* `withTransaction` blocks around the call in `startAgentRun`. *Tests:* exercised by every run test (a failed model call still leaves the failed run row).
- **INV-FOUNDRY-9 — List rules.** Agent runs: Yard-scoped, `reviewer`+, newest first, `limit` default 25, max 100. Approvals: organization-scoped, `reviewer`+, optional `status` and `yardId` filters (an invalid status is `400 invalid_request`), newest first, `limit` default 50, max 100.
  *Enforced by:* Foundry routes and `listAgentRuns`, `listApprovals`. *Tests:* `foundry.test.ts`.
- **INV-FOUNDRY-10 — Runs are rate-limited per user.** Fixed-window in memory, default 20 runs/min (`AI_RATE_LIMIT_PER_MIN`) → `429 rate_limited` with `Retry-After`.
  *Enforced by:* the route's rate-limit option. *Tests:* `foundry.test.ts` (agent runs are rate limited per user).
- **INV-FOUNDRY-11 — Attribution.** `agent_run.created`, `agent_run.succeeded`, `agent_run.failed` and the `evidence.recorded` written by an audit carry `actorUserId` and `actorAgentSlug`. `approval.requested` names the requesting user and puts the run id in its payload.
  *Enforced by:* `recordEvent` calls in `foundry/service.ts`. *Tests:* `spine.test.ts`.

## 4. What exists today — registry, modes and the provider gateway

### 4.1 The agent registry

| Slug | Name | Kind | Capabilities | Default mode |
|---|---|---|---|---|
| `spec-writer` | Spec Writer | `founder` | `deliverable-drafting`, `acceptance-criteria` | `draft-deliverable` |
| `solution-architect` | Solution Architect | `builder` | `deliverable-drafting`, `architectural-boundaries` | `draft-deliverable` |
| `deliverable-auditor` | Deliverable Auditor | `reviewer` | `deliverable-audit`, `evidence-check` | `audit-deliverable` |

`GET /api/v1/agents` returns enabled agents ordered by kind then slug, with `{slug, name, kind, capabilities, defaultMode, enabled}`. There is no create, update, disable or delete endpoint; the registry changes only by migration.

### 4.2 Modes and their output contracts

| Mode | Who can serve it | Output schema (strict — unknown fields fail) | What the run then creates |
|---|---|---|---|
| `draft-deliverable` | Agents with default mode `draft-deliverable` (`spec-writer`, `solution-architect`) | `{title (3–160), contract {domainConstraint, architecturalBoundary, definitionOfDone — each 1–2000}, stages: 1–12 × {title (1–160)}}` | A `pending` approval of kind `deliverable_draft` |
| `audit-deliverable` | `deliverable-auditor` | `{verdict: "pass" \| "needs-work", summary (1–2000), gaps: 0–20 × (≤500)}` | An `ai_audit` evidence row linked to the Deliverable |

The model's system instruction is per mode and lives in code (`platform/src/modules/foundry/provider.ts`). The draft instruction asks for 3–6 concrete stages and specific, testable fields; the audit instruction says to be strict: if any stage is incomplete or the Definition of Done is unmet, the verdict is `needs-work` and `gaps` lists what is missing.

### 4.3 The provider gateway — `AiProvider`

Interface: `name`, `model`, `available`, `run({mode, prompt, context}) → {structured, tokensIn, tokensOut}`. Selection at startup (`createAiProvider`):

| Condition | Provider | `name` / `model` | Availability |
|---|---|---|---|
| `AI_PROVIDER=stub` | `StubProvider` — deterministic, explicit | `stub` / `stub-1` | available, tokens 0/0 |
| Otherwise, `GEMINI_API_KEY` set | `GeminiProvider` — Google Gemini via `@google/genai`, JSON response mode, system instruction per mode, token counts from usage metadata | `gemini` / `GEMINI_MODEL` (default `gemini-3.1-flash-lite`) | available; **real calls unverified** |
| Neither | `UnconfiguredProvider` | `unconfigured` / `none` | not available → `503 ai_not_configured` |

What each provider returns:

- **Stub, draft** — title `Draft: <first 80 chars of prompt>`, a fixed contract, stages `Scope confirmed · Implementation · Checks pass`.
- **Stub, audit** — reads the Deliverable's stages from the run context: all complete → `pass`, "All stages are complete."; otherwise `needs-work` with one gap per open stage ("Stage not completed: …").
- **Gemini** — parses the model's text as JSON; non-JSON is an error → the run fails. Anything that does not match the schema → the run fails validation.

`GET /api/health` and `GET /api/v1/meta` report whether AI is configured, the provider name and the model.

## 5. What exists today — runs and the Approval Gate

### 5.1 What a run sends as context

| Mode | Context assembled from the database | Default prompt | Limits |
|---|---|---|---|
| `draft-deliverable` | Yard: `name`, `productBrief`; the Yard's Deliverables: `title`, `status` | `Draft a deliverable for the yard "<name>".` if none supplied | First 50 Deliverables by position |
| `audit-deliverable` | Yard: `name`, `productBrief`; the Deliverable: `title`, `status`, `contract`, `stages` (`title`, `completed`) | `Audit deliverable "<title>" against its Definition of Done.` | One Deliverable; `deliverableId` is required |

The stored run input is `{prompt, context}` — exactly what the model saw.

### 5.2 Run lifecycle as implemented

```
POST /yards/:yardId/agent-runs
   → role builder+ in the Yard's org; mode valid; provider available     (else 4xx/503, no row)
   → agent resolved; context read from the Yard's rows                   (else 422/404, no row)
   → tx: INSERT agent_runs (status 'running', started_at, provider, model, input) + agent_run.created
   → provider.run({mode, prompt, context})                               (no transaction held)
       ├─ provider throws ────────────→ tx: status 'failed', error, finished_at + agent_run.failed → 201 {run}
       └─ output fails the schema ────→ same as above (error = "Model output failed validation: …")
   → tx: status 'succeeded', output, tokens_in, tokens_out, finished_at + agent_run.succeeded
         + draft: INSERT approvals (pending, deliverable_draft) + approval.requested → 201 {run, approval}
         + audit: INSERT evidence (ai_audit, deliverable-linked) + evidence.recorded → 201 {run, evidence}
```

Points that matter:

- **A failed run is a `201` with `run.status: "failed"`** — the request itself succeeded and produced a recorded, inspectable run. It carries `error`; there is no approval or evidence.
- **`queued` is a valid stored status that is never used.** Runs are always created `running`.
- **`approved` is a valid approval status that is never written.** An approved draft goes `pending → applied` in one transaction.
- The `created_by` of a Deliverable produced from an approval is the **decider**, not the requester; `sourceRunId` links it to the drafting run.

### 5.3 Deciding an approval

`POST /api/v1/approvals/:approvalId/decide` — body `{decision: "approved" | "rejected", note? (≤1000)}`.

| Condition | Outcome |
|---|---|
| Caller is not `supervisor`+ in the Yard's organization | `403 forbidden` |
| Caller is the requester and not `owner`/`admin` | `403 forbidden` — "You cannot decide your own approval request." |
| Approval status is not `pending` | `409 already_decided` with the current status |
| `rejected` | Approval → `rejected`, decider, note, time; event `approval.rejected` (payload `{note}`); nothing else changes |
| `approved`, kind `deliverable_draft`, stored proposal valid | Deliverable + Stages created (status `scoped`, `sourceRunId` set, creator = decider) + `deliverable.created`; approval → `applied`; `approval.approved` (payload `{deliverableId}`); all in one transaction |
| `approved`, kind `status_transition` (or any other) | `422 unsupported_approval_kind` — the decision is not recorded |
| `approved`, stored proposal fails the draft schema | `422 invalid_proposal` |

The response is `{approval, deliverable?, role}`.

## 6. What exists today — API and behaviours

| Method & path | Who | Body | Response | Refusals |
|---|---|---|---|---|
| `GET /api/v1/agents` | any authenticated user | — | `{agents}` (enabled only) | `401` |
| `POST /api/v1/yards/:yardId/agent-runs` | builder+ · rate-limited 20/min per user | `{mode, agentSlug?, prompt? (≤4000), deliverableId?}` | `201 {run, approval?}` or `201 {run, evidence?}` | `400 validation_failed` (malformed body or unknown mode), `422 agent_unavailable`, `422 agent_mode_mismatch`, `422 no_agent_for_mode`, `400 invalid_request` (missing `deliverableId` for audit), `404` Deliverable not in Yard, `503 ai_not_configured`, `429 rate_limited`, `400 validation_failed`, `403` |
| `GET /api/v1/yards/:yardId/agent-runs` | reviewer+ | `limit?` (default 25, max 100) | `{runs}` newest first | `403`, `404` |
| `GET /api/v1/orgs/:orgId/approvals` | reviewer+ | `status?`, `yardId?`, `limit?` (default 50, max 100) | `{approvals}` newest first | `400 invalid_request` bad status, `400 validation_failed` bad `yardId`, `403`, `404` |
| `POST /api/v1/approvals/:approvalId/decide` | supervisor+ (not own request unless owner/admin) | `{decision, note?}` | `{approval, deliverable?, role}` | `403`, `404`, `409 already_decided`, `422 unsupported_approval_kind`, `422 invalid_proposal`, `400 validation_failed` |

Run object fields: `id`, `yardId`, `deliverableId` (audits only; null for drafts), `agentSlug`, `mode`, `provider`, `model`, `status`, `input`, `output`, `error`, `tokensIn`, `tokensOut`, `requestedBy`, `createdAt`, `startedAt`, `finishedAt`.
Approval object fields: `id`, `yardId`, `agentRunId`, `deliverableId`, `kind`, `summary`, `proposal`, `status`, `requestedBy`, `decidedBy`, `decisionNote`, `decidedAt`, `createdAt`.

Interface: `web/` has Draft-with-AI and approvals screens (`built · unverified`, frozen).

## 7. What does not exist today

- **No tools, no code access, no sandbox, no files.** Runs cannot read a repository, run a test or change code; the model sees only the text context described in §5.1.
- **No agent installation or configuration.** The registry is fixed; every Yard can use every enabled agent; there is no per-Yard install, no per-agent permissions, no versions.
- **No agent identity.** Runs act on behalf of the requesting user; the agent is recorded as a slug on the run and events, not as an authenticated principal with its own credentials.
- **No async execution.** No queue, no polling, no cancel, no timeout, no retry, no rollback. A client that disconnects mid-call leaves the run in `running` with no recovery path; a run that should be re-tried is simply requested again.
- **No `status_transition` approvals.** The kind is reserved in the schema; approving one answers `422 unsupported_approval_kind`.
- **No human sign-off API** (the gate accepts `manual_signoff`; nothing writes one).
- **No evaluation, memory, skills, multi-step planning**; no context versioning; no context beyond the Yard's brief and Deliverables.
- **No allocation/budget per agent or per person** beyond the per-user rate limit; token counts are recorded per run but not aggregated by any API.
- **Real Gemini calls unverified** — no key has been configured; the tests and the smoke run used the stub or the unconfigured path.

## 8. Target shape

### 8.1 The agent lifecycle (vision §8)

| Phase | Target | Today |
|---|---|---|
| Discover | Find an agent by task, tools, domain, quality evidence, compatibility | `GET /agents` over the seeded registry — `built · verified`; marketplace `planned` |
| Install | Add to a Yard and configure its role | `planned` |
| Authorize | Grant the minimum tools, repositories, environments, data scopes | `planned` |
| Assign | Give a Deliverable/task, context, constraints, definition of done | Agent + mode + prompt on a run — `built · verified` |
| Execute | Work in an isolated, observable runtime; record actions, outputs, tool calls | Run recording — `built · verified`; runtime, tools, isolation — `planned` |
| Review | Tests, policy checks and human approval gates decide what may be used | Approval Gate for drafts; audit → evidence — `built · verified` |
| Learn | Preserve outcomes and evaluations in the project history without exposing confidential data across tenants | `planned` |

### 8.2 Candidate agent roles (vision §8 — candidates, not a commitment)

Security engineer · frontend engineer · backend engineer · QA / testing engineer · DevOps / infrastructure engineer · database engineer · code reviewer · debugging agent · maintenance agent · monitoring / SRE agent · documentation agent · performance agent · accessibility agent · integration agent. Each comes with a guardrail in the vision (e.g. security: no production changes without review, findings cite affected files; coding agents: tests and human review before merge; DevOps: separate read-only diagnostics from privileged deployment actions; monitoring: escalate uncertain or high-impact actions to a human). Which roles ship first is an open decision (`docs/02-product.md` §9).

### 8.3 Reliability and safety requirements (the bar when the runtime is built)

- Isolated execution environments for untrusted code and tool calls.
- Secrets kept out of prompts, logs and agent-visible context unless access is necessary and scoped.
- Human confirmation for destructive operations, production changes, permission changes and sensitive data access.
- A full trace: instructions, context, tool calls, outputs, approvals and resulting changes.
- Stop, cancel, timeout, retry, rollback and escalation behaviour.
- Evaluation on task success, regression rate, security, cost/resource efficiency and review outcomes — not only speed.
- **Autonomy boundary:** a specialized agent may inspect, recommend, draft and test independently; high-impact actions stay permissioned and reviewable; autonomy increases only when reliability has been demonstrated for a specific task class (P6).

### 8.4 Third-party agents and the marketplace (target)

A published agent declares: capability description, supported languages and tools, required permissions, known limitations, evaluation results, version history, maintainer information. Companies can install, configure, update, disable or remove agents; private agents built for one company are supported. Everything a third party can access is declared and consented to.

### 8.5 Context and tools (target)

- **Context contract** — a run's context is assembled from approved project sources (requirements, code, architecture decisions, issues, API contracts, prior changes, tests, conventions), scoped to the task and to the permissions of the caller/agent, and version-aware so an agent cannot unknowingly act on stale requirements or code. Today the sources are the Yard brief and the Deliverable objects only.
- **Tools and permissions** — each agent gets the minimum tools, repositories, environments and data scopes (with Slipway and hosting).

## 9. Quality bar and anti-goals

- **No path from model output to state except through validation and a human.** This is the layer's first rule; every new mode must keep it.
- **Failures are recorded, not hidden.** A provider error, a non-JSON answer or a schema mismatch is a `failed` run with its error — never a silent empty result.
- **The stub is never silent.** Tests use it deliberately; production without a key answers `503`.
- **The model is never trusted as a parser.** JSON only, strict schema, unknown fields rejected.
- **Anti-goals:** unconstrained agents; an agent writing a status, an approval decision or a Deliverable directly; auto-applying drafts; token counts as a productivity measure (AG-3); cross-tenant context or training; pretending an unconfigured system works; presenting the stub's canned output as a real model result.

## 10. Boundaries and contracts

- **Foundry owns:** `agents`, `agent_runs`, `approvals`, the mode definitions and output schemas, the system instructions, the `AiProvider` interface and its implementations, provider selection, the Approval Gate service.
- **Foundry writes into other layers' tables through their code or the same transaction:**
  - creates Deliverables and Stages by calling Keel's `createDeliverable(client, …)` when an approval is applied (so `deliverable.created` is logged by Keel);
  - inserts `ai_audit` evidence rows into `evidence` (source `foundry`, `external_ref` = run id) and maps them through Evidence's `mapEvidence`.
- **Foundry uses** `assertYardAccess` (Keel) and `assertOrgRole` (Helm). Context sources today are Keel's tables; future sources belong to Slipway (code, builds, tests) and hosting (runtime).
- **Keel's gate reads what Foundry writes.** The only link between the layers is the evidence row: Keel never calls Foundry, Foundry never changes a Deliverable's status.
- **Events owned by Foundry:** `agent_run.created`, `agent_run.succeeded`, `agent_run.failed`, `approval.requested`, `approval.approved`, `approval.rejected`; the audit's `evidence.recorded` carries the agent slug.

## 11. How we prove it

- **Automated:** `platform/tests/foundry.test.ts` — 8 tests: registry listing; draft run → pending approval, nothing lands until a supervisor approves; a supervisor cannot approve their own request, an owner can; rejecting leaves the Yard untouched and decided approvals are final; an audit says `needs-work` until stages complete, then `pass`, and passing evidence unlocks verification; run validation (missing/unknown input is 4xx, never a 500); AI not configured → `503 ai_not_configured` and no run row; agent runs are rate-limited per user.
- **Cross-layer:** `spine.test.ts` — draft → approval → applied Deliverable → audit → evidence → gate → Logbook; `keel.test.ts` — the gate accepts only deliverable-linked passing evidence.
- **External edges in tests:** `StubProvider` for AI, a fake GitHub fetcher — tests never reach the network.
- **DoD for a slice here:** typecheck, tests, bench for measured routes; for a new mode: schema + refusal tests for every new error code, and a proof that a failed model output leaves no approval and no evidence.
- **Not verified:** real Gemini responses (no key), real latency, real tool use (does not exist). A live check is one configured key away and is listed as an owner item (`platform/docs/ARCHITECTURE.md` §11).

## 12. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Background execution** — runs are synchronous in the request; real model latency, timeouts, the unused `queued` status, cancellation and orphaned `running` rows need a queue/worker decision (`docs/04-system.md` §9).
- **Audit independence** — any builder may start an audit of their own Deliverable and a `pass` verdict satisfies the gate. Should audits be requester-restricted, reviewer-requested, or human-accepted? (with `docs/06-layer-2-keel.md` §11)
- **What agents may do without approval** — the autonomy table per task class; which actions produce `status_transition` approvals (or new kinds such as deployment approval) and who may decide them.
- **Which agent roles ship next** — candidates in §8.2.
- **Install, permissions and agent identities** — per-Yard installs, tool scopes, agent principals with their own credentials, versions; how a third-party agent is reviewed before it is installable.
- **Context contract and data handling** — which sources feed a run and at which versions; what text is sent to a model provider (today: Yard brief and Deliverable content — no redaction); what is retained by the provider; what data may improve context and what must stay isolated (vision §18).
- **Model routing and approved providers** — one provider interface today; whether multiple providers, routing rules or an approved-provider list exist.
- **Evaluation** — metrics, where results are stored, how they stay tenant-isolated.
- **Who records manual sign-off** — Foundry, Keel, or a dedicated endpoint on the Evidence module; whether an AI verdict can be accepted by a human as a decision.
- **Approval scope** — approvals are visible org-wide with no assigned decider; whether approvals need assignment or routing.

## 13. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| The gate's strength is the audit's strength | A self-requested audit with the stub (or a lenient model) passes when stages are ticked; the Deliverable's real quality is not checked | Provider and model recorded on every audit; the audit context is only the recorded contract and stages — an open decision is whether that is enough for `verified` |
| Stub vs real model | Deterministic stub hides real-model variance; Gemini path unverified | Stub only when configured explicitly; provider recorded; tests exercise both the stub and the failure paths; real-model verification is an owner item |
| Synchronous runs vs real latency | A slow model makes the POST slow; a disconnected client leaves a `running` row forever | Outbound call outside any transaction; run persisted before the call; queue decision recorded (§12) |
| Model output as untrusted | Prompt injection through Yard brief or Deliverable text steers the model | Output is schema-validated and never auto-applied; drafts need a human; audits only produce evidence a human still has to act on |
| Privacy of context | Brief and Deliverable text leave the system for the model provider | Documented in §5.1; no redaction exists; data handling is an open decision |
| Rate limits vs cost control | 20 runs/min per user is a traffic limit, not a budget | Token counts recorded per run (`tokens_in`, `tokens_out`); Allocation is planned (layer 3, `docs/07-layer-3-yard.md` §6.5) |
| Approval queue load | Pending approvals are visible org-wide to every supervisor | Acceptable at current scale; assignment/routing is open (§12) |
| In-memory rate limiter | Per-process only | Shared store before replicas (`docs/04-system.md` §6) |
