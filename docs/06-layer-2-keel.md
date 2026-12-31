# 06 — Layer 2 · Keel: Yards, Deliverables, Contracts, Stages, Lifecycle, Verification Gate, Momentum

> **Orientation.** *How work is defined and tracked in ShipYards: the Yard, the Deliverable and its three-part contract, stages, the forward-only lifecycle, the Verification Gate and Momentum — and what of that is built, verified and still missing.* **Built and verified today:** everything in this doc with a `built · verified` tag — Yard creation and slugs, Yard editing (`OD-30`), hand-set Yard lifecycle (`OD-29`), Yard and Deliverable archive/restore (`OD-30`), Deliverables with required three-part contract (M2.1a, `OD-24`) and stages with full post-creation stage editing (`OD-30`), per-Deliverable ownership (`OD-7`), informative dependencies and derived review state (`OD-8`), optimistic concurrency (including `If-Match` on yard, ownership, dependency and stage routes), the four-state lifecycle, the Verification Gate requiring completed stages (`OD-26`) and linked passing evidence (`ai_audit` with recorded requester `OD-25`, or `manual_signoff` `OD-27`), post-verification freeze (`OD-28`), stage completion, bounded Deliverable lists (`OD-31`), the Logbook events and server-computed Momentum. **Not built:** deleting anything, Deliverable reordering, comments/activity threads, stored (hand-edited) review state, a per-Yard membership model.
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
- **A Yard has a small, hand-set lifecycle (M2.1b, `OD-29`).** `in_dry_dock → launched → refitting ↔ launched`; never back to `in_dry_dock`. `admin`+ moves it one legal step at a time until layer 6 deployments drive launches; every move is logged with the actor.
- **A Yard's identity is editable, its slug is not (M2.1b, `OD-30`).** Name and product brief can be updated (`builder`+, `If-Match` required); the slug is permanent so links never break.
- **Nothing is hard-deleted; archiving is a reversible state (M2.1b, `OD-30`).** A Yard or Deliverable can be archived (`archived_at`) and restored; archiving removes it from Momentum and default lists, keeps it readable everywhere, and makes every write refuse with `422` until restored. Archiving a Deliverable also drops its dependency edges.
- **A Deliverable is defined by its title, its contract and its stages.** The contract has three parts — Domain Constraint, Architectural Boundary, Definition of Done (`docs/03-vocabulary.md` §3). Stages are the ordered checklist that makes progress visible.
- **All three contract parts are required (M2.1a, `OD-24`).** Manual creation, draft approval, `PATCH` (cannot blank a field), and transitions past `scoped` require non-empty trimmed `domainConstraint`, `architecturalBoundary`, and `definitionOfDone`, else `422 contract_incomplete` (`details.missingFields`). Pre-existing legacy incomplete rows remain readable and are visibly flagged in the console (`Incomplete contract`).
- **Lifecycle is forward-only, one step at a time:** `scoped → executing → checks_passing → verified`. Nothing skips, nothing moves backward, nothing sets `verified` by hand.
- **Stages are checked at the Verification Gate (M2.1a, `OD-26`).** Completing every stage still does not move the status automatically, and `scoped → executing → checks_passing` does not require completed stages; however, entering `verified` requires all defined stages completed first (`422 stages_incomplete`) before checking evidence.
- **The gate trusts evidence linked to the Deliverable.** Deliverable-linked evidence consists of `ai_audit` rows (written by a Foundry audit run, recording `requestedByUserId` / `requestedByName` per `OD-25`) and `manual_signoff` rows (written by `owner`/`admin` via `POST /api/v1/yards/:yardId/evidence/manual-signoff`, `OD-27`). `github_repo` evidence is Yard-level (no link) and never satisfies the gate. Advisory evidence — `ai_test_plan` and `ai_risk_review`, written by the specialist agent roles (M3.6, `OD-5`) — is deliverable-linked but never satisfies the gate.
- **Verified Deliverables are frozen (M2.1a, `OD-28`).** Once `verified`, title, contract, stage structure and completion, dependency links, and manual sign-off refuse changes with `422 deliverable_frozen` (stale `If-Match` still reports `409 version_conflict` first). Ownership can still change, and a verified Deliverable can still be archived.
- **Ownership is a label, not a permission (M2.1b, `OD-7`).** A Deliverable may name one owner — a current member of the Yard's organization (`owner_user_id`). It grants nothing and never gates an action; the `ownership` picker is `builder`+ only, everyone else reads it.
- **Dependencies are informative (M2.1b, `OD-8`).** A Deliverable may depend on other Deliverables in the same Yard; cycles are impossible, verified links are frozen, and edges vanish when either side is archived. A Deliverable with an unverified dependency reads as `blocked` with `blockedBy` naming what is outstanding — but the lifecycle never refuses a move because of it.
- **Review state is derived, never stored (M2.1b, `OD-8`).** `not_in_review` (`scoped`/`executing`), `awaiting_evidence` (`checks_passing` without passing evidence), `evidence_on_record` (`checks_passing` with passing evidence), `closed` (`verified`). It is computed on every read and never editable by hand.
- **Stages are editable until verified (M2.1b, `OD-30`).** Add, rename, reorder and remove after creation (`builder`+, `If-Match`), up to 30 stages; frozen on `verified`. Stage edits bump the Deliverable version; ticking a stage complete does not (see `INV-KEEL-7`).
- **Momentum is derived, never stored, and always covers the whole Yard.** Every Yard read computes it from all **active** (non-archived) Deliverables and stages, never from a page of them (M2.1b, `OD-31`).
- **Deliverable lists are bounded (M2.1b, `OD-31`).** Active Deliverables are cursor-paged (default 50, max 100) by `position`; archived Deliverables are listed separately as the newest 50. Hard caps: 500 active Deliverables per Yard, 30 stages per Deliverable. Deliverables are still never reordered after creation (dense position `max + 1` per Yard).

### 3.2 Invariants

