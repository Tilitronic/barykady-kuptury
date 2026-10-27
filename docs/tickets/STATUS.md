# Ticket Status Ledger

Updated by the orchestrator at every state change. `done` requires an independent reviewer and a commit.

| Ticket | Title | Session | Status | Reviewer | Commit | Date |
|---|---|---|---|---|---|---|
| T-001 | Repository & toolchain baseline | 1 | done | @reviewer (rev-1) | 0f34816 | 2026-10-17 |
| T-002 | Unit/component test harness | 1 | done | @reviewer (rev-1) | 3c3fb98 | 2026-10-17 |
| T-003 | E2E + accessibility harness | 1 | done | @reviewer (rev-1, rev-2) | 4159506 | 2026-10-17 |
| T-004 | Documentation alignment & verified brand values | 1 | done | @reviewer (rev-1, architecture checkpoints) | 670dfc8 | 2026-10-17 |
| T-005 | CI quality gates | 1 | done | @reviewer (rev-1) | c3d751e | 2026-10-17 |
| T-006 | Brand tokens & Quasar mapping | 2 | done | @reviewer (rev-1) + @architector (arc-1) | a7a8c5c | 2026-10-18 |
| T-007 | Typography: self-hosted Inter + scale | 2 | done | @reviewer (rev-2) + @designer (des-2) | 622d7a7 | 2026-10-18 |
| T-008 | BrandLogo component | 2 | done | @reviewer (rev-2) + @designer (des-2) | 08e5b45 | 2026-10-18 |
| T-009 | Locale routing, detection, persistence | 2 | done | @reviewer (rev-2) | fd5cb85 | 2026-10-18 |
| T-010 | Theme preference system | 2 | done | @reviewer (rev-1) | 9c36396 | 2026-10-18 |
| T-011 | Public shell: header, nav, footer, a11y | 2 | done | @reviewer (rev-2) + @designer (des-2) + orchestrator a11y spot-check | f4edb78 | 2026-10-18 |
| T-012 | Content schema migrations | 3 | done | @reviewer (rev-1) + @architector (arc-1) | 5116568 | 2026-10-18 |
| T-013 | RLS policies & admin claim | 3 | done | @reviewer (rev-1) + @architector (arc-1) | 85c4d8e | 2026-10-18 |
| T-014 | Storage buckets & upload policy | 3 | done | @reviewer (rev-1) + @architector (arc-1) | 0208ee3 | 2026-10-18 |
| T-015 | Generated types & feature data access | 3 | done | @reviewer (rev-1) + @architector (arc-1) | e819aa2 | 2026-10-18 |
| T-016 | About: organization content | 4 | done | @reviewer (rev-1) + @designer (des-2) | 3f455c1 | 2026-10-18 |
| T-017 | About: documents (in-app regulation reader) | 4 | done | @reviewer (rev-1) + @designer (des-1) | 17a1063 | 2026-10-18 |
| T-018 | About: team | 4 | done | @reviewer (rev-1, rev-2) + @designer (des-1) | 166a104 | 2026-10-18 |
| T-019 | Projects: listing, detail, draft protection | 4 | done | @reviewer (rev-1, rev-2) + @designer (des-1) | 882bfad | 2026-10-18 |
| T-020 | Publications: listing, detail, files | 4 | done | @reviewer (rev-1) + @designer (des-1) | 33f4db0 | 2026-10-18 |
| T-021 | Contact page | 4 | done | @reviewer (rev-1, rev-2) | 5def43d | 2026-10-18 |
| T-022 | Support page | 4 | done | @reviewer (rev-1) + @designer (des-1) | ba2510b | 2026-10-18 |
| T-023 | Calendar adapter function | 7 | done | @reviewer (rev-1) + @architector (arc-1) | e2c3168 | 2026-10-19 |
| T-024 | Events page | 7 | done | @reviewer (rev-2) + @designer (des-1/des-2) | a348aa3 | 2026-10-19 |
| T-025 | Homepage composition | 7 | done | @reviewer (rev-3) + @designer (des-1/des-4) | d6dc4cf | 2026-10-19 |
| T-026 | Admin auth & layout | 8 | done | @reviewer (rev-1) + @designer (des-1, des-2) | 5b86d33 | 2026-10-19 |
| T-027 | Admin projects CRUD | 15 | done | @reviewer (rev-1) + @architector | — | — |
| T-045 | Admin mutation hardening (transactional save + lifecycle invariant, from T-027 gates) | 15 | done | @reviewer (rev-1) + @architector (approve-with-follow-ups) | — | — |
| T-046 | Capability-scoped admin roles (D-42, blocks T-028/T-029) | 15 | done | @reviewer (rev-1 security) + @architector (approve-with-follow-ups) | — | — |
| T-028 | Admin site pages & team CRUD | 6 | done | @reviewer (rev-1) + @architector | — | — |
| T-029 | Admin publications, documents, uploads | 6 | done | @reviewer (rev-1) + @architector | — | — |
| T-030 | Admin featured ordering | 6 | done | @reviewer (rev-1 SHIP) | — | — |
| T-031 | Admin event mapping & translation coverage | 6 | done | @reviewer (rev-1) + @architector | — | — |
| T-032 | Full E2E journey matrix | 7 | done | @reviewer (rev-1) | — | — |
| T-033 | Accessibility audit & fixes | 7 | done | @reviewer (rev-1) | — | — |
| T-048 | Organization settings, visibility flags & tabbed admin | 16 | done | @reviewer (re-gate SHIP) + @architector (definer approve) | — | — |
| T-034 | SEO, metadata, deploy configuration (favicon delivered early; manifest/OG remain) | 7 | done | @reviewer (rev-1) + @architector | — | — |
| T-035 | Release readiness & handoff | 7 | done | @reviewer (rev-1) + @architector | — | — |
| T-036 | Support: "what your support does" content slot (deferred from T-022) | — | todo | — | — | — |
| T-037 | Local demo environment & mock services (demo Supabase data, Bun calendar mock, `pnpm demo`) | 8 | done | @architector (arc-1) + @reviewer (rev-1) | 5b86d33 | 2026-10-19 |
| T-038 | One canonical slug per entity across all locales (D-24) | 9 | done | @reviewer (rev-1) + @architector (arc-3) + @designer (des-2) | cfc67a6 | 2026-10-20 |
| T-039 | Consolidated area pages with TOC + two-source site search (D-25, D-26) | 10 | done | @reviewer (rev-1) + @architector (arc-3) + @designer (des-2) | d61b5dc | 2026-10-20 |
| T-040 | Unified long-form reader for documents/publications (language `?lang=`, TOC, reading controls, images, a11y) | 11 | done | @reviewer (rev-1) + @architector (arc-3) + @designer (des-2) | ff7788e | 2026-10-21 |
| T-041 | Content import pipeline (MD, DOCX) + private source files + admin preview (no editor); ODT deferred | 12 | todo (converters + validators in tree; MD/DOCX upload UI parked in `feature/file-import` — merge/exposure decision pending) | — | — | — |
| T-042 | Google Docs import/sync (Drive export → stored sanitized copy; no iframe) | 15 | done | @reviewer (rev-1 FIX, rev-2 CLOSE) | — | — |
| T-043 | Social links (Facebook, Instagram, Telegram) in header, footer and contact | 11 | done | @designer + live smoke | 400a884 | 2026-10-21 |
| T-044 | Post-review remediation: security, performance, readability | 11 | done | security/performance/readability reviews + remediation | 93065fa | 2026-10-21 |
| T-049 | Quasar-first UI consolidation: `Bk*` seam, SCSS-only styling gate, component migration (D-43…D-53) | 17 | done | @reviewer (rev-1, rev-2 closure: no residual findings) | 286cf0d…3448b4f | 2026-10-27 |
| T-050 | Security hardening after ana004 (auth policy, CSP pin, audit trail, secret naming; D-55 refuses the admin-SPA split) | 17 | done (operator actions outstanding) | @analyzer (ana004) | 6db3c06…c74e7e6 | 2026-10-27 |

