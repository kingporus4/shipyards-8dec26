# 17 — Decisions: What Is Settled, What Is Open, and How Each Gets Recorded

> **Orientation.** *The single register for decisions: the fifteen decisions already on the record for the backend (D1–D15, carried from `platform/docs/ARCHITECTURE.md` §2), the numbering and format for every future decision (D16+), and the consolidated register of every open decision found across `docs/00`–`docs/16` as `OD-1`–`OD-130`.* **Rule:** an open decision may not be assumed by a builder. When the owner answers one, it is recorded here — as a `D-n` if it shapes the system, or as a decided row if it is a product or process choice. **As of 2026-12-27: D1–D16 are settled; nine of the 130 ODs are decided (OD-3, OD-11, OD-82, OD-127 by owner delegation 2026-12-26; OD-85, OD-108, OD-118, OD-120 as builder defaults 2026-12-27 — owner may redirect; OD-73 by owner on 2026-12-27 — dark obsidian identity accepted, polish carried to M2); the other 121 ODs are open.**
>
> Read after `docs/16-roadmap.md`. Where ODs came from: §"Open decisions" of each source doc, cited per row. Decision tiers and the recording rule: `docs/00-how-we-build.md` §5 and R7. How a decision is reported: `docs/15-quality-verification.md` §9.

## Contents

1. Purpose
2. Who and the job
3. How decisions work here
4. Decisions on the record — D1–D15 (backend)
5. Decision log D16+ — format and current state
6. Open decisions register — how to read it
7. OD register A — Aim, product and scope (OD-1–OD-14)
8. OD register B — Identity, access and talent (OD-15–OD-23)
9. OD register C — Keel: Yards, Deliverables, verification (OD-24–OD-31)
10. OD register D — Layer 3: Yard collaboration (OD-32–OD-40)
11. OD register E — Foundry: agents and AI (OD-41–OD-48)
12. OD register F — Slipway: build and delivery (OD-49–OD-59)
13. OD register G — Hosting and operations (OD-60–OD-72)
14. OD register H — Design and frontend (OD-73–OD-90)
15. OD register I — API and platform engineering (OD-91–OD-108)
16. OD register J — Data, security, privacy, assurance (OD-109–OD-116)
17. OD register K — Process, tooling, quality (OD-117–OD-126)
18. OD register L — Roadmap (OD-127–OD-130)
19. Blockers before production customer data
20. Gaps between recorded decisions and code
21. Tensions and risks

## 1. Purpose

A builder needs one place that answers: *is this already decided, may I choose it, or must I stop and ask?* This document is that place. It carries the decisions already settled, gives every open question a stable ID so other docs and hand-off prompts can point at it, and fixes the format for recording the next decision so the record stays clean.

## 2. Who and the job

- **A builder of any slice** — checks §4 and §6–§18 before choosing anything that could be a product or architecture decision; if it is listed as an OD, it does not assume an answer.
- **The owner** — reads the registers by area to answer decisions in the order the roadmap needs them (`docs/16-roadmap.md` §7).
- **A fresh agent** — learns the decisions already settled (D1–D15) and which open questions exist; never re-litigates D1–D15 without an explicit instruction.

## 3. How decisions work here

- **Three kinds of choice** (`docs/00-how-we-build.md` §5): **routine** (builder decides alone), **significant** (builder chooses a strong default, says why, records it), **consequential or irreversible** (owner decides before the work is done).
- **What goes where:** settled back-end choices are D1–D15 (§4). New system-shaping decisions are D16+ (§5). Open questions that need an answer are OD entries (§6–§18). A routine/significant engineering choice that no OD covers is recorded in the build log entry (`docs/18-build-log.md`) — only system-shaping or owner-level choices become D-n or OD rows.
- **When an OD is answered:** the owner's answer is written on the OD row — `Decided <date>` with the answer in one line — and, when it shapes the system, also recorded as the next `D-n` in §5. The source doc's "Open decisions" section is updated to point at the decided row in the same increment (R7).
- **The `Type` column tells a builder who may move first:**
  - **Product** — a judgment about what ShipYards is or should do; only the owner answers.
  - **Architecture** — shapes the system; owner decides, or explicitly delegates to a builder, who then records the choice as `D-n`.
  - **Engineering** — an implementation convenience with no product meaning; a builder may propose and record it (routine or significant tier); the owner may redirect.
- **No silent assumptions.** "We needed it for the slice" is not an answer to an OD.
- **D1–D15 are settled.** A builder does not reopen them silently; changing one is a new decision that supersedes the old one and is recorded as `D-n` naming the one it replaces.

## 4. Decisions on the record — D1–D15 (backend)

Source: `platform/docs/ARCHITECTURE.md` §2 (the code-level decision record; read it before changing backend behaviour). All fifteen are `built · verified` as noted there, except the parts listed in §19.

