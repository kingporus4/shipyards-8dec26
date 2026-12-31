# M2.0 Design Polish — Screenshot Gallery Index

Before/after visual verification pack for **OD-73** (accepted 2026-12-27) and **OD-74** (self-hosted fonts, builder default 2026-12-27). Closes the non-blocking polish list from `docs/evidence/m1-5/INDEX.md`.

`docs/evidence/m1-5/` is untouched as the historical baseline. Every state below was reached through the real local stack (`shipyards_m20` embedded PostgreSQL 17, `platform` on `:4100` with `AI_PROVIDER=stub` and no keys, `web` on `:5173`, headless Chromium). No mocked data.

**Count:** 18 screenshots (`docs/evidence/m2-0/`).

## Gallery (keyed to `docs/evidence/m1-5/` numbers)

| File | Viewport | Paired M1.5 file | What changed and was verified |
|---|---|---|---|
| `06-overview-populated.png` | 1440×900 | `m1-5/06-overview-populated.png` | Active sidebar nav renamed `Overview` → `Yards` matching page `<h1>` `Yards`; `bg-sidebar` token; self-hosted fonts (`0` external requests); raised `--color-fg-subtle` (`5.75:1` on ink, `5.71:1` on sidebar) |
| `11-dialog-new-deliverable-validation-error.png` | 1440×900 | `m1-5/11-dialog-new-deliverable-validation-error.png` | 3-column contract labels (`Domain constraint optional`, `Architectural boundary optional`, `Definition of done optional`) align on one line with `Business rules` / `Where it lives` / `How we know` placed neatly below |
| `15-yard-deliverable-checks-passing-gate-waiting.png` | 1440×900 (full) | `m1-5/15-yard-deliverable-checks-passing-gate-waiting.png` | `Checks passing` pill, stepper node `3`, and `CHECKS` stat use amber `warn` instead of green `ok` (AG-5); disabled `Verify deliverable` uses AA-readable muted styling (`6.79:1`, up from `1.57:1`) |
| `16-yard-deliverable-audit-needs-work.png` | 1440×900 (full) | `m1-5/16-yard-deliverable-audit-needs-work.png` | Amber `Checks passing` aligns with amber `WAITING FOR EVIDENCE` gate and amber `AUDIT · NEEDS WORK`; disabled `Verify deliverable` clearly legible |
| `18-yard-deliverable-409-conflict-toast.png` | 1440×900 | `m1-5/18-yard-deliverable-409-conflict-toast.png` | Satisfied green gate with enabled `Verify deliverable`; stale-tab toast displays server message + `version_conflict · ref 2668e5d3`; crisp completed-stage strikethroughs |
| `19-yard-deliverable-verified.png` | 1440×900 (full) | `m1-5/19-yard-deliverable-verified.png` | Node `4` (`Verified`) renders filled green checkmark instead of `4`; `Edit contract` hidden on closed deliverable (`0` buttons); crisp completed-stage strikethroughs |
| `21-yard-approvals-decided.png` | 1440×900 (full) | `m1-5/21-yard-approvals-decided.png` | Decided badge (`APPROVED & APPLIED`) agrees with footer (`Approved & applied by Asha Founder · Dec 27, 2026, 11:58`) |
| `22-yard-evidence-empty.png` | 1440×900 | `m1-5/22-yard-evidence-empty.png` | Copy reads `"Records a snapshot of a public repository..."` (no `"live snapshot"`) |
| `23-yard-evidence-populated.png` | 1440×900 (full) | `m1-5/23-yard-evidence-populated.png` | Real public GitHub snapshot (`expressjs/express`) displays `GITHUB · CHECKED` and `"Checked on master · 43fca52"` (no `"LIVE"` / `"Live on"`) |
| `24-yard-logbook-populated.png` | 1440×900 (full) | `m1-5/24-yard-logbook-populated.png` | Logbook entry reads `expressjs/express · checked` (no `"· live"`); `25/25` UI rows == API count |
| `28-refusal-403-permission-denied.png` | 1440×900 | `m1-5/28-refusal-403-permission-denied.png` | On `403 forbidden · ref 6f8a87cb`, client automatically refreshes `/api/v1/me` and updates sidebar role chip from `BUILDER` → `REVIEWER` |
| `29-error-404-unknown-yard.png` | 1440×900 | `m1-5/29-error-404-unknown-yard.png` | `ErrorState` uses shared separator: `Yard not found. not_found · ref 27896875` |
| `30-error-404-unknown-route.png` | 1440×900 | `m1-5/30-error-404-unknown-route.png` | `grid-backdrop` mask moved to an `aria-hidden` sibling layer; `h1` `18.1:1`, eyebrow `5.75:1`, `Back to yards` button `18.1:1` (no dimming) |
| `31-error-network-unreachable.png` | 1440×900 | `m1-5/31-error-network-unreachable.png` | `:4100` stopped: bottom-left notice reads `"Platform unreachable. The service could not be reached. Try again shortly."` (no `"npm run dev"`) |
| `34-mobile-yard.png` | 390×844 | `m1-5/34-mobile-yard.png` | All 4 Yard tabs (`Deliverables 2`, `Approvals`, `Evidence 3`, `Logbook`) fit cleanly without clipping (`tablistClientWidth: 350`, `tablistScrollWidth: 350`, `fitsWithoutScroll: true`) |
| `35-mobile-deliverable-detail.png` | 390×844 (full) | `m1-5/35-mobile-deliverable-detail.png` | All 4 stepper nodes green checkmarks; all 4 labels single-line (`12px` height, `scrollOverflow: false`) with clean spacing; `Edit contract` hidden; `0px` horizontal overflow |
| `36-zoom-200-overview.png` | 720×450 (200% zoom eq.) | — | Overview reflows cleanly at 200% zoom equivalent (`0px` horizontal overflow) |
| `37-zoom-200-deliverable.png` | 720×450 (200% zoom eq.) | — | Deliverable detail reflows cleanly at 200% zoom equivalent (`0px` horizontal overflow); `MomentumStat` numerals stay top-aligned across all 4 columns (`top: -441` identical) |