**Session 17 — owner-driven UI/data batch (2026-10-27):**

- Projects page now uses the shared About rail layout, one flat list, pinned projects first (visible `Pinned`), then newest by `start_date`/`published_at`; TOC lists every project; legacy `#featured`/`#all` deep links preserved (`456c119`, D-57).
- Project attachments: `project_attachments` + RLS + atomic RPC + data modules (`c6da501`), public section hidden when empty and an admin label/link editor that saves after the project exists (`df8365c`).
- Footer carries a quiet admin sign-in link (`0cba20f`); `pnpm dev` now starts the mocked calendar (`ad1ef7a`); demo seed holds 14 projects with idempotency proof (`df68b56`).
- Deployment + Google Calendar runbooks (`13e1919`, `4172bca`); security hardening in T-050.
- Featured projects now render as a shared 5-slot carousel (featured by rank, filled with recent published), upcoming events use the same carousel and the section is absent when empty, and every event card carries an add-to-calendar link (`f320295`, `90d1529`). Horizontal-overflow regressions at 320/360/640 px were fixed at the root: slotted cards needed `position: relative` so their SR-only absolute spans scroll inside the rail.
- Cleanups: dead `featuredProjects()` and unused `home.eventsEmpty` retired (`110079b`).
- **Final gate:** `scripts/ci-local.sh` **8/8 PASS** at `b86ef3e` — 181 files / 1761 unit tests, 290 E2E, real pgTAP, production build.
- **Review (session-17 batch):** 6 findings, 5 fixed — SCSS tag on the new rail, Bun scope in `architecture.md`, generated-CSP guidance in the Calendar guide, calendar-key wording in T-050, retired `projects-featured` search entry (relabelled the flat-list entry in all locales). One accepted follow-up: the homepage skeleton rail duplicates the carousel's slot/gap breakpoint math (drift hotspot, not a defect).
- **Deployment runbook fact-checked:** the documented `pnpm verify:deploy` did not exist at the root (only app-local) — a delegating root script was added; the quickstart now states why each step is required; the root-user section leads with `SUPABASE_SECRET_KEY`.
- **Open owner decision:** PRD §6 still lists publication admin as MVP while D-54 parks it for the next release.

