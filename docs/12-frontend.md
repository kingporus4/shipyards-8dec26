# 12 — Craft · Frontend: What the Screen Must Do

> **Orientation.** *How the ShipYards web console is built and how any new screen or flow must behave: the stack, the client-side rules that are never bent, what exists in `web/` today, and what a reviewer checks.* **Built:** a complete React console in `web/` covering every built backend route — auth, onboarding, orgs, yards, deliverables, approvals, evidence, logbook, members. **Verified in M1.1 (2026-12-26):** session auth in the browser (register → onboarding/org creation → reload persistence → sign-out → 401 redirect → wrong-password error display → sign-in again) over HttpOnly cookie + CSRF (D16) against the real platform in Chromium; typecheck exits 0. **Not verified:** the rest of the spine screens (Yard, Deliverables, AI draft, Approvals, Evidence, Logbook, Members — slice M1.2), production build, and automated tests (`web/tests` does not exist). The design system (tokens, primitives, accessibility, copy) is `docs/11-design-system.md`; the API it calls is `docs/13-backend-api.md`.
>
> Read after `docs/11-design-system.md`. System rules: `docs/04-system.md` §3, §7. Product flows: `docs/02-product.md` §6. Vocabulary: `docs/03-vocabulary.md`.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — stack and configuration
5. What exists today — routes and the auth gate
6. What exists today — state and data layer
7. What exists today — screens
8. What does not exist today
9. Standard for a new screen or flow
10. Quality bar and anti-goals
11. Boundaries and contracts
12. How we prove it
13. Open decisions
14. Tensions and risks

## 1. Purpose

The backend records the truth. The frontend is where a founder, a builder, a supervisor or a reviewer **sees that truth and acts on it**: sign in, create an organization, open a Yard, draft or edit a Deliverable, ask an agent for a draft, decide an approval, run a repository check, advance a status, read the Logbook.

Its one job: show the server's state honestly and send the user's intent to the server safely. Nothing on screen may claim more than the server confirmed.

## 2. Who and the job

- **A builder of frontend work** — knows the stack, the client rules, the existing screens and the API contract, and builds new slices that fit them.
- **A reviewer** — checks the states of every screen (loading, empty, error, refusal, success), that no business rule lives in the client, and that the accessibility standard holds.
- **A fresh agent** — learns what the console does today, where each screen lives, and what must be proven before calling a screen done.

## 3. Domain truths and invariants

### 3.1 Truths

- **The server is the authority.** Roles, the lifecycle, the Verification Gate, the Approvals and evidence rules are enforced by the backend (`docs/04-system.md` §3). The client mirrors them for experience only.
- **One client-side mirror exists, and it is UX only.** `web/src/lib/describe.ts` `gateStateFor(deliverable, evidence)` computes what the gate *will* say so the screen can show progress. It never enables a transition; the server decides on `POST /deliverables/:id/status` and refuses with a code. A mirror that drifts is a display bug, never a permission.
- **A failed request is shown as a failure.** The message the server sent (its human message and its code) plus the first 8 characters of the request id, with a retry where retrying makes sense. Never "something went wrong", never an empty screen.
- **A mutation is not done until the server answers.** The UI shows the server's response — the returned object, or the error — never an optimistic guess of the new status.
- **The screen speaks the product's vocabulary** (`docs/03-vocabulary.md`, `docs/11-design-system.md` §8): Yard, Deliverable, Approval, Evidence, Logbook, Allocation, owner/admin/supervisor/builder/reviewer.
- **No mock data, ever** (`docs/00-how-we-build.md` §3.5). If a feature has no backend, the screen says it does not exist yet; it does not draw a fake version of it.
- **The session is carried in an `HttpOnly` cookie, protected by CSRF (D16).** Register and sign-in set `sy_session` (`HttpOnly; SameSite=Lax; Path=/`) and a JS-readable `sy_csrf` cookie (HMAC-SHA256 derived from the raw session token). State-changing requests echo `sy_csrf` in `X-CSRF-Token`. No session token is stored in `localStorage` or `sessionStorage`; `web/src/lib/session.ts` removes the legacy `shipyards.session.v1` key on boot.

