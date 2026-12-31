# 11 — Design System: Visual Identity, Components and Interaction States

> **Orientation.** *What the ShipYards interface must look and feel like, the primitives that already exist in code, and the standards every screen must meet.* **Built today:** a dark, two-font, three-signal-colour design language expressed as Tailwind v4 tokens and 14 primitives in `web/src/` — `built · unverified`: never inspected in a browser, and `web/` is frozen pending the owner's decision (OD-11, `docs/12-frontend.md` §13). This doc records what exists as a fact and sets the bar for what comes next. **Not built:** a design review record, a component catalogue outside the code, light theme (not planned), the surfaces of the unbuilt layers.
>
> Read after `docs/02-product.md` §6 and `docs/03-vocabulary.md`. Rules for the code that renders this: `docs/12-frontend.md`. Bar: `docs/01-aim.md` §5.2. Original intent: `docs/reference/charter.md` §4.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today — tokens, type and colour
5. What exists today — primitives and patterns
6. Interaction states — the standard
7. Accessibility — the rigid standard
8. Copy, honesty and vocabulary
9. Target shape — what the complete system must cover
10. Quality bar and anti-patterns
11. Boundaries and contracts
12. How we prove it
13. Open decisions
14. Tensions and risks

## 1. Purpose

The interface is where the founder trusts the machine. A screen that says "verified" must show the evidence behind it; a status colour that looks calm must mean the state is calm. The design system exists so that every screen shares one identity and one honesty: state is legible, colour is signal, words are the product's own, and nobody has to guess what a badge means.

## 2. Who and the job

- **A builder of any screen** — uses the tokens and primitives, meets the interaction-state and accessibility standards, and does not invent decoration or a parallel colour language.
- **A design reviewer** — checks the rendered page in a real browser against this doc, `docs/01-aim.md` §5.2 and the anti-patterns below.
- **A fresh agent** — learns what already exists in `web/src` before creating a new component, and which choices are recorded (tokens) versus free (composition, copy inside the voice).

## 3. Domain truths and invariants

### 3.1 Truths

- **Colour is signal, not decoration.** The palette is an obsidian surface ramp, a hairline border pair, three text tones, and exactly three signal colours — ok (green), warn (amber), danger (red) — reserved for state. A signal colour on an element that is not a state is a defect.
- **The product's words are the vocabulary's words.** Screen text uses `docs/03-vocabulary.md`: Yard, Deliverable, Contract (Domain Constraint · Architectural Boundary · Definition of Done), Stage, Evidence, Verification, Approval, Logbook, Momentum, In dry dock / Launched / Refitting. Internal codenames (Helm, Keel, Foundry, Logbook-as-module, Slipway, Sonar, …) never appear in UI copy, user-facing errors or marketing (`docs/03-vocabulary.md` §11).
- **The state labels are the server's labels.** Wire values (`checks_passing`, `in_dry_dock`) are not shown raw; display labels come from the vocabulary and are consistent across screens (e.g. `docs/03-vocabulary.md` §7).
- **Metadata has a voice.** Small uppercase mono labels mark section headings, roles, statuses and timestamps; body text is set in the sans face. The mono/sans split is the console's identity, not a per-screen choice.
- **No false green** (AG-5). A calm colour or a summary never replaces the evidence beneath it: a Momentum label, a status badge or a "live" chip always sits next to a path to the facts behind it.
- **Time is visible.** Evidence and observations show when they were taken (`observedAt`) or checked; a snapshot never looks live.
- **Dark surface is the current identity.** The chrome is built for dark screens (`color-scheme: dark`); a light theme is not planned unless the owner decides otherwise (§13).

### 3.2 Invariants

