# T-049 — Quasar-first UI consolidation (SCSS-only styling) — PLAN v4 (decided)

**Status:** EXECUTING. Phase 0 landed (`286cf0d`); decisions D-43…D-53 recorded
in `DECISIONS.md`. Phases 1–5 pending, shell last.
**Owner directive (2026-10-26):** use as many ready-to-use Quasar components as
possible; no Quasar class-to-style syntax (SCSS only); reused primitives become
full-word `Bk*` wrappers; the analyzer decides the open questions.
**Evidence base:** `knowledge/ana003-quasar-migration-audit/` (81/81 components,
D1–D11, corrections C1–C10) and `docs/tickets/T-049-component-inventory.md`
(regenerate with `node scripts/ui-inventory.mjs`; after the publications
carve-out: 75 components, 35 native controls, 0 utility tokens, 18 seam users).
**Stack:** Quasar `^2.35.1` (a11y features from 2.25+ available), `cssAddon`
off, `material-icons`/`roboto-font` removed (T-044/F4b), local `iconMapFn` icon
set (T-032).

---

## 1. Corrections to earlier plan versions (kept visible)

| # | Earlier claim | Reality |
|---|---|---|
| 1 | v1: "zero naked controls" | False — the grep pattern missed multi-line `<button` openings. The inventory script now parses SFCs mechanically (comments blanked, class-attribute-only scanning, absolute line numbers). |
| 2 | v2: only the LongFormReader language chips are native | 35 native control instances in 19 files after the publications carve-out (D-54); every one has a verdict (§2). |
| 3 | v2/v3: utility-class debt is 61/89 tokens in 1/7 files | Both were measurement artefacts (`scope="col"`, `colspan`, comments). True count after the Phase 0 rewrite: **0**. |
| 4 | "`UiConfirmDialog` wraps QDialog" | It is 195 lines of bespoke modal. D-51 adopts QDialog with a portal-aware test rewrite. |
| 5 | "Icons must be decided before Phase 2" | Already shipped: `boot/icons.ts` + `config/quasarIconMap.ts` (31 names, unit + E2E guard). Only `menu` is missing (D-47). |
| 6 | "Eliminate the PageToc/ReaderToc split" | They are already one implementation + controlled wrapper (D-53). No-op retired. |
| 7 | `:breakpoint="1024"` for the drawer | The app's drawer band is 1280 px (`AppHeader.vue:458`); use 1279 (D-50). |

---

## 2. Native-control disposition — 35 instances, 19 files

Regenerate from the inventory before citing. Verdicts are grouped; each file's
line numbers live in `T-049-component-inventory.md`.

**Adopt Quasar (13 components):**

| Site(s) | Replacement | Decision / note |
|---|---|---|
| `AdminTabs.vue`, `AdminLocaleTabs.vue`, `AdminProjectEditPage.vue` tablists | `BkTabs`/`BkTab` (+ `BkTabPanels`) | Deletes 3 hand-rolled tablists and their roving-tabindex code; panel ids must be re-expressed |
| `ThemeToggle.vue` | `BkToggle` | `role="switch"` + `aria-checked` built in; label-in-name must survive |
| Reader language chips (`LongFormReader:55`) | `BkOptionGroup` radio | D-49/D-34; `#label` slot keeps per-option `lang` |
| 3 × file inputs (documents, projects, team) | `BkFile` | Never QUploader (no server endpoint; uploads go through Supabase modules) |
| `BkConfirmDialog` internals | `BkDialog` (QDialog) | D-51 |
| `SiteSearch` modal shell | `BkDialog` | D-46; keep combobox/listbox internals |
| Reader steppers (`ReaderControls`) | `BkBtnGroup` + `BkButton` | QBtnGroup emits no group role — we supply `role="group"` + label |
| `AppHeader` hamburger, `MobileBottomNav` "More" | `BkButton` | Opens `BkDrawer` / panel |
| Sign-in form | `BkForm` + `BkInput` + `BkButton type="submit"` | Auth boundary: live-region + field-error tests must stay green |
| Plain action buttons: `ContentUpdateBanner`, `AdminLayout` sign-out, `AdminDeniedPage`, `events.vue` retry, `LongFormReader` retry | `BkButton` | Retry focus moves to the status region after activation |
| Shell (`PublicLayout`, `AdminLayout`, `AppShell`, `AppHeader` panel, `AppFooter`) | `BkLayout`/`BkHeader`/`BkPageContainer`/`BkPage`/`BkFooter`/`BkDrawer` | Phase 5, D-50 |