| # | Decision | Choice | Why |
|---|---|---|---|
| D1 | Shape | TypeScript modular monolith (Express 5 + `pg`), one router per module | A monolith serves the target workloads; modules split later along clean lines |
| D2 | Datastore | PostgreSQL 17 as the single system of record | Transactions, constraints, JSONB, optimistic concurrency; embedded locally, any managed Postgres in production via `DATABASE_URL` |
| D3 | API | REST under `/api/v1`, JSON, plural nouns, cursor pagination where lists grow | Boring, consumable; SSE for live Yard activity comes with the realtime layer |
| D4 | Auth | Opaque session tokens: 32 random bytes, stored SHA-256-hashed, sent as `Authorization: Bearer` | Revocable instantly, no JWT key management. *(Cookies for a browser session: stated as added with the frontend wiring — not built; see §19 and OD-82.)* |
| D5 | Passwords | `scrypt` (N=16 384, r=8, p=1) with per-user salt, constant-time compare | Node built-in, no native dependency |
| D6 | Concurrency | Optimistic: `version` column + `If-Match` on edits → `409 version_conflict` | No lost updates |
| D7 | Idempotency | `Idempotency-Key` on create-style POSTs; key, user, request hash and response stored in the same transaction as the mutation | Safe retries; replay returns the original response; different body → `422` *(No expiry is enforced in code today — see §19 and OD-91.)* |
| D8 | Validation | `zod` strict schemas at every boundary; unknown fields rejected | Boundary-only validation |
| D9 | Errors | Uniform envelope `{error: {code, message, details?}}` + `x-request-id` on every response | Consumers branch on `code`; logs correlate by request id |
| D10 | Audit | Logbook events in the same transaction as every mutation; append-only enforced by a DB trigger | The Logbook cannot disagree with the state it describes |
| D11 | AI | Foundry gateway: `AiProvider` with `GeminiProvider` and explicit `StubProvider`; provider recorded on every run; missing `GEMINI_API_KEY` → `503 ai_not_configured`, never a fake success; state-changing outputs need a human Approval Gate decision | Agents are instruments; every run is recorded |
| D12 | Evidence | Evidence over credentials: `evidence` rows hold verifiable facts; `verified` requires deliverable-linked verification evidence or the server refuses | The core principle is enforced by the machine |
| D13 | Local dev DB | `embedded-postgres` (PostgreSQL 17.12) as a devDependency; `npm run db:start` | No system Postgres or Docker needed; same SQL as production |
| D14 | Runtime | Node 26, `tsx`, TypeScript strict, `.ts` import specifiers, `node:test` | One toolchain |
| D15 | Trust boundary | Every request: request-id → auth → route permission check → zod-validated input → transactional handler → Logbook event → response | Permissions declared per route, checked centrally |

**Other things already on the record (not ADR-numbered, not open):** the six layers and codenames (`docs/03-vocabulary.md` §8); `Deliverable` retires "Task"; `Allocation` replaces "escrow"; the five-role ladder `owner > admin > supervisor > builder > reviewer`; the Deliverable lifecycle `scoped → executing → checks_passing → verified`; status tags `built · verified` / `built · unverified` / `planned`; standing rules R1–R9 (`docs/00-how-we-build.md` §6); non-negotiables P1–P10 and anti-goals AG-1–AG-11 (`docs/01-aim.md` §6–§7).

## 5. Decision log D16+ — format and current state

**Current state (2026-12-26): one D16+ decision is recorded — D16 below. The template after it is the format to copy for D17+; nothing else goes in this section.**

**When a decision is D-numbered:** it shapes the system (data model, API contract, security boundary, integration, cross-layer behaviour) and was a significant or consequential choice. Product scope choices that shape a layer's behaviour may also be D-numbered when the owner wants them durable across repos. Routine choices stay in the build log.

### D16 — Browser session transport: HttpOnly cookie + CSRF

- Date: 2026-12-26
- Tier: consequential (authentication policy — `docs/00-how-we-build.md` §5)
- Decided by: owner delegated — answered "no preference" to gate question OD-82; the recommended option was recorded
- Decision: The browser session is carried in an `HttpOnly`, `SameSite` cookie set by the server on register and sign-in and cleared on sign-out; state-changing requests authenticated by that cookie carry a CSRF token; the console no longer stores the session token in browser storage. The `Authorization: Bearer` header remains supported for non-browser API clients and the existing tests.
- Why: closes the XSS exposure of a token held in `localStorage` (blocker OD-82, `docs/14-data-security.md` §14) and completes the cookie transport D4 anticipated; keeps the API usable by clients that cannot hold cookies.
- Supersedes / relates: OD-82; extends D4 (opaque session tokens).
- Where it applies: `platform/src/http/cookies.ts`, `platform/src/http/route.ts`, `platform/src/http/errors.ts`, `platform/src/config.ts`, `platform/src/modules/helm/routes.ts`, `web/src/lib/api.ts`, `web/src/lib/session.ts`, `web/src/state/auth.tsx`, `web/src/state/resource.ts`, `web/src/components/ui/States.tsx`, `web/src/App.tsx`, `web/src/features/auth/AuthPages.tsx`; docs `12`, `13`, `14`, `15`, `18`, `platform/docs/ARCHITECTURE.md` — implemented in roadmap slice M1.1.
- Status: **`built · verified` on local HTTP (2026-12-26, slice M1.1)** — 28/28 platform tests + Chromium browser walk pass; independently reviewed 2026-12-27 (no blockers); production HTTPS/TLS deployment and cross-origin CORS remain unverified (OD-109, OD-101).

**Entry template:**

```
### D17 — <short title>
- Date: YYYY-MM-DD
- Tier: significant | consequential (docs/00-how-we-build.md §5)
- Decided by: <owner | builder with owner sign-off>
- Decision: <what was chosen, in one or two sentences>
- Why: <reason; alternatives rejected and why>
- Supersedes / relates: <D-n, OD-n>
- Where it applies: <files, modules, docs updated>
```

## 6. Open decisions register — how to read it