**Release scope changes (2026-10-26):**

- **T-020 / T-029 / publication parts of T-040 are parked** for the next release (D-54). The full implementation — public and admin pages, feature modules, search integration, coverage, i18n, unit and E2E tests — is preserved on branch `next-release/publications` (pushed to origin). `main` keeps the database schema, migrations and generated types. Historical rows stay `done` because they were delivered and reviewed; they are simply out of scope for this release.
- **T-049 implemented, awaiting review:** 90 components (81 at audit time), decisions D-43…D-53. Phases 0–5 landed (`286cf0d` … `f61f7fd`): 31 `Bk*` wrappers, SCSS-only styling gate, controls, files/forms, dialogs, and the QLayout/QDrawer shell with a modal focus trap. Final `scripts/ci-local.sh`: **8/8 gates pass** (169 files / 1631 unit tests, 275 E2E, pgTAP real, build green). 10 native controls remain in 4 files, each with a recorded reason (T-049 §5a). Owner visual pass (Phase 6) is still outstanding and is not a code gate. Rev-1 found one real enforcement hole (the seam gate skipped whole directories), one spec-wording bug (admin landmarks), and one stylistic divergence; all three are fixed in `3448b4f` and rev-2 confirmed closure with **no residual findings**.

## Session log

| Session | Started | Closed | Handoff file | User verified |
|---|---|---|---|---|
| 1 | 2026-10-17 | 2026-10-17 (T-001…T-005 all done; restart + lane probe verified) | `HANDOFF-S1-2026-10-17.md` | push pending (main ahead 4) |
| 2 | 2026-10-17 | 2026-10-18 (T-006 + T-009 done & reviewed; T-007/T-008/T-010/T-011 parked) | `HANDOFF-S2-2026-10-18.md` | push pending (main ahead 3) |
| 3 | 2026-10-18 | 2026-10-18 (T-007 + T-008 + T-010 + T-011 done & reviewed; Session 2 parked range cleared; + favicon, route-title fix, §10 designer-model change) | `HANDOFF-S3-2026-10-18.md` | push pending (main ahead 18) |
| 4 | 2026-10-18 | 2026-10-18 (data-layer block T-012 + T-013 + T-014 + T-015 done & reviewed against a local Supabase stack; + §10 qwen3.7-plus → qwen3.8-flash retarget) | `HANDOFF-S4-2026-10-18.md` | pending (restart OpenCode for the model change; push pending — main ahead 31) |
| 5 | 2026-10-18 | 2026-10-18 (T-016 done & reviewed; T-017 implemented + spec-reviewed, design gate blocked on designer-model funding; D-12 resolved; + §10 designer model fix) | `HANDOFF-S5-2026-10-18.md` | pending (restart OpenCode for the designer model; push pending) |
| 6 | 2026-10-18 | 2026-10-18 (T-017 design gate closed after restart; UI range T-018 + T-019 + T-020 + T-021 + T-022 done & reviewed with quick fixes applied; + shared media/file URL seam; + T-036 created) | `HANDOFF-S6-2026-10-18.md` | pending (push pending — main ahead; run `pnpm test:e2e --workers=1`) |
| 7 | 2026-10-19 | 2026-10-19 (T-023 + T-024 + T-025 done & reviewed; + real brand-emblem favicon correction; D-23 Netlify base; favicon v=4) | `HANDOFF-S7-2026-10-19.md` | pending (push pending — main ahead; run `pnpm test:e2e --workers=1`) |
| 8 | 2026-10-19 | 2026-10-19 (T-037 + T-026 done & reviewed; local demo env, calendar mock, admin shell, carry-over fixes; review hardening: RLS boundary check, PID identity, architecture record; post-close demo env/CSP defect fixed and browser-verified) | `HANDOFF-S8-2026-10-19.md` | pending (push pending; run `pnpm demo` with `DEMO_DEV_PORT=9200` + `pnpm demo:check`) |
| 9 | 2026-10-20 | 2026-10-20 (T-038 done & reviewed; canonical slugs across all content URLs, redirect machinery deleted, naming pass, 404 back-links, CSP/redirect hardening, UX regressions fixed, demo seed collision fixed) | — | pending (push pending) |
| 10 | 2026-10-20 | 2026-10-20 (T-039 done & reviewed; About/area pages with TOC, two-source site search, review fixes; 916 unit / 115 E2E / 300 pgTAP; live smoke 12/12) | — | pending (push pending) |
| 11 | 2026-10-21 | 2026-10-21 (T-040, T-043 and T-044 done; unified reader, social links, search-close fix, security headers, route splitting, lean payloads, readability; 1065 unit / 136 E2E / 397 pgTAP; live smoke) | `HANDOFF-S11-2026-10-21.md` | pending (push pending) |
| 12 | 2026-10-21 | 2026-10-21 (S12 handoff written; ledger updated; no new ticket closes) | `HANDOFF-S12-2026-10-21.md` | pending (push pending) |
| 13 | 2026-10-21 | closed (post-restart: TUI 3.0.5 live, code-navigator/designer smokes green, designer UI queue reconciled + reviewer rev-1 gated, 3 session commits; T-041/T-042 stay todo, Google vertical wants a reviewer gate) | `HANDOFF-S13-2026-10-21.md` | pending (push pending: main 80+ commits ahead, feature/file-import local) |
| 14 | 2026-10-22 | closed (D-40 FreeSerif applied + reviewer rev-2 gated: 9 subset woff2, coverage gate, Inter dep dropped; 1240 unit, typography E2E, build green; observer lane unfunded so brandbook audit done by orchestrator via text extraction — owner visual pass outstanding) | `HANDOFF-S13-2026-10-21.md` | pending (push pending — owner runs `git push origin main` + `git push -u origin feature/file-import`; second push needed after any follow-ups) |

## Next session (planned)

- **Session 12** — T-041 import pipeline (MD + DOCX, private source files, admin preview); T-042 Google Docs import/sync (OAuth + service account); deferred performance F2 (publication-detail single fetch) and F4 (Quasar CSS/test pipeline). See `HANDOFF-S12-2026-10-21.md`.
- **Session 13 (hosting phase)** — deploy validation (D-23 base root), cloud Supabase + production migrations/Storage, real Google Calendar credentials (D-07), real content authoring through the admin, SEO/OG/analytics (T-034, including pinned CSP origin + hreflang), release readiness (T-035), accessibility audit (T-033), full journey matrix (T-032), and admin CRUD tickets T-027…T-031 against the canonical-slug model.
- `NGOinfoSources/` is now ignored and untracked (`d7b1c8e`); the material is still present in pushed history (`bec10ba`) — decide on a history purge before the hosting phase.
- Local workstation note: port 9000 is occupied by the `poetry-dev` Docker container. Use `DEMO_DEV_PORT=9200 pnpm demo` (and `DEMO_BASE_URL=http://127.0.0.1:9200 pnpm demo:check`) unless that container is stopped.