### 3.2 Invariants

- **INV-FE-1 — The server is the only source of state.** Every list and object on screen came from an API response, or is a field the user is typing. No hard-coded rows, counts, statuses or demo organizations. *Enforced by:* `web/src/lib/api.ts` is the only module that calls `fetch`; `useResource` in `web/src/state/resource.tsx` loads from it. *Review rule.*
- **INV-FE-2 — Every screen answers six questions before it renders.** Loading, empty, error (with code and request id), refusal (a refused mutation says why), success, and disabled/read-only when the user's role or state does not allow the action. *Evidence today:* `Skeleton`, `LoadingBlock`, `EmptyState`, `ErrorState` in `web/src/components/ui/States.tsx`; `ErrorState` renders the message and `ref ${requestId.slice(0,8)}` with a retry button; `Button` has `loading` with `aria-busy`. *Not verified in a browser.*
- **INV-FE-3 — A 401 ends the session everywhere except where it is an expected answer.** Any `401` from any route other than sign-in, register or the unauthenticated probes calls the unauthorized handler, which clears the stored session and sends the user to `/signin`. Sign-in and register pass `skipAuthHandler`. *Evidence:* `setUnauthorizedHandler` in `web/src/lib/api.ts` is wired in `web/src/state/auth.tsx`. *Review rule for new routes:* a route that may legitimately return 401 to an unauthenticated user must opt out explicitly.
- **INV-FE-4 — Errors show what the server said.** An error surface always shows the server's message and its code, plus the request id shortened to 8 characters when present. A network failure (status `0`, code `network_error`) says the platform could not be reached and keeps the session; it never signs the user out. *Evidence:* `ApiError` and `toApiError` in `web/src/lib/api.ts`; `errorTitle` in `web/src/lib/describe.ts`; `ErrorState` in `web/src/components/ui/States.tsx` and `FormAlert` in `web/src/features/auth/AuthPages.tsx` render message, code, and `ref ${requestId.slice(0, 8)}`. *Verified in M1.1:* wrong-password login rendered `Email or password is incorrect.` / `invalid_credentials · ref …`. *Automated tests:* none.
- **INV-FE-5 — Conflicts reload, they do not overwrite.** A `409` on a mutation that carries `If-Match` (deliverable updates and status changes) shows the error and reloads the object so the user sees the latest version; it never silently retries. *Evidence:* `DeliverableDetail.tsx` — `toast.error(errorTitle(e), 'The deliverable changed since you loaded it. Showing the latest version.')` then reload. *Review rule.*
- **INV-FE-6 — No session token in browser storage.** `web/src/lib/session.ts` never writes to `localStorage` or `sessionStorage`; it only removes the legacy `shipyards.session.v1` key on boot (wrapped in `try/catch` so blocked storage never crashes the app) and reads the JS-readable `sy_csrf` cookie. *Enforced by:* `grep -rnE 'localStorage|sessionStorage' web/src/` returns only the legacy cleanup in `lib/session.ts`. *Verified in M1.1:* browser check showed `localStorage` and `sessionStorage` empty before and after sign-in, reload, and sign-out.
- **INV-FE-7 — Accessible by default.** Every control has a name, focus is visible, dialogs trap and restore focus, keyboard reaches every action, errors are announced (`role="alert"`), loading blocks declare `role="status"`, and motion respects reduced-motion. The full standard is `docs/11-design-system.md` §7. *Evidence:* `Dialog`, `Field`, `Tabs`, `States`, `styles.css` reduced-motion rule. *Not verified in a browser or with an assistive technology.*
- **INV-FE-8 — Auth rides on a same-origin `HttpOnly` cookie with CSRF on mutations (D16).** `web/src/lib/api.ts` sends `credentials: 'same-origin'` on relative `/api` requests and attaches `x-csrf-token` from `sy_csrf` on non-safe methods (`POST`, `PATCH`, `PUT`, `DELETE`). It never sends `Authorization: Bearer`. No third-party request receives credentials; fonts load from Google Fonts without credentials. *Enforced by:* `web/src/lib/api.ts`; `web/vite.config.ts` proxy. *Verified in M1.1:* Chromium walk against local HTTP dev proxy (`sy_session` absent from `document.cookie`, `sy_csrf` present, CSRF-protected `POST /api/v1/orgs` succeeded).
- **INV-FE-9 — After a mutation, the views that show it refetch.** Lists and detail views are keyed on the revision counter (`web/src/state/revision.tsx`); a successful mutation bumps it so dependent screens reload from the server rather than patching local copies. *Enforced by:* `useResource` keys include the revision. *Review rule.*
- **INV-FE-10 — Nothing on the screen is a claim the server has not made.** No client-side inference of status, health, permissions or gate acceptance is shown as fact; derived displays (momentum, gate progress, readiness) are labelled as what they are and follow the server's fields. *Review rule.*