- **Four rows are decided as of 2026-12-26** (owner answered "no preference"; recommended options taken): OD-3, OD-11, OD-82, OD-127. **Every other row is open**; a builder may not assume an answer to an open row. Answered rows keep their question text and carry `Decided <date>: <answer>`.
- **IDs are stable.** `OD-1`…`OD-130` are assigned here once; answered rows stay in place with their outcome, and new questions take the next free number.
- **Merged duplicates:** where two docs raised the same question, it appears once; the `Source` column lists every doc that raised it.
- **Answering a row:** append `→ Decided <date>: <answer>` to the question cell (or as a final line) and, if system-shaping, add a `D-n` in §5 and update the source doc.
- **Blockers** (`[blocker]` in the `Type` column) are the four items that must be settled before production customer data (`docs/14-data-security.md` §14): OD-82, OD-109, OD-110, OD-111. Summary in §19.

## 7. OD register A — Aim, product and scope (OD-1–OD-14)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-1 | First customer segment — solo founders, early-stage startups, agencies, or small established businesses? | Product | `docs/01-aim.md` §10 |
| OD-2 | What a Yard is organised around — one product, one company, one team or a defined project? Should one company have several Yards by default? | Product | `docs/01-aim.md` §10 |
| OD-3 | The smallest end-to-end workflow that proves ShipYards is more valuable than separate tools. **Decided 2026-12-26:** the full built-spine walk — sign up → org → Yard → Deliverables → AI draft → approval → stages → audit → evidence → verified → Logbook. | Product | `docs/01-aim.md` §10 |
| OD-4 | Does a Product/Project object exist above Yards? Until decided, "project" is not a domain word. | Product | `docs/03-vocabulary.md` §13; `docs/reference/vision.md` §18 |
| OD-5 | Which initial agent roles ship beyond the seeded `spec-writer`, `solution-architect`, `deliverable-auditor` (candidates named in `docs/08-layer-4-foundry.md` §8.2)? | Product | `docs/02-product.md` §9; `docs/08-layer-4-foundry.md` §12 |
| OD-6 | How acceptance criteria are set — how a founder defines the Definition of Done and how much AI assists in breaking a brief into Deliverables. | Product | `docs/02-product.md` §9 |
| OD-7 | Per-Deliverable ownership — a field on a Deliverable, tied to memberships, or something else? (No assignee exists in the schema.) | Product | `docs/02-product.md` §9; `docs/06-layer-2-keel.md` §11 |
| OD-8 | Per-Deliverable structure — dependencies, blockers, review state. | Product | `docs/06-layer-2-keel.md` §11 |
| OD-9 | Export path (P7) — how customers take code, deliverables, documents, agent traces and deployment configuration with them; format and scope. | Product | `docs/02-product.md` §9; `docs/10-layer-6-hosting.md` §10; `docs/14-data-security.md` §14 |
| OD-10 | What data may improve project-level context and what must remain isolated and private. | Product | `docs/02-product.md` §9; `docs/08-layer-4-foundry.md` §12 |
| OD-11 | Fate of the frontends — `web/` (fresh, `built · unverified`) and `work-7pm/` (legacy): finish, replace, or retire. **Decided 2026-12-26:** finish `web/` as the console. | Product | `docs/01-aim.md` §10; `docs/02-product.md` §9; `docs/12-frontend.md` §13 |
| OD-12 | Module codenames — collaboration layer, hosting layer, Sonar scope; whether Slipway's scope covers context assembly or splits out. Engineering convenience; never user-facing. | Engineering | `docs/03-vocabulary.md` §13; `docs/04-system.md` §9; `docs/07-layer-3-yard.md` §10; `docs/09-layer-5-slipway.md` §10; `docs/10-layer-6-hosting.md` §10 |
| OD-13 | "Workspace" in UI copy vs Organization — drop it entirely or keep the consumer word? | Product | `docs/03-vocabulary.md` §13; `docs/11-design-system.md` §13 |
| OD-14 | Order in which unbuilt product features get screens. | Product | `docs/12-frontend.md` §13 |

## 8. OD register B — Identity, access and talent (OD-15–OD-23)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-15 | Account lifecycle gaps — email verification, password reset, change password, session list, "sign out everywhere": which are required before real users exist? | Product | `docs/05-layer-1-helm-talent.md` §10 |
| OD-16 | Account-level audit — sign-up/in/out and membership changes have no home in the Yard-scoped Logbook; does account security get its own audit trail (organization- or platform-scoped)? | Architecture | `docs/05-layer-1-helm-talent.md` §10 |
| OD-17 | Who may grant `owner` — today any admin+ can assign any role including owner. Should granting ownership be owner-only? | Product | `docs/05-layer-1-helm-talent.md` §10 |
| OD-18 | Expiring and guest access; per-Yard roles; whether the five-role ladder stays the base. | Product | `docs/05-layer-1-helm-talent.md` §10; `docs/03-vocabulary.md` §13; `docs/07-layer-3-yard.md` §10 |
| OD-19 | Finer-grained permissions (read, propose, edit, merge, deploy, administer, manage-secret) — how much replaces or extends the hierarchy? | Product | `docs/05-layer-1-helm-talent.md` §10 |
| OD-20 | Agent identities — a separate principal with its own credentials, or a run attribute? | Architecture | `docs/05-layer-1-helm-talent.md` §10; `docs/08-layer-4-foundry.md` §12; `docs/13-backend-api.md` §14; `docs/14-data-security.md` §14 |
| OD-21 | Identity providers — SSO, directories, OAuth logins: when, and which. | Product | `docs/05-layer-1-helm-talent.md` §10 |
| OD-22 | Talent verification standard — minimum verification for a profile; verified vs self-reported signals; dispute/correction process; visibility defaults; data usable for matching. | Product | `docs/01-aim.md` §10; `docs/05-layer-1-helm-talent.md` §10 |
| OD-23 | Identity hardening beyond length 8 — password policy, MFA, account lockout, organization deletion, offboarding. | Product | `docs/14-data-security.md` §14 |

