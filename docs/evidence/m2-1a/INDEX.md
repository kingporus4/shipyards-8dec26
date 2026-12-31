# M2.1a Deliverable Trust — Screenshot Gallery Index

Browser verification pack for **M2.1a** — Keel trust rules (`OD-24`, `OD-25`, `OD-26`, `OD-27`, `OD-28`, decided 2026-12-27 as builder defaults — owner may redirect).

`docs/evidence/m1-3/`, `m1-4/`, `m1-5/`, and `m2-0/` are untouched as historical records. Every state below was reached through the real local stack (`shipyards_m21a` embedded PostgreSQL 17 with `0001_init.sql` and `0002_keel_trust.sql`, `platform` on `:4100` with `AI_PROVIDER=stub` and no keys, `web` on `:5173`, headless Chromium). No mocked data (legacy incomplete deliverable row was seeded directly in Postgres only to verify read/flag behaviour for pre-existing rows).

**Count:** 11 screenshots (`docs/evidence/m2-1a/`).

## Gallery

| File | Viewport | What it proves |
|---|---|---|
| `01-new-deliverable-validation.png` | 1440×900 | **OD-24 (create):** New Deliverable dialog removes `optional` from all three contract fields and shows inline `Required.` validation under each missing field before submit. |
| `02-incomplete-contract-flagged-ui.png` | 1440×900 (full) | **OD-24 (legacy read/flag):** Seeded legacy deliverable `Legacy scope draft` (`f6876855-884a-41c3-8c96-c87cffdac3ce`) remains readable and displays an amber `INCOMPLETE CONTRACT` row chip and header notice naming `Missing Architectural boundary, Definition of done.` |
| `03-contract-incomplete-refusal-toast.png` | 1440×900 | **OD-24 (server refusal):** Clicking `Start executing` on `Legacy scope draft` hits the live API and surfaces the `422 contract_incomplete` toast: `"Contract incomplete / Complete all three contract fields before moving this deliverable past Scoped. / contract_incomplete · ref 4fca8f1e"`. |
| `04-gate-waiting-for-stages-with-evidence.png` | 1440×900 (full) | **OD-26 (stages at gate):** `Billing engine` (`checks_passing`) with passing `MANUAL SIGN-OFF` already linked and 3 open stages shows `WAITING FOR STAGES`, distinct stage explanation, and disabled `Verify deliverable`. |
| `05-manual-signoff-allowed-owner.png` | 1440×900 (full) | **OD-27 (owner allowed):** `Evidence` tab (single surface) as `owner` (`Ada Owner`) records note `"Owner reviewed contract and approved verification once stages complete."` → inline confirmation + `MANUAL SIGN-OFF` card (`signed off by Ada Owner · role owner`). |
| `06-manual-signoff-refused-builder.png` | 1440×900 | **OD-27 (builder refused):** Stale-role tab (`Ben Builder`, `builder@m21a.test`, loaded while `admin` then downgraded to `builder` in DB before submit) → real `403 forbidden` refusal shown inline and in toast (`"Not permitted / This action requires the admin role or higher. / forbidden · ref 6ccda0c9"`), while `onForbidden` refreshes sidebar role chip to `BUILDER` and locks the form (`Manual sign-off requires the owner or admin role.`). |
| `07-audit-requester-recorded.png` | 1440×900 (full) | **OD-25 (audit requester):** `Evidence` tab after verifying `Billing engine` shows `MANUAL SIGN-OFF` card alongside `AUDIT · NEEDS WORK` card displaying `agent deliverable-auditor · requested by Ada Owner · model stub · stub-1 · run c6b52e62`. |
| `08-verified-frozen-view.png` | 1440×900 (full) | **OD-28 (verified freeze):** Verified `Billing engine` (`v4`, `e823fee5-481d-4eb5-8ec6-cb86ebce516b`) reads `Verified. Evidence on record from Dec 27, 2026, 12:39. This deliverable is closed and frozen.`, hides `Edit contract`, and disables stage checkboxes. See browser `fetch` refusal proofs below. |
| `09-spine-logbook.png` | 1440×900 (full) | **Audit trail:** Logbook displays chronological events including `Manual sign-off recorded`, `Audit evidence recorded`, `Agent run finished/started`, `Deliverable moved to Verified`, and `Stage completed` ×3. |
| `10-mobile-deliverable-gate.png` | 390×844 (full) | **Mobile viewport:** Deliverable detail/gate fits cleanly at `scrollWidth: 390, clientWidth: 390` (zero horizontal overflow). *Minor cosmetic note:* on the compact `AUDIT · NEEDS WORK` card at `390px`, `just now` wraps onto its own line below the title. |
| `11-mobile-evidence-signoff.png` | 390×844 (full) | **Mobile viewport:** `Evidence` tab with `Manual sign-off` form fits cleanly at `scrollWidth: 390, clientWidth: 390` (zero horizontal overflow). |

## Refusal & Browser Checks

- **`contract_incomplete` (UI click, `03-`):** `POST /api/v1/deliverables/f6876855-884a-41c3-8c96-c87cffdac3ce/status` → `422 contract_incomplete` (`ref 4fca8f1e`), rendered in toast with message, code, and ref.
- **`forbidden` (UI stale-role click, `06-`):** `POST /api/v1/yards/:yardId/evidence/manual-signoff` → `403 forbidden` (`ref 6ccda0c9`), rendered inline and in toast; sidebar role chip auto-refreshed to `BUILDER`.
- **`deliverable_frozen` (live browser `fetch` against `08-`):** Because the UI hides `Edit contract` and disables stage checkboxes once `verified`, `PATCH /api/v1/deliverables/e823fee5-481d-4eb5-8ec6-cb86ebce516b` (`If-Match: "v4"`) → `422 deliverable_frozen` (`ref 8c0107ef-70f5-47d4-aa2b-976ab30f3240`), and `POST /api/v1/stages/34c11802-7c36-49a9-9c0a-6d081839a7ab/complete` → `422 deliverable_frozen` (`ref 390af15c-3120-458f-8abb-a42e79165784`). Both paths are also covered in `platform/tests/keel.test.ts` and `evidence.test.ts`.
- **Storage & network:** `localStorage: []`, `sessionStorage: []`, `cookieNames: ["sy_csrf"]`, unexpected `nonOk: []`, reload persistence `persistedHasManualSignoff: true`.
- **Mobile overflow:** `10-` and `11-` both `scrollWidth: 390, clientWidth: 390`.
