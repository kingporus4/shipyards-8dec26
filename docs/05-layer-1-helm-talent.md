# 05 — Layer 1 · Helm: Identity & Talent

> **Orientation.** *Who people are in ShipYards, how they sign in, how organizations and roles work, what each role may do — and the target for evidence-led talent discovery and hiring.* **Built and verified today:** accounts, sessions, organizations, memberships, passwords, the role hierarchy and the permission checks every other module calls. **Planned:** talent profiles, portfolio and contribution evidence, verification, hiring workflow, per-project scoping, expiring and guest access, separate agent identities.
>
> Read after `docs/02-product.md` and `docs/04-system.md`; words and wire values: `docs/03-vocabulary.md` §6–§7. System rules every layer obeys: `docs/04-system.md` §3, §6. Code-level record: `platform/docs/ARCHITECTURE.md` (D4, D5, D15). Original intent: `docs/reference/vision.md` §7, §12.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — objects and rules
5. What exists today — API and behaviours
6. Target shape — identity, access and talent
7. Quality bar and anti-goals
8. Boundaries and contracts
9. How we prove it
10. Open decisions
11. Tensions and risks

## 1. Purpose

Everything in ShipYards hangs off identity: an Organization owns everything, a user reaches it only through a membership with a role, and every other module asks Helm "may this user do this here?". This doc records what that layer guarantees today, how it is verified, and what it must become when the talent layer is built.

## 2. Who and the job

- **A builder or reviewer touching any module** — knows which role check the route needs and which helper to call (`assertOrgRole`, `assertYardAccess`), without re-reading Helm.
- **A builder of the talent layer** — sees what identity primitives exist, what they deliberately do not cover, and the target capabilities.
- **A fresh agent** — learns the roles, the permission matrix and the account rules without reading the module.

## 3. Domain truths and invariants

### 3.1 Truths

- **A user is a person account. A membership is the link between a user and one organization, carrying one role.** One person may belong to several organizations with different roles. There is no global role.
- **Roles are a strict hierarchy per organization:** `owner > admin > supervisor > builder > reviewer`. Every existing check is "at least this role". There are no per-Yard roles and no per-object grants today.
- **The owner is the founder.** In product language: Founder = `owner`, Supervisor = `supervisor`, Builder = `builder`, Reviewer = `reviewer`; `admin` has no separate product name. Wire values are always the role words above.
- **A session is an opaque, revocable, expiring bearer token.** The server stores only its hash; the raw token exists only in the response that created it.
- **Credentials are never stored recoverably.** Passwords are salted scrypt hashes; the server cannot tell a user their password.
- **Identity checks come before data.** A request for an organization the caller does not belong to fails before any object is read; a non-existent organization or Yard answers `404`, not `403`.
- **Talent is earned evidence, not claims** (planned): the vision's premise is that ability is shown by what a person built and maintained, with AI assistance a normal part of the craft. No credential, employer or follower count stands in for evidence, and no AI use counts against a builder.
- **Every talent signal carries its provenance** — verified or self-reported, with its source and confidence (planned).

### 3.2 Invariants

Each invariant names where it is enforced and its proof. The first group is built and verified; the second is the bar for the talent layer when it is built.

**Built**

- **INV-HELM-1 — Sessions.** A request is authenticated only by a bearer token whose SHA-256 hash matches a session row that is not revoked and not expired. The raw token is never stored. An invalid, expired or revoked token is `401`.
  *Enforced by:* `sessions` table, `findSession`, the shared request pipeline. *Tests:* `helm.test.ts` (login → `/me` → logout lifecycle).
- **INV-HELM-2 — Passwords.** Stored only as `scrypt$N$r$p$salt$key` (N=16384, r=8, p=1, 64-byte key, 16-byte random salt). Verification is constant-time. Login runs scrypt even for unknown emails, so response time does not reveal whether an account exists.
  *Enforced by:* `platform/src/modules/helm/passwords.ts`, `loginUser`. *Tests:* `helm.test.ts` (weak password rejected, wrong credentials → `401 invalid_credentials`).
- **INV-HELM-3 — Emails are unique case-insensitively.** `users` has a unique index on `lower(email)`; emails are normalised (trim, lowercase) on register, login and member add. A duplicate registration answers `409 email_taken`.
  *Enforced by:* `users_email_lower_uq`. *Tests:* `helm.test.ts`.