## 9. OD register C — Keel: Yards, Deliverables, verification (OD-24–OD-31)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-24 | Contract completeness — the API accepts an empty contract; require all three parts at creation, refuse transitions without them, or mark incomplete? | Product | `docs/06-layer-2-keel.md` §11 |
| OD-25 | Audit independence — any builder can start an audit of their own Deliverable and a `pass` verdict satisfies the gate; is that sufficient, or must a reviewer request it / a human accept the evidence? | Product | `docs/06-layer-2-keel.md` §11; `docs/08-layer-4-foundry.md` §12 |
| OD-26 | Does the Verification Gate consider stages (all stages complete) or only linked evidence? (The server gate ignores stages; the audit prompt uses them.) | Product | `docs/06-layer-2-keel.md` §11 |
| OD-27 | Manual sign-off — who may sign off, with what note, on what role, and through which surface (Evidence, Keel, Foundry)? No API writes one today; the gate accepts it. | Architecture | `docs/06-layer-2-keel.md` §11; `docs/08-layer-4-foundry.md` §12 |
| OD-28 | Editing after `verified` — `PATCH` works today; freeze the contract once checks pass? | Product | `docs/06-layer-2-keel.md` §11 |
| OD-29 | Yard lifecycle triggers — who or what moves `in_dry_dock → launched → refitting`; is a hand-set transition allowed at all? | Product | `docs/06-layer-2-keel.md` §11 |
| OD-30 | Yard and Deliverable editing scope — updating a Yard's name/brief; deleting or archiving Yards and Deliverables; stage editing after creation (add/rename/reorder/remove). | Product | `docs/06-layer-2-keel.md` §11 |
| OD-31 | Unpaginated Deliverable and stage lists — cap or paginate before a Yard can hold thousands. | Architecture | `docs/06-layer-2-keel.md` §11 |

## 10. OD register D — Layer 3: Yard collaboration (OD-32–OD-40)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-32 | Threads in ShipYards or link-out to external chat? | Product | `docs/07-layer-3-yard.md` §10 |
| OD-33 | Documents model — versioned documents vs uploaded files; storage; editing rights; history granularity. | Architecture | `docs/07-layer-3-yard.md` §10 |
| OD-34 | Decisions — first-class object or labelled event with a link to the work it changed? | Architecture | `docs/07-layer-3-yard.md` §10 |
| OD-35 | Reviews — a new object, a new approval kind, or comments on a Deliverable? | Architecture | `docs/07-layer-3-yard.md` §10 |
| OD-36 | Allocation — which layer owns it (Yard capability vs Foundry resource control), who sets limits, how requests/exceptions are approved, how usage shows without becoming a score. | Product | `docs/07-layer-3-yard.md` §10 |
| OD-37 | Organization timeline — org-level events are stored but unreadable; which route and role rule expose them? | Architecture | `docs/07-layer-3-yard.md` §10 |
| OD-38 | Notifications — channels (in-app only first?), digests, defaults, email provider. | Product | `docs/07-layer-3-yard.md` §10 |
| OD-39 | Handover format — structured note, generated summary, or both. | Product | `docs/07-layer-3-yard.md` §10 |
| OD-40 | Realtime scope and transport details — what is streamed (Logbook events, run status), who subscribes, reconnect and stream-authorization rules. (SSE is the recorded direction.) | Architecture | `docs/04-system.md` §9; `docs/07-layer-3-yard.md` §10 |

## 11. OD register E — Foundry: agents and AI (OD-41–OD-48)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-41 | Background execution for agent runs — queue/worker model, timeouts, cancellation, the unused `queued` status, orphaned `running` rows after a crash, status polling. Runs execute inline today. | Architecture | `docs/04-system.md` §9; `docs/08-layer-4-foundry.md` §12 |
| OD-42 | What agents may do without approval — autonomy table per task class; which actions produce `status_transition` approvals (reserved, unused) or new approval kinds (e.g. deployment approval) and who decides them. | Product | `docs/08-layer-4-foundry.md` §12; `docs/03-vocabulary.md` §13 |
| OD-43 | Agent install, permissions and versions — per-Yard installs, tool scopes, how a third-party agent is reviewed before it is installable. | Product | `docs/08-layer-4-foundry.md` §12 |
| OD-44 | Context contract and data handling — which sources at which versions feed a run; what text is sent to the model provider (today: Yard brief and Deliverable content, no redaction); provider retention; what data may improve context. | Product | `docs/08-layer-4-foundry.md` §12; `docs/14-data-security.md` §14 |
| OD-45 | Model routing and approved providers — one provider interface today; multiple providers, routing rules, an approved-provider list. | Architecture | `docs/08-layer-4-foundry.md` §12 |
| OD-46 | Evaluation — metrics for agent quality, where results are stored, tenant isolation. | Architecture | `docs/08-layer-4-foundry.md` §12 |
| OD-47 | Approval assignment/routing — approvals are visible org-wide with no assigned decider; do they need assignment or routing? | Product | `docs/08-layer-4-foundry.md` §12 |
| OD-48 | AI provider timeout and recovery — no explicit timeout/abort on the Gemini call today; how runs stuck `running` are reconciled; retry policy. | Architecture | `docs/14-data-security.md` §14 |