- **INV-DESIGN-1 — Tokens are the only colour and type source.** Screens use the `@theme` tokens in `web/src/styles.css` (and Tailwind utilities derived from them); no ad-hoc hex values for surfaces, text, borders or state. One-off spacing or sizing inside an existing component is ordinary styling. *Enforced by:* review of `web/src` and every new screen.
- **INV-DESIGN-2 — Signal colours mean state.** ok / warn / danger appear only on state-bearing elements (status badges, readiness chips, error states, progress tones). *Enforced by:* review; grep for `text-ok` / `text-warn` / `text-danger` outside state components.
- **INV-DESIGN-3 — Every component covers its whole lifecycle.** Default, hover, focus-visible, active, disabled, loading, error, empty, and success where relevant are designed and present. No screen hides an unfinished state behind a clean first view. *Enforced by:* browser inspection per screen; the components in `web/src/components/ui/` implement the common ones (Button loading/disabled, Field error, States).
- **INV-DESIGN-4 — Keyboard and focus are part of the component.** Every interactive element is reachable and operable by keyboard with a visible `:focus-visible` outline (tokens define a 2 px focus ring at 2 px offset). Dialogs trap focus, close on Escape and return focus; tabs move with arrow keys, Home and End. *Enforced by:* the primitives (`Dialog`, `Tabs`); browser walkthrough for new ones.
- **INV-DESIGN-5 — Reduced motion is respected.** Animations are short and purposeful (≤ ~500 ms), and `prefers-reduced-motion: reduce` neutralises them globally (`styles.css`). *Enforced by:* the global media rule; review of new animations.
- **INV-DESIGN-6 — Every error shows the server's message and a reference.** Error surfaces display the error's message plus a short request id (`ref 1234abcd`) when present, so a user can quote it and an engineer can find the log line. *Enforced by:* `ErrorState` and toast patterns in `web/src`.
- **INV-DESIGN-7 — Labels and states are readable by assistive tech.** Form controls have labels; errors use `role="alert"`; loading regions use `role="status"`; decorative icons are `aria-hidden`; the active tab is `aria-selected`; progress bars expose `aria-valuenow`. *Enforced by:* the primitives (`Field`, `States`, `Tabs`, `ProgressBar`, `Button`); browser walkthrough for new components.

## 4. What exists today — tokens, type and colour

All tokens live in `@theme` in `web/src/styles.css` (Tailwind v4). Values recorded 2026-12-26; `web/` is `built · unverified` until inspected in a browser.

**Surfaces and text**

| Token | Value | Role |
|---|---|---|
| `--color-ink` | `hsl(240 10% 3.9%)` | Page background (also `theme-color` `#09090d`) |
| `--color-sidebar` | `hsl(240 14% 4.7%)` | Sidebar chrome background |
| `--color-surface` | `hsl(240 9% 6.8%)` | Panels, cards |
| `--color-raised` | `hsl(240 8% 9.6%)` | Raised surfaces, dialogs |
| `--color-overlay` | `hsl(240 8% 12.5%)` | Overlays, popovers, disabled fills |
| `--color-fg` | `hsl(240 6% 96%)` | Primary text |
| `--color-fg-muted` | `hsl(240 5% 66%)` | Secondary text |
| `--color-fg-subtle` | `hsl(240 5% 56%)` | Labels, metadata, placeholders (raised from `46%` for AA contrast in M2.0) |
| `--color-line` | `rgb(255 255 255 / 0.08)` | Hairline borders |
| `--color-line-strong` | `rgb(255 255 255 / 0.17)` | Emphasised borders, hover |
| `--color-selection-bg` / `--color-selection-fg` | `hsl(158 64% 44% / 0.35)` / `hsl(0 0% 100%)` | Text selection highlight |
| `--color-mask-solid` | `hsl(0 0% 0%)` | Mask utility stop (`.grid-backdrop`) |

**Signal colours**

| Token | Value | Meaning |
|---|---|---|
| `--color-ok` / `--color-ok-strong` / `--color-ok-strong-hover` / `--color-ok-ink` | `hsl(156 72% 67%)` / `hsl(158 64% 44%)` / `hsl(158 64% 50%)` / `hsl(154 73% 4.3%)` | Healthy / verified / passing (and dark ink on `ok-strong`) |
| `--color-warn` / `--color-warn-strong` | `hsl(38 92% 64%)` / `hsl(32 92% 52%)` | In progress / checks awaiting sign-off / needs attention |
| `--color-danger` | `hsl(0 84% 71%)` | Failure / refusal / destructive |
| `--color-focus` | `hsl(240 6% 80%)` | Focus ring (global `:focus-visible`: 2 px solid, 2 px offset) |

**Type**

| Token | Value | Use |
|---|---|---|
| `--font-sans` | `"Plus Jakarta Sans"`, system sans fallbacks | UI and body text |
| `--font-mono` | `"IBM Plex Mono"`, system mono fallbacks | Labels, roles, timestamps, identifiers |
| `mono-label` utility | IBM Plex Mono 10.5 px / 1.5, tracking 0.14em, uppercase, weight 500 | Section headings, eyebrows, metadata |
| `tabular` utility | `font-variant-numeric: tabular-nums` | Numbers that change (counts, percentages) |

