# 06 — Layer 2 · Keel: Yards, Deliverables, Contracts, Stages, Lifecycle, Verification Gate, Momentum

> **Orientation.** *How work is defined and tracked in ShipYards: the Yard, the Deliverable and its three-part contract, stages, the forward-only lifecycle, the Verification Gate and Momentum — and what of that is built, verified and still missing.* **Built and verified today:** everything in this doc with a `built · verified` tag — Yard creation and slugs, Deliverables with contract and stages, optimistic concurrency, the four-state lifecycle, the Verification Gate, stage completion, the Logbook events and server-computed Momentum. **Not built:** editing a Yard, Yard status transitions, per-Deliverable ownership, dependencies, blockers, Deliverable/Stage deletion or reordering, contract completeness enforcement.
>
> Read after `docs/02-product.md` §5.2 (the core loop) and `docs/04-system.md` §3, §5.2. Words and wire values: `docs/03-vocabulary.md` §3, §7. Code-level record: `platform/docs/ARCHITECTURE.md` §4–§5 (D6, D10, D12). Original intent: `docs/reference/vision.md` §6, §11.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — objects and state
5. What exists today — API and behaviours
6. What does not exist today
7. Target shape
8. Quality bar and anti-goals
9. Boundaries and contracts
10. How we prove it
11. Open decisions
12. Tensions and risks

## 1. Purpose

This layer is the spine of the product: a Deliverable with a contract moves through a server-enforced lifecycle, becomes `verified` only when evidence exists, and rolls up into Momentum a founder can read without asking anyone. If a later layer contradicts this doc — advances a status without evidence, keeps a second status field, computes progress in the browser — it is wrong.

## 2. Who and the job

- **A builder of Foundry, Slipway or hosting** — needs to know exactly how a Deliverable is created, what moves its status, and what the gate accepts as evidence.
- **A reviewer** — checks that a change does not add a status path, a second truth or a client-side computation.
- **A fresh agent** — learns the Yard model and the lifecycle without reading 1,100 lines of module code.

## 3. Domain truths and invariants

### 3.1 Truths

- **The Yard is the container.** Everything a team builds for one product lives in a Yard: its Deliverables, stages, evidence, agent runs, approvals and Logbook events. An organization may have several Yards; a Yard belongs to exactly one organization.
- **A Deliverable is defined by its title, its contract and its stages.** The contract has three parts — Domain Constraint, Architectural Boundary, Definition of Done (`docs/03-vocabulary.md` §3). Stages are the ordered checklist that makes progress visible.
- **The contract is optional at creation in the API today.** The three fields default to empty strings; only AI-drafted Deliverables always carry all three because the draft schema requires them. "A Deliverable without a contract is a wish" (`docs/02-product.md` §4 T2) is the product rule — the server does not yet enforce completeness (§11).
- **Lifecycle is forward-only, one step at a time:** `scoped → executing → checks_passing → verified`. Nothing skips, nothing moves backward, nothing sets `verified` by hand.
- **Stages and lifecycle are independent.** Completing every stage does not move the status; moving the status does not require completed stages. The AI auditor reads stages; the server's gate does not.
- **The gate trusts evidence linked to the Deliverable.** Today the only deliverable-linked evidence that can exist is an `ai_audit` row (written by a Foundry audit run). `manual_signoff` is accepted by the gate but no API records one. `github_repo` evidence is Yard-level (no link) and never satisfies the gate.
- **Momentum is derived, never stored.** Every Yard read computes it from the persisted Deliverables and stages, so it cannot drift from the data.
- **Nothing is deleted or reordered today.** Deliverables have a dense position per Yard (assigned under a row lock); stages keep the order they were created with.

### 3.2 Invariants

- **INV-KEEL-1 — Yard identity.** A Yard belongs to one organization. Its slug is unique within that organization; an explicit slug is validated (`2–48` lowercase letters, digits or hyphens) and a duplicate is `409 slug_taken`; a derived slug is slugified from the name, suffixed `-2`, `-3`… on collision.
  *Enforced by:* `createYard`, `UNIQUE (org_id, slug)`. *Tests:* `keel.test.ts` (yard slugs).
- **INV-KEEL-2 — Deliverable and stage order.** Every Deliverable belongs to one Yard; its position is `max + 1` assigned while the Yard row is locked, so concurrent creates stay dense. Stages are stored with positions `0…n−1` in the submitted order; `(deliverable_id, position)` is unique.
  *Enforced by:* `createDeliverable`, `stages` unique constraint. *Tests:* `keel.test.ts` (deliverables, positions).
