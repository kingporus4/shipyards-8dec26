# 09 — Layer 5 · Slipway: Build & Delivery

> **Orientation.** *How work turns into running software: repositories, environments, builds, checks, previews and releases — and the context those produce for humans and agents.* **Built and verified today:** two things — the GitHub repository check in the Evidence module (a recorded, read-only snapshot of a public or token-visible repository) and the first Slipway slice (M4.1 — one GitHub repository connected per Yard, its declared files snapshotted and pinned to one commit, read by agent runs at context contract v2). **Planned:** branches and pull requests, environments (development, preview, staging, production), build and test execution with logs, secrets management, release records, and the rest of the agent context layer. **Slipway today is the repository connection only** (`platform/src/modules/slipway/`, table `repository_connections`).
>
> Read after `docs/08-layer-4-foundry.md`. Product-level view: `docs/02-product.md` §5.7. System rules: `docs/04-system.md` §3, §6. Vocabulary: `docs/03-vocabulary.md` (codenames §8). Original intent: `docs/reference/vision.md` §9.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — the GitHub check and the repository connection (M4.1)
5. What does not exist today
6. Target shape
7. Quality bar and anti-goals
8. Boundaries and contracts
9. How we prove it
10. Open decisions
11. Tensions and risks

## 1. Purpose

Work in a Yard is a claim about software. This layer is where the claim meets the code: a Deliverable can point at repositories, branches, pull requests, builds, tests and releases; a change is built, checked and reviewed before it goes anywhere; and every one of those facts is recorded as Evidence and as Logbook events, not held in someone's terminal.

## 2. Who and the job

- **A builder of Slipway** — knows the existing entry points (the GitHub check in Evidence; the M4.1 repository connection and pinned snapshot in `platform/src/modules/slipway/`), what the gate and Foundry read from this layer, and the truths that are not negotiable.
- **A reviewer** — checks that build, test and deployment facts are recorded and verifiable, that secrets never leak into records, and that nothing claims a check that did not run.
- **A fresh agent** — learns what "checked repository" means today and what a release will have to carry.

## 3. Domain truths and invariants

### 3.1 Truths

- **Every fact this layer records is about a specific commit or artifact.** A build, test run or release without a commit (or artifact digest) is not a record — it cannot be trusted or repeated.
- **Results are snapshots, observations taken at a time.** A GitHub check says what the repository looked like when it was checked; a test run says what passed at that commit. Nothing in this layer is a live mirror.
- **A failing check is still a result.** Not-found, rate-limited or error checks are recorded with their status; only malformed input is refused before recording.
- **Secrets are not evidence.** Build logs are readable by the Yard — they must never contain tokens, keys or environment values; secrets are write-only and referenced, never echoed.
- **The GitHub check and the Yard's pinned repository snapshot (M4.1) are the only sources of code facts today, and seeing a commit never proves a Deliverable met its Definition of Done.** The check is Yard-level Evidence with no `deliverable_id` and never satisfies the Verification Gate; the snapshot is context, not evidence — runs read it and record its version in their context manifest, and it never gates.
- **Agents read this layer.** The context layer (versions of requirements, code, decisions, tests) is a Slipway responsibility — Foundry's repository-reading runs consume the pinned snapshot at the commit recorded on their run row (M4.1, `OD-56`).

### 3.2 Invariants

- **INV-SLIPWAY-1 — Identity before record.** Every future build, test run, preview and release record carries organization, Yard, source (repository + commit SHA), and artifact identity where one exists. *A standing review rule* — no build, test, preview or release records exist yet; the repository connection snapshot is pinned to a commit SHA (M4.1).
- **INV-SLIPWAY-2 — Observations are recorded honestly.** A check is recorded with the status it observed (`live`, `not_found`, `rate_limited`, `error`), including when it is not `live`; malformed repository input is refused (`400 invalid_repo`) and never recorded. *Built in the Evidence module* — `POST /yards/:yardId/evidence/github-check`. *Tests:* `evidence.test.ts` (invalid slug 400 never recorded; a 404 is still recorded `not_found`).
- **INV-SLIPWAY-3 — Findings are Evidence.** Anything this layer produces that Keel's gate could ever read enters as an Evidence row of a new kind — never as a status change on a Deliverable. The gate's acceptance of any new kind is a Keel decision (`docs/06-layer-2-keel.md` §11).
  *Enforced today* by the Evidence module's shape (`kind`, `source`, `external_ref`, `summary`, `deliverable_id`); *target* for build/test/release kinds.