**Keep native (with reasons):** `LanguageSwitcher` (D-52 — encodes user-reported
hover/focus/pin fixes; QMenu cannot express them), `SiteSearch` internals (D-46),
`PageToc`/`ReaderToc` `<details>` (D-48) and their list tree, every admin
`<table>` and ordered list (D-45), `MobileBottomNav` icon shapes, `SocialLinks`,
`BrandLogo`, `EventCard`/`ProjectCard`/`PublicationCard`/`PersonCard`/cards and
detail bodies, `DocumentsSection`, `ActionLink`, `ContactChannels`,
`SectionShell`, `LocalizedRichText`/`SitePageBody`/`AstBody` (content rendering
stays semantic HTML), `TranslationStatus`, `AdminSubmitShell`, `AdminDashboard`,
`404`/`not-found`, and the public pages.

---

## 3. Wrapper catalogue — 36 when finished

**Existing 16 (renamed, Phase 0):** `BkBanner` `BkButton` `BkCard`
`BkCardSection` `BkCheckbox` `BkConfirmDialog` `BkExpansionItem` `BkForm`
`BkInput` `BkItem` `BkItemSection` `BkList` `BkSelect` `BkSkeleton` `BkSlider`
`BkTooltip`.

**Added in Phase 2 (`d45bb07`, 7):** `BkToggle` `BkTabs` `BkTab`
`BkTabPanels` `BkTabPanel` `BkOptionGroup` `BkBtnGroup` — plus the shared
`tabWiring.ts` id/keyboard helper (per-instance registry, not global state).
BkTabs upgrades Quasar's manual activation to WAI-ARIA automatic activation;
BkTab/BkTabPanel own the missing `aria-controls`/panel-id link.

**Added in Phase 3 (`5c73247`, 1):** `BkFile` (QFile — not QUploader: uploads go
through the Supabase feature modules, and QFile enforces `accept` before emitting).

**Added in Phase 4 (`87cca23`, 1):** `BkDialog` (QDialog seam: portal, `aria-modal`
via the backdrop, focus move-in/recapture/restore, Escape → dismiss, `data-autofocus`).
`BkConfirmDialog` now runs on it (Cancel is the `data-autofocus` safe action) and the
search modal shell uses it while keeping its combobox internals (D-46).

**Added in Phase 5 (`78215c5`, 6):** `BkLayout` `BkHeader` `BkPageContainer`
`BkPage` `BkFooter` `BkDrawer` — plus `useFocusTrap` (`b1550bf`) because QDrawer
documents that it never traps focus and the drawer is now a modal surface, and the
phone-band search placement fix (`f61f7fd`) so exactly one `SiteSearch` instance
exists in the DOM at any band.

**Final seam: 31 wrappers.** `BkInnerLoading` `BkLinearProgress` `BkSpinner`
remain deferred — no busy surface where the swap is low-risk.

**Deferred (2):** `BkImg`, `BkScrollArea`.

Every new wrapper test asserts its DOM/a11y contract (see ana003 §3): switch
role and label-in-name, tablist/roving tabindex/panel ids, radiogroup + arrow
keys, file input association, dialog focus cycle, landmark elements, drawer
`<aside>` + explicit label, busy surfaces with a localized name.

---

## 4. Phases (decided order — shell last)

| Phase | Work | Gate |
|---|---|---|
| **0a — Gate repair** | ✅ `ALLOWED_DIRS` → `components/bk`; ✅ styling-policy test; ✅ utility-class cleanup; ✅ inventory script fixed (comments blanked, class-attribute-only scan, absolute lines) | unit |
| **1 — Icon map** | ✅ `menu` added to `ICON_PATHS` + test entry (`c6e0735`). Rule going forward: every call-site `icon=` name must exist; visual check of internal glyphs | unit (14 tests) + `icon-map` E2E |
| **2 — Controls** | ✅ wrappers (`d45bb07`); ✅ admin tablists (`d54bc82`); ✅ theme + reader chips/steppers/retry (`e711b42`); ✅ plain action buttons (`188b6be`); ✅ header tests install Quasar (`2236a22`). Semantics: chips are a radiogroup with `aria-checked` + per-option `lang` (D-49); tab ids preserved explicitly; retry moves focus to the status region | **164 files / 1599 unit tests pass**; typecheck, lint, format green; focused E2E (shell, mobile-bottom-nav, events, admin-auth, content-revalidation) 48 passed |
| **3 — Files & forms** | ✅ `BkFile`×3 (`5c73247`), sign-in on `BkForm`/`BkInput`/`BkButton`; QFile emits a single `File` and rejects unsupported picks via `@rejected` (save guarded); busy-surface swap skipped as not low-risk. ✅ focus-ring fix for QToggle's `.no-outline` (`48f047f`) | **165 files / 1602 unit tests**; keyboard-journeys 11/11; admin E2E 19/19 |
| **4 — Dialogs** | `BkDialog` inside `BkConfirmDialog`; SiteSearch shell → `BkDialog` (keep internals) | unit (portal-aware) + search E2E + `ci-local.sh` |
| **5 — Shell** | ✅ QLayout family for Public/Admin (`78215c5`); `AppShell` intentionally left minimal (documented — QLayout there would be complexity without a requirement); `BkDrawer` for `#app-panel` at breakpoint 1279; modal focus trap added (`b1550bf`); drawer search fix (`f61f7fd`); skip link first, `BkPage` dvh override. Landmarks: **public shell** = one banner + one contentinfo + one main; **admin shell** = one banner + one main, with no contentinfo because the admin surface has never had a footer (preserving prior behaviour) | **all 8 `ci-local.sh` gates pass**: 169 files / 1631 unit tests, 275 E2E, pgTAP real (not skipped), build green |
| **6 — Polish** | Owner-gated visual pass on demo `:9200` (Docker + demo + human eyes) | human sign-off |