## 4. What exists today — stack and configuration

Typecheck exits 0. Auth/session flows were browser-verified against local HTTP in slice M1.1 (2026-12-26); the remaining screens (Yard, Deliverables, Approvals, Evidence, Logbook, Members) are still `built · unverified`.

| Piece | Choice | Where |
|---|---|---|
| Framework | React 19.3 + react-dom 19.3, StrictMode | `web/package.json`, `web/src/main.tsx` |
| Build / dev server | Vite 8.4 (`@vitejs/plugin-react` 6.4), dev port 5173 `strictPort`, preview port 4173 | `web/vite.config.ts` |
| API access in dev | `/api` proxied to `SHIPYARDS_API_URL ?? http://127.0.0.1:4100` | `web/vite.config.ts` |
| Styling | Tailwind CSS v4.3 via `@tailwindcss/vite`; tokens in `@theme` | `web/src/styles.css`, `docs/11-design-system.md` §4 |
| Icons | `lucide-react` 1.96 | `web/package.json` |
| Language | TypeScript 7.1.2, `strict`, `noUnusedLocals`, `noUnusedParameters`, `jsx: react-jsx`, bundler resolution | `web/tsconfig.json` |
| Routing | Hand-rolled router: `pushState`, `popstate`, `Link`, `Navigate`, `useRouter`, `useQueryParam` | `web/src/state/router.tsx` |
| Data fetching | Hand-rolled `useResource(key, loader)` + revision counter; no query library | `web/src/state/resource.tsx`, `revision.tsx` |
| Global state | React context only: Auth, Toast, Revision, Router | `web/src/state/*.tsx` |
| HTML shell | `<html lang="en">`, `color-scheme: dark`, theme colour `#09090d`, title "ShipYards — Console", Google Fonts link for Plus Jakarta Sans and IBM Plex Mono | `web/index.html` |
| Scripts | `dev`, `build`, `preview`, `typecheck` (`tsc --noEmit`), `test` → **points at `tests/*.test.ts` and there is no `web/tests` directory** | `web/package.json` |

## 5. What exists today — routes and the auth gate

`web/src/App.tsx` defines the routes. Provider order: Router → Toast → Auth → Revision → app chrome.

| Path | Screen | Gate |
|---|---|---|
| `/` | Redirects to `/app` when a session exists, else `/signin` | — |
| `/signin` | Sign-in | Public |
| `/register` | Register | Public |
| `/onboarding` | Create the first organization | Requires an authenticated user with no organization |
| `/app` | Overview | `RequireAuth` |
| `/app/approvals` | Approvals across the organization | `RequireAuth` |
| `/app/members` | Organization members | `RequireAuth` |
| `/app/yards/:yardId` | Yard with Deliverables, Approvals, Evidence, Logbook tabs | `RequireAuth` |
| anything else | Not-found page | — |

`RequireAuth` (`web/src/App.tsx`): no session → `/signin`; `me` loading → a `role="status"` block "Loading your workspace…"; `me` failed → a "Couldn't load your workspace" screen with **Try again** and **Sign out** (a network failure keeps the session); authenticated with no organizations → `/onboarding`; otherwise renders the `AppShell` around the page.

## 6. What exists today — state and data layer