- **INV-HELM-4 — An organization always has an owner.** Creating an organization makes the creator its first `owner`. Demoting an owner when only one remains answers `422 last_owner`.
  *Enforced by:* `createOrganization`, `upsertMember`. *Tests:* `helm.test.ts` (last-owner guard).
- **INV-HELM-5 — No member changes their own role.** A member attempting to change their own role answers `422 cannot_change_own_role`.
  *Enforced by:* `upsertMember`. *Tests:* `helm.test.ts` (self-role guard).
- **INV-HELM-6 — Server-side role checks.** Every route that touches an organization's data checks the caller's membership in *that* organization against a minimum role before reading or writing. Non-members get `403`; roles below the requirement get `403`; a missing organization or object gets `404`. Handlers never read auth from raw headers.
  *Enforced by:* `assertOrgRole` (Helm), `assertYardAccess` (Keel, which resolves Yard → organization → membership), per-route declarations. *Tests:* `helm.test.ts`, `keel.test.ts` (reviewers read but cannot mutate, outsiders rejected), `foundry.test.ts`, `logbook.test.ts` (organization Logbook: reviewer+ reads, outsider `403`), `spine.test.ts`.
- **INV-HELM-7 — Membership changes are admin+ and recorded.** Adding a member or changing a role requires `admin` or higher and writes `organization.member_added` or `organization.member_role_changed` in the same transaction.
  *Enforced by:* `upsertMember`. *Tests:* `helm.test.ts` (membership RBAC).
- **INV-HELM-8 — Unknown input is rejected.** All request bodies pass strict schemas; unknown fields fail with `400 validation_failed`, never silently ignored.
  *Enforced by:* strict objects in `platform/src/modules/helm/routes.ts`. *Tests:* `helm.test.ts`, `spine.test.ts`.

**Target — the bar when built**

- **INV-HELM-9 — Every verification claim is attributable.** A talent signal marked verified links to the evidence that verified it (source, method, time, confidence); anything not verified is displayed as self-reported.
- **INV-HELM-10 — Access can be narrower than organization-wide.** Scoped access (project/repository level), expiring access, and separate deploy / merge / secret-management permissions are enforced server-side, not just hidden in the interface.
- **INV-HELM-11 — Agent identities are distinct.** An agent acting on a Yard is an identifiable actor with its own scoped credentials and permissions — never a human's session reused silently.
- **INV-HELM-12 — No ranking by popularity.** Talent discovery orders by capability evidence and relevance; followers, stars or raw activity are never sole ranking inputs. Copied portfolios and disputed claims have a correction path.

## 4. What exists today — objects and rules

### 4.1 Objects

| Object | Table | Fields (as exposed) | Rules |
|---|---|---|---|
| **User** | `users` | `id`, `email`, `name`, `createdAt` | Unique on `lower(email)`; password hash never exposed |
| **Session** | `sessions` | created by auth endpoints → `token`, `tokenType` (`Bearer`), `expiresAt` | Token 32 random bytes (base64url); stored as SHA-256 hex; `expires_at`; `revoked_at` on logout |
| **Organization** | `organizations` | `id`, `name`, `slug`, `createdBy`, `createdAt` | Globally unique slug (3–48 chars, lowercase letters, digits, single hyphens, no `--`) |
| **Membership** | `memberships` | `userId`, `email`, `name`, `role`, `joinedAt` | Primary key (`org_id`, `user_id`); role ∈ `owner · admin · supervisor · builder · reviewer` |

Not in the schema: profiles, avatars, password-reset tokens, email verification, invitations, guests, expiry on memberships, per-Yard roles, agent identities.

### 4.2 The permission matrix as enforced

| Action | Minimum role |
|---|---|
| Read anything in the organization (members, Yards, Deliverables, evidence, approvals, runs, Logbook) | `reviewer` |
| Create Yards; create or edit Deliverables; change Deliverable status; complete stages; record evidence checks; start agent runs | `builder` |
| Decide approvals | `supervisor` — and never one's own request unless `owner`/`admin` |
| Add members and change roles | `admin` |
| Anything an owner alone could do that the above does not name | none exists today beyond holding ownership; the `last_owner` guard protects the final owner |