**Per-phase rules:** focused test first (red for the right reason) →
implement → focused test → lint/typecheck → affected E2E → build. Never delete
or weaken an a11y assertion without an equivalent replacement. No utility
classes in authored markup (enforced). Full `ci-local.sh` only at Phases 3, 4, 5.

---

## 5. Risks (from ana003 §4)

1. Phase 5 can break landmark/skip-link/focus assertions in five E2E specs at
   once — hence last, with the full gate.
2. QDrawer does not trap focus (documented) — keep the tested composable and
   assert it; breakpoint 1279.
3. QTable would un-name five admin tables — refused (D-45). Overruling requires
   a recorded caption/`scope` substitution.
4. QBtnToggle contradicts D-34 — refused (D-49).
5. Measurement tooling was unreliable — the script is fixed and must be
   re-run before citing numbers; a rename and its guard must land in the same
   commit (the `ui/→bk/` transient proved the gate is non-vacuous).

---

## 5a. Remaining native controls — 10 instances, 4 files (deliberate)

Regenerated inventory after Phase 5. Every remaining native element has a
recorded reason; none is an oversight.

| File | Elements | Why it stays native |
|---|---|---|
| `LanguageSwitcher.vue` | 2 buttons (trigger + option) | D-52: its 447 lines encode user-reported hover/focus/pin fixes (pointer-leave grace, hover bridge, `aria-current`) that QBtnDropdown/QMenu cannot express; adopting them would change behaviour, not just markup. |
| `PageToc.vue` | `<details>`/`<summary>` | D-48: the mobile disclosure works with zero JS and the rail deliberately has no chevron affordance; QExpansionItem buys nothing here. |
| `ReaderToc.vue` | 1 toggle button | Same disclosure family as the TOC (it only toggles the reader rail). It is styled outside the brand button scale (muted hairline, small type); a `QBtn` would need its internals re-skinned, which is a visual change with no semantic gain. Revisit in the owner visual pass if the styling should converge. |
| `SiteSearch.vue` | trigger, combobox input, close, chip, result buttons | D-46: the two-source combobox/listbox with independent per-section states is hand-built by design; only the modal shell was moved to `BkDialog`. The chips remain a button group with `aria-pressed` (QBtnToggle would contradict the same reasoning as D-49). |

Everything else in `src/` renders through the `bk/` seam: 59 of 90 components
import a `Bk*` wrapper or Quasar through it, and the seam gate fails CI on any
direct `from "quasar"` UI import or raw `q-*` tag outside `bk/`.

## 5b. Verification (final)

`bash scripts/ci-local.sh` — **8/8 PASS** with Docker + the local Supabase stack
running, so gate 6 executed `supabase test db` rather than skipping:

| Gate | Result |
|---|---|
| 1 Install (frozen lockfile) | PASS |
| 2 Formatting (oxfmt) | PASS |
| 3 Lint (oxlint + oxfmt) | PASS |
| 4 Type check (vue-tsc) | PASS |
| 5 Unit/component (vitest) | PASS — 169 files / 1631 tests |
| 6 DB/RLS (pgTAP) | PASS — real run |
| 7 Playwright E2E | PASS — 275 tests |
| 8 Production build | PASS |

Two defects were found only by running the full gate, not by the per-phase
subsets: a stale publication fixture in `search.spec.ts` (retargeted in
`db8cc85`) and the 320 px drawer/search regression (`f61f7fd`). Recorded here
because it is the reason the orchestrator runs the whole suite once at the end.

## 6. Open owner actions (unchanged, independent of T-049)

Push the ~103-commit backlog, provision production (Supabase/Netlify/Google),
supply real content, and run the Phase 6 visual pass. These remain the critical
path to launch; none block Phases 1–5.