Fonts are self-hosted via `@fontsource/plus-jakarta-sans` and `@fontsource/ibm-plex-mono` (latin subsets, imported in `web/src/main.tsx`); zero external font requests (`OD-74`, decided 2026-12-27).

**Motion tokens** — `--animate-fade-up` (240 ms), `--animate-fade-in` (160 ms), `--animate-scale-in` (200 ms), `--animate-slide-in` (240 ms), `--animate-shimmer` (2.6 s loop, used on a full progress bar). Easing is `cubic-bezier(0.16, 1, 0.3, 1)` except fade-in.

**Surface treatments** — `.grid-backdrop` (blueprint grid fading radially; auth screens and empty states only), `.surface-sheen` (hairline top highlight on raised surfaces), `::selection` tinted with the ok hue at 35 %.

## 5. What exists today — primitives and patterns

`web/src/components/ui/` — 14 files, no external component library. Icons from `lucide-react`. Class composition through a small `cn()` helper (no `clsx`/`tailwind-merge`).

| Primitive | Variants / API | Notes |
|---|---|---|
| `Button`, `IconButton` (`Button.tsx`) | variants `primary`, `secondary`, `ghost`, `danger`, `ok`; sizes `sm` (32 px), `md` (36 px), `lg` (40 px); `loading`, `icon` | `loading` disables and sets `aria-busy`; `IconButton` requires `label` (sets `aria-label` + `title`) |
| `Dot`, `Chip`, `StatusBadge`, `ReadinessChip` (`Badge.tsx`) | tone `neutral \| ok \| warn \| danger`; `StatusBadge` maps the four Deliverable statuses (executing pulses, verified shows a check); `ReadinessChip` maps Momentum tones | The only place status colours should be decided |
| `Dialog` (`Dialog.tsx`) | `open`, `onClose`, `title`, `description?`, `footer?`, `size md \| lg` | Portalled; focus trap; Escape closes; restores focus; locks body scroll |
| `Field`, `Input`, `Textarea`, `Select` (`Field.tsx`) | `label`, `hint?`, `error?`, `optional?`; `useFieldIds(prefix)` for id/errorId pairing | Error text `role="alert"`; invalid styling driven by `aria-invalid` |
| `Tabs` (`Tabs.tsx`) | `label`, `items[{id,label,count?,countTone?}]`, `value`, `onChange` | `role="tablist"`; roving tabindex; Arrow/Home/End keys |
| `States` (`States.tsx`) | `Skeleton`, `Spinner`, `LoadingBlock`, `EmptyState` (icon, title, description, action), `ErrorState` (error, retry) | `LoadingBlock` is `role="status"`; `ErrorState` is `role="alert"` and shows title, message, `ref <requestId>`, retry |
| `ProgressBar` | `value` 0–100, `tone`, `shimmer` when 100 % | `role="progressbar"` with aria values |
| `RoleChip` | five org roles, mono-chip style; owner highest emphasis, reviewer lowest | Role emphasis mirrors the hierarchy |
| `Avatar` | initials, sizes `sm/md/lg` | Square-rounded, mono initials, decorative |
| `PageHeader` | `eyebrow?`, `title` (h1, 24→27 px), `description?`, `actions?` | One per screen |
| `SectionHeading` | mono-label heading, optional `action`; `as` h2/h3/h4 | Section titles in the metadata voice |
| `LogoMark` | SVG hull-and-keel mark, `currentColor` | The only logo asset in code (`public/favicon.svg` is the file icon) |

**Pattern-level pieces in the features** (not primitives, built with the above): toast notifications (`state/toast.tsx`), a revision counter that refetches lists after a mutation (`state/revision.tsx`), `useResource` loading/retry (`state/resource.ts`), and the status/readiness label maps in `lib/describe.ts`.

## 6. Interaction states — the standard

Every screen and every control answers for all of its states. Built vocabulary: `Skeleton`, `LoadingBlock`, `EmptyState`, `ErrorState`, `Button loading/disabled`, `Field error`, toasts for outcomes, `Chip` tones for status.