## Measured Checks (Headless Chromium)

- **External network requests:** `[]` (zero external requests — `Plus Jakarta Sans 400/500/600/700` and `IBM Plex Mono 400/500` loaded locally from `@fontsource/*`).
- **Unexpected HTTP statuses / console errors:** `[]` / `[]`.
- **WCAG AA contrast measured live:**
  - `mono-label` on `ink`: **`5.75:1`** (`rgb(137,137,148)` on `rgb(9,9,11)`)
  - `mono-label` on `sidebar`: **`5.71:1`** (`rgb(137,137,148)` on `rgb(10,10,14)`)
  - Disabled `ok` (`Verify deliverable`): **`6.79:1`** (`rgb(164,164,173)` on `rgb(29,29,34)`) — up from `1.57:1`
  - `404` route `h1` & `Back to yards` button: **`18.1:1`**; eyebrow: **`5.75:1`**
- **Reduced motion (`prefers-reduced-motion: reduce`):** `transitionDuration: 1e-05s`, `animationDuration: 1e-05s`.
- **Sticky sidebar real scroll check (`19-`):** `position: sticky`, `asideHeight: 900`, `topAt0: 0`, `topAt600: 0` at `actualScrollY: 530` (max scroll). Mid-page position seen in tall `fullPage` captures is purely Playwright stitching a viewport-sticky `<aside>` across stitched bands — not a layout bug.
- **Role auto-refresh on `403`:** `BUILDER` → `REVIEWER` after clicking `Start executing` with downgraded member (`forbidden · ref 6f8a87cb`).
- **Logbook parity:** `apiCount: 25` == `uiListItems: 25`.