| Module | What it does | Facts a builder needs |
|---|---|---|
| `web/src/lib/api.ts` | The only HTTP client | `ApiError(status, code, message, details?, requestId?)`; `isNetwork` = status 0; `toApiError`, `errorMessage`; `setUnauthorizedHandler`. `request<T>()` sends `credentials: 'same-origin'`, `x-csrf-token` (from `getCsrfToken()`) on non-safe methods (`POST`/`PATCH`/`PUT`/`DELETE`), JSON body, `Accept: application/json`; never sends `Authorization: Bearer`; network failure → `ApiError(0, 'network_error', 'Could not reach the ShipYards platform…')`; `204` → `undefined`; a non-OK response is turned into `ApiError` from the server envelope (code, message, details, request id) and a `401` calls the unauthorized handler unless `skipAuthHandler`. The `api` object has one method per backend route (no token parameter): `health`, `meta`, `register`, `login`, `logout`, `me(opts?)`, `createOrg`, `listMembers`, `addMember`, `listYards`, `createYard`, `yardDetail`, `createDeliverable`, `updateDeliverable` (sends `if-match: "v${expectedVersion}"`), `changeDeliverableStatus` (`{to, expectedVersion?}`), `setStageCompleted`, `listAgents`, `startAgentRun`, `listAgentRuns`, `listApprovals` (filters `yardId`, `status`), `decideApproval`, `githubCheck`, `listEvidence`, `listLogbook` (`limit`, `before`). |
| `web/src/lib/session.ts` | Cookie helper & legacy cleanup | Exports `CSRF_COOKIE_NAME = 'sy_csrf'`, `getCsrfToken()` (parses `document.cookie`), and `clearLegacyStoredSession()` (removes legacy `shipyards.session.v1` from `localStorage` inside `try/catch`). Stores no session token. |
| `web/src/lib/types.ts` | TypeScript mirrors of API objects | 345 lines covering user, session, organization, membership, Yard, Deliverable, Stage, Evidence, agent, run, approval, logbook event, meta. Mirrors, not a contract — the contract is `docs/13-backend-api.md`. |
| `web/src/lib/describe.ts` | Human labels and derived display state | `Tone`; `STATUS_LABEL`/`STATUS_TONE`/`STATUS_HINT`; `YARD_STATUS_LABEL`; `ROLE_DESCRIPTION`; `MODE_LABEL`; `APPROVAL_KIND_LABEL`; `APPROVAL_STATUS_LABEL`; `momentumTone`; `errorTitle(err)`; `evidenceKindLabel`; `asGitHubSummary`; `asAiAudit`; `isPassingEvidence`; `gateStateFor` (client-side mirror, UX only); `describeEvent`. |
| `web/src/lib/format.ts` | Formatting | `initials`, `relativeTime`, `formatDate`, `formatDateTime`, `formatTime`, `pluralize`, `compactNumber`, `truncate`, `shortId`, `slugify`, `suggestSlug`, `isValidSlug`, `percent`. |
| `web/src/state/router.tsx` | Navigation | `RouterProvider`, `useRouter`, `useQueryParam`, `Link` (modified clicks pass through to the browser), `Navigate`. |
| `web/src/state/resource.ts` | Load one resource | `useResource<T>(key, loader)` reloads when the key, the signed-in user id (`session?.user.id`) or the revision changes; ignores responses that arrive after a newer request; keeps the previous data while a same-key reload is in flight; returns `reload()`, `setData()`, data, error, loading. |
| `web/src/state/revision.tsx` | Refetch trigger | A number and `bump()`; mutated by successful writes so keyed resources reload. |
| `web/src/state/auth.tsx` | Session and user (in-memory) | Calls `clearLegacyStoredSession()` and probes `api.me({ skipAuthHandler: true })` on boot; holds `session: { user, activeOrgId } | null` in memory (no token), exposes `me`, `meLoading`, `meError`, `signIn`, `register`, `signOut`, `refreshMe`, `activeOrg`, `setActiveOrg`; keeps the session on network failure (status 0) and renders `meError` with code + request id + retry. |
| `web/src/state/toast.tsx` | Notifications | `ToastProvider`, `useToast`; tones `success \| error \| info`. Toasts are notices; the persisted state is always the refetched server data. |