| State | What the user must see | Built pattern |
|---|---|---|
| Loading (first) | A named loading region or skeleton that matches the shape of what is coming | `LoadingBlock` / `Skeleton` — never a blank page |
| Loading (refresh) | Previous data stays on screen; the control shows busy | `useResource` keeps data while reloading the same key; `Button loading` |
| Empty | Why it is empty, what to do next, a single primary action | `EmptyState` with an action |
| Error | The server's message, a request reference, and a retry where retrying is meaningful | `ErrorState` (`role="alert"`) |
| Refusal (`403`/`422`/`409`) | The reason in product words, `what to do now`; conflicts say the item changed and show the latest | Toast with server message; 409 refetches |
| Disabled | Why it is unavailable is visible (role, missing evidence, not yet allowed) — never a silently dead control | `disabled` + adjacent explanation |
| Success | A recorded fact, not a celebration: what changed and where to see it | Toast + revised data on screen |
| Conflict / stale | The screen reloads to the latest version before the user tries again | Reload on `409`; `If-Match` echoes current version |

## 7. Accessibility — the rigid standard

Not a style choice (`docs/00-how-we-build.md` §3.5). The bar for every screen:

- **Keyboard:** every action is reachable in a sensible tab order, operable with Enter/Space/arrows, and has a visible focus ring (INV-DESIGN-4).
- **Semantics:** headings form a hierarchy (`h1` per screen from `PageHeader`); controls have accessible names; status messages use `role="status"`, errors `role="alert"`; dialogs use `aria-modal`-style trapping and labelled titles; tabs use `tablist`/`tab`/`aria-selected`.
- **Labels:** visible `<label>` for every field (`Field`); icon-only buttons carry `aria-label`.
- **Contrast:** text and state colours must meet WCAG AA on their actual surfaces; signal colours are tested against `ink` and `surface`, not assumed. The palette has not been measured yet (§12).
- **Motion:** reduced-motion honoured globally.
- **Colour is not the only carrier:** every status also has text (and usually a dot or check), never hue alone.
- **Zoom and reflow:** usable at 200 % zoom and on a narrow viewport; the shell collapses navigation below desktop width.

## 8. Copy, honesty and vocabulary

- **Names from `docs/03-vocabulary.md` only.** "Deliverable", not "task"; "Contract" with its three parts; "In dry dock / Launched / Refitting"; "Verified" only when the gate passed.
- **Labels describe facts, not vibes.** A count says what it counts; a status says what the server reported. Avoid adjectives the data does not support ("amazing", "seamless", "AI-powered").
- **Errors explain and direct.** The server's `message` plus a next step: who can do it, or what is missing. Error titles state the class of problem in product language; the message states the specific reason.
- **Honest time.** "Checked <time>" / "observed" phrasing on evidence; never "live" for a snapshot.
- **Empty and onboarding copy teaches the domain** — one sentence about what a Yard or a Deliverable is, not generic welcome text.
- **No emoji in product copy.** Icons come from the icon set.

## 9. Target shape — what the complete system must cover

The current identity is a starting point in code, not an owner-validated direction. As surfaces grow, the system must cover:

- **The full product surface map** (`docs/02-product.md` §5.9): today's auth, overview, Yard (Deliverables, Evidence, Approvals, Logbook), approvals inbox, members; later talent, collaboration, Allocation, delivery, hosting and operations screens.
- **Data display for evidence and progress:** evidence cards for each kind, Momentum presentation, timelines (Logbook, agent runs), diff or snapshot views for code facts — each with its own stale/empty/error states.
- **Long-content patterns:** tables or lists that paginate (Logbook already has a cursor and a "load older" action), long text (briefs, contracts), and details that open in place or in a dialog.
- **Notification and decision patterns:** pending approvals, toasts, inline confirmations; destructive actions confirmed.
- **Responsive behaviour:** the shell works on a laptop first; narrow layouts are usable, not designed for phones yet unless the owner says so (§13).
- **A component catalogue** that a fresh builder can read without reverse-engineering the code — this doc plus the primitives are the current substitute.
- **A recorded design review** — the token set and primitives have never been through a browser inspection; the first frontend slice does that.

## 10. Quality bar and anti-patterns

The bar is `docs/01-aim.md` §5.2. Defects specific to this layer:

- A template look: generic dashboard grid, card soup, marketing headlines that could sell anything (AG-7).
- Signal colours used decoratively, or three shades of green meaning three different things.
- A green/calm state with no evidence behind it; a Momentum label without counts reachable in one click.
- Raw wire values (`checks_passing`) or codenames ("Foundry", "Helm") on screen.
- A control that appears enabled but the server will refuse, or a disabled control with no explanation.
- Loading spinners that flash on every keystroke; layout jumps when data arrives.
- Error states that show "Something went wrong" without the server's message or reference.
- Focus traps without an exit, Escape that does not close, dialogs that lose the user's place.
- Animations longer than a quarter second that block reading; motion that ignores reduced-motion.
- Emoji as icons; icon-only controls without names; colour-only status.