- **INV-KEEL-1 — Yard identity.** A Yard belongs to one organization. Its slug is unique within that organization; an explicit slug is validated (`2–48` lowercase letters, digits or hyphens) and a duplicate is `409 slug_taken`; a derived slug is slugified from the name, suffixed `-2`, `-3`… on collision. The slug never changes after creation.
  *Enforced by:* `createYard`, `updateYard` (no slug field), `UNIQUE (org_id, slug)`. *Tests:* `keel.test.ts` (yard slugs), `keel-scope.test.ts` (OD-30 yard edit).
- **INV-KEEL-2 — Deliverable and stage order.** Every Deliverable belongs to one Yard; its position is `max + 1` assigned while the Yard row is locked, so concurrent creates stay dense. Stages are stored with positions `0…n−1` in the submitted order; `(deliverable_id, position)` is unique (rewrites run two-phase inside the transaction).
  *Enforced by:* `createDeliverable`, `writeStageOrder`, `stages` unique constraint. *Tests:* `keel.test.ts` (deliverables, positions), `keel-scope.test.ts` (stage editing).
- **INV-KEEL-3 — Forward-only lifecycle.** Only `nextStatus(current)` is accepted. An unknown status is `422 invalid_status`; any other move — skip, backward, same status — is `422 invalid_transition` with `details: { from, to, allowedNext }`. `verified` has no next status. The Yard lifecycle follows the same shape (`INV-KEEL-14`).
  *Enforced by:* `lifecycle.ts`, `changeDeliverableStatus`, `changeYardStatus`. *Tests:* `keel.test.ts` (lifecycle is forward-only), `keel-scope.test.ts` (OD-29).
- **INV-KEEL-4 — Verification Gate.** Entering `verified` requires (1) all defined stages completed (else `422 stages_incomplete`, INV-KEEL-12) and (2) at least one evidence row with `deliverable_id` = this Deliverable and kind `ai_audit` with `summary.verdict = "pass"` or kind `manual_signoff`, checked in the same transaction (else `422 evidence_required`). Advisory kinds (`ai_test_plan`, `ai_risk_review`, M3.6) are ignored by the gate.
  *Enforced by:* `changeDeliverableStatus` (reads `stages` and `evidence` in the same transaction; indexed by `evidence_deliverable_gate_idx` in `0002_keel_trust.sql`). *Tests:* `keel.test.ts` (lifecycle, OD-26), `evidence.test.ts` (OD-27), `spine.test.ts`, `foundry.test.ts`.
- **INV-KEEL-5 — Optimistic edits.** `PATCH /deliverables/:id`, `PATCH /yards/:id`, `PUT /deliverables/:id/owner`, dependency add/remove and every stage edit/complete-structure call require `If-Match` carrying the current version; without it → `422 precondition_required`. A stale version → `409 version_conflict` with `details.currentVersion`. A successful change increments `version` and the response carries `ETag: "v<version>"` where the object is returned.
  *Enforced by:* Keel routes (`requireVersion`, `parseIfMatch`) and the `UPDATE … WHERE id = $1 AND version = $2` guards. *Tests:* `keel.test.ts` (optimistic concurrency), `keel-scope.test.ts`.
- **INV-KEEL-6 — Expected version on status changes.** A status change (Deliverable or Yard) honours an expected version when one is supplied — `expectedVersion` in the body takes precedence over `If-Match`; neither is required. When supplied and stale → `409 version_conflict`.
  *Enforced by:* `changeDeliverableStatus`, `changeYardStatus`, archive/restore routes. *Tests:* `keel.test.ts`, `keel-scope.test.ts`.
- **INV-KEEL-7 — Stage toggling is idempotent per state.** Completing or reopening a stage that is already in that state returns it unchanged and writes no event. Completing sets `completed_at` once; reopening clears it. Toggling does not bump the Deliverable version.
  *Enforced by:* `setStageCompleted`. *Tests:* `keel.test.ts` (stage toggle), `keel-scope.test.ts`.
- **INV-KEEL-8 — Momentum is derived from persisted rows.** Computed on every read (Yard detail and Yard list) from all active Deliverable statuses and stage completion flags (archived Deliverables and their stages never count):
  - counts per bucket: `verifiedCount`, `checksPassingCount`, `inBuildCount` (status `executing`), `scopedCount` (status `scoped`);
  - `stepsDone` / `stepsTotal` over all stages; `completionPct = round(stepsDone / stepsTotal × 100)`, `0` when there are no stages;
  - readiness label, first match wins: all verified → `All verified` (emerald); any `checks_passing` → `"{n} awaiting sign-off"` (emerald); any `executing` → `"{n} in build"` (amber); otherwise with Deliverables → `"{n} scoped"` (neutral); no Deliverables → `Ready to scope` (neutral).
  *Enforced by:* `keel/momentum.ts`, `getYardDetail`, `listYards`. *Tests:* `keel.test.ts` (list momentum, deliverables momentum), `keel-scope.test.ts` (OD-31 momentum over all active rows).
- **INV-KEEL-9 — Every mutation is audited in its transaction.** Deliverable events: `deliverable.created`, `deliverable.updated`, `deliverable.status_changed`, `deliverable.archived`, `deliverable.restored`, `deliverable.owner_changed`, `deliverable.dependency_added`, `deliverable.dependency_removed`, `stage.completed`, `stage.reopened`, `stage.added`, `stage.renamed`, `stage.reordered`, `stage.removed`. Yard events: `yard.created`, `yard.updated`, `yard.status_changed`, `yard.archived`, `yard.restored`. All are written by the service inside the same transaction as the change; a refused call writes nothing.
  *Enforced by:* `recordEvent` calls in `keel/service.ts`; `spine.test.ts` walks the trail; `keel-scope.test.ts` asserts one event per accepted mutation. *Tests:* all Keel tests.
- **INV-KEEL-10 — Permissions.** Reads (Yard list, Yard detail, Deliverable lookups) need `reviewer`+; writes need `builder`+ (`create/edit Yard`, `create/edit Deliverable`, status change, stage toggle and stage editing, archive/restore Deliverable, ownership, dependencies) or `admin`+ (`Yard status`, Yard archive/restore) in the organization that owns the Yard. Outsiders get `403`; unknown ids get `404`. Archived Yards and Deliverables keep their read access and refuse writes with `422 yard_archived` / `422 deliverable_archived` (after the role check).
  *Enforced by:* `assertOrgRole`, `assertYardAccess`, `assertYardWritable`, `assertDeliverableWritable`. *Tests:* `keel.test.ts` (RBAC), `keel-scope.test.ts`.