## 7. What exists today — screens

| Screen / component | File (lines) | What it does |
|---|---|---|
| Sign in, Register, Onboarding | `features/auth/AuthPages.tsx` (477) | Email/password sign-in and registration; first-organization creation with name and slug (slug suggestion and client-side format hint — the server rule is authoritative). |
| App shell | `features/shell/AppShell.tsx` (376) | Sidebar navigation (Overview, Approvals, Members), Yards list, organization switcher (`aria-label="Switch organization"`), mobile drawer (`IconButton` "Open navigation"), sign-out control, platform meta query, pending-approvals count via `listApprovals` with `status=pending`, New Yard dialog. |
| Overview | `features/overview/OverviewPage.tsx` (152) + `NewYardDialog.tsx` (129) | Yards in the active organization, create a Yard (name, slug, brief). |
| Yard page | `features/yard/YardPage.tsx` (294) | Yard header and momentum figures; four tabs with counts: `deliverables` (count), `approvals` (pending count, warn tone), `evidence` (count), `logbook`. |
| Deliverables tab | `features/yard/DeliverablesTab.tsx` (150) | Deliverables ordered by position with status; open detail; new Deliverable. |
| Deliverable detail | `features/yard/DeliverableDetail.tsx` (627) | Contract and stages; edit title/contract (saves with `If-Match`, toasts "Saved as vN"); toggle stages; advance status; run the auditor; draft with AI (`DraftWithAiDialog`); `409` shows the conflict message and reloads (INV-FE-5). |
| New Deliverable dialog | `features/yard/NewDeliverableDialog.tsx` (205) | Title, optional contract, ordered stages. |
| Draft with AI dialog | `features/yard/DraftWithAiDialog.tsx` (187) | Starts a `draft` run; on success — "Draft ready for review: an approval request is waiting for a supervisor, admin or owner." |
| Approvals tab | `features/yard/ApprovalsTab.tsx` (322) | Approvals for the Yard, pending first; approve/reject with optional note; states that a draft approval applies the draft on approval. |
| Evidence tab + card | `features/yard/EvidenceTab.tsx` (173), `EvidenceCard.tsx` (155) | Yard evidence newest first; trigger GitHub check; show GitHub snapshot, AI audit summary, manual sign-off. |
| Logbook tab | `features/yard/LogbookTab.tsx` (215) | Logbook newest first with cursor paging (`nextBefore`, "load older"); a failed older page shows a toast and keeps what loaded. |
| Approvals page | `features/approvals/ApprovalsPage.tsx` (66) | Organization-wide approvals. |
| Members page | `features/members/MembersPage.tsx` (286) | Members with roles, add member by email and role, change role. |

## 8. What does not exist today

- **Partial browser verification only.** Slice M1.1 (2026-12-26) verified register, onboarding org creation, reload persistence, sign-out, `/app` → `/signin` redirect on 401, wrong-password error display, and sign-in again in headless Chromium against the local HTTP dev proxy. Yard, Deliverables, Approvals, Evidence, Logbook, and Members screens have not been walked in a browser (slice M1.2).
- **No automated tests.** `web/package.json` has `"test": "tsx --test tests/*.test.ts"` but `web/tests` does not exist. No unit, component or browser tests exist.
- **No lint or format configuration** (no ESLint/Prettier config), and no CI.
- **No production HTTPS/cross-origin cookie configuration.** Same-origin cookie + CSRF (D16) is built and verified on local HTTP (`COOKIE_SECURE=auto`); production TLS termination and CORS (if hosted cross-origin) remain open (OD-109, OD-101).
- **No error boundary.** A render error in a page is not caught by a screen.
- **No code splitting or lazy routes**; the whole app is one bundle.
- **No real-time updates.** Data changes only on load, reload, revision bump, or the user's retry.
- **No pagination UI on approvals, agent runs or evidence** beyond each endpoint's default limit; only the Logbook has cursor paging.
- **No light theme, no localization** (English only), **no onboarding tour, no notification centre, no settings page**.
- **No hosting/serving story for the built bundle** — no production build, deployment or reverse-proxy configuration exists.
- **No telemetry, analytics or client error reporting.**