- **INV-KEEL-3 — Forward-only lifecycle.** Only `nextStatus(current)` is accepted. An unknown status is `422 invalid_status`; any other move — skip, backward, same status — is `422 invalid_transition` with `details: { from, to, allowedNext }`. `verified` has no next status.
  *Enforced by:* `lifecycle.ts`, `changeDeliverableStatus`. *Tests:* `keel.test.ts` (lifecycle is forward-only).
- **INV-KEEL-4 — Verification Gate.** Entering `verified` requires at least one evidence row with `deliverable_id` = this Deliverable and kind `ai_audit` with `summary.verdict = "pass"` or kind `manual_signoff`, checked in the same transaction. Otherwise `422 evidence_required`.
  *Enforced by:* `changeDeliverableStatus` (reads `evidence` in the same transaction). *Tests:* `keel.test.ts` (verified requires linked passing evidence), `spine.test.ts`, `foundry.test.ts`.
- **INV-KEEL-5 — Optimistic edits.** `PATCH /deliverables/:id` requires `If-Match` carrying the current version; without it → `422 precondition_required`. A stale version → `409 version_conflict` with `details.currentVersion`. A successful change increments `version` and the response carries `ETag: "v<version>"`.
  *Enforced by:* Keel routes and `updateDeliverable` (`WHERE id = $1 AND version = $2`). *Tests:* `keel.test.ts` (optimistic concurrency).
- **INV-KEEL-6 — Expected version on status changes.** A status change honours an expected version when one is supplied — `expectedVersion` in the body takes precedence over `If-Match`; neither is required. When supplied and stale → `409 version_conflict`.
  *Enforced by:* `changeDeliverableStatus`. *Tests:* `keel.test.ts`.
- **INV-KEEL-7 — Stage toggling is idempotent per state.** Completing or reopening a stage that is already in that state returns it unchanged and writes no event. Completing sets `completed_at` once; reopening clears it.
  *Enforced by:* `setStageCompleted`. *Tests:* `keel.test.ts` (stage toggle).
- **INV-KEEL-8 — Momentum is derived from persisted rows.** Computed on every read (Yard detail and Yard list) from the Deliverable statuses and stage completion flags:
  - counts per bucket: `verifiedCount`, `checksPassingCount`, `inBuildCount` (status `executing`), `scopedCount` (status `scoped`);
  - `stepsDone` / `stepsTotal` over all stages; `completionPct = round(stepsDone / stepsTotal × 100)`, `0` when there are no stages;
  - readiness label, first match wins: all verified → `All verified` (emerald); any `checks_passing` → `"{n} awaiting sign-off"` (emerald); any `executing` → `"{n} in build"` (amber); otherwise with Deliverables → `"{n} scoped"` (neutral); no Deliverables → `Ready to scope` (neutral).
  *Enforced by:* `keel/momentum.ts`, `getYardDetail`, `listYards`. *Tests:* `keel.test.ts` (list momentum, deliverables momentum).
- **INV-KEEL-9 — Every mutation is audited in its transaction.** `deliverable.created`, `deliverable.updated`, `deliverable.status_changed`, `stage.completed`, `stage.reopened` are written by the service inside the same transaction as the change.
  *Enforced by:* `recordEvent` calls in `keel/service.ts`; `spine.test.ts` walks the trail. *Tests:* all Keel tests.
- **INV-KEEL-10 — Permissions.** Reads (Yard list, Yard detail, Deliverable lookups) need `reviewer`+; every write (create Yard, create/edit Deliverable, status change, stage toggle) needs `builder`+ in the organization that owns the Yard. Outsiders get `403`; unknown ids get `404`.
  *Enforced by:* `assertOrgRole`, `assertYardAccess`. *Tests:* `keel.test.ts` (RBAC).

## 4. What exists today — objects and state

### 4.1 Objects