- **INV-KEEL-11 — Contract completeness (`OD-24`).** All three contract fields must be non-empty trimmed strings on manual creation, draft approval, `PATCH` (merged result when `contract` is sent), and transitions leaving `scoped`; otherwise `422 contract_incomplete` with `details.missingFields`. Legacy incomplete rows remain readable and visibly flagged.
  *Enforced by:* `keel/service.ts` (`missingContractFields`, `assertCompleteContract`), `foundry/service.ts` (`decideApproval`), `foundry/provider.ts`. *Tests:* `keel.test.ts`, `foundry.test.ts`.
- **INV-KEEL-12 — Stages complete at gate (`OD-26`).** Entering `verified` checks open stages before evidence; any incomplete stage refuses with `422 stages_incomplete` and `details.incompleteStages`.
  *Enforced by:* `changeDeliverableStatus`. *Tests:* `keel.test.ts`.
- **INV-KEEL-13 — Verified freeze (`OD-28`, extended `OD-8`/`OD-30`).** Once `status = 'verified'`, title, contract, stage completion, stage structure (add/rename/reorder/remove), dependency links, and manual sign-off refuse writes with `422 deliverable_frozen` (on `PATCH`, `409 version_conflict` is checked first). Ownership (`OD-7`) and archive (`OD-30`) remain allowed; reopening a stage and then verifying again is not a bypass because the gate re-runs on the next entry.
  *Enforced by:* `updateDeliverable`, `setStageCompleted` (before idempotency check), `addStage`/`renameStage`/`removeStage`/`reorderStages`, `addDependency`/`removeDependency`, `evidence/service.ts` (`recordManualSignoff`). *Tests:* `keel.test.ts`, `evidence.test.ts`, `keel-scope.test.ts`.
- **INV-KEEL-14 — Yard lifecycle (`OD-29`).** Only `allowedNextYardStatuses(current)` is accepted: `in_dry_dock → launched`; `launched ↔ refitting`; `refitting → refitting`/`launched` never back to `in_dry_dock`. Unknown status → `422 invalid_status`; any other move → `422 invalid_transition` with `{ from, to, allowedNext }`. `admin`+ only; bumps the Yard version; logs `yard.status_changed` with `{ from, to, version }`.
  *Enforced by:* `lifecycle.ts` (`YARD_STATUSES`, `YARD_NEXT`, `allowedNextYardStatuses`), `changeYardStatus`. *Tests:* `keel-scope.test.ts` (OD-29).
- **INV-KEEL-15 — Yard edit (`OD-30`).** `PATCH /yards/:yardId` accepts only `name` (2–120) and/or `productBrief` (≤4000), `builder`+, active Yard only (`422 yard_archived`), mandatory `If-Match`. No-op returns the Yard unchanged with no event; a real change bumps the version and logs `yard.updated` with `fields` and `version`.
  *Enforced by:* `updateYard`, `updateYardSchema` (strict). *Tests:* `keel-scope.test.ts` (OD-30 yard edit).
- **INV-KEEL-16 — Archive is reversible and read-only (`OD-30`).** `archived_at` is orthogonal to `status`: archiving removes the object from Momentum, default lists and dependency candidates without rewriting its lifecycle state. An archived Yard refuses every write inside it (Keel, evidence sign-off, GitHub evidence check, Foundry draft/approve/run) with `422 yard_archived`; an archived Deliverable refuses every write to it with `422 deliverable_archived`. Archiving/restoring is idempotent (already in the requested state → returned unchanged, no version bump, no event); a real change bumps the version and logs `yard.archived`/`yard.restored` or `deliverable.archived`/`deliverable.restored` (archive payload includes `dependenciesRemoved`). Archiving a Deliverable deletes its dependency edges in the same transaction.
  *Enforced by:* `setYardArchived`, `setDeliverableArchived`, `assertYardWritable`, `assertDeliverableWritable`, `evidence/routes.ts`, `foundry/service.ts`. *Tests:* `keel-scope.test.ts` (OD-30 yard archive, deliverable archive).
- **INV-KEEL-17 — Ownership (`OD-7`).** `owner_user_id` is nullable; setting it requires a current member of the Yard's organization (`422 owner_not_member`), clearing sets null; `builder`+, mandatory `If-Match`, allowed on `verified`, refused on archived (`422`). Bumps the version and logs `deliverable.owner_changed` (`ownerUserId`, `ownerName` or null). It never affects any permission or gate check.
  *Enforced by:* `setDeliverableOwner`. *Tests:* `keel-scope.test.ts` (OD-7 ownership).
- **INV-KEEL-18 — Dependencies (`OD-8`).** `deliverable_dependencies (deliverable_id, depends_on_id)` with PK pair and no-self `CHECK`. Adding requires both Deliverables in the same Yard (`422 dependency_invalid`), the target active and the dependent not verified; self → `422 dependency_invalid` (`reason: 'self'`); a transitive path back → `422 dependency_cycle` with the named chain in the message and `details.cycle`. Adding an existing edge is a no-op without bump; removing a missing edge is `404`. Dependency links never gate a lifecycle transition, gate, evidence or archive decision.
  *Enforced by:* `addDependency` (recursive CTE), `removeDependency`. *Tests:* `keel-scope.test.ts` (OD-8 dependencies).
- **INV-KEEL-19 — Derived review state (`OD-8`).** `reviewState` is computed by `deriveReviewState(status, hasPassingEvidence)` on every hydrate (`not_in_review`, `awaiting_evidence`, `evidence_on_record`, `closed`) from the persisted status and deliverable-linked passing evidence; it is not a column and there is no endpoint to set it.
  *Enforced by:* `deriveReviewState`, `loadDeliverableFacts`/hydrate. *Tests:* `keel-scope.test.ts` (OD-8 derived reviewState).