## 12. OD register F — Slipway: build and delivery (OD-49–OD-59)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-49 | Source-control providers — GitHub only first? GitLab/Bitbucket later? What the provider abstraction is. | Architecture | `docs/09-layer-5-slipway.md` §10 |
| OD-50 | Connection model — GitHub App installation vs per-user OAuth vs token; scopes requested; who may connect. | Product | `docs/09-layer-5-slipway.md` §10 |
| OD-51 | Build execution — ShipYards runner/sandbox vs external CI (e.g. GitHub Actions) vs both; where logs live; isolation. | Architecture | `docs/09-layer-5-slipway.md` §10 |
| OD-52 | Test and check kinds the gate accepts — which new Evidence kinds exist and whether Keel's gate reads any of them. | Product | `docs/09-layer-5-slipway.md` §10; `docs/04-system.md` §9; `docs/06-layer-2-keel.md` §11 |
| OD-53 | First environment — preview first or staging first; what a preview is tied to (branch, PR, Deliverable). | Product | `docs/09-layer-5-slipway.md` §10 |
| OD-54 | Secrets model — storage/encryption at rest, write-only semantics, per-environment scope, rotation, who can read metadata. | Architecture | `docs/09-layer-5-slipway.md` §10 |
| OD-55 | Environment variables vs secrets — one object or two. | Architecture | `docs/09-layer-5-slipway.md` §10 |
| OD-56 | Context scope and versions for agents — which sources feed them, how version-awareness is decided (refs, locks, pinned commits), how much is sent per run. | Architecture | `docs/09-layer-5-slipway.md` §10; `docs/08-layer-4-foundry.md` §12 |
| OD-57 | How PR and CI status stay current — polling vs webhooks; stale-marker rules. | Architecture | `docs/09-layer-5-slipway.md` §10 |
| OD-58 | Repository visibility — private-repo handling when the server token can see it (the check records `isPrivate` and reads with the server token). | Product | `docs/09-layer-5-slipway.md` §10 |
| OD-59 | Reviews vs approvals — is a code review a Slipway fact, a layer-3 review object, or an approval kind? (With OD-35.) | Architecture | `docs/09-layer-5-slipway.md` §10 |

## 13. OD register G — Hosting and operations (OD-60–OD-72)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-60 | Orchestration layer over external providers vs a narrower managed hosting product for the first offering (P9). | Product | `docs/10-layer-6-hosting.md` §10; `docs/01-aim.md` §10 |
| OD-61 | First providers / first workload class — e.g. static + web service + API first; which cloud(s); whether a database is offered in the first slice. | Product | `docs/10-layer-6-hosting.md` §10 |
| OD-62 | Where "services" live in the model — per Yard, per organization, or both; a new object or derived from linked repositories. | Architecture | `docs/10-layer-6-hosting.md` §10 |
| OD-63 | Secrets ownership — Slipway manages secrets and hosting binds them at runtime, or hosting owns runtime secrets itself. | Architecture | `docs/10-layer-6-hosting.md` §10 |
| OD-64 | Health and metrics source — provider-native probes only, ShipYards probes or both; intervals; staleness rules; retention. | Architecture | `docs/10-layer-6-hosting.md` §10 |
| OD-65 | Alerting and notification channels — in-app only first, email/webhook later; who receives alerts; escalation. | Product | `docs/10-layer-6-hosting.md` §10 |
| OD-66 | Incident model — an incident as a Deliverable (`kind = incident`) or a separate object linking to one; who opens; severity; closure requires evidence. | Architecture | `docs/10-layer-6-hosting.md` §10 |
| OD-67 | Approvals for deployment — production promotion uses the existing Approval Gate (new approval kind?) or `status_transition`; who approves; whether staging also requires approval. | Product | `docs/10-layer-6-hosting.md` §10 |
| OD-68 | Backup and recovery obligations for customer workloads — what is backed up, frequency, retention, RPO/RTO, restore-drill cadence. | Product | `docs/10-layer-6-hosting.md` §10 |
| OD-69 | Export format for deployment configuration, logs and traces if a customer leaves. | Product | `docs/10-layer-6-hosting.md` §10 |
| OD-70 | Data retention and privacy for runtime logs and metrics; per-tenant deletion. | Product | `docs/10-layer-6-hosting.md` §10 |
| OD-71 | Uptime and service boundaries — what ShipYards commits to (draft SLAs), what providers carry. | Product | `docs/10-layer-6-hosting.md` §10 |
| OD-72 | Cost model — who pays the provider; how resource usage is shown to the founder without becoming a score. | Product | `docs/10-layer-6-hosting.md` §10 |