## 9. Standard for a new screen or flow

These rules apply to any new frontend slice — whether it extends `web/` or replaces it. The method is the builder's; the outcomes are not.

- **A slice goes through the real API.** A screen is built against a route that exists and is tested on the backend, in one vertical slice: the route, the client method, the screen, the states, the proof. A screen for a route that does not exist is not built.
- **Every state is designed before the happy path is called done** (INV-FE-2): loading, empty with a way forward, error with code and request id and retry, refusal shown where the action was attempted, success confirmed, and disabled/hidden actions explained for the user's role.
- **Forms validate for the user, the server validates for the system.** Client-side hints (required, slug shape, lengths) exist to help; the server's `400`/`422` response is what decides, and its `details` map back to the fields. A form never sends a request it knows the server will reject for a rule the server owns.
- **Writes that can be retried by a double click are idempotent.** Where the backend route is idempotent (`docs/13-backend-api.md`), the client sends an `Idempotency-Key` and reuses it for the same submission.
- **Optimistic concurrency is respected.** Any edit of a versioned object sends `If-Match: "v<expectedVersion>"`; on `409` the user is told the object changed and shown the latest (INV-FE-5).
- **No business rule is duplicated in the client.** Whether a transition is allowed, who may approve, whether the gate is satisfied — these are asked of the server. A derived display is a mirror, labelled as such.
- **Accessibility is part of done** (`docs/11-design-system.md` §7): names, focus, keyboard, announcements, reduced motion, contrast.
- **The slice names its performance budget before it is built** (first render, interaction with a list of hundreds, bundle impact for the route) and measures it in a browser.
- **Proof is a browser walkthrough with evidence**: the path walked, the states seen (including at least one refusal and one network failure), and the screen sizes checked. A typecheck is not a screen proof.
- **Vocabulary and copy** follow `docs/11-design-system.md` §8; no status, health or permission word that the server did not say.

## 10. Quality bar and anti-goals

- **Honest over smooth.** A slow spinner and a clear error beat a fast guess.
- **The founder's job in one glance.** On the Yard: what is in progress, what is waiting on a human, what has been verified, what happened recently. Any new screen should answer "what should I do next?" from server facts.
- **Calm, dense, legible** — the visual direction is `docs/11-design-system.md` §9 (dark, one accent per meaning, mono for metadata).
- **Anti-goals:** optimistic status changes; fake demo data or seeded "sample" Yards visible in production; hidden failures or swallowed errors; client-side role checks used as security; storing anything in `localStorage` besides the session; calling third-party APIs from the browser with secrets; a second HTTP layer beside `lib/api.ts`; screens for routes that do not exist; typecheck-only "done".

## 11. Boundaries and contracts

- **Owns:** the browser application — routing, screen state, forms, display formatting, accessibility, the API client (`web/src/lib/api.ts`), the session transport in the browser.
- **Does not own:** any rule (roles, lifecycle, gate, approvals — `docs/04-system.md` §3, `docs/06-layer-2-keel.md`, `docs/08-layer-4-foundry.md`); the API contract (`docs/13-backend-api.md`); design tokens, primitives, copy, accessibility rules (`docs/11-design-system.md`); vocabulary (`docs/03-vocabulary.md`).
- **Consumes:** `GET /api/v1/meta` for platform name, version and capability flags; `/api/health` is shown only as the platform's own status.
- **Every new backend route needs a client method and a screen state** before the slice is done; a route with no client is an unproven route.
- **Session transport (D16, decided 2026-12-26):** same-origin `HttpOnly` cookie (`sy_session`) + `sy_csrf` header (`X-CSRF-Token`) on mutations; `localStorage` holds no session token. Production cross-origin / HTTPS posture depends on OD-109 and OD-101.

## 12. How we prove it