- **INV-KEEL-20 — Stage editing (`OD-30`).** Add (`title` 1–200), rename, reorder (full permutation of current stage ids) and remove are `builder`+, mandatory `If-Match`, allowed through `checks_passing`, frozen on `verified`, refused on archived. Cap 30 stages → `422 stage_limit_reached`; a reorder that is not a permutation of the current ids → `422 stage_order_invalid`. Each real edit bumps the Deliverable version and logs `stage.added` / `stage.renamed` / `stage.reordered` / `stage.removed` (`wasCompleted` recorded on removal).
  *Enforced by:* `addStage`, `renameStage`, `removeStage`, `reorderStages`. *Tests:* `keel-scope.test.ts` (OD-30 stage editing, stage limits).
- **INV-KEEL-21 — Bounded lists and caps (`OD-31`).** `GET /yards/:yardId?limit=&after=` pages active Deliverables by `position` (default 50, max 100; `after` = the last seen position); `deliverablesPage { limit, after, returned, total, nextAfter }`; Momentum and `total` always cover all active rows. Archived Deliverables are returned newest-archived first, max 50, with `archivedDeliverablesTotal`. Active Deliverables per Yard capped at 500 → `422 yard_deliverable_limit`; stages capped at 30 (`INV-KEEL-20`).
  *Enforced by:* `getYardDetail`, `createDeliverable`, `limitQuery`. *Tests:* `keel-scope.test.ts` (OD-31 bounded lists).

## 4. What exists today — objects and state

### 4.1 Objects

| Object | Table | Key fields | Rules |
|---|---|---|---|
| **Yard** | `yards` | `id`, `orgId`, `slug`, `name`, `productBrief`, `status`, `version`, `archivedAt`, `createdBy`, `createdAt`, `updatedAt` | `status` ∈ `in_dry_dock` (default) · `launched` · `refitting`; unique `(org_id, slug)`; `archived_at` null while active |
| **Deliverable** | `deliverables` | `id`, `yardId`, `title`, `status`, `position`, `version`, `archivedAt`, `sourceRunId` (null unless created from an approved AI draft), `ownerUserId`, `contract {domainConstraint, architecturalBoundary, definitionOfDone}`, `stages[]`, `owner`, `dependsOn[]`, `blockedBy[]`, `blocked`, `blocks[]`, `reviewState` (derived), `createdAt`, `updatedAt` | `status` ∈ `scoped` (default) · `executing` · `checks_passing` · `verified`; `owner_user_id` → member user or null; `reviewState` never stored |
| **Stage** | `stages` | `id`, `deliverableId`, `title`, `position`, `completed`, `completedAt` | Ordered by `position`; unique `(deliverable_id, position)`; max 30 per Deliverable |
| **Dependency edge** | `deliverable_dependencies` | `deliverableId`, `dependsOnId`, `createdBy`, `createdAt` | PK `(deliverable_id, depends_on_id)`; `CHECK (deliverable_id <> depends_on_id)`; cascade on delete; same-Yard and acyclic enforced in Keel |

Yard reads return Momentum alongside the Yard (`GET /yards/:yardId` → `{yard, deliverables, deliverablesPage, momentum, archivedDeliverables, archivedDeliverablesTotal}`; `GET /orgs/:orgId/yards` → `{yards: [{…yard, momentum}]}`; archived Yards are included only with `?includeArchived=true`).

### 4.2 The Deliverable lifecycle — what is accepted

| From | Only allowed next | Refused with |
|---|---|---|
| `scoped` | `executing` — requires complete three-part contract | incomplete contract → `422 contract_incomplete`; any other `to` → `422 invalid_transition` |
| `executing` | `checks_passing` | any other `to` → `422 invalid_transition` |
| `checks_passing` | `verified` — **gate**: all stages completed first, then deliverable-linked `ai_audit` (verdict `pass`) or `manual_signoff` evidence | open stages → `422 stages_incomplete`; no evidence (or advisory `ai_test_plan` / `ai_risk_review` only) → `422 evidence_required` |
| `verified` | nothing — **frozen** (title, contract, stages, dependencies, manual sign-off refuse writes; ownership and archive still allowed) | any `to` → `422 invalid_transition` (`allowedNext: null`); mutations → `422 deliverable_frozen` |

An unknown status string → `422 invalid_status`. A stale expected version is checked before the transition and freeze rules → `409 version_conflict`. Entering `checks_passing` has no evidence requirement. Evidence recorded before `checks_passing` counts if it is deliverable-linked. An archived Deliverable refuses status changes with `422 deliverable_archived`; a Deliverable in an archived Yard refuses with `422 yard_archived`.

### 4.3 Stage completion and stage editing

Toggling completion is a simple flag plus timestamp; there is no partial progress, no sub-steps, no ordering requirement — stages can be completed in any order, and reopening a completed stage has no effect on the Deliverable's status. Separately, the stage list itself is editable (`builder`+, `If-Match`, up to 30) until the Deliverable is verified: add a stage (appended last), rename, reorder (full permutation), remove. Each structural edit bumps the Deliverable's version; each removes/renames/reorders through `writeStageOrder` inside the same transaction and logs its own event.

### 4.4 The Yard lifecycle (`OD-29`)

| From | Allowed next | Refused with |
|---|---|---|
| `in_dry_dock` | `launched` | any other `to` → `422 invalid_transition` |
| `launched` | `refitting` | any other `to` → `422 invalid_transition` |
| `refitting` | `launched` | any other `to` → `422 invalid_transition` |

Status is hand-set by `admin`+ for now (layer 6 deployments will drive launches later). Every move bumps the Yard version and logs `yard.status_changed`. A Yard has no other status column and no automatic transition.

### 4.5 Archive and restore (`OD-30`)

- **Yard** — `admin`+; `POST /yards/:yardId/archive|restore`. An archived Yard is included in `GET /orgs/:orgId/yards` only with `includeArchived=true`, stays readable via `GET /yards/:yardId`, and refuses every write inside it.
- **Deliverable** — `builder`+; `POST /deliverables/:deliverableId/archive|restore`, from any lifecycle state including `verified`. Archiving keeps the row and its stages, removes its dependency edges, excludes it from Momentum, active lists and the dependency picker, and returns it in `archivedDeliverables` (newest first, max 50) with `archivedDeliverablesTotal`.
- Both are idempotent in the requested direction (no version bump, no event) and are recorded as `yard.archived` / `yard.restored` and `deliverable.archived` / `deliverable.restored`.

