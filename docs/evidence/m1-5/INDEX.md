# M1.5 Design Checkpoint — Screenshot Gallery Index

Visual review pack for **OD-73** (`docs/17-decisions.md`) against `docs/11-design-system.md` (§3–§8, §12–§13), `docs/12-frontend.md`, and `docs/16-roadmap.md` row M1.5.

Captured against the real local stack with **zero product code changes**: fresh embedded PostgreSQL 17 (`shipyards_m15`), `platform` on `:4100` (`AI_PROVIDER=stub`, no `GEMINI_API_KEY`, no `GITHUB_TOKEN`), `web` on `:5173`, headless Chromium. Every state was reached through the real UI with no mocked data.

**Count:** 34 screenshots (`docs/evidence/m1-5/`, numbers `01`–`24` and `26`–`35`; `25` intentionally skipped — see *Not captured*).

## Gallery

| File | Screen / state | Viewport | What it shows |
|---|---|---|---|
| `01-auth-register.png` | Auth — Register | 1440×900 | Split obsidian auth shell with registration form |
| `02-auth-signin.png` | Auth — Sign in | 1440×900 | Split auth shell with sign-in form and platform footer (`db · v0.1.0 · AI stub`) |
| `03-auth-signin-error.png` | Auth — Sign-in error | 1440×900 | Wrong-password refusal: `"Couldn’t sign you in / Email or password is incorrect. / invalid_credentials · ref ea2d5a40"` |
| `04-onboarding-org.png` | Onboarding — Create org | 1440×900 | Step 2 of 2 org creation screen with grid-line left panel and `Create organization` CTA |
| `05-overview-empty.png` | Overview `/app` — empty | 1440×900 | Newly created org with no yards yet |
| `06-overview-populated.png` | Overview `/app` — populated | 1440×900 | `Meridian Craft` overview showing `PropPulse Underwriting` Yard card (`Yards` heading under active `Overview` nav) |
| `07-overview-mobile-drawer-closed.png` | Overview — mobile drawer closed | 390×844 | Populated overview on phone viewport with collapsed hamburger header |
| `08-overview-mobile-drawer-open.png` | Overview — mobile drawer open | 390×844 | Slide-over nav drawer showing org switcher badge, links, Yard progress (`50%`), platform footer, and user row |
| `09-yard-deliverables-empty.png` | Yard — Deliverables empty | 1440×900 | `PropPulse Underwriting` at `0%` (`Ready to scope`) with dashed empty state and dual CTAs (`+ New deliverable`, `Draft with AI`) |
| `10-dialog-new-deliverable.png` | Dialog — New deliverable | 1440×900 | Create-deliverable modal with title, 3-field contract grid, and stages |
| `11-dialog-new-deliverable-validation-error.png` | Dialog — New deliverable error | 1440×900 | Client validation error: `"Give the deliverable a title of at least 2 characters."` |
| `12-yard-deliverable-scoped.png` | Deliverable detail — Scoped | 1440×900 (full) | Newly created Deliverable 01 in `Scoped` status (`v1`) |
| `13-yard-deliverable-contract-edit.png` | Deliverable detail — Contract edit | 1440×900 (full) | Inline contract editor open (`Title`, 3 contract textareas, `Cancel`, `Save as v2`) |
| `14-yard-deliverable-executing.png` | Deliverable detail — Executing | 1440×900 (full) | Deliverable 01 after advancing to `Executing` |
| `15-yard-deliverable-checks-passing-gate-waiting.png` | Deliverable detail — Checks passing (gate waiting) | 1440×900 (full) | Green `Checks passing` status (`0/3` stages) with amber `WAITING FOR EVIDENCE` gate and disabled `Verify deliverable` button |
| `16-yard-deliverable-audit-needs-work.png` | Deliverable detail — Audit needs work | 1440×900 (full) | Stub audit verdict `NEEDS WORK` linked below stages; gate stays amber `WAITING FOR EVIDENCE` |
| `17-yard-deliverable-audit-pass-gate-satisfied.png` | Deliverable detail — Audit pass (gate satisfied) | 1440×900 (full) | All stages complete and `AUDIT · PASS` recorded; `Verify deliverable` enabled |
| `18-yard-deliverable-409-conflict-toast.png` | Deliverable detail — 409 conflict toast | 1440×900 | Stale-tab conflict toast: `"Conflict — something changed / The deliverable was modified by someone else. Reload and retry. / version_conflict · ref 885c6ac6"` |
| `19-yard-deliverable-verified.png` | Deliverable detail — Verified | 1440×900 (full) | Closed `Verified` deliverable (`v4`, `100%`, `3/3` stages, `2 records` linked evidence) |
| `20-yard-approvals-pending.png` | Yard — Approvals pending | 1440×900 (full) | Pending AI draft approval cards in Yard tab |
| `21-yard-approvals-decided.png` | Yard — Approvals decided | 1440×900 (full) | `DECIDED` list showing both `REJECTED` (with note) and `APPLIED` draft cards |
| `22-yard-evidence-empty.png` | Yard — Evidence empty | 1440×900 | GitHub repository check form (`Records a live snapshot...`) and dashed empty evidence list |
| `23-yard-evidence-populated.png` | Yard — Evidence populated | 1440×900 (full) | Real public GitHub check (`expressjs/express`: `master`, `69.9k` stars, `296` open issues, `43fca52`, `checked 10:24 · public repo`) plus `AUDIT · PASS` and `AUDIT · NEEDS WORK` |
| `24-yard-logbook-populated.png` | Yard — Logbook populated | 1440×900 (full) | Ordered Yard history showing all 24 recorded events newest-first down to `BEGINNING OF THIS YARD'S HISTORY` |
| `26-members-page.png` | Org — Members | 1440×900 (full) | `Add a member` form, 2 members (`OWNER` Asha, `builder` Rohan), and 5-column role-capability cards |
| `27-org-approvals-page.png` | Org — Approvals | 1440×900 (full) | Org-wide approvals queue with `2 PENDING`, Yard chips, optional note textarea, `Reject`, and `Approve & create deliverable` |
| `28-refusal-403-permission-denied.png` | Refusal — 403 forbidden toast | 1440×900 | Downgraded member (`BUILDER` badge still shown locally) clicking `Start executing` → toast `"Not permitted / This action requires the builder role or higher. / forbidden · ref 9c195395"` |
| `29-error-404-unknown-yard.png` | Error — Unknown Yard (404) | 1440×900 | `ErrorState`: `"Not found / Yard not found. not_found ref e5085f8c / Try again"` |
| `30-error-404-unknown-route.png` | Error — Unknown route (404) | 1440×900 | Full-screen `404 · OFF THE CHART` / `"This page doesn’t exist"` with `Back to yards` button (appears dim/low-contrast in capture) |
| `31-error-network-unreachable.png` | Error — Platform unreachable | 1440×900 | Sign-in screen with `:4100` stopped: bottom-left red dot `"Platform unreachable. Start it with “npm run dev” in platform/."` |
| `32-mobile-signin.png` | Auth — Sign in (mobile) | 390×844 | Phone-width sign-in screen |
| `33-mobile-overview.png` | Overview `/app` (mobile) | 390×844 | Phone-width populated overview (same visual state as `07-overview-mobile-drawer-closed.png`) |
| `34-mobile-yard.png` | Yard (mobile) | 390×844 | Phone-width Yard header, momentum bar, deliverables list, and right-clipped tab bar (`Logbook` cut to `L`) |
| `35-mobile-deliverable-detail.png` | Deliverable detail (mobile) | 390×844 | Phone-width `Verified` deliverable detail, stacked contract cards, stepper (`Checks passing` wraps to 2 lines), and strikethrough stages |