- **Typecheck — verified 2026-12-26:** `cd web && ./node_modules/.bin/tsc --noEmit` (tsc 7.1.2) exits 0 with no output. Earlier records that claimed "5 known typecheck errors" were stale and have been corrected (`docs/README.md`, `docs/01-aim.md`).
- **Build:** not run in this project; the build output has never been inspected.
- **Run in a browser — not done.** Recipe for the first proof:
  1. Start the platform: `cd platform && npm run db:start && npm run dev` (API on `127.0.0.1:4100`, migrations applied at startup).
  2. Start the console: `cd web && npm run dev` (port 5173, `/api` proxied to 4100).
  3. Walk the spine (`platform/tests/spine.test.ts` describes the same path): register → onboarding → create Yard → create Deliverable with stages → request an AI draft → approve → run the audit → evidence → Logbook. Record each state seen.
  4. Force the failure paths: stop the platform (network error screen keeps the session, retry works); open a Deliverable in two tabs and save both (second gets the conflict toast and reload); sign in with a member role that lacks permission (refused action shown with the server's message).
  5. Check keyboard-only traversal, a screen reader pass on the Yard page, and narrow viewport (mobile drawer).
- **Tests:** none exist and the `test` script points at a missing directory. Test tooling is an open decision (§13).
- **Verified vs unverified summary:** typecheck clean; everything visual, behavioural and interactive in `web/` is unverified.

## 13. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **The fate of `web/`** — **Decided 2026-12-26 (OD-11):** finish `web/` as the console.
- **Session transport in the browser** — **Decided 2026-12-26 (OD-82 = D16):** `HttpOnly` cookie + CSRF; built and verified on local HTTP in M1.1. Production HTTPS/TLS remains open under OD-109.
- **Router and data-fetching libraries** — hand-rolled router and `useResource` vs a library (e.g. TanStack Router/Query or React Router); whether `useResource`'s semantics are enough for the next slices.
- **State management** — context only vs a store library.
- **Test tooling** — unit/component tests (Vitest + Testing Library) and browser tests (Playwright, which the project's local tooling already includes) — and where the first tests go.
- **Lint and format** — ESLint/Prettier or none; enforced in CI.
- **Error boundary and crash reporting** — how a render failure is contained and reported.
- **Real-time delivery** — polling intervals vs server-sent events/WebSockets for approvals and runs.
- **Telemetry and analytics** — whether the console reports usage or errors at all, and privacy rules.
- **Production hosting of the SPA** — served by the API process, a CDN/static host, or the future hosting layer (`docs/10-layer-6-hosting.md`); how `/api` is routed in production.
- **Code splitting** — route-level lazy loading thresholds.
- **Mobile scope** — full parity on small screens or a limited mobile experience; the current shell has a drawer but no dedicated mobile flow.
- **Language** — English only for now; whether any localization is planned.
- **First new screens beyond the built routes** — the order in which unbuilt product features (`docs/02-product.md` §5) get screens.

## 14. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Honest display vs speed | Optimistic updates look faster and then lie | INV-FE-10; writes wait for the server's answer; conflicts reload |
| Client mirror vs server authority | `gateStateFor`, slug hints, role checks drift from the server | Mirror is labelled UX only; every action is decided by the server; mirror lives in one file (`describe.ts`) |
| Token in `localStorage` | An XSS bug leaks the session | INV-FE-6 (session is the only stored value; no secrets in code); cookie transport is an open owner decision |
| Unverified console | A screen compiles but is broken in the browser | Every slice needs a browser walkthrough; `web/` stays `built · unverified` until the first one is recorded |
| No tests | Regressions ship silently | First slice sets up test tooling; typecheck is a floor, not proof |
| Derived state vs list size | Large Yards slow the page; every list is loaded by default limits | Budgets per slice; pagination is built with the scale need, not before |
| No real-time | Approvals appear only after reload | User-triggered reload and revision bump today; real-time is an open decision |
| Vocabulary drift | Screen words diverge from the product | Copy constants in `describe.ts`; vocabulary is `docs/03-vocabulary.md`; review checks it |
| Mobile | A dense console on a small screen | Drawer shell exists; mobile scope is an open decision |
| `web/` frozen vs backend moving | New backend routes have no screen until the owner decides | Slices include their client method and screen; nothing is declared done with a route and no path to use it |