### 4.6 Ownership, dependencies and derived review state (`OD-7`, `OD-8`)

- **Owner** — one optional organization member per Deliverable; `PUT /deliverables/:deliverableId/owner` with `{ ownerUserId: uuid | null }`; returned on every Deliverable as `owner: { userId, name, email } | null`. A responsibility label only.
- **Dependencies** — directed edges within one active Yard, acyclic, frozen once the depending Deliverable is `verified`, deleted when either side is archived. Hydration computes `dependsOn` (what this waits on, with status), `blockedBy` (unverified subset), `blocked` (`blockedBy.length > 0`) and `blocks` (what waits on this).
- **Review state** — `reviewState` on every Deliverable from `deriveReviewState`: `not_in_review` for `scoped`/`executing`; `awaiting_evidence` for `checks_passing` without passing deliverable-linked evidence; `evidence_on_record` for `checks_passing` with it; `closed` for `verified`.

## 5. What exists today — API and behaviours

| Method & path | Who | Body | Response | Refusals | Event |
|---|---|---|---|---|---|
| `POST /api/v1/orgs/:orgId/yards` | builder+ | `{name (2–120), slug?, productBrief? (≤4000)}` · idempotent | `201 {yard}` — starts `in_dry_dock`, `version: 1`, archived: null | `400 validation_failed`, `400 invalid_request` bad slug, `409 slug_taken`, `403` | `yard.created` (name, slug) |
| `GET /api/v1/orgs/:orgId/yards` | reviewer+ | `?includeArchived=true\|1` | `{yards: […yard, momentum]}` newest first; archived Yards only with the flag; Momentum over active Deliverables | `403`, `404` | — |
| `PATCH /api/v1/yards/:yardId` | builder+ | Header `If-Match` (required) · `{name?, productBrief?}` — at least one | `{yard}` + `ETag`, version + 1 | `422 precondition_required`, `400 invalid_request` (neither field), `400 validation_failed`, `409 version_conflict`, `422 yard_archived`, `403`, `404` | `yard.updated` (`fields`, `version`) |
| `POST /api/v1/yards/:yardId/status` | admin+ | `{to, expectedVersion?, If-Match?}` | `{yard}` + `ETag` | `422 invalid_status`, `422 invalid_transition`, `409 version_conflict`, `422 yard_archived`, `400 validation_failed`, `403`, `404` | `yard.status_changed` (`from`, `to`, `version`) |
| `POST /api/v1/yards/:yardId/archive` · `/restore` | admin+ | `{expectedVersion?}` or `If-Match` | `{yard}` + `ETag` (idempotent no-op when already in that state) | `409 version_conflict`, `400 validation_failed`, `403`, `404` | `yard.archived` / `yard.restored` (name, slug) |
| `GET /api/v1/yards/:yardId` | reviewer+ | `?limit=` (1–100, default 50) `&after=` (position cursor) | `{yard, deliverables, deliverablesPage, momentum, archivedDeliverables, archivedDeliverablesTotal}` | `400 validation_failed` (bad limit), `403`, `404` | — |
| `POST /api/v1/yards/:yardId/deliverables` | builder+ | `{title (2–200), contract {all 3 fields required, trimmed ≤2000}, stages? [{title (1–200)}] max 30}` · idempotent | `201 {deliverable}` + `ETag` — starts `scoped`, `version: 1` | `400 validation_failed`, `422 contract_incomplete`, `422 yard_archived`, `422 yard_deliverable_limit`, `403`, `404` | `deliverable.created` (title, status, stageCount, sourceRunId when present) |
| `PATCH /api/v1/deliverables/:id` | builder+ | Header `If-Match: "v<n>"` (required) · body `{title?, contract?}` — at least one | `{deliverable}` + `ETag`, version + 1 | `422 precondition_required`, `400 invalid_request`, `409 version_conflict`, `422 deliverable_frozen`, `422 deliverable_archived`, `422 yard_archived`, `422 contract_incomplete`, `400 validation_failed`, `403`, `404` | `deliverable.updated` (changed `fields`, new `version`) |
| `POST /api/v1/deliverables/:id/status` | builder+ | `{to, expectedVersion?}` · optional `If-Match` | `{deliverable}` + `ETag` | `422 invalid_status`, `422 invalid_transition`, `422 contract_incomplete`, `422 stages_incomplete`, `422 evidence_required`, `409 version_conflict`, `422 deliverable_archived`, `422 yard_archived`, `400 validation_failed`, `403`, `404` | `deliverable.status_changed` (`from`, `to`, `version`) |
| `POST /api/v1/deliverables/:id/archive` · `/restore` | builder+ | `{expectedVersion?}` or `If-Match` | `{deliverable}` + `ETag` | `409 version_conflict`, `422 yard_archived` (archive/restore inside archived Yard), `400 validation_failed`, `403`, `404` | `deliverable.archived` (title, `dependenciesRemoved`) / `deliverable.restored` (title) |
| `PUT /api/v1/deliverables/:id/owner` | builder+ | Header `If-Match` (required) · `{ownerUserId: uuid \| null}` | `{deliverable}` + `ETag` | `422 precondition_required`, `422 owner_not_member`, `409 version_conflict`, `422 deliverable_archived`, `422 yard_archived`, `400 validation_failed`, `403`, `404` | `deliverable.owner_changed` (`deliverableTitle`, `ownerUserId`, `ownerName` or null) |
| `POST /api/v1/deliverables/:id/dependencies` | builder+ | Header `If-Match` (required) · `{dependsOnId}` | `201 {deliverable}` + `ETag` | `422 precondition_required`, `422 dependency_invalid` (self / other Yard / archived target), `422 dependency_cycle`, `422 deliverable_frozen`, `409 version_conflict`, `422 deliverable_archived`, `422 yard_archived`, `404` (unknown target), `400 validation_failed`, `403` | `deliverable.dependency_added` (`deliverableTitle`, `dependsOnTitle`) |
| `DELETE /api/v1/deliverables/:id/dependencies/:dependsOnId` | builder+ | Header `If-Match` (required) | `{deliverable}` + `ETag` | `422 precondition_required`, `422 deliverable_frozen`, `409 version_conflict`, `422 deliverable_archived`, `422 yard_archived`, `404` (no such edge), `403` | `deliverable.dependency_removed` (`deliverableTitle`, `dependsOnTitle`) |
| `POST /api/v1/deliverables/:id/stages` | builder+ | Header `If-Match` (required) · `{title (1–200)}` | `201 {deliverable}` + `ETag` (new stage appended last, positions renumbered densely) | `422 precondition_required`, `422 stage_limit_reached`, `422 deliverable_frozen`, `409 version_conflict`, `422 deliverable_archived`, `422 yard_archived`, `400 validation_failed`, `403`, `404` | `stage.added` (`title`, `deliverableTitle`) |
| `PATCH /api/v1/deliverables/:id/stages/:stageId` | builder+ | Header `If-Match` (required) · `{title (1–200)}` | `{deliverable}` + `ETag` | same as above minus the cap; `404` unknown stage in this Deliverable | `stage.renamed` (`from`, `to`) — no-op unchanged when title is identical |
| `PUT /api/v1/deliverables/:id/stages/order` | builder+ | Header `If-Match` (required) · `{stageIds: [uuid]}` — must list every current stage once | `{deliverable}` + `ETag` | `422 stage_order_invalid` (missing / extra / duplicate id), plus freeze/archive/version refusals | `stage.reordered` (`order`: titles) |
| `DELETE /api/v1/deliverables/:id/stages/:stageId` | builder+ | Header `If-Match` (required) | `{deliverable}` + `ETag` | freeze/archive/version refusals, `404` unknown stage | `stage.removed` (`title`, `wasCompleted`) |
| `POST /api/v1/stages/:stageId/complete` | builder+ | `{completed: boolean}` | `{stage}` | `422 deliverable_frozen`, `422 deliverable_archived`, `422 yard_archived`, `400 validation_failed`, `403`, `404` | `stage.completed` / `stage.reopened` (deliverableId, title) — only on a real change |