## Not captured

- **Logbook pagination (`Load older entries`, number `25` reserved):** `LogbookTab` paginates at `PAGE_SIZE = 50`. The realistic end-to-end walk produced **24 events**, so the pagination control was not triggered.
- **Authenticated `/app` network-error `ErrorState` card (`Can't reach the platform`):** `:4100`-down behavior was captured on `/signin` (`31-error-network-unreachable.png`) rather than inside an authenticated `/app` view.
- **Duplicate state note:** `07-overview-mobile-drawer-closed.png` and `33-mobile-overview.png` capture the same `390×844` populated overview state with the mobile drawer closed.

## Deviations from `docs/11-design-system.md`

### Tokens & styling (INV-DESIGN-1)
- **Hardcoded hex/HSL colors outside `@theme`:**
  - `web/src/features/shell/AppShell.tsx:110,138` uses `bg-[#0a0a0e]` instead of `--color-surface`.
  - `web/src/components/ui/Button.tsx:22` (`ok` variant) hardcodes `text-[#03130c]` and `hover:bg-[hsl(158_64%_50%)]`.
  - `web/src/features/yard/DeliverableDetail.tsx:390,469` hardcodes `text-[#03130c]` for completed stage/stepper check icons.
  - `web/src/styles.css:102,140,141` uses `#fff` / `#000` (selection text and CSS mask utility).
