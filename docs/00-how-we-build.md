# 00 — How we build

> **Orientation.** This doc is the method: how any contributor (AI agent or human) turns the docs into shipped, proven work, and how the owner stays in control without micro-specifying. It does not describe the product — it describes how the product gets built and proven, and how these docs are written and handed to fresh agents. Applies to every layer and every increment. Status of this doc: operating standard, v1, 2026-12-26. Read it with `docs/01-aim.md` §5–§7 (the bar and anti-goals) and the layer doc for your slice.

## Contents

1. Purpose
2. Who and the job
3. The operating thesis — context-rich, constraint-tight, method-free, evidence-checked
4. The loop — how a slice is built and proven
5. Decision tiers
6. Standing rules
7. Definition of done
8. Prompt-readiness — docs and hand-offs for fresh agents
9. Tensions and failure modes

## 1. Purpose

ShipYards aims at a world-class product (`docs/01-aim.md` §5). World-class outcomes need two things that pull against each other: the builder's full intelligence on *how* to achieve them, and tight constraints on *what must always be true*. This doc states how we hold both at once, and how we keep ourselves honest about whether we did.

What it settles: the rules of every increment — what the docs specify and what they leave to the builder, the loop every slice goes through, how proof works, who decides what, how a report is written, and how a slice is handed to a fresh agent.

## 2. Who and the job

- **The owner** (founder) sets the aim, priorities and the definition of "good enough". Resolves open decisions. Judges taste on the real artifact at checkpoints. The owner does not write the how.
- **The builder** (an AI agent or a human) owns the slice end to end: understands the aim, decides the how, builds it completely, proves it, and reports honestly. The builder brings its strongest judgment; it is not a transcription machine.
- **The reviewer** (a second set of eyes — typically a fresh agent with no attachment to the work) runs an independent, adversarial check against the bar and the invariants. The reviewer is given the standard, not the builder's conclusions.
- **A fresh agent** handed a slice has zero history. Everything it needs must be in the prompt and the docs it is told to read (§8).

## 3. The operating thesis — context-rich, constraint-tight, method-free, evidence-checked

Four words, in this order:

- **Context-rich** — the builder gets the aim, the domain truths, the state of the product and the reasons behind constraints. Context is generous.
- **Constraint-tight** — invariants, anti-goals, the quality bar and the proof recipes are binding and specific.
- **Method-free** — the how is the builder's job, except where correctness requires it (§3.5).
- **Evidence-checked** — no slice is done until its proof exists, and no report claims more than the proof shows.

### 3.1 What the docs specify, what the builder decides, what is recorded after

**Specified before — the builder must respect it:**

- the aim and job of the slice: what it is for, who it serves, what success looks like;
- domain truths and invariants (`INV-…` ids): what must always be true, enforced by the machine where possible;
- anti-goals (`AG-…`): what the product must never become;
- the quality bar: the standard for product, design and engineering;
- proof recipes: how the slice will be proven;
- compatibility constraints already on the record: vocabulary (`docs/03-vocabulary.md`), the error envelope, the auth scheme, the concurrency and idempotency rules;
- status truth: what exists today.

**Left free — the builder decides:**

- layout, visual composition, wording of UI copy, motion, and interaction choices within the design system's direction;
- component boundaries, state management, data fetching strategy, file and module names;
- internal structure, schema details, query strategies, indexing, caching;
- library choices within established constraints;
- test structure and names;
- every other "how" where the builder can find a better answer than the planner could have imagined.

**Recorded after — once chosen, others must respect it:**

- a new or changed API contract others will consume (endpoint, payloads, status codes);
- the data model: tables, columns, constraints, migrations;
- auth and permission boundaries, role rules;
- design tokens and the visual identity primitives;
- the canonical meaning of a term (a term changes only by decision);
- external integration behaviour others depend on;
- anything a future builder would need to know in order not to break it.

These go into `docs/17-decisions.md` as `D<n>` when significant (see §5). Leave-free does not mean decide-and-forget: a builder who shapes something cross-cutting writes it down.

### 3.2 Why not micro-plan

Over-specification — writing the how into the doc — fails in five predictable ways:

1. **It caps the outcome at the planner's imagination.** Every written "how" excludes every better answer nobody had thought of yet. The builder who has read the code for a day knows more than the planner who wrote before the code existed.
2. **It turns judgment into transcription.** A builder following a step-by-step answer stops asking whether the answer is right. The intelligence the work is paying for is switched off.
3. **It creates contradictions.** A pre-written design predicts details the code will contradict. When the doc and reality disagree, someone has to guess which one wins.
4. **It predicts the artifact instead of looking at it.** No document can say how a screen actually renders, how a flow feels, or where a test fails against a real browser. Quality comes from inspecting the real thing.
5. **It removes ownership.** "The doc said to do it this way" is no defence when it turns out wrong. The builder who decided is the one who can see it is wrong and fix it.

### 3.3 Why not under-specify

With no constraints, a model regresses to the average of what it has seen. That average is the generic SaaS template: the dashboard grid, the marketing words that could sell anything, the happy-path screen, the feature that demonstrates rather than works. This is the "AI-generated feeling" — not a styling problem, but the absence of domain truth.

Concretely: without the domain truth *evidence over credentials*, a sign-up screen invites everyone with a résumé form. With it, the product asks what has been built and what can be verified. The builder cannot infer ShipYards' truths from training data; the docs supply them.

So the docs carry: domain truths, invariants (hard and mechanical), the bar, the anti-goals, and how to prove a slice. These are the things a generic model cannot invent for itself.

### 3.4 The line test

For every sentence in a doc, a prompt, or a comment:

> **"Is this an invariant or a requirement, or am I predicting an answer the builder should find?"**

- Domain truth, invariant, requirement with its why, proof recipe → keep it.
- Could appear in any SaaS product → cut it, or dig for the ShipYards truth underneath it.
- A choice the builder is better placed to make → leave it free; if significant it gets recorded after (§3.1); if it is a genuine product question for the owner it goes into *Open decisions* (`OD-<n>`).

### 3.5 Where "method-free" stops: creative free, correctness rigid

"Leave the how open" is only safe inside a tight enforcement loop. The split:

**Creative — the builder's judgment:**

- visual direction and composition within the design system's identity, layout, copy voice, motion, interaction design;
- component and state architecture, data fetching approach, module and file structure;
- internal design of services, schema details, query strategy, library choices within constraints;
- the shape of new resources and the wording of things that change no behaviour.

**Rigid — mechanically checked, never "a style choice":**

- **Authorization and permission boundaries** — enforced on the server for every route and every object; the screen is never the guard.
- **Tenancy isolation** — data of one organization is never visible to another.
- **Validation** at every boundary, with unknown input rejected.
- **Transactional integrity** — a mutation and its record (Logbook, idempotency, linked rows) commit together or not at all.
- **Invariants and state machines** — lifecycle rules, the Verification Gate, the Approval Gate; the server refuses what is not allowed.
- **Error paths** — real errors surfaced honestly; no silent swallow; no fake success; failures leave no half-written state.
- **Edge cases and concurrency** — duplicate requests, stale versions, repeated decisions, empty and boundary inputs.
- **No mock or placeholder data presented as real**; temporary scaffolding is named as such.
- **Accessibility** — keyboard operability, visible focus, labels, contrast, semantics.
- **Interaction states** — loading, empty, error, disabled, success on every important flow; not hidden behind a happy first screen.
- **No secrets** in source code, logs, prompts or agent-visible context unless access is necessary and scoped.

Method-free never applies to this list. Proof of this list is part of every slice's evidence (§4.1). Full statements: `docs/14-data-security.md` and `docs/15-quality-verification.md`; the layer docs and `platform/docs/ARCHITECTURE.md` §5 hold the invariants that exist.

### 3.6 The honest limit: process guarantees honesty, not taste

Say it plainly so nobody pretends otherwise.

- The process **can** guarantee: invariants hold, claims are backed by evidence, failures are reported honestly, decisions are recorded, regressions are caught.
- The process **cannot** guarantee taste. Taste is not a checklist; it is formed by iterating on the real artifact against real reactions.

That is why owner checkpoints (§4.4) exist: the owner looks at the real thing and says "no, this is not good enough" or "yes, this is it". A builder without taste is not rescued by the process — but the process stops it from shipping the failure silently, and the checkpoint is where it gets corrected. Do not use "the process passed" as a defence against the owner's judgment on the artifact.