Behaviours worth knowing:

- **No-ops do not bump the version.** `PATCH /deliverables/:id` with an empty `contract: {}` (no field actually present) validates, locks and returns the Deliverable unchanged with no event; re-adding an existing dependency edge, setting the owner to the current owner, renaming a stage to its current title, reordering into the current order, and archive/restore when already in that state likewise return the object unchanged with no version bump and no event. A title, contract field, owner change, edge change or stage change that is present always writes, bumps the version and logs its event (`PATCH /yards/:id` is the same: at least one of `name`/`productBrief` is required, and a present field always writes and logs `yard.updated`; the console omits unchanged fields).
- **`If-Match` parsing** accepts `"v3"`, `W/"v3"`, `v3` or `3`; anything else counts as missing → `422 precondition_required` (on routes where the header is mandatory) or as absent (on Deliverable status, where the version is optional).
- **Idempotency** applies to Yard and Deliverable creation (`Idempotency-Key`); all other calls are guarded by version or by state.
- **A Deliverable created by an approval carries `sourceRunId`** (the draft run) and its `deliverable.created` payload includes it; a directly created one has `sourceRunId: null`. A Deliverable moved by a `status_transition` approval (M3.2, `OD-42`) is moved by Keel's own `changeDeliverableStatus` inside the approval's transaction, so the lifecycle, contract, gate and freeze rules apply unchanged; a Keel refusal rolls the decision back and the approval stays pending.
- **Archived objects are readable everywhere but written nowhere.** Evidence checks, manual sign-off, Foundry draft/approve/run, and every Keel write consult the archive state and refuse with `422 yard_archived` or `422 deliverable_archived`. Foundry's draft prompt excludes archived Deliverables.
- **Derived fields travel on every Deliverable:** `archivedAt`, `owner`, `dependsOn`, `blockedBy`, `blocked`, `blocks`, `reviewState` — computed in `hydrateRows`, never stored.
- **Caps:** 500 active Deliverables per Yard (`422 yard_deliverable_limit`), 30 stages per Deliverable (`422 stage_limit_reached`), `limit` max 100 (`limitQuery`).
- **Interface:** `web/` has Yard, Deliverables (paged + archive sections), Deliverable detail (ownership, review-state chip, dependencies, stage editor), Yard controls (edit/status/archive), new-Deliverable, and Evidence (manual sign-off) screens (`built · verified` in Chromium walks M1.1–M2.1b).

## 6. What does not exist today

Listed so nobody assumes it exists:

- **Yard:** no hard delete; no slug change; no automatic lifecycle triggers (layer 6 deployments are not wired); no Yard-level membership or per-Yard roles; no Yard overview/priorities/milestones (layer 3).
- **Deliverable:** no hard delete; no reorder of Deliverables within a Yard (dense position only); no assignee beyond the single owner label; no blocker objects distinct from dependencies; no comments or activity threads; no acceptance-criteria field beyond Definition of Done; no per-Deliverable review workflow (review state is derived only).
- **Stage:** no weight, no dependencies between stages, no timing/estimate; no restore of a removed stage (it is a new stage).
- **Powerful queries:** no filtered/sorted Deliverable list endpoints beyond `limit`/`after` paging; no search; archived Deliverables beyond the newest 50 are counted but not listed.
- **Evidence linkage:** a GitHub repo check is Yard-level only (`deliverable_id` is null); deliverable-linked evidence is `ai_audit` (Foundry) or `manual_signoff` (`POST /api/v1/yards/:yardId/evidence/manual-signoff`, `owner`/`admin`); advisory `ai_test_plan` / `ai_risk_review` (M3.6, `OD-5`) is linked to the Deliverable but ignored by the gate.
- **Momentum:** no history, no per-stage signal, no time dimension — a snapshot per read over active Deliverables.
- **Audit of account-level actions:** still outside the Yard Logbook (`OD-16`, `docs/05-layer-1-helm-talent.md`).

## 7. Target shape