| Object | Table | Key fields | Rules |
|---|---|---|---|
| **Yard** | `yards` | `id`, `orgId`, `slug`, `name`, `productBrief`, `status`, `version`, `createdBy`, `createdAt`, `updatedAt` | `status` ∈ `in_dry_dock` (default) · `launched` · `refitting`; unique `(org_id, slug)` |
| **Deliverable** | `deliverables` | `id`, `yardId`, `title`, `status`, `position`, `version`, `sourceRunId` (null unless created from an approved AI draft), `contract {domainConstraint, architecturalBoundary, definitionOfDone}`, `stages[]`, `createdAt`, `updatedAt` | `status` ∈ `scoped` (default) · `executing` · `checks_passing` · `verified` |
| **Stage** | `stages` | `id`, `deliverableId`, `title`, `position`, `completed`, `completedAt` | Ordered by `position`; unique `(deliverable_id, position)` |

Yard reads return Momentum alongside the Yard (`GET /yards/:yardId` → `{yard, deliverables, momentum}`; `GET /orgs/:orgId/yards` → `{yards: [{…yard, momentum}]}`).

### 4.2 The lifecycle — what is accepted

| From | Only allowed next | Refused with |
|---|---|---|
| `scoped` | `executing` | any other `to` → `422 invalid_transition` |
| `executing` | `checks_passing` | same |
| `checks_passing` | `verified` — **gate**: a deliverable-linked `ai_audit` (verdict `pass`) or `manual_signoff` evidence row must exist | no evidence → `422 evidence_required` |
| `verified` | nothing | any `to` → `422 invalid_transition` (`allowedNext: null`) |

An unknown status string → `422 invalid_status`. A stale expected version is checked before the transition rule → `409 version_conflict`. Entering `checks_passing` has no evidence requirement. Evidence recorded before `checks_passing` counts if it is deliverable-linked.

### 4.3 Stage completion

Toggling is a simple flag plus timestamp; there is no partial progress, no sub-steps, no ordering requirement — stages can be completed in any order, and reopening a completed stage has no effect on the Deliverable's status.

## 5. What exists today — API and behaviours

| Method & path | Who | Body | Response | Refusals | Event |
|---|---|---|---|---|---|
| `POST /api/v1/orgs/:orgId/yards` | builder+ | `{name (2–120), slug?, productBrief? (≤4000)}` · idempotent | `201 {yard}` — starts `in_dry_dock`, `version: 1` | `400 validation_failed`, `400 invalid_request` bad slug, `409 slug_taken`, `403` | `yard.created` (name, slug) |
| `GET /api/v1/orgs/:orgId/yards` | reviewer+ | — | `{yards: […yard, momentum]}` newest first | `403`, `404` | — |
| `GET /api/v1/yards/:yardId` | reviewer+ | — | `{yard, deliverables, momentum}`; deliverables ordered by position then creation, each with contract and stages | `403`, `404` | — |
| `POST /api/v1/yards/:yardId/deliverables` | builder+ | `{title (2–200), contract? {each field ≤2000}, stages? [{title (1–200)}] max 30}` · idempotent | `201 {deliverable}` + `ETag` — starts `scoped`, `version: 1` | `400 validation_failed`, `403`, `404` | `deliverable.created` (title, status, stageCount, sourceRunId when present) |
| `PATCH /api/v1/deliverables/:id` | builder+ | Header `If-Match: "v<n>"` (required) · body `{title?, contract?}` — at least one | `{deliverable}` + `ETag`, version + 1 | `422 precondition_required` (no header), `400 invalid_request` (neither field), `409 version_conflict`, `400 validation_failed`, `403`, `404` | `deliverable.updated` (changed `fields`, new `version`) |
| `POST /api/v1/deliverables/:id/status` | builder+ | `{to, expectedVersion?}` · optional `If-Match` | `{deliverable}` + `ETag` | `422 invalid_status`, `422 invalid_transition`, `422 evidence_required`, `409 version_conflict`, `400 validation_failed` (bad body/expectedVersion), `403`, `404` | `deliverable.status_changed` (`from`, `to`, `version`) |
| `POST /api/v1/stages/:stageId/complete` | builder+ | `{completed: boolean}` | `{stage}` | `400 validation_failed`, `403`, `404` | `stage.completed` / `stage.reopened` (deliverableId, title) — only on a real change |

Behaviours worth knowing:

- **A no-op edit does not bump the version.** `PATCH` with an empty `contract: {}` (no field actually present) validates, locks and returns the Deliverable unchanged with no event. A title or contract field that is present always writes, bumps the version and logs `deliverable.updated` with the changed field names (e.g. `["title", "contract.definitionOfDone"]`).
- **`If-Match` parsing** accepts `"v3"`, `W/"v3"`, `v3` or `3`; anything else counts as missing → `422 precondition_required`.
- **Idempotency** applies to Yard and Deliverable creation (`Idempotency-Key`); `PATCH`, status and stage calls are not idempotent-keyed — they are guarded by version or by state.
- **A Deliverable created by an approval carries `sourceRunId`** (the draft run) and its `deliverable.created` payload includes it; a directly created one has `sourceRunId: null`.
- **No pagination** on deliverables or stages — a Yard returns all of them. `agent_runs`, `evidence`, `approvals`, `logbook` have limits; deliverables do not (open, §11).
- **Interface:** `web/` has Yard, Deliverables, Deliverable detail and new-Deliverable screens (`built · unverified`, frozen).

## 6. What does not exist today

Listed so nobody assumes it exists:

- **Yard:** no update endpoint (name, product brief cannot be changed after creation); no status transition endpoint (`launched` / `refitting` are valid stored values but nothing moves a Yard); no delete or archive; no `version` check on anything (the column exists, unused).
- **Deliverable:** no delete or archive; no reorder; no assignee/owner; no dependencies; no blockers; no comments; no review state; no acceptance-criteria field beyond Definition of Done; no contract-completeness rule; no limit on `PATCH` after `verified` (the contract of a verified Deliverable can still be edited today).
- **Stage:** no add, rename, remove or reorder after creation — stages exist only as submitted when the Deliverable was created; no weight.
- **Evidence linkage:** a GitHub repo check is Yard-level only (`deliverable_id` is null); only AI audits write deliverable-linked evidence.
- **Manual sign-off:** accepted by the gate, no endpoint writes one.
- **Momentum:** no history, no per-stage signal, no time dimension — a snapshot per read.
- **Yard-level membership:** access is organization-wide (see `docs/05-layer-1-helm-talent.md`).

## 7. Target shape

The layer's own target is small; most of the Yard's contents belong to other layers:

- **Contract discipline** — a Deliverable created without all three contract parts should either be refused or visibly marked incomplete (§11).
- **Ownership and structure** — a Deliverable gains an owner (who is responsible now), and, when work needs it, dependencies, blockers and a review state; the vision calls these work-management attributes and wants status to be traceable to code, agent runs, checks and deployments.
- **Yard lifecycle** — a Yard launches when its first release goes live and returns to refitting for later work; those transitions should be caused by recorded facts (deployments, layer 6), not typed in by hand.
- **Yard overview** — priorities, scope, milestones and important decisions as first-class content (layer 3, `docs/07-layer-3-yard.md`).
- **Other evidence kinds in the gate** — build, test and deployment evidence (layers 5–6) will extend what satisfies or informs verification; each new kind is a recorded decision on how the gate treats it (§11).

## 8. Quality bar and anti-goals

- **One lifecycle, one gate, one momentum.** No module writes `deliverables.status` or recomputes momentum. Status changes go through `changeDeliverableStatus`; progress comes from the server.
- **A rule is not real until the refused path is tested.** Every invariant in §3.2 names its tests.
- **Anti-goals:**
  - no second status field or parallel "progress" truth anywhere;
  - no client-side progress computation presented as truth (client mirrors exist only to explain a refusal in advance);
  - no silent overwrite of a concurrent edit — conflicts are explicit (`409`);
  - no gate bypass — not by an agent run, not by an operator shortcut, not by a hidden endpoint;
  - no activity counters as progress (stages and outcomes, not commits or hours).

## 9. Boundaries and contracts

- **Keel owns:** `yards`, `deliverables`, `stages`, the lifecycle (`lifecycle.ts`), the gate rule, Momentum (`momentum.ts`), Yard/Deliverable/Stage endpoints and their events.
- **Keel exports for other modules** (used in production code today):
  - `assertYardAccess(db, yardId, userId, min)` — resolves Yard → organization → membership; returns `{yardId, orgId, role, yard}`; used by Foundry (runs), Evidence (checks, list), Logbook (read);
  - `createDeliverable(db, input)` — used by Foundry to apply an approved `deliverable_draft` inside the approval transaction, with `sourceRunId`;
  - `getYardDetail`, `listYards` and the TypeScript types (`Yard`, `Deliverable`, `Stage`, `DeliverableContract`).