## 4. The loop — how a slice is built and proven

The unit of work is a **vertical slice**: a complete path through every layer it touches that delivers something real and can be proven end to end — never a horizontal layer that is only "done" once something else is finished. *"A founder can open a Yard and see its Momentum"* is a slice (UI + API + data + Logbook, proven by doing it). *"Write the service layer"* is not.

### 4.0 The eight steps

1. **Read — orient.** The slice's doc (starting from its orientation block), `docs/03-vocabulary.md`, the standing rules here, and the code you are about to touch. Check the layer doc's status tags and `docs/18-build-log.md` to know what already exists. Never start from zero, and never trust memory over the repository.
2. **Choose the slice.** The smallest complete slice that delivers real value and can be proven. Cut anything that does not serve it; record opportunities instead of folding them in (`R9`).
3. **Decide.** Apply §5. Routine → decide alone. Significant → choose a strong default, say why, record it. Consequential or irreversible → stop and ask the owner before doing it.
4. **Build.** Complete and coherent, including the unhappy paths. Nothing temporary, fake or half-built is left visible as if finished; scaffolding that is genuinely needed is named in the report (`R6`).
5. **Prove.** Run the proof recipes: tests that would fail if the invariant broke (allowed *and* rejected paths), typecheck, the real user journey in a real browser for anything visible, measured numbers for anything claimed. "It compiles" and "the code looks right" are not proof. If a proof cannot be run, say so and tag the work `built · unverified`.
6. **Independent review.** Someone other than the builder, against the bar — §4.3.
7. **Report.** Fixed format — §4.5. Facts only; every adjective has a "Verified" line behind it.
8. **Record.** Build-log entry; decisions for significant choices; docs corrected; status tags updated; open decisions the owner answered recorded once.

### 4.1 Evidence-per-slice

- A slice is done when its **proof exists**, not when its code exists.
- The proof is named: the command and its result, the test and the invariant it proves, the page inspected and what was seen, the measurement and the target it was compared against.
- Evidence is something that ran or something that was inspected — never a claim about what the code should do.
- If part of the proof is missing, it is reported under *Not verified* and the work stays `built · unverified`.
- **Evidence or it didn't happen.**

### 4.2 What counts as proof