The layer's own target is small; most of the Yard's contents belong to other layers:

- **Contract discipline** — enforced in M2.1a (`OD-24`): all three contract parts required, legacy incomplete rows visibly flagged.
- **Ownership and structure** — built in M2.1b (`OD-7`, `OD-8`): an owner label, informative dependencies that explain what is blocked, and a derived review state that can never drift from the lifecycle and evidence.
- **Yard lifecycle** — hand-set in M2.1b (`OD-29`); should later be caused by recorded facts (deployments, layer 6), not typed in by hand. The API shape (`POST /yards/:id/status`, lifecycle module) is the seam layer 6 will call.
- **Yard overview** — priorities, scope, milestones and important decisions as first-class content (layer 3, `docs/07-layer-3-yard.md`).
- **Other evidence kinds in the gate** — build, test and deployment evidence (layers 5–6) will extend what satisfies or informs verification; each new kind is a recorded decision on how the gate treats it (§11).

## 8. Quality bar and anti-goals

- **One lifecycle, one gate, one momentum.** No module writes `deliverables.status` or recomputes momentum. Status changes go through `changeDeliverableStatus`; progress comes from the server.
- **One status field, no parallel truth.** Review state, blocked state and ownership are derived or labels, never stored workflow columns; a second editable status field is forbidden.
- **Archive is never a delete.** No hard delete endpoint exists; archiving sets `archived_at`, keeps every row, and is reversible.
- **A rule is not real until the refused path is tested.** Every invariant in §3.2 names its tests.
- **Anti-goals:**
  - no second status field or parallel "progress" truth anywhere;
  - no client-side progress computation presented as truth (client mirrors exist only to explain a refusal in advance; the `Yard controls` bar and dependency/ownership pickers simply reflect server-derived fields);
  - no silent overwrite of a concurrent edit — conflicts are explicit (`409`);
  - no gate bypass — not by an agent run, not by an operator shortcut, not by a hidden endpoint;
  - no activity counters as progress (stages and outcomes, not commits or hours);
  - no dependency-driven gate or lifecycle block — dependencies explain, they never gate;
  - no destructive delete or rewrite of history to make a list shorter — archive instead.

## 9. Boundaries and contracts

- **Keel owns:** `yards`, `deliverables`, `stages`, `deliverable_dependencies`, the lifecycles (`lifecycle.ts`), the gate rule, Momentum (`momentum.ts`), archive state, Yard/Deliverable/Stage endpoints and their events.
- **Keel exports for other modules** (used in production code today):
  - `assertYardAccess(db, yardId, userId, min)` — resolves Yard → organization → membership; returns `{yardId, orgId, role, yard}`; used by Foundry (runs), Evidence (checks, list), Logbook (read);
  - `assertYardWritable(db, yardId, userId, min)` — same, plus refuses an archived Yard with `422 yard_archived`; used by Evidence (checks, manual sign-off) and Foundry (draft/approve/run routes);
  - `createDeliverable(db, input)` — used by Foundry to apply an approved `deliverable_draft` inside the approval transaction, with `sourceRunId`;
  - `changeDeliverableStatus(db, input)` — used by Foundry to apply an approved `status_transition` inside the approval transaction (`{deliverableId, actorUserId, to}`; M3.2, `OD-42`); same forward-only lifecycle, gate, contract and freeze rules as the direct route;
  - `getYardDetail`, `listYards` and the TypeScript types (`Yard`, `Deliverable`, `Stage`, `DeliverableContract`, `ReviewState`).
- **Keel reads (does not own):** `evidence` rows in the gate and when deriving `reviewState` — direct SQL in the same transaction; `memberships`/`users` when validating or hydrating an owner; `agents`/approval writes never happen here.
- **Evidence, Foundry and Keel together own the loop:** Foundry's `audit-deliverable` writes the `ai_audit` row; Keel's gate reads it; Evidence's GitHub check writes Yard-level `github_repo` rows that Keel does not read. Evidence and Foundry refuse writes into archived Yards/Deliverables (`422`).
- **What lives elsewhere:** layer-2 API details are restated in `docs/13-backend-api.md`; the reference data model is in `platform/docs/ARCHITECTURE.md` §4.

## 10. How we prove it

- **Automated:** `platform/tests/keel.test.ts` — 8 tests: Yard slugs (derived, suffixed, explicit, duplicate `409`, list momentum); Deliverables (contract, ordered stages, positions, momentum, stage toggle); optimistic concurrency (`If-Match` required, stale → `409`, version bumps); lifecycle forward-only and verified requires completed stages then linked passing evidence; RBAC (reviewers read but cannot mutate, outsiders rejected, unknown ids `404`); `OD-24` contract completeness on create/patch/leaving `scoped`; `OD-26` `stages_incomplete` before `evidence_required`; `OD-28` verified freeze (`422 deliverable_frozen` on title, contract, and stages).
- **Automated (M2.1b):** `platform/tests/keel-scope.test.ts` — 10 tests: `OD-30` yard edit (If-Match guarded, strict body, role-gated, logged); `OD-29` yard lifecycle (hand-set transitions, never back to dry dock, admin+, logged); `OD-30` yard archive (admin+, hidden from default lists, readable, every write refused, restorable); `OD-30` deliverable archive (builder+, leaves momentum/lists, read-only, restorable, edges cleaned); `OD-30` stage editing (add, rename, reorder, remove — versioned, permissioned, logged); `OD-30` stage limits and verified freeze; `OD-7` ownership (set/clear, member validation, verified allowed, archived refused, logged); `OD-8` dependencies (same-yard edges, no self/cycles, removable, informative only); `OD-8` derived reviewState (lifecycle + evidence, never stored); `OD-31` bounded lists (paging, momentum over all active, invalid params, cap 500). Platform total: 6 suites, 43 tests.
- **Cross-layer:** `foundry.test.ts` proves a passing audit unlocks verification, a rejected approval leaves the Yard untouched, and draft/approve/run refuse archived Yards/Deliverables; `evidence.test.ts` proves manual sign-off and archive refusals; `spine.test.ts` walks the whole loop including the gate refusal; `approval-gate.test.ts` (M3.2) proves an approved `status_transition` moves the Deliverable through `changeDeliverableStatus` in the decision's transaction, a blocked move rolls back and leaves the approval pending, and a proposal whose lifecycle moved on is refused (`422 invalid_transition`).
- **Console:** `web/tests/yard-scope.test.ts` — 10 SSR/logic tests covering blocked explanations, ownership picker vs read-only, archived deliverable/yard read-only states, stage/role/lifecycle gating, dependency counts, paging labels, yard controls per role/status, label maps for new error codes, and every new Logbook verb; plus the M2.1b Chromium walk (`docs/evidence/m2-1b/INDEX.md`, 23 screenshots).
- **DoD for a slice here:** `npm run typecheck`, `npm test`, `npm run bench` when a measured route changed. A change to the lifecycle, the gate or Momentum needs allowed *and* refused tests and, for routes in the bench table, a passing bench.
- **Proof for new invariants** follows the same recipe: write the rule into §3.2, add both paths to `keel.test.ts` / `keel-scope.test.ts` (or the layer that owns the action), keep the SQL inside the service's transaction.