- **INV-SLIPWAY-4 — No secrets in records.** Secrets and environment values never appear in Logbook events, Evidence summaries, run context, build logs or error responses. *Built for M4.1* — the GitHub token is server-side only and never returned or logged (`slipway/service.ts`), and run context is redacted while the stored snapshot stays raw (`docs/14-data-security.md`); build logs target.
- **INV-SLIPWAY-5 — Outbound calls follow the system rule.** External calls (GitHub, CI providers, package registries) use fixed base URLs, fixed headers, a short timeout, and happen outside any transaction so no lock is held across the network. *Built* for GitHub (`evidence/github.ts`, 8000 ms timeout; commits 6000 ms best-effort; file contents at the pinned commit in M4.1, 8000 ms; optional `GITHUB_TOKEN`).
- **INV-SLIPWAY-6 — Delivery actions are events.** Connecting a repository, starting a build, opening a preview, promoting a release are Logbook facts with an actor (user, and agent slug when an agent acted), in the same transaction as the state change; production promotion requires an approval. *Built for connect and disconnect* — `repository.connected` and `repository.disconnected`, same transaction (M4.1); builds, previews and releases target.
- **INV-SLIPWAY-7 — Connection scopes are explicit.** A repository connection carries the organization, the Yard and the access it was granted; nothing in the Yard reaches a repository that was not connected to it. *Built* — a per-Yard connection carries the organization, the Yard, the repo and the declared read paths (M4.1); nothing in the Yard reaches a repository that was not connected to it (`404 repository_not_connected`); reads use the public API or the server's `GITHUB_TOKEN` only.
- **INV-SLIPWAY-8 — Reads are rate-limited and role-gated.** Triggering a GitHub check needs `builder`+ in the Yard's organization and is limited to 30 checks/min per user (`429 rate_limited` with `Retry-After`); reading evidence needs `reviewer`+. *Built and tested* (`evidence.test.ts` — reviewer cannot trigger checks; `slipway-repository.test.ts` — repository connect/disconnect need `admin`+ and are limited to 30/min per user in bucket `repository-connect`; repository reads need `reviewer`+ and are tenancy-scoped).
- **INV-SLIPWAY-9 — Agents' code faces the same controls.** AI-generated work enters the same diff inspection, tests, static analysis, dependency checks, review and acceptance criteria as human work — no path exists for a change to skip them. *Target.*

## 4. What exists today — the GitHub check and the repository connection (M4.1)

### 4.1 The GitHub repository check (Evidence module)

Lives in the **Evidence** module (`platform/src/modules/evidence/github.ts` + `service.ts`); it belongs to this layer's story.

**Endpoint.** `POST /api/v1/yards/:yardId/evidence/github-check` — `builder+`, rate limit 30/min per user (bucket `github-check`), body `{repo}` (3–200 chars).

- `repo` is parsed as a GitHub slug (`owner/name`, segments `^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$`, no `.` or `..`, no `..` inside a segment) or a URL whose host is `github.com` or `www.github.com` (`.git` suffix, query, fragment and extra path segments are ignored). Invalid → `400 invalid_repo`, nothing recorded, no fetch.
- Fetch runs **outside the transaction** against `https://api.github.com/repos/{slug}` (`Accept: application/vnd.github+json`, `User-Agent: ShipYards-Platform`, optional `Authorization: Bearer $GITHUB_TOKEN`, 8000 ms), then a best-effort `…/commits?per_page=1` (6000 ms).
- Mapping: 404 → `not_found`; 403/429 → `rate_limited`; invalid input → `invalid_repo`; anything else → `error`; success → `live`.