| Claim | Proof |
|---|---|
| An invariant holds | A test that fails if it breaks — allowed path and rejected path — run and passing |
| A screen exists and works | The real page driven in a real browser against the real backend; its loading, empty, error, success states seen |
| A permission boundary holds | A request by a role that must not pass, refused by the server (test evidence, not UI evidence) |
| The code is sound | Typecheck clean; the project's checks run |
| Performance | A measurement compared to a stated target (the platform's `npm run bench` pattern), not an adjective |
| Nothing regressed | The relevant existing tests re-run after the change |

### 4.3 Independent review pass

Every increment gets an adversarial review by someone other than its builder. A fresh agent with no attachment to the work is ideal. The reviewer is given **the bar** (layer doc, invariants, anti-goals, rigid list in §3.5) — not the builder's conclusions.

The reviewer's question is "how could this be wrong, incomplete, dishonest, or generic?" — not "does this look fine?"

Checklist:

1. **Invariants** — does every invariant in the layer doc hold? Is each enforced on the server, not only in the UI?
2. **Rigid correctness** — walk §3.5 item by item.
3. **The bar** — does the slice meet the layer doc's quality bar? Does it violate an anti-goal?
4. **AI-product tells** — placeholder data, happy-path-only flows, copy that could belong to any product, a feature that demonstrates the concept instead of doing the job.
5. **Honesty of the report** — does every claim match something that actually ran or was inspected? Overclaiming means the report is wrong.
6. **Regression** — does existing verified behaviour still hold on the touched paths?

Findings are written and grouped **Blocker** / **Should fix** / **Suggestion**, each with file or line evidence. Blockers are fixed before the owner checkpoint or surfaced openly in the report. A clean review is recorded as "reviewed, no blockers" — because "reviewed clean" and "not reviewed" are different facts.

### 4.4 Owner checkpoints

- The work stops **at the real artifact** for the owner: the running screen, the diff, the numbers, the log — not only a summary of them.
- At a checkpoint the owner does **not** re-verify correctness; that is the review's job. The owner brings what the process cannot supply: is this right for the product? Is it good enough? What should come next?
- The builder brings: the report (§4.5), the review result, and how to look at the artifact. The owner answers **accept / redirect / reject**. A redirect becomes the next slice; when it settles something consequential it is recorded as a decision.
- Nothing consequential or irreversible is done before the checkpoint that asked for it (§5).

### 4.5 The report — fixed format

```
Slice:        <one line — what was built>
Built:        <what exists now; where — files, endpoints, screens>
Verified:     <what was run and the result: tests and counts, typecheck, pages inspected in a browser, measurements vs targets>
Not verified: <what was not proven and why — or "none">
Stubbed:      <anything temporary, fake or injected — named — or "none">
Review:       <independent review result: clean, or findings summary>
Recorded:     <decisions (D-n), build-log entry, docs updated>
For the owner: <judgment calls needed, open decisions reached — or "none">
```

- No adjective that isn't backed by the `Verified` line. "Works", "done", "polished" mean nothing unless the line above shows what was run or seen.
- Unknown is written as unknown. "Not verified" is a normal, honest line — not a failure of nerve.
- The same format is used whether a human or an AI reads it.

## 5. Decision tiers

| Tier | What it covers | What the builder does |
|---|---|---|
| **Routine** | Implementation details: names, file/function/component structure, test layout, internal styling within tokens, copy that changes no behaviour or commitment | Decide alone. Don't ask. No record. |
| **Significant** | Choices another builder will have to respect, or that shape future work: a new endpoint or change to a shipped contract, schema/migration, a new dependency, a design token or primitive, a module boundary or a module taking a new responsibility, swapping an external provider, an architecture-shaping performance trade-off | Weigh the real alternatives; choose a strong default; say why. Record in `docs/17-decisions.md` when another builder would need the reasoning. |
| **Consequential or irreversible** | Destructive data operations or irreversible migrations; production deployments; changes to auth/permission policy; deleting or overwriting existing work (including the prototypes and `web/`); security-sensitive policy; spending or binding an external account (API keys, paid services); changing a canonical term's meaning; retiring or replacing a verified component; anything that changes the product's fundamental direction | **Stop and ask the owner before doing it.** |

**The test:** *"If this turns out wrong, what does undoing it cost, and who notices?"*

- One file, low cost → routine.
- Many files, tests, other layers, a contract → significant.
- Data, people, credentials, money, published commitments, irreversibility → consequential.

## 6. Standing rules

The rules with teeth. When a rule and convenience conflict, the rule wins; when a rule genuinely cannot be met, say so in the report.

- **R1 — Evidence or it didn't happen.** Every "done" carries its proof (§4.1). Compilation is not success; an agent's own claim is not evidence.
- **R2 — The builder never signs off their own slice.** Every increment gets an independent, adversarial review (§4.3) against the bar, not against the builder's description of the work.
- **R3 — Owner checkpoints on the artifact.** Every increment ends at the real artifact for the owner's judgment. Consequential or irreversible choices are asked before, not justified after.
- **R4 — Creative free, correctness rigid.** The how belongs to the builder; the rigid list (§3.5) is mechanically checked and is not a matter of style.
- **R5 — The writing rule.** Every sentence in these docs, in prompts and in comments is a domain truth, an invariant, a requirement with its why, or a proof recipe — never a pre-answered design decision. Open decisions are a first-class section, not a gap to fill with a guess. A sentence that could appear in any SaaS product is not a ShipYards truth.
- **R6 — Status truth.** No unearned tags. No mock or placeholder data presented as real. Temporary scaffolding is named. A `planned` thing is never described as working.
- **R7 — Reality wins; fix the record.** When a doc and verified reality disagree, verified reality wins and the doc is corrected in the same increment (truth order: `docs/README.md` §4). Never obey a doc into a bug; never quietly leave a doc contradicting the code.
- **R8 — Preserve what is verified.** Don't rebuild working parts. Don't break an invariant another layer relies on. When a built behaviour changes, its tests and the decision record change in the same increment.
- **R9 — Stay on the slice.** Discovered improvements are logged as suggestions for the next slice, not folded in unasked. Scope is the owner's call.

## 7. Definition of done

A task is not done because the code exists. Proportional to its risk (a one-line internal fix does not get an auth-system process; an auth change does not get a one-line process), a finished slice satisfies:

1. **Function** — it does what the layer doc says, inside the real product (no parallel fake path).
2. **Rigid correctness** — §3.5 holds; error paths and edge cases were tried, not just imagined.
3. **Permissions** — the server enforces what the UI implies; negative paths tested.
4. **UI** (if it has one) — all interaction states designed and inspected in a real browser; keyboard, focus, labels, contrast; responsive.
5. **Tests** — the invariants it touches are proven on allowed and rejected paths; typecheck clean.
6. **Code quality** — readable by a strong engineer: clear names, logical structure, strong typing, no dead scaffolding, comments only for the non-obvious why.
7. **Verified** — the proof recipe ran; the result is in the report.
8. **Recorded** — build log, decisions, docs and status tags updated.

The full per-area recipes and report rules live in `docs/15-quality-verification.md`; the layer doc and this doc are the standard.

## 8. Prompt-readiness — docs and hand-offs for fresh agents

**The problem this solves.** Any AI loses context over a long project. The owner will hand a slice to a fresh agent that knows nothing about the history. A hand-off that depends on "what we discussed" is already broken.

### 8.1 Rules every doc in this tree obeys

1. **Orientation block** at the top: what ShipYards is (a few lines), what the doc settles, who uses it, what state the product is in.
2. **No assumed context** — no "as discussed", no "see above" as the only source. Cross-references are file paths (`docs/06-layer-2-keel.md` §3); a fact a reader needs is stated where they need it.
3. **Section-sized chunks** — each numbered section is a workable unit: it names its scope, its constraints, its proof and its open questions.
4. **Status tags on every claim about what exists** — so the fresh agent neither rebuilds what exists nor assumes unbuilt things work.
5. **Open decisions stated, not hidden** — the fresh agent must know what it may choose and what it must not assume.
6. **Vocabulary from `docs/03-vocabulary.md` only** — one concept, one word.

### 8.2 The hand-off prompt

Produced on request ("give me the prompt for X"). It is self-contained and contains, in order:

1. **Context** — what ShipYards is and what exists, in a few lines; the repository root.
2. **The slice** — goal; in scope; out of scope.
3. **Read first** — exact doc paths and code paths.
4. **Constraints** — the invariants, anti-goals and standing rules that bind this slice.
5. **Definition of done and proof** — what will be checked and how.
6. **Decision rights** — routine / significant / consequential; where to record.
7. **Report** — the format from §4.5; what to update.

### 8.3 What a prompt cannot replace

Repository access, and the rules themselves. A fresh agent is held to the same loop, the same independent review, and the same honest report. The docs give it memory — not permission to skip proof. If a section it was given is missing something it needs, it reads the referenced file or asks; it does not guess.

## 9. Tensions and failure modes

| Tension | What goes wrong | Response |
|---|---|---|
| Docs vs doing | Writing and polishing docs becomes a substitute for shipping | Docs are context and memory, not a script. A doc is written or amended when it changes what a builder would do. No speculative plans — the unknown is an open decision. |
| Over-specification creep | Every confusion gets answered with "do it this way"; the docs become the planner's ceiling | R5 and the line test (§3.4). When an answer is missing: leave it free, or make it an open decision — never a pre-written design. |
| Verification theatre | Tests that assert nothing; a "review" by the builder; reports full of adjectives | R1, R2, the fixed report format (§4.5); review checklist item 5 checks the report against what actually ran. |
| Taste gap | Clean process, mediocre product | Honest limit (§3.6). Owner checkpoints on the real artifact; redirect early and often. |
| Doc drift | Stale tags; layer docs the code contradicts | R7 truth order; every increment updates the record; a contradiction is treated as a bug. |
| Fresh-agent gaps | A new agent misses unwritten context and fills it with generic instincts | Orientation blocks; the hand-off contract (§8); read the referenced file or ask — never guess. |
| Rubber-stamp review | "Looks good" reviews that catch nothing | The reviewer gets the bar, not the builder's conclusions; findings are written with evidence; a clean review is recorded; a large slice with zero findings is itself suspicious. |