## 11. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Contract completeness** — **Decided 2026-12-27 (`OD-24`, builder default):** all three fields required non-empty on manual create, draft approval, PATCH, and leaving `scoped` (`422 contract_incomplete`); legacy rows flagged. See `docs/17-decisions.md` §9.
- **Audit independence** — **Decided 2026-12-27 (`OD-25`, builder default):** `audit-deliverable` remains runnable by `builder`+; requester (`requestedByUserId`, `requestedByName`) recorded and displayed. See `docs/17-decisions.md` §9.
- **Does the gate consider stages?** — **Decided 2026-12-27 (`OD-26`, builder default):** yes — all stages must be complete first (`422 stages_incomplete`) before checking evidence. See `docs/17-decisions.md` §9.
- **Manual sign-off** — **Decided 2026-12-27 (`OD-27`, builder default):** `POST /api/v1/yards/:yardId/evidence/manual-signoff` (`owner`/`admin`, note 5–2000 chars) on the Evidence tab. See `docs/17-decisions.md` §9.
- **Editing after `verified`** — **Decided 2026-12-27 (`OD-28`, builder default):** verified Deliverables freeze title, contract, stages, and manual sign-off (`422 deliverable_frozen`); M2.1b extends the freeze to stage structure and dependency links. See `docs/17-decisions.md` §9.
- **Per-Deliverable ownership** — **Decided 2026-12-27 (`OD-7`, builder default):** nullable `owner_user_id` label pointing at an organization member; grants no permissions; `PUT /deliverables/:id/owner`, `builder`+, logged. See `docs/17-decisions.md` §7.
- **Per-Deliverable structure** — **Decided 2026-12-27 (`OD-8`, builder default):** same-yard acyclic informative dependencies (`deliverable_dependencies`) and a server-derived `reviewState`; nothing stored, nothing gated by dependency. See `docs/17-decisions.md` §7.
- **Yard lifecycle triggers** — **Decided 2026-12-27 (`OD-29`, builder default):** hand-set one legal step at a time by `admin`+ until layer 6; `POST /yards/:id/status`, never back to dry dock. See `docs/17-decisions.md` §9.
- **Yard and Deliverable editing scope** — **Decided 2026-12-27 (`OD-30`, builder default):** Yard name/brief editable (slug permanent); Yard and Deliverable archive/restore, never delete; stage add/rename/reorder/remove until verified. See `docs/17-decisions.md` §9.
- **List limits** — **Decided 2026-12-27 (`OD-31`, builder default):** Deliverables cursor-paged (50/100) with momentum over all active rows; archived newest 50 + total; caps 500 active Deliverables per Yard and 30 stages per Deliverable. See `docs/17-decisions.md` §9.
- **New evidence kinds and the gate** — how future kinds (builds, tests, deployments) satisfy or inform verification (with layers 5–6). Still open.

## 12. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| The gate's strength = the strength of its evidence | With the stub provider an audit passes whenever stages are complete; a builder can request it themselves | Provider, model, and requester (`OD-25`) are recorded on every audit; `owner`/`admin` manual sign-off (`OD-27`) is available; the gate is a floor, not a guarantee |
| Contract optional vs contract truth | Legacy empty contracts exist in older DBs | Enforced on all new writes and transitions past `scoped` (`OD-24`); legacy incomplete rows remain readable and visibly flagged |
| Stages vs lifecycle independence | Momentum can show stages incomplete before `verified` | Gate now checks all stages complete before evidence (`OD-26`) |
| Optimistic concurrency vs usability | Concurrent edits produce `409` and require reload | Conflicts are explicit; the server never silently overwrites; client retry UX is a frontend standard (`docs/12-frontend.md` INV-FE-5) |
| Snapshot evidence vs current state | Post-verification edits could invalidate recorded evidence | Title, contract, stage structure and completion, dependency links, and manual sign-off freeze once `verified` (`OD-28`, M2.1b); ownership and archive stay available and are logged |
| Dependencies vs flow | A "blocked" label could discourage real work; a hard block could deadlock a Yard with one builder | Dependencies are informative only (`OD-8`): the UI explains what is outstanding, the server never refuses a lifecycle move because of it; cycles are impossible |
| Archive vs "disappearing work" | Archiving could hide context a team still needs | Archived items stay readable everywhere, are listed in `Archived` sections with dates, and restore with nothing lost (`OD-30`) |
| Hand-set Yard status vs truth | A founder can mark a Yard `launched` before it really is | Status is an explicit human statement recorded in the Logbook with the actor; layer 6 deployments will drive it later (`OD-29`) |
| Paged lists vs "where is my deliverable?" | A mutation reload resets "Show more" pages back to the first page | `Showing N of M` + `Show more` keep the total visible; selection stays on the current deliverable when it is still in the first page; the API cursor makes deeper views cheap to reload (known tradeoff, `docs/12-frontend.md`) |
| One Yard row lock serialises creates | Bulk creating Deliverables in one Yard is slower (~450 rps on the bench laptop) | Deliberate trade for dense positions; the cap of 500 active Deliverables per Yard bounds the worst case |