**Normalized snapshot** (stored as the Evidence row's `summary`):

`ok`, `status`, `repo` (`owner/name`), `htmlUrl`, `defaultBranch`, `stars`, `openIssues`, `isPrivate`, `pushedAt`, `latestCommit` (`sha`, `shortSha`, `message`, `author`, `date`, `url`) when available, `message` (`Live on <branch> · <shortSha>` or the non-live reason), `checkedAt`.

**What is recorded:**

| Field | Value |
|---|---|
| kind | `github_repo` |
| source | `github` |
| external_ref | the repository slug |
| url | `htmlUrl` when live |
| deliverable_id | `null` — **Yard-level; never satisfies the Verification Gate** |
| Logbook event | `evidence.github_checked` `{repo, ok, status}` |

Response: `201 {evidence, status}` — including when `status` is `not_found`, `rate_limited` or `error`. Reading back: `GET /api/v1/yards/:yardId/evidence` (`reviewer`+, newest first, default 50, max 100).

**What the check is not:** it does not clone, fetch file contents, read branches beyond the default branch's latest commit, verify build or test outcomes, or attach to a Deliverable.

Tests: `platform/tests/evidence.test.ts` (6 tests) — slug parsing and normalization; invalid slug is `400` and never recorded; a live check records evidence and a logbook event; a 404 is still recorded as `not_found`; the list returns newest first and the Logbook holds the `github_checked` events; a reviewer cannot trigger a check.

### 4.2 Repository connection and read context (M4.1 — OD-49, OD-50, OD-56, OD-58)

**Built and verified locally (2026-12-31, slice M4.1; self-built — independent review due; `OD-49`, `OD-50`, `OD-56`, `OD-58` are builder defaults, owner may redirect).** Module `platform/src/modules/slipway/` (`service.ts`, `routes.ts`); migration `0014_slipway_repository.sql` adds `repository_connections`; the GitHub client in `platform/src/modules/evidence/github.ts` gains `getFileContents(repoSlug, path, ref)`.

Four routes (81 → 85):

| Route | Who | Behaviour |
|---|---|---|
| `GET /api/v1/yards/:yardId/repository` | `reviewer`+ | The Yard's active connection or `null`: provider `github`, `repo`, `htmlUrl`, `defaultBranch`, `isPrivate`, `status`, declared `paths`, pinned `ref` / `refKind` `commit` with commit summary, snapshot `files` (path, sha, bytes, truncated), `missing`, `unread`, `omitted`, `totalBytes`, connected / disconnected by and at. Disconnected rows keep their history but are not returned |
| `GET /api/v1/yards/:yardId/repository/context` | `reviewer`+ | The pinned snapshot plus raw file contents (`files[].content`); `404 repository_not_connected` when no connection is active |
| `POST /api/v1/yards/:yardId/repository` | `admin`+ | Connect `{repo, paths?}`: parses a slug or `https://github.com/owner/repo` URL, resolves the default branch's HEAD commit, reads each declared path **at that commit**, stores the snapshot pinned to that SHA, records `repository.connected`. `paths` omitted → `README.md`; `paths: []` → metadata only. `409 already_connected` while one is active; `400 invalid_repo`; `400 invalid_path` (relative file paths only — no leading slash, no `..`, no backslashes, no spaces); `422 repo_not_found`; `422 repo_unavailable`; `422 yard_archived` |
| `DELETE /api/v1/yards/:yardId/repository` | `admin`+ | Disconnect the active connection: sets `disconnected_at` / `disconnected_by`, keeps the row and snapshot, records `repository.disconnected`; `404 repository_not_connected` when none is active |

Limits: at most 8 declared paths, path length 200, 16 384 B per file (longer files are truncated), 32 768 B per snapshot (later files are `omitted`). A declared path that does not exist at the commit is recorded `missing`; a path that is binary, oversized or errors is recorded `unread` with a status. One active connection per Yard (partial unique index on `(yard_id) WHERE disconnected_at IS NULL`). Connect is rate-limited to 30/min per user (bucket `repository-connect`). A private repository is connectable only when the server's `GITHUB_TOKEN` can read it; the token is sent as an `Authorization: Bearer` header server-side only and never returned or logged (`OD-58`).

**Context contract v2 (`OD-56`).** `CONTEXT_CONTRACT_VERSION = 2` in `platform/src/modules/foundry/context.ts`; six contracts, five of which carry a `repository` source (`audit-deliverable`, `transition-deliverable`, `qa-test-plan`, `security-risk-review`, `documentation-draft`; `draft-deliverable` does not). With a connection the source is `{kind: 'repository', label: 'Repository snapshot', rows, bytes, truncated, refs: [{id: repo, version: <pinned commit SHA>}]}` and `input.context.repository` is `{repo, ref, commit, files, missing, omitted}`; without one it is rows 0, bytes 4, refs `[]`, and `repository: null`. Redaction rules apply to the run context; the stored snapshot is the raw text. Migration 0014 grants the `read:repository` tool scope to the six built-in agents whose default mode is one of the five repository-reading task classes (`deliverable-auditor`, `transition-planner`, `evidence-auditor`, `qa-engineer`, `security-reviewer`, `documentation-engineer`) and to their installs.

**Verified in M4.1:** `platform/tests/slipway-repository.test.ts` (14 tests, fake GitHub); `web/tests/repository.test.ts` (7 tests); bench smoke 31/31; browser walk `docs/evidence/m4-1/` (9 screenshots, 32 checks); full list in `docs/15-quality-verification.md`.

## 5. What does not exist today

- **No GitHub App, OAuth or webhooks; connections are token-based per Yard (M4.1).** One server-wide optional `GITHUB_TOKEN`; one active GitHub repository per Yard (`repository_connections`), connected and disconnected by an `admin`+; disconnected rows keep their history but are not listed.
- **No branches, pull requests, commits-as-objects or review status** beyond the latest-commit summary in the snapshot.
- **No environments** (development, preview, staging, production).
- **No builds, no test runs, no static analysis, no dependency checks, no logs.**
- **No artifacts, releases, previews or promotions.**
- **No secrets or environment-variable management.**
- **Partial context assembly for agents (M4.1):** repository-reading Foundry runs read the pinned repository snapshot at context contract v2; no other Slipway context exists yet (`docs/08-layer-4-foundry.md` §5.1).
- **Slipway today is the repository connection only:** module `platform/src/modules/slipway/`, table `repository_connections`, four routes, two verbs (`repository.connected`, `repository.disconnected`). No branch, pull-request, environment, build, test, secret or release object exists.

## 6. Target shape

### 6.1 Connected development experience (vision §9)

A Deliverable can reference the requirements, documents, repository paths, branches, pull requests, test results and agent runs that belong to it. A developer (or agent) starting work reads that context from the Yard instead of reconstructing it from scattered conversations.

### 6.2 Core development capabilities (vision §9)

| Capability | Target | Status today |
|---|---|---|
| Repository connections with explicit org and project permissions | Connect a repo to a Yard with declared scopes; disconnect; list | `built · verified` (M4.1) — one GitHub repository per Yard, admin connect/disconnect, declared-path snapshot pinned to a commit, `reviewer`+ read, Logbook events |
| Branch and pull-request workflows | Link PRs to Deliverables; show review status and checks | `planned` |
| Development, preview, staging and production environments | Environment objects per Yard/service; previews per change | `planned` |
| Build and test execution | Runs with readable, repeatable logs, tied to a commit | `planned` |
| Secrets and environment-variable management | Role-based access; write-only values; per-environment | `planned` |
| Shared project context for humans and agents | The context contract (`docs/08-layer-4-foundry.md` §8.5) fed by this layer | partly built (M4.1) — contract v2 with the repository source; other sources `planned` |
| Technical documentation, architecture decisions and change history | Documents in the Yard (layer 3) linked to code facts here | `planned` |
| Clear handoff to the next owner | A deliverable shows the commit, branch, PR, check and artifact state for the next person | `planned` |

### 6.3 AI context management (vision §9)

Context assembled from approved project sources — product requirements, code, architecture decisions, issues, API contracts, prior changes, tests, conventions — **scoped** to the task and to the permission of the user or agent, and **version-aware**, so an agent cannot unknowingly act on stale requirements or code. This is what turns Foundry's audit from a checklist check (`docs/08-layer-4-foundry.md` §3.1) into a code-aware one.

### 6.4 Human-in-the-loop (vision §9)

AI-generated code enters normal engineering controls: diff inspection, automated tests, static analysis, dependency checks, review, acceptance criteria. A change must answer: what changed, why, who or which agent did it, and what evidence supports it.

### 6.5 Conceptual objects (names are proposals, not settled)

Repository connection · Branch/PR link · Environment · Build · Test run · Artifact · Release. Each mutating action records a Logbook event; gate-relevant outcomes are recorded as Evidence kinds; releases that reach an environment are going concerns for the hosting layer (`docs/10-layer-6-hosting.md`).

## 7. Quality bar and anti-goals

- **No simulated builds or deploys.** A build record means a build ran and its log can be read again; a release means an artifact was promoted. A dry-run must be labelled as such.
- **Readable, repeatable logs.** The same commit and configuration produce the log and result stored with the run; logs are Yard-readable and scrubbed of secrets.
- **Portability.** The source of a build or release is a commit digest and an artifact digest, not an opaque vendor id alone.
- **AI code gets no shortcut** (INV-SLIPWAY-9).
- **Do not rebuild Git hosting or own cloud infrastructure prematurely** (P9, vision §10): orchestrate existing providers first.
- **Anti-goals:** a code editor or IDE; a CI system that hides provider state; storing secrets in evidence; green checks without an artifact; a repository link that grants more access than was declared.

## 8. Boundaries and contracts

- **Slipway owns (target):** repositories/connections, branches and PR links, environments, builds, test runs, artifacts, releases, secrets and configuration, context assembly for agents.
- **Existing code that is this layer's story:** the GitHub check lives in `platform/src/modules/evidence/` and writes `evidence` rows + `evidence.github_checked` events. It is not moved. `platform/src/modules/slipway/` is the first Slipway module (M4.1): the repository connection routes and snapshot service, reusing the GitHub client in `evidence/github.ts`.
- **Interfaces with other layers:**
  - **Keel** — Deliverables reference Slipway facts (new fields or links); the gate accepts new Evidence kinds only by Keel's decision (`docs/06-layer-2-keel.md` §11).
  - **Foundry** — consumes the context this layer assembles; tools (repo read, run tests) need agent permissions (`docs/08-layer-4-foundry.md` §8.5).
  - **Evidence** — new kinds (`build_result`, `test_run`, `review_status`, `release` are shapes, not settled names) use the existing evidence table with `deliverable_id` set when Deliverable-linked.
  - **Hosting** — deploys artifacts produced here; releases are the handoff.
  - **Logbook** — new verbs per mutating action; new verbs enter `docs/03-vocabulary.md` §7 when built.
  - **Helm** — who may connect a repository, read secrets, or promote (`builder`/`reviewer`/`supervisor` roles).
- **Config today:** `GITHUB_TOKEN` (optional), `https://api.github.com` fixed base.

## 9. How we prove it

- **Today:** `evidence.test.ts` (6 tests) proves the check's parsing, recording, refusals and permissions; `slipway-repository.test.ts` (14 tests, fake GitHub) proves the M4.1 connection — connect/disconnect, pinned ref, declared-path snapshot (`missing` / `unread` / `omitted`, limits, truncation), role and tenancy refusals, one active per Yard, token never leaked, context contract v2 with the repository source (and `null` without a connection), and run rows recording the commit. Live network calls are not made in tests (a fake fetcher is injected).
- **For a new Slipway slice:** fake provider tests for success and every failure path (missing repo, unauthorized, rate limit, timeout); a test that a build/test record carries commit identity; a secrets-leak test that scans logs, events and evidence summaries for the secret value; a rerun test (same commit → comparable record); an allowed+refused permission test for every route; an event-trail test for every mutating action.
- **DoD:** typecheck, tests, bench for measured routes, and a browser walkthrough at the owner checkpoint.
- **Not verified:** a real GitHub call with a token — the walk read the public `expressjs/express` unauthenticated; the private-repo path with a live `GITHUB_TOKEN` is proven only against the fake GitHub (needs `GITHUB_TOKEN` configured).

## 10. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Source-control providers** — **decided `OD-49` (builder default 2026-12-31, M4.1):** GitHub only first behind one client; other providers later. Owner may redirect.
- **Connection model** — **decided `OD-50` (builder default 2026-12-31, M4.1):** token-based per-Yard connection, `admin`+ connect/disconnect, one active per Yard, server `GITHUB_TOKEN` only. Owner may redirect.
- **Build execution** — a ShipYards runner/sandbox vs delegating to external CI (GitHub Actions, etc.) vs both; where logs live; isolation.
- **Test and check kinds the gate accepts** — which new Evidence kinds exist and whether Keel's gate reads any of them (with `docs/06-layer-2-keel.md` §11).
- **First environment** — preview first, or staging first; what a preview is tied to (branch, PR, deliverable).
- **Secrets model** — storage/encryption at rest, write-only semantics, per-environment scope, rotation, who can read metadata.
- **Environment variables vs secrets** — one object or two.
- **Context scope and versions** — **partly decided `OD-56` (builder default 2026-12-31, M4.1):** a declared-path snapshot (≤8 paths, 16 KB per file, 32 KB per snapshot) pinned to one commit SHA, recorded on the run row; which other sources feed agents is open.
- **Reviews vs approvals** — is a code review a Slipway fact, a layer-3 review object, or an approval kind?
- **How PR status and CI status are kept current** — polling vs webhooks; stale-marker rules.
- **Repository visibility** — **decided `OD-58` (builder default 2026-12-31, M4.1):** a private repo is connectable only when the server token can read it; the token is never returned or logged; the check records `isPrivate` and reads with the server token. Owner may redirect.
- **Module codename** — Slipway is the reserved word; confirm its scope covers context assembly or split that out.

## 11. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Repository visibility vs access | Connecting a repo exposes code to the Yard; a server token can read more than the Yard should | Explicit scopes (INV-SLIPWAY-7); a per-Yard connection reads only the declared paths, connect is `admin`+, the server token is never returned (M4.1, OD-50, OD-58); the stored snapshot is raw and the run context is redacted (`docs/14-data-security.md`) |
| Secrets vs observability | Build logs and evidence summaries are the easiest place for a secret to leak | INV-SLIPWAY-4; leak tests in the proof recipe |
| Build execution vs ownership | Owning runners is heavy; delegating to CI makes state opaque | P9 — orchestrate providers first; record commit + artifact identity so records stay portable |
| Context freshness | Agents act on stale requirements or code | Version-aware context is an explicit requirement (§6.3); the repository snapshot is pinned to one commit SHA and recorded in the run's manifest (M4.1, OD-56); re-connecting takes a fresh snapshot |
| Observing vs gating | Adding evidence kinds that the gate reads quickly weakens verification | Gate changes are Keel decisions; GitHub check stays Yard-level and never satisfies the gate |
| Check snapshot drift | The repository changes after the check; the snapshot looks current | `checkedAt` and `pushedAt` recorded; the snapshot is an observation, not a mirror |
| Rate limits and tokens | GitHub API limits; 30/min per user cap | Recorded statuses (`rate_limited`), `Retry-After` handling; provider tokens are server-side only (OD-50, M4.1) |
| Provider lock-in | Slipway shaped around GitHub only | Fixed-outbound client isolated in `evidence/github.ts`; GitHub only first behind it (OD-49, builder default — owner may redirect) |