- **Keel reads (does not own):** `evidence` rows in the gate — direct SQL in the same transaction; `agents`/approval writes never happen here.
- **Evidence, Foundry and Keel together own the loop:** Foundry's `audit-deliverable` writes the `ai_audit` row; Keel's gate reads it; Evidence's GitHub check writes Yard-level `github_repo` rows that Keel does not read.
- **What lives elsewhere:** layer-2 API details are restated in `docs/13-backend-api.md`; the reference data model is in `platform/docs/ARCHITECTURE.md` §4.

## 10. How we prove it

- **Automated:** `platform/tests/keel.test.ts` — 5 tests: Yard slugs (derived, suffixed, explicit, duplicate `409`, list momentum); Deliverables (contract, ordered stages, positions, momentum, stage toggle); optimistic concurrency (`If-Match` required, stale → `409`, version bumps); lifecycle forward-only and verified requires linked passing evidence; RBAC (reviewers read but cannot mutate, outsiders rejected, unknown ids `404`).
- **Cross-layer:** `foundry.test.ts` proves a passing audit unlocks verification and a rejected approval leaves the Yard untouched; `spine.test.ts` walks the whole loop including the gate refusal.
- **DoD for a slice here:** `npm run typecheck`, `npm test`, `npm run bench` when a measured route changed. A change to the lifecycle, the gate or Momentum needs allowed *and* refused tests and, for routes in the bench table, a passing bench.
- **Proof for new invariants** follows the same recipe: write the rule into §3.2, add both paths to `keel.test.ts` (or the layer that owns the action), keep the SQL inside the service's transaction.

## 11. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Contract completeness** — the API accepts a Deliverable with an empty contract today, while the product truth says a Deliverable without a contract is a wish. Require all three at creation? Refuse transitions without them? Mark incomplete?
- **Audit independence** — any builder can start an `audit-deliverable` run for their own Deliverable, and the gate accepts a `pass` verdict. Is a self-requested AI audit sufficient, or should a reviewer request it / a human accept the evidence?
- **Does the gate consider stages?** The server gate ignores stages; the audit prompt uses them. Should `verified` require all stages complete, or should stages matter only to the auditor?
- **Manual sign-off** — the gate accepts `manual_signoff`, no API writes one. Who may sign off, with what note, on what role?
- **Editing after `verified`** — `PATCH` currently works on a verified Deliverable. Should the contract be frozen once checks pass?
- **Yard lifecycle triggers** — who or what moves `in_dry_dock → launched → refitting`, and is a hand-set transition allowed at all?
- **Yard and Deliverable editing scope** — updating a Yard's name/product brief; deleting or archiving Yards and Deliverables; stage editing after creation (add/rename/reorder/remove).
- **Per-Deliverable ownership and structure** — assignee, dependencies, blockers, review state (with `docs/07-layer-3-yard.md`).
- **New evidence kinds and the gate** — how future kinds (builds, tests, deployments) satisfy or inform verification (with layers 5–6).
- **List limits** — Deliverables and stages are unpaginated; a cap or pagination is needed before a Yard can hold thousands.

## 12. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| The gate's strength = the strength of its evidence | With the stub provider an audit passes whenever stages are complete; a builder can request it themselves | Provider and model are recorded on every audit; audit independence is an open decision (§11); the gate is a floor, not a guarantee |
| Contract optional vs contract truth | Empty contracts let weak Deliverables look compliant | Draft-created Deliverables always carry all three; completeness rule is an open decision |
| Stages vs lifecycle independence | Momentum can show `All verified` while steps are incomplete, or every stage done at `scoped` | Documented; whether stages should matter to the gate is an open decision |
| Optimistic concurrency vs usability | Concurrent edits produce `409` and require reload | Conflicts are explicit; the server never silently overwrites; client retry UX is a frontend standard (`docs/12-frontend.md` INV-FE-5) |
| Snapshot evidence vs current state | A pass verdict stays valid after later edits to the Deliverable | Evidence is a snapshot with `observed_at`; freezing the contract after verification is an open decision |
| One Yard row lock serialises creates | Bulk creating Deliverables in one Yard is slower (~450 rps on the bench laptop) | Deliberate trade for dense positions; noted in `platform/docs/ARCHITECTURE.md` §8 |
| Unpaginated Yard reads | A very large Yard returns everything in one response | Acceptable at current scale; cap/pagination is on the open list |