Notes on the built behaviour:

- A role check is "at least": every higher role can do everything a lower one can.
- Any `admin` or `owner` can assign any role to another member, including `owner`. Granting ownership is *not* owner-only today (see §10).
- Registration and sign-in are the only unauthenticated endpoints besides `/api/health` and `/api/v1/meta`.

### 4.3 Where roles are checked

| Module | Helper | Scope |
|---|---|---|
| Helm | `assertOrgRole(db, orgId, userId, min)` | organization |
| Keel | `assertYardAccess(db, yardId, userId, min)` — resolves Yard → organization → membership | Yard |
| Foundry | `assertYardAccess` for runs; `assertOrgRole` for approvals list and decisions | Yard / organization |
| Evidence | `assertYardAccess` for checks and list | Yard |
| Logbook | `assertYardAccess(…, 'reviewer')` for the Yard Logbook; `assertOrgRole(…, 'reviewer')` for the organization Logbook (M2.2, `OD-37`) | Yard / organization |

`assertOrgRole` returns the caller's role; the only callers that branch on the role are the self-decision guard in Foundry and the self-role guard in Helm.

## 5. What exists today — API and behaviours

| Method & path | Auth | Who | Body → response | Refusals | Event |
|---|---|---|---|---|---|
| `POST /api/v1/auth/register` | public | — | `{email, name, password}` → `201 {user, token, tokenType:"Bearer", expiresAt}` | `400 validation_failed` (password 8–200, name 1–120, email format), `409 email_taken`, `429 rate_limited` | none |
| `POST /api/v1/auth/login` | public | — | `{email, password}` → `200` same shape | `401 invalid_credentials`, `429 rate_limited` | none |
| `POST /api/v1/auth/logout` | bearer | any user | — → `{ok:true}`; revokes the current session | `401` | none |
| `GET /api/v1/me` | bearer | any user | — → `{user, organizations:[{…org, role}]}` | `401` | none |
| `POST /api/v1/orgs` | bearer | any user | `{name, slug}` → `201 {organization}`; caller becomes `owner` | `400 invalid_request` bad slug, `409 slug_taken` | `organization.created` |
| `GET /api/v1/orgs/:orgId/members` | bearer | reviewer+ | — → `{members}` oldest first | `403`, `404` | none |
| `POST /api/v1/orgs/:orgId/members` | bearer | admin+ | `{email, role}` → `201 {member, change:"added"}` or `200 {member, change:"role_changed"\|"unchanged"}` | `403`, `404` no account for that email, `422 cannot_change_own_role`, `422 last_owner`, `400 validation_failed` bad role | `organization.member_added` / `organization.member_role_changed` |

Behaviours worth knowing:

- **Rate limiting:** register and login share one in-memory fixed-window bucket per IP (default 30/min, `AUTH_RATE_LIMIT_PER_MIN`); refusal is `429 rate_limited` with `Retry-After`.
- **Session lifetime:** `SESSION_TTL_DAYS`, default 30 days. Logout revokes only the session used for the call. There is no "sign out everywhere", no session list, no cleanup job for expired rows.
- **Idempotency:** `POST /orgs` honours `Idempotency-Key` (as do Yard, Deliverable creation) — retries return the original response.
- **Member add is an upsert:** adding by email requires the person to have registered already; the response's `change` says what happened. `unchanged` writes no event.
- **No Logbook events for accounts:** sign-up, sign-in, sign-out are not in the Logbook (events are organization-scoped: Yard events are read in the Yard Logbook, and every event, including organization-level ones, in the organization Logbook — M2.2).
- **Interface:** `web/` contains sign-in, register, onboarding and members screens (`built · unverified`, frozen).

## 6. Target shape — identity, access and talent

### 6.1 Access model (vision §12)

The built model is organization-wide roles only. The target adds, in this order of dependency:

- **Project- and repository-level scoping** — a contributor sees only the Yards and repositories needed for their work (depends on repository connections in layer 5).
- **Separate permissions** beyond the hierarchy: read, propose, edit, merge, deploy, administer, manage secrets — assigned independently where the risk requires it.
- **Temporary access and expiration** for external collaborators; the vision's **guest** role (`reserved`).
- **Agent identities distinct from human identities**, each with individually scoped credentials (with Foundry).
- **Approval gates** for production releases, data deletion, permission changes and sensitive operations (with Foundry's Approval Gate and layers 5–6).
- **Explicit data controls:** retention, export and deletion; tenant isolation of project data; no silent reuse of one customer's data for another (with `docs/14-data-security.md`).

### 6.2 Talent — the evidence layer (vision §7)

Nothing here is built. What the product must offer:

**Profile and portfolio.** Skills, domains, preferred work, tools and collaboration preferences · project portfolio (applications, demos, repositories, documentation, deployment links) · contribution evidence (commits, pull requests, issues, ownership evidence, project-specific responsibilities) · the execution story (problem, the person's role, technical decisions, AI tools used, what they personally validated) · quality evidence (tests, documentation, security practice, performance, maintenance history) · structured references with safeguards against abuse.

**Verification — how a signal becomes verified.**

| Step | What happens | What it must leave behind |
|---|---|---|
| 1 | Contributor connects a source-control account with explicit permission | A recorded connection with scopes |
| 2 | Contributor selects projects and explains their role — ownership is never inferred from repository visibility alone | The contributor's own statement, labelled self-reported |
| 3 | Contribution evidence is inspected (pull requests, commits, releases, tests, history) | Verified facts linked to their source, with dates and confidence |
| 4 | Where appropriate, a practical work sample or structured task relevant to the role | A recorded work sample and its evaluation |
| 5 | A project owner or collaborator confirms responsibilities | A confirmation attributed to a named source, with confidence |

**Fair evaluation of the AI-era builder.** Focus on problem-solving, specification quality, context management, architecture, debugging, critical review of AI outputs, testing, security awareness, ability to maintain. A builder can explain what the AI produced, what they changed, and how they established it works. Using AI never counts against a builder.

**Hiring workflow.** Founder describes the work → recommendations from capability evidence, relevance, availability, collaboration signals → founder reviews portfolios and evidence, shortlists or invites to a work sample → parties agree scope, responsibilities, acceptance criteria, access, communication → the founder adds the contributor to the appropriate Yard with the minimum access → the work becomes part of the project's documented history, subject to privacy and permissions.

**Trust and abuse prevention.** Verified facts distinguished from self-reported claims · detection of copied portfolios, fabricated ownership, misleading contribution claims · a dispute and correction process · never ranking by popularity, followers or raw activity · configurable profile visibility and connected-account permissions.

**Relationship boundary.** Talent *discovery* across companies is EarlyBirdHire's domain; ShipYards is where the selected contributor works (see `docs/02-product.md` §5.8).

## 7. Quality bar and anti-goals

- **Every permission has a refused test.** A role check without a rejected-path test is not done.
- **No privilege path the rules do not name.** Self-role changes, removing the last owner and self-approval are refused server-side; every new rule of this kind needs its own refusal test.
- **Secrets never surface.** Password hashes, session tokens and hashes never appear in responses, logs, events or errors.
- **Errors are specific where the user can act, and generic where they cannot.** Login says only `invalid_credentials`. Registration necessarily reveals that an email is taken.
- **Anti-goals (talent):** no credential-only gate (P1); no AI-usage penalty (T9); no popularity ranking; no surveillance metric (AG-3, AG-4); no unverified claim shown as verified (AG-8); no profile that is a claims-only résumé — every strong claim is attributable or labelled.

## 8. Boundaries and contracts

- **Helm owns:** users, sessions, organizations, memberships, roles, role hierarchy, password hashing, the role-check helper, the auth endpoints.
- **Helm does not own:** work objects (Keel), AI runs and approvals (Foundry), evidence rows (Evidence), events (Logbook). Permission *requirements* are declared by each module's routes and checked with Helm's helpers.
- **Contract other modules depend on:** `assertOrgRole(db, orgId, userId, min)` — returns the caller's role; `404` when the organization does not exist; `403` when the caller is not a member or below `min`. `assertYardAccess(db, yardId, userId, min)` (Keel) implements the same contract for a Yard.
- **Role values are wire values:** `owner`, `admin`, `supervisor`, `builder`, `reviewer`. UI labels are Founder, Admin, Supervisor, Builder, Reviewer — the mapping is fixed in `docs/03-vocabulary.md` §6.
- **What lives elsewhere:** access-model standards belong in `docs/14-data-security.md`; the system-wide rules in `docs/04-system.md`; the talent journey in `docs/02-product.md` §5.5.

## 9. How we prove it

- **Automated:** `platform/tests/helm.test.ts` — 5 tests: register / duplicate email / weak password; login → `/me` → logout lifecycle; organization creation (owner membership, slug rules, idempotency); membership RBAC (add/change roles, self-role guard, last-owner guard, non-member `403`); cookie auth (D16: `HttpOnly` attributes, `Secure` switching, CSRF enforcement, logout clearing, bearer precedence). Cross-layer refusals live in `keel.test.ts`, `foundry.test.ts`, `logbook.test.ts` (organization Logbook read authorization), and the golden path in `spine.test.ts`.
- **Test strategy:** real PostgreSQL, real HTTP, no DB mocks (INV-SYS-2, `docs/04-system.md` §8).
- **DoD for a slice here:** `npm run typecheck`, `npm test`, and — when a measured route changes — `npm run bench`; plus new allowed *and* refused tests for every new rule.
- **When the talent layer is built**, its proof is a hiring walkthrough with real accounts against the real store: a profile, a verified signal traceable to its source, a shortlist, an invitation that leads to a Yard membership with the minimum role; and refusal tests for accessing another organization's profile data or escalating one's own access.

## 10. Open decisions

The register is `docs/17-decisions.md`. None of these may be assumed by a builder:

- **Account lifecycle gaps** — there is no email verification, no password reset, no change-password endpoint, no session list, no "sign out everywhere". Which of these is required before real users exist?
- **Account-level audit** — sign-up/sign-in/sign-out are not in the Logbook. Membership and organization changes do have a home since M2.2: `organization.created`, `organization.member_added` and `organization.member_role_changed` are organization-level events readable through the organization Logbook (`OD-37`). Account security events still have none — does account security get its own audit trail (organization- or platform-scoped)?
- **Who may grant `owner`** — today any admin+ can assign any role, including owner. Should granting ownership be owner-only?
- **Expiring and guest access; per-Yard roles** — how narrow can access get, and does the five-role hierarchy stay as the base?
- **Finer-grained permissions** — the vision names read, propose, edit, merge, deploy, administer, manage-secret. How much of that replaces or extends the hierarchy?
- **Agent identities** — a separate principal type with its own credentials, or a run attribute? (with Foundry)
- **Talent verification standard** — the minimum verification for a profile; which signals are verified vs self-reported by default; the dispute/correction process; visibility defaults; what data may be used for matching.
- **Identity providers** — SSO, directories, OAuth logins: when, and which.

## 11. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Simplicity of a 5-role hierarchy vs least privilege | Organization-wide roles are coarse; a builder sees every Yard in the org | Accepted for now; scoped permissions and per-Yard access are the recorded target (§6.1, INV-HELM-10) |
| Open registration vs account enumeration | Registration reveals an existing email (`409 email_taken`); login does not | Login is timing-equalised and generic; whether registration should stop revealing this is an open question |
| Admin power vs ownership protection | Any admin can promote someone to owner | `last_owner` protects the final owner; owner-only granting is an open decision (§10) |
| No password reset | A founder who forgets a password cannot recover the account | Open (§10); a gap, not a design choice |
| Accounts have no audit trail | Sign-ins/outs are not in the Logbook | Acknowledged; account-level audit is an open decision |
| Evidence vs openness (talent) | Requiring formal proof shuts out capable builders; accepting everything admits fraud | Labelled provenance (verified vs self-reported); AI use never penalised; correction path required (INV-HELM-9, INV-HELM-12) |
| In-memory rate limits | Auth throttling is per process | Documented single-instance limit (`docs/04-system.md` §6); shared store needed before replicas |
| Token theft | A bearer token is usable until expiry or logout | Opaque + hashed + revocable; HTTPS required in deployment; browser cookie transport is `HttpOnly` + CSRF (D16, built on local HTTP in M1.1) |