- **External Google Fonts (`OD-74`):** `web/index.html` loads `Plus Jakarta Sans` and `IBM Plex Mono` from Google Fonts rather than self-hosted/bundled files.
- **WCAG contrast not yet measured (`docs/11` §12):** Automated contrast checks, reduced-motion verification, and 200% zoom testing remain undone.

### Visual & layout issues observed in captures
- **Mobile Yard tab bar clips horizontally (`34-mobile-yard.png`):** On `390×844`, the 4th tab (`Logbook`) is clipped to `L` with no visible overflow cue.
- **404 route appears dim / low contrast (`30-error-404-unknown-route.png`):** `404 · OFF THE CHART` copy and `Back to yards` button render dimly (either low-contrast styling or caught mid-fade-in transition).
- **Disabled `Verify deliverable` contrast (`15-`, `16-`):** Dark `#03130c` label over `opacity-45` green fill appears muddy against the obsidian card surface.
- **`Verified` stepper node remains numbered `4` (`18-`, `19-`, `35-`):** Even when the deliverable is `Verified`, node `4` displays an outlined circle `4` rather than a filled green checkmark; on `35-mobile-deliverable-detail.png`, `"Checks passing"` wraps to 2 lines while sibling labels stay 1 line.
- **`Edit contract` visible on a closed `Verified` deliverable (`19-`, `35-`):** The banner states `"This deliverable is closed."`, yet the `Edit contract` button remains rendered beside `CONTRACT`.
- **Full-page sticky sidebar positioning (`19-`, `24-`):** In tall full-page screenshots, the `h-screen sticky top-0` sidebar renders vertically centered in the document instead of anchored cleanly.
- **`New deliverable` 3-column contract label wrapping (`11-`):** `optional` tags and inline hints inside the 3-column grid wrap unevenly onto two lines.
- **Completed stage strikethrough differs across views (`18-`, `19-` vs `35-`):** Desktop captures show faint/absent strikethrough on completed stage titles whereas the mobile capture renders crisp strikethrough.

### Copy, states & information architecture (`docs/11` §3.1, §8)
- **"`live`" phrasing used for GitHub snapshots (`22-`, `23-`, `24-`):** Evidence description says `"Records a live snapshot..."`, badge reads `GITHUB · LIVE`, subtitle reads `"Live on master · 43fca52"`, and Logbook records `expressjs/express · live` — contradicting `docs/11` §8 (*"never 'live' for a snapshot"*), even though the card footer says `checked 10:24 · public repo`.
- **Developer command leaked in unreachable-platform copy (`31-`):** Sign-in footer displays `"Platform unreachable. Start it with “npm run dev” in platform/."` instead of end-user-facing copy.
- **Error reference separator mismatch (`29-` vs `03-`, `18-`, `28-`):** `ErrorState` renders `not_found ref e5085f8c` inline with spaces; toasts and auth errors render `code · ref xxxxxxxx`.
- **Semantic colour tension (`15-`, `16-`):** Status pill `Checks passing` is green (`ok`) directly above an amber `WAITING FOR EVIDENCE` gate and (in `16-`) an amber `NEEDS WORK` audit — worth confirming against `docs/11` §3.1 *"No false green"*.
- **Decision badge vs footer label (`21-`):** Decided approval badge reads `APPLIED` while footer text reads `Approved by Asha Founder`.
- **Stale client role badge during `403` refusal (`28-`):** Server rightly rejects `Start executing` with `403 forbidden · ref 9c195395`, while the sidebar keeps showing the pre-downgrade `BUILDER` chip until refresh.
- **Navigation vs page title (`06-`):** Active sidebar item reads `Overview` while the main `<h1>` reads `Yards`.
- **Technical runtime telemetry in chrome (`02-`, `03-`, `06-`, `16-`, `20-`, `23-`, `28-`, `29-`, `31-`):** `db 0.5 ms`, `AI gateway stub · stub-1`, and `run 287cbd17` appear in footer/cards — factual mono metadata, flagged for owner taste at OD-73.
- **Internal codenames check:** Confirmed clean in rendered UI copy (`Helm`, `Keel`, `Foundry`, `Slipway`, `Sonar` appear only in source comments, never in the interface).