## 14. OD register H — Design and frontend (OD-73–OD-90)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-73 | Is the current dark obsidian identity the direction? **Decided 2026-12-27 (owner):** accepted the dark obsidian identity and the console screens as captured in `docs/evidence/m1-5/` (34 screenshots, gallery reviewed 2026-12-27); the non-blocking polish list in `docs/evidence/m1-5/INDEX.md` (hardcoded colour tokens, external Google Fonts, mobile tab-bar clip, 404 contrast, disabled-button contrast, Verified stepper node, `Edit contract` on a closed deliverable, `"live"` wording for snapshots, leaked `npm run dev` copy, `ErrorState` ref separator, stale role chip, `APPLIED` vs `Approved by`, `Overview` vs `Yards` heading) is carried into M2. | Product | `docs/11-design-system.md` §13; `docs/18-build-log.md` |
| OD-74 | Fonts — Google Fonts external request vs self-hosted/bundled. | Architecture | `docs/11-design-system.md` §13 |
| OD-75 | Light theme — not planned; is that final? | Product | `docs/11-design-system.md` §13 |
| OD-76 | Icon library — does `lucide-react` stay? | Engineering | `docs/11-design-system.md` §13 |
| OD-77 | Mobile and narrow layouts — laptop-first only, or phone-usable founder status checks? | Product | `docs/11-design-system.md` §13 |
| OD-78 | Component catalogue delivery — this doc plus code, or a rendered gallery (Storybook-style)? | Engineering | `docs/11-design-system.md` §13 |
| OD-79 | Founder overview — information architecture and density on the first real frontend slice. | Product | `docs/11-design-system.md` §13 |
| OD-80 | Design ownership and checkpoints — owner judges taste today; whether a designer role exists later. | Product | `docs/11-design-system.md` §13 |
| OD-81 | Copy language — English only for now; is localisation ever planned? | Product | `docs/11-design-system.md` §13; `docs/12-frontend.md` §13 |
| OD-82 | **[blocker]** Browser session transport — bearer token in browser storage (today, in `localStorage`) vs `HttpOnly` cookie + CSRF protection (needs D4's cookie transport). **Decided 2026-12-26:** `HttpOnly` cookie + CSRF (D16); **built · verified on local HTTP (M1.1, 2026-12-26)** — HTTPS/TLS deployment still open under OD-109. | Architecture | `docs/12-frontend.md` §13; `docs/13-backend-api.md` §14; `docs/14-data-security.md` §14 |
| OD-83 | Router and data-fetching libraries — hand-rolled router and `useResource` vs a library; whether `useResource` semantics suffice for the next slices. | Engineering | `docs/12-frontend.md` §13 |
| OD-84 | State management — context only vs a store library. | Engineering | `docs/12-frontend.md` §13 |
| OD-85 | Console test tooling — unit/component (e.g. Vitest + Testing Library) and browser tests (e.g. Playwright); where the first tests live. **Decided 2026-12-27 (builder default — owner may redirect):** `node:test` + `tsx` + `react-dom/server` (`renderToStaticMarkup`) in `web/tests/*.test.ts` (zero extra deps; matches `web/package.json` `test` script), paired with headless Chromium (`playwright-cli`) for interactive browser flows. | Engineering | `docs/12-frontend.md` §13; `docs/15-quality-verification.md` §12 |
| OD-86 | Error boundary and crash reporting — how a render failure is contained and reported. | Architecture | `docs/12-frontend.md` §13 |
| OD-87 | Real-time delivery to the console — polling intervals vs SSE/WebSockets for approvals and runs. | Architecture | `docs/12-frontend.md` §13 |
| OD-88 | Telemetry and analytics — whether the console reports usage or errors, and privacy rules. | Product | `docs/12-frontend.md` §13 |
| OD-89 | Production hosting of the SPA — served by the API process, a static host/CDN or the future hosting layer; how `/api` is routed in production. | Architecture | `docs/12-frontend.md` §13 |
| OD-90 | Code splitting — route-level lazy loading thresholds. | Engineering | `docs/12-frontend.md` §13 |

## 15. OD register I — API and platform engineering (OD-91–OD-108)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-91 | Idempotency-key expiry and cleanup — implement the 24 h window D7 describes, or keep keys forever; who cleans `idempotency_keys`. | Architecture | `docs/13-backend-api.md` §14; `docs/14-data-security.md` §14 |
| OD-92 | Rate-limit backend — in-memory (single process) vs a shared store before more than one instance. | Architecture | `docs/13-backend-api.md` §14; `docs/04-system.md` §9; `docs/14-data-security.md` §14 |
| OD-93 | API description — generate OpenAPI from Zod/route metadata or hand-maintain; whether a contract test against `web/src/lib/types.ts` is added. | Engineering | `docs/13-backend-api.md` §14 |
| OD-94 | Pagination convention — cursor for all growing lists vs the current mix; parameter names. | Architecture | `docs/13-backend-api.md` §14 |
| OD-95 | Versioning and deprecation policy — how `/api/v1` evolves; when a breaking change becomes `/api/v2`. | Architecture | `docs/13-backend-api.md` §14 |
| OD-96 | Outbound integration surface — webhooks or event streams for approvals, runs and Logbook events; signing; retries. | Architecture | `docs/13-backend-api.md` §14 |
| OD-97 | Error code registry — where new codes are approved and listed (this doc set vs a machine-readable file). | Engineering | `docs/13-backend-api.md` §14 |
| OD-98 | Logging enrichment and sink — whether request logs carry `userId` and agent identity; log sink, retention, alerting on auth failures and 429s, logging of sensitive reads. | Architecture | `docs/13-backend-api.md` §14; `docs/14-data-security.md` §14 |
| OD-99 | Request timeouts and body limits — keep 1 MB / 10 s globally or per route. | Architecture | `docs/13-backend-api.md` §14 |
| OD-100 | Health endpoint shape — separate readiness probe, public status page. | Architecture | `docs/13-backend-api.md` §14 |
| OD-101 | CORS allow-list when the console is hosted on another origin. | Architecture | `docs/13-backend-api.md` §14; `docs/14-data-security.md` §14 |
| OD-102 | Compression and caching — gzip/brotli; cache headers on reads (`no-store` is global today). | Engineering | `docs/13-backend-api.md` §14 |
| OD-103 | Deployment topology and sizing — hosting target, managed PostgreSQL, replica count (from bench numbers when deploying). | Architecture | `docs/04-system.md` §9 |
| OD-104 | Database least privilege — non-owner runtime role limited to DML; migrations run by a separate role. | Architecture | `docs/14-data-security.md` §14 |
| OD-105 | Tenancy defence in depth — application checks only, or PostgreSQL row-level security / per-tenant roles; interaction with the single pool. | Architecture | `docs/14-data-security.md` §14 |
| OD-106 | Error-catalogue test coverage — a dedicated test for every error code in `docs/13-backend-api.md` §5? | Engineering | `docs/15-quality-verification.md` §12 |
| OD-107 | Migration concurrency testing — how the advisory lock is exercised. | Engineering | `docs/15-quality-verification.md` §12 |
| OD-108 | Automated docs checks — a committed script for reference/section resolution and status-tag sanity. **Decided 2026-12-27 (builder default — owner may redirect):** committed zero-dependency `scripts/check-docs.mjs` run by CI, checking `docs/...md` file existence, `§N`/`§N.M` heading resolution, and backticked status tags (`built · verified`, `built · unverified`, `planned`). | Engineering | `docs/15-quality-verification.md` §12 |

## 16. OD register J — Data, security, privacy, assurance (OD-109–OD-116)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-109 | **[blocker]** Hosting and transport of the platform — where it runs, who terminates TLS, HTTP-only/HSTS policy, managed PostgreSQL with TLS and private networking. | Architecture | `docs/14-data-security.md` §14 |
| OD-110 | **[blocker]** Backups and recovery for the platform database — frequency, retention, restore-drill cadence, RPO/RTO. | Architecture | `docs/14-data-security.md` §14 |
| OD-111 | **[blocker]** Secret management and rotation — environment files on a host vs a secret manager; rotation procedure for `GEMINI_API_KEY`, `GITHUB_TOKEN`, database credentials. | Architecture | `docs/14-data-security.md` §14 |
| OD-112 | Retention and deletion — per-table retention (sessions, idempotency keys, runs, evidence, events, logs); how an organization's history is ever erased given the append-only trigger and no FK from `events`; erasure requests. | Product | `docs/14-data-security.md` §14; `docs/04-system.md` §9 |
| OD-113 | Encryption at rest and field-level encryption — provider-managed disk encryption vs application-level for specific columns (prompts, run outputs). | Architecture | `docs/14-data-security.md` §14 |
| OD-114 | Data classification and privacy — which fields are personal data; privacy policy, terms, DPA and subprocessor list (Gemini, GitHub, Google Fonts, hosting provider); data residency for AI calls; per-organization provider opt-out. | Product | `docs/14-data-security.md` §14 |
| OD-115 | Security headers and browser isolation — CSP for the console (Tailwind/Vite inline styles, Google Fonts origin), HSTS, Permissions-Policy. | Architecture | `docs/14-data-security.md` §14 |
| OD-116 | Assurance — dependency scanning, static analysis, secret scanning, penetration test before launch, vulnerability disclosure contact. | Architecture | `docs/14-data-security.md` §14 |

## 17. OD register K — Process, tooling, quality (OD-117–OD-126)

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-117 | Live smoke discipline — who owns the `GEMINI_API_KEY` / `GITHUB_TOKEN` checkpoints, how often, against which resource, where recorded. **Status 2026-12-27:** live Gemini verified in M1.3 (`gemini-3.1-flash-lite`); `GITHUB_TOKEN` is absent in the builder environment, so the private-repo GitHub check is still not run and remains open (parked — not blocking M1). | Product | `docs/15-quality-verification.md` §12 |
| OD-118 | CI platform and gates — what runs on every change (typecheck, tests, bench, docs check, lint, dependency audit) and which failures block. **Decided 2026-12-27 (builder default — owner may redirect):** GitHub Actions (`.github/workflows/ci.yml`, Node 22, Postgres 17 service, scoped to `platform/`, `web/`, `docs/`, `scripts/check-docs.mjs`); blocking gates: docs check, `platform` typecheck, `web` typecheck, `web` tests, `platform` migrate + tests, `bench` in `BENCH_MODE=smoke` (0 errors / 0 non-2xx; latency targets remain host-only). Lint is deferred (OD-120); dependency audit not yet added. | Architecture | `docs/15-quality-verification.md` §12 |
| OD-119 | Coverage expectation — none today; whether a target is set and measured. | Engineering | `docs/15-quality-verification.md` §12 |
| OD-120 | Lint and format — ESLint/Prettier or none; enforced in CI. **Decided 2026-12-27 (builder default — owner may redirect):** none yet — deferred out of M1.4 so strict `tsc --noEmit` + tests remain the static floor without unrequested formatter churn; CI explicitly lists lint as deferred. | Engineering | `docs/15-quality-verification.md` §12; `docs/12-frontend.md` §13 |
| OD-121 | Performance budgets for the console — first render and interaction numbers per route; the measuring tool. | Engineering | `docs/15-quality-verification.md` §12 |
| OD-122 | Staging and release gates — does a staging environment exist before launch; what must pass to release. | Architecture | `docs/15-quality-verification.md` §12 |
| OD-123 | Evidence archive — where reports, screenshots, bench output and smoke records are stored beyond the build log. | Engineering | `docs/15-quality-verification.md` §12 |
| OD-124 | Flaky-test policy — retry rules, quarantine, maximum tolerated flake rate. | Engineering | `docs/15-quality-verification.md` §12 |
| OD-125 | Review model — who performs independent review for human vs AI builders; when a fresh-agent reviewer is required. | Product | `docs/15-quality-verification.md` §12 |
| OD-126 | Owner acceptance log — where accept/redirect/reject outcomes are recorded (likely `docs/18-build-log.md`). | Product | `docs/15-quality-verification.md` §12 |

## 18. OD register L — Roadmap (OD-127–OD-130)

Raised by `docs/16-roadmap.md`; numbered here so every gate in the roadmap points at a register row.

| ID | Open question | Type | Source |
|---|---|---|---|
| OD-127 | Confirm or redirect the milestone order M1 → M2 → M3 → M4 → M5 → M6 and the placement of the production gate P (`docs/16-roadmap.md` §6–§8). **Decided 2026-12-26:** confirmed as written. | Product | `docs/16-roadmap.md` §13 |
| OD-128 | What "first real user" means — the point at which ShipYards may hold real customer data, and therefore the point by which gate P must be closed. | Product | `docs/16-roadmap.md` §13 |
| OD-129 | Whether work may run on two milestones in parallel (e.g. M2 and M3), and how many independent builder streams exist. | Product | `docs/16-roadmap.md` §13 |
| OD-130 | Delivery model for the first customers — self-serve sign-up, invite-only, or services-assisted first (changes which identity and onboarding slices M1 and M6 need). | Product | `docs/16-roadmap.md` §13 |

## 19. Blockers before production customer data

From `docs/14-data-security.md` §14 — the decisions that must be settled and implemented before any production customer data is stored. **OD-82 was decided (D16) and built/verified on local HTTP on 2026-12-26 (slice M1.1); production HTTPS/TLS remains under OD-109. Three blockers remain undecided: OD-109, OD-110, OD-111.**

| ID | Decision | Why it blocks |
|---|---|---|
| OD-82 | Browser session transport (cookie + CSRF vs bearer in browser storage) — **decided & built on local HTTP 2026-12-26 (D16 / M1.1)**; production TLS/HTTPS still gated by OD-109 | Production HTTPS enforcement (`COOKIE_SECURE`) depends on OD-109 |
| OD-109 | Hosting and transport (TLS termination, HSTS, managed Postgres with TLS/private network) | Today the server speaks plain HTTP with development database credentials |
| OD-110 | Backups and recovery with a proven restore drill | No backup or restore exists for the platform database |
| OD-111 | Secret management and rotation | Secrets live in server environment variables with no rotation procedure |

Also required before real users by other docs (not marked blockers by `docs/14`, but named there or in `docs/05`: OD-15 account lifecycle, OD-114 privacy/subprocessors, OD-116 assurance, OD-118 CI). The roadmap places them at its production gate (`docs/16-roadmap.md` §6).

## 20. Gaps between recorded decisions and code

Recorded so no builder trusts a sentence over the code (R7):

- **D4 (cookies)** — **closed on local HTTP (2026-12-26, slice M1.1 / D16):** `sy_session` `HttpOnly` cookie + `sy_csrf` HMAC-derived CSRF token built and verified in platform tests and Chromium walk (`platform/docs/ARCHITECTURE.md` D4 updated). Production HTTPS deployment and CORS remain open (OD-109, OD-101).
- **D7 (idempotency expiry)** — `platform/docs/ARCHITECTURE.md` §5 and earlier `docs/04-system.md` said "24 h window"; the code enforces no expiry and nothing cleans `idempotency_keys` (`docs/13-backend-api.md` §9). `docs/04-system.md` is corrected; open as OD-91.
- **`ARCHITECTURE.md` §7 (request log fields)** — says logs include `userId`; `middleware.ts` logs only `requestId, method, path, status, ms` (`docs/13-backend-api.md` §9). `platform/docs/ARCHITECTURE.md` is left untouched for its owner; open as OD-98.
- **D11 (provider calls)** — the gateway and recording are built; the Gemini call has no explicit timeout (`docs/14-data-security.md` §7). Open as OD-48.

## 21. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| 126 open decisions (four decided 2026-12-26) | The list reads as paralysis; builders stall | Classify by `Type` and roadmap dependency; only the blockers gate real users; routine engineering rows may be decided by builders when their slice needs them |
| One register across 16 docs | Duplicates and drift between source docs and the register | Merged duplicates cite every source; answering an OD updates the source doc in the same increment (R7) |
| Owner decision bottleneck | The roadmap waits on answers | `docs/16-roadmap.md` §5 places decision gates before the milestones that need them, in order |
| D1–D15 treated as untouchable | A wrong early choice calcifies | Changing a D is allowed as a new D that supersedes it, with reasons |
| Decided ODs left stale | Readers assume still-open questions | Decided rows stay in place with date and outcome; never deleted |
| Engineering ODs assumed silently | "We just picked X" without a record | Engineering rows are recorded in the build log or as D-n when the slice uses them; no silent defaults |
