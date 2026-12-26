# ShipYards Docs — the map

> **Orientation.** ShipYards is an AI-native software company *operating environment*: founders scope work, AI agents draft it, humans approve it, evidence decides what ships. Its product vision is six connected layers — identity & talent, project & planning, Yard collaboration, AI agent runtime, build & delivery, hosting & operations — sharing one company and project model, so work moves from an idea to a running, maintained product without starting over in disconnected tools.
>
> This folder is ShipYards' **durable memory**: how the product should be, how we achieve that, what exists today, and what has been decided. It is written so that **any section can be pasted cold into a fresh AI agent or handed to a new engineer with zero history** — and so the owner can ask for "the prompt for X" and any agent works from the same truths every time.
>
> State as of 2026-12-26: the verified backend spine (steps 1–8) is in `platform/`; a fresh frontend in `web/` covers every built backend route and typechecks clean, but has never been run in a browser (unverified; frozen until the owner decides, OD-11); delivery, hosting and collaboration depth are not built. Details: `docs/16-roadmap.md`.

## 1. What this documentation is for

Two jobs:

1. **The durable memory of ShipYards** — what the product is, what must always be true, what the bar is, what exists now, what has been decided, and what is still open.
2. **The hand-off to fresh agents** — any AI loses context over a long project. These docs are written so the owner can paste a doc or section into a new agent with zero history and have it build, review or verify a slice correctly.

What these docs are **not**:

- **Not a script.** They specify *what, why, the bar and the proof*. The *how* belongs to the builder — `docs/00-how-we-build.md` §3.
- **Not a speculative plan.** Every claim about what exists carries a status tag (`built · verified`, `built · unverified`, `planned`). Everything else is requirement or intent.
- **Not a copy of the code.** Code-level detail lives in the code and in `platform/docs/ARCHITECTURE.md` (the backend's decision record).

## 2. Reading order

| If you are… | Read, in this order |
|---|---|
| A fresh agent about to build a slice | `docs/00-how-we-build.md` → the layer doc for your slice (for example `docs/06-layer-2-keel.md`) → `docs/03-vocabulary.md` → `docs/15-quality-verification.md` before reporting |
| A fresh agent asked to review a slice | `docs/15-quality-verification.md` → the layer doc's *Quality bar* and invariants → `docs/00-how-we-build.md` §4 |
| New to the product | this file → `docs/01-aim.md` → `docs/02-product.md` → `docs/04-system.md` |
| Designing UI | `docs/11-design-system.md` → `docs/12-frontend.md` → `docs/01-aim.md` §5 |
| The owner, checking state | `docs/16-roadmap.md` → `docs/18-build-log.md` → `docs/17-decisions.md` |
| Looking for original intent | `docs/reference/vision.md`, `docs/reference/charter.md` |

## 3. The document set

"Written" below means the doc exists and is ready to use. "Pending" means it is planned and **does not exist yet** — do not treat a pending doc as a source. As of 2026-12-26 every doc in the set is written.

| File | What it settles | Status |
|---|---|---|
| `docs/reference/vision.md` | The product vision, 19 sections — faithful Markdown conversion of the original docx | written 2026-12-26 |
| `docs/reference/charter.md` | The World-Class Product & Engineering Charter — verbatim copy | written 2026-12-26 |
| `docs/00-how-we-build.md` | The method: what docs specify vs leave free, the verification loop, standing rules, decision tiers, prompt-readiness | written 2026-12-26 |
| `docs/01-aim.md` | Mission and aim, what "world-class" means here, non-negotiables, anti-goals, success measures, state against the aim | written 2026-12-26 |
| `docs/02-product.md` | Users, jobs-to-be-done, the end-to-end company journey, thesis and differentiation | written 2026-12-26 |
| `docs/03-vocabulary.md` | The one canonical glossary: terms, states, roles, codenames, retired words | written 2026-12-26 |
| `docs/04-system.md` | The six layers and how they connect; cross-cutting concerns (identity, roles, events, AI gateway, integrations, background work) | written 2026-12-26 |
| `docs/05-layer-1-helm-talent.md` | Layer 1 — Identity: accounts, organizations, roles, sessions; evidence-backed talent and hiring (target) | written 2026-12-26 |
| `docs/06-layer-2-keel.md` | Layer 2 — Yards, Deliverables, Contracts, Stages, lifecycle, Verification Gate, Momentum | written 2026-12-26 |
| `docs/07-layer-3-yard.md` | Layer 3 — Yard collaboration: threads, decisions, documents, mentions, activity (target) | written 2026-12-26 |
| `docs/08-layer-4-foundry.md` | Layer 4 — agents, modes, runs, approvals, AI gateway, context contract, tool permissions (target) | written 2026-12-26 |
| `docs/09-layer-5-slipway.md` | Layer 5 — repositories, environments, builds, checks, previews, releases, rollback (target) | written 2026-12-26 |
| `docs/10-layer-6-hosting.md` | Layer 6 — deployments, health, logs, incidents, monitoring, cost (target) | written 2026-12-26 |
| `docs/11-design-system.md` | Visual identity, tokens, components, interaction states, accessibility, copy tone, anti-patterns | written 2026-12-26 |
| `docs/12-frontend.md` | Frontend architecture, routing, state, data fetching, forms, state handling, performance budget, browser proof | written 2026-12-26 |
| `docs/13-backend-api.md` | API contracts, error envelope, validation, authz, transactions, idempotency, rate limits, pagination, observability | written 2026-12-26 |
| `docs/14-data-security.md` | Data model, tenancy, role matrix, invariants, secrets, privacy, threat model, auditability | written 2026-12-26 |
| `docs/15-quality-verification.md` | Definition of done per area, test strategy, verification recipes, review checklist, honest-report format | written 2026-12-26 |
| `docs/16-roadmap.md` | True current state, milestones as vertical slices, dependencies, risks | written 2026-12-26 |
| `docs/17-decisions.md` | Decision log (continuing the backend's D1–D15) and the open-decisions register | written 2026-12-26 |
| `docs/18-build-log.md` | Running record: every increment → what shipped, how it was proven, what remains | written 2026-12-26 |

## 4. What is where in the repository

| Path | What it is | Status and how to treat it |
|---|---|---|
| `platform/` | The backend: TypeScript modular monolith (Express 5, PostgreSQL 17, zod). Modules: Helm, Keel, Foundry, Evidence, Logbook, Ops. | **Steps 1–8 `built · verified`** — as recorded in `platform/docs/ARCHITECTURE.md` §10 and `platform/README.md`: 27 integration tests against real PostgreSQL and real HTTP; benchmark measured 2026-12-26. `platform/docs/ARCHITECTURE.md` is the code-level decision record — read it before changing backend behaviour. |
| `web/` | A fresh React 19 + Vite + Tailwind frontend for the platform API (`web/src/lib/api.ts`). Screens: auth, onboarding, overview, yard (deliverables, approvals, evidence, logbook), org-wide approvals, members. | **`built · unverified`** — covers every built backend route; typechecks clean (`tsc --noEmit`, exit 0, 2026-12-26). Never run in a browser; never built; no tests (`web/tests` does not exist). Frozen until the owner decides its fate (`docs/17-decisions.md` OD-11) — do not build on or delete it unasked. |
| `work-7pm/`, `work-new/`, `work/` | Earlier prototypes (pre-platform). | Legacy, untouched. Historical reference only — never a source of truth for behaviour. |
| `shipyards-dec-*.zip` | Snapshots of earlier work. | Untouched. Not a source of truth. |
| `docs/` | This documentation. | The durable record. |

**Order of truth when sources disagree:** code + tests + measured outputs on disk → `platform/docs/ARCHITECTURE.md` (backend, code-level) → `docs/18-build-log.md` → the layer docs → `docs/reference/` (original intent, not status). A disagreement is a documentation bug: report it and fix the record (§6).

## 5. Conventions used by every doc

**Status truth tags.** Every capability, endpoint, screen or behaviour carries one:

- `built · verified` — exists on disk and has proof; the proof is named (test, command, measurement, inspected page).
- `built · unverified` — exists on disk but is not proven, or is partly stubbed; the gap is stated.
- `planned` — does not exist yet.

A tag is never upgraded without new proof. A `planned` thing is never described as working.

**IDs.**

- `R1`–`R9` — the standing rules of the build method (`docs/00-how-we-build.md` §6).
- `INV-<AREA>-<n>` — invariants a system must never violate (defined in the layer docs).
- `AG-<n>` — anti-goals (`docs/01-aim.md` §7).
- `P1`–`P10` — the non-negotiable product principles (`docs/01-aim.md` §6).
- `D1`–`D15` — decisions already on the record in `platform/docs/ARCHITECTURE.md` §2; `D16`+ live in `docs/17-decisions.md`.
- `OD-<n>` — open decisions for the owner, registered in `docs/17-decisions.md` (OD-1–OD-130, all open as of 2026-12-26). They are stated where they arise and are never silently decided.

**References are file paths from the repository root.** No doc depends on "as discussed" or "see above": each doc opens with an orientation block written for a reader with zero history, and each numbered section is a unit that can be pasted on its own.

**Word usage** follows `docs/03-vocabulary.md` — one concept, one word, in docs, code, API and UI copy.

**The sentence test.** Every sentence in these docs is a domain truth, an invariant, a requirement with its why, or a proof recipe — never a pre-answered design decision. If a sentence could be said about any SaaS product, it is not a ShipYards truth: cut it, or put the real question in *Open decisions*. (Why: `docs/00-how-we-build.md` §3.)

## 6. How these docs stay alive

- Docs are updated as decisions are made and as work lands — not saved up. Consequential decisions go to `docs/17-decisions.md`; every verified increment gets an entry in `docs/18-build-log.md`; a status tag changes when its proof changes.
- If the build proves a doc wrong, the doc is corrected in the same increment and the correction is reported.
- Open decisions are never silently settled in code. A builder may take a strong default for a *significant* decision when it is genuinely reversible, and records it. *Consequential or irreversible* decisions go to the owner first.
- The owner's answers to open decisions are recorded once in `docs/17-decisions.md`; then the affected layer docs are updated to match.
- `docs/reference/` is never edited — it is the original intent in its original voice. When the product deliberately departs from it, the departure is recorded as a decision and noted in the layer doc.

## 7. Handing a slice to a fresh agent

A fresh agent knows nothing about ShipYards except what it is given. When the owner says **"give me the prompt for X"**, the prompt is self-contained and contains, in order:

1. **Context** — what ShipYards is in a few lines, and the repository root it works in.
2. **The slice** — goal, in scope, out of scope.
3. **Read first** — the exact doc paths and code paths.
4. **Constraints** — the invariants, anti-goals and standing rules that bind it.
5. **Definition of done** — what must be true, and the proof required.
6. **Decision rights** — what it decides alone, what it records, what it must ask.
7. **Report** — the fixed report format (`docs/00-how-we-build.md` §4.5) and what to record.

A pasted prompt is only as good as its inputs: the fresh agent still needs read/write access to the repository, and it is held to the same loop, review and honest reporting as every builder (`docs/00-how-we-build.md`). If a pasted section is missing something it needs, the agent reads the referenced file — it does not guess.