## 11. Boundaries and contracts

- **Canonical token file today:** `web/src/styles.css` (`@theme`). Tokens and primitives are "recorded after" choices (`docs/00-how-we-build.md` §3.1): changing a token or adding a primitive is a significant change — record it.
- **Vocabulary is upstream.** This doc never defines a product term; `docs/03-vocabulary.md` does. A label that needs a new word goes there first.
- **Frontend implementation rules** (routing, data fetching, state, proof) live in `docs/12-frontend.md`. Backend contract rules live in `docs/13-backend-api.md`.
- **What is free:** composition and layout of a screen, copy within the voice, spacing choices, which existing primitive to use, new icons.
- **What is rigid:** tokens, signal-colour meaning, the accessibility list, the all-states rule, vocabulary, no false green.

## 12. How we prove it

- **Today (M2.0, 2026-12-27):** dark obsidian identity accepted (`OD-73`) and verified in headless Chromium (`docs/evidence/m2-0/`, 18 screenshots): live WCAG AA contrast measured (`mono-label` `5.75:1` ink / `5.71:1` sidebar, disabled `ok` `6.79:1`, `404` route `18.1:1`), `prefers-reduced-motion: reduce` honoured (`1e-05s`), `0` external font requests (`OD-74`), `390×844` mobile tabs and stepper clean (`0px` overflow), `200%` zoom (`720×450`) clean (`0px` overflow). Screen-reader walkthrough remains undone.
- **For any screen or component slice:**
  1. Render it against the real backend in a real browser; exercise loading, empty, error, disabled, success and refusal states (`docs/00-how-we-build.md` §4.2).
  2. Keyboard-only pass: reach and operate every control; visible focus; dialog trap and escape; tab arrow keys.
  3. Contrast check on the actual surfaces for text and each signal colour used.
  4. Reduced-motion check: with the OS preference on, nothing animates.
  5. 200 % zoom and a narrow viewport.
  6. Record what was seen in the report's *Verified* line.
- **DoD addition:** a new primitive ships with its states and an accessibility pass; a new screen ships with the browser proof.

## 13. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Is the current dark obsidian identity the direction?** **Decided 2026-12-27 (OD-73):** accepted by the owner from `docs/evidence/m1-5/`; polish list closed in M2.0 (`docs/evidence/m2-0/`).
- **Fonts** — **Decided 2026-12-27 (OD-74, builder default):** self-hosted `@fontsource/plus-jakarta-sans` and `@fontsource/ibm-plex-mono` (latin subsets) in `web/`.
- **Light theme** — not planned; is that final?
- **Icon library** — `lucide-react` is in use; whether it stays is significant (a dependency).
- **Mobile and narrow layouts** — supported scope: laptop-first only, or phone-usable screens for the founder's status checks?
- **Component catalogue delivery** — keep this doc plus code, or add a rendered gallery/Storybook-style page (a new dependency and a surface).
- **Density and information architecture for the founder's overview** — not a token question; an owner checkpoint decision on the first real frontend slice.
- **Design ownership and checkpoints** — who judges taste for a slice: the owner at checkpoints (today's rule); whether a designer role exists later.
- **Copy language** — English only for now; whether any localisation is planned.

## 14. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Calm interface vs honest alarm | Soft colours hide problems; a red badge on everything is noise | Signal colours only for state; status text always present; Momentum counts visible one click away |
| Compact console vs accessibility | Dense metadata and small mono labels strain contrast and size | Contrast and zoom checks in the proof recipe; AA is the floor |
| Code-first design system vs owner taste | The identity is a builder's choice nobody approved | First frontend checkpoint puts the rendered product in front of the owner; tokens are recorded as a starting point |
| Primitive reuse vs screen fit | Every screen bends a button; variants multiply | Add a variant only when the state or tone is genuinely new; record it |
| Motion vs speed | "Delightful" animation slows operators | Short purposeful motion only; reduced-motion global; content first |
| Honest states vs dev effort | Error/empty/disabled states are the first thing skipped | INV-DESIGN-3, browser proof per screen, the anti-pattern list is a review checklist |
| External font request | Privacy and offline breakage; layout shift | Open decision (§13); system fallbacks exist in both font stacks |
