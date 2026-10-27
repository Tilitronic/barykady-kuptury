# Analysis Report: Admin & Import Access Model — decision analysis for the T-041/T-042 reviewer block and the "root + partial rights" question

**Ticket anchor:** T-042 (Google Docs sync), T-041 (content import), T-027 (shipped mutation pattern), T-045 (atomic RPC rollout)
**Requested by:** orchestrator on behalf of the owner · **Analyst:** @analyzer · **Date:** 2026-10-22
**Stance:** read-only decision analysis. No code, no migrations, no tickets edited. This report ends at a *recommendation the owner accepts or overrules*.

---

## 1. Problem statement

A reviewer blocked T-041/T-042 close: the shipped Google-import vertical (commit `52b9724`) authenticates to Drive with **one shared server-level credential** (a single refresh token in Netlify env), while **D-31** — an already-*decided* owner decision — requires **per-admin OAuth + Google Picker (`drive.file`, per-person consent)** as the default mode, with a service-account mode as the *optional second* mode. The owner separately doubts the implicit "admin = god" model and asks for **a root admin who grants partial rights** (e.g. one editor may only post publications).

The two questions are coupled through one mechanism — the single claim `app_metadata.role = 'admin'` (D-17) — but they are **independent decisions**: A (Google auth) does not change the DB write path; B (role granularity) does not change who consents at Google. Both, however, must land on the *same* enforcement primitives, so they are analyzed together.

**Methodologies applied:** 5-Whys (root of the divergence), Inversion (guarantee-failure list → avoided by construction), MECE option sets, stakeholder-motivations, levels-of-abstraction, trade-off matrix, boundary cases (owner leaves / token revoked / zero-scope editor / mixed storage buckets), time-perspective (1 month / 1 year), evidence-backed decision variants (AGENTS.md §10 EBDV: ≥2 genuine options + status-quo variant, evidence tiered, 'because' justification).

---

## 2. Ground truth (verified in repo, 2026-10-22)

### 2.1 Where the admin claim is evaluated — exactly four mirrors, one canonical expression

| # | Mirror | File | Expression |
|---|--------|------|-----------|
| 1 | **DB (authoritative)** | `supabase/migrations/20261018120000_rls_policies.sql` → `public.is_admin()` | `app_metadata →> 'role' = 'admin'` on verified JWT claims |
| 2 | Client (UX only) | `src/features/auth/adminClaim.ts` → `isAdminUser()` (D-17 mirror, fail-closed, never reads `user_metadata`) | `=== "admin"` |
| 3 | Netlify functions | `src/features/import/serverSupabase.ts` → `verifyAdminToken()` (line 154) | `user.app_metadata?.role !== "admin"` → 401 |
| 4 | Mutation RPCs (T-045 pattern, already shipped for projects) | `supabase/migrations/20261022120000_admin_project_mutations.sql` → `save_project_v1` / `transition_project_v1` re-check `is_admin()` inside; EXECUTE revoked from PUBLIC, granted only to `authenticated` | `public.is_admin()` |

**Key structural fact (measured):** 77 RLS/Storage policies exist across migrations; **every single admin predicate calls `public.is_admin()`** (66 references in T-013 alone). No policy re-inlines the claim expression. This centralization — a deliberate D-17 requirement — means option B1 below is a *bounded, greppable* migration, not a rewrite.

### 2.2 The built Google-import vertical (`52b9724`)

- `src/features/import/googleCredentials.ts`: resolves `GOOGLE_IMPORT_AUTH_MODE`, default `oauth_admin` → reads `GOOGLE_OAUTH_CLIENT_ID/SECRET/REFRESH_TOKEN` from env. **Despite the name, this is not per-admin OAuth**: it is one person's refresh token shared by every admin, plaintext-equivalent in Netlify env, with no consent UI and no token vault. Mode `service_account` reads `GOOGLE_SERVICE_ACCOUNT_EMAIL/PRIVATE_KEY (+ GOOGLE_SHARED_DRIVE_ID)`. Both modes hardcode scope `drive.file`.
- No Google Picker UI exists anywhere in the import vertical (admin route = URL/ID paste + server fetch).
- Background fn `google-doc-sync-background.ts` verifies the caller's admin JWT (`verifyAdminToken`) and gets `identity.id`, **but the job insert (`syncJobs.ts:79`) never populates `requested_by`** — the column exists (`20261021130000_sync_jobs.sql:20`) and is dead. No content table has `created_by`/`updated_by` at all (verified by grep). **Auditability today: DB-side attribution declared but unwired; Google-side attribution points at the credential owner, whoever that is.**
- Scheduled fn `content-sync-scheduled.ts` runs nightly with the same env credential and **no human present** — this path structurally *cannot* carry per-person consent at call time; it rides stored refresh tokens.
- The rest of the vertical (converter, `persist_reader_import_v1`, revalidation claim, single-flight jobs, signed originals) is credential-mode-agnostic and reusable under any A-option.

### 2.3 Governing decisions (docs/tickets/DECISIONS.md)

- **D-17** (decided): claim *key* is canonical. Note what it does **not** say: it never decided that `admin` must be the *only* capability. The "single all-powerful admin" is an **unstated corollary** that was silently treated as a decision.
- **D-21** (decided): deny-by-default invariant on every table.
- **D-31** (decided, owner): *both* modes, **per-admin OAuth + Picker as default**, service-account optional for a Workspace shared drive; never `drive.readonly` (restricted) unless unavoidable.
- **D-08** (open, owner): admin provisioning via Admin API; signup disabled (D-39). ⇒ role grants are already a server-side-only, root-held act. The B1 grant mechanism therefore already exists.
- Architecture §5: the Calendar integration is the repo's own precedent for an **org-owned read-only service credential** (§5: "prefer a read-only identity… never grant broader access than required").

### 2.4 Ownership tracking (per lane mandate)

The blocked artifact (`52b9724`) was authored by the **agent lane** (`@coder`) under a ticket whose security-relevant clause (D-31 default mode) the implementation renamed-but-did-not-honor ("oauth_admin" for a shared token). The reviewer gate — the designed correction — worked: it caught the deviation before close, and the decision has been returned to the **owner** (this analysis). No practice-protected zone was violated: the OpenSpec/ADR authoring itself stays with humans/orchestrator; this report only *proposes* ADR text.

---

## 3. Part A — Google import auth

### 3.1 5-Whys (why the divergence happened)

claim mismatch → built as env token → because it's the only mode that needs no UI/vault → because per-admin OAuth demands a consent flow + encrypted token store + Picker component that the slice deferred → root cause: **D-31 was recorded as decided but never decomposed into implementable sub-tickets; the "mode" enum in `googleCredentials.ts` created an illusion that both modes were covered.** Lesson for the ledger: a decision naming two modes needs one ticket per mode, or a status column.

### 3.2 External mechanics that constrain every option (Tier-2, fetched 2026-10-22)

- **`drive.file` is per-file consent, not per-account.** Google's current wording: *"Create new Drive files, or modify existing files, that you open with an app or that the user shares with an app while using the Google Picker API or the app's file picker."* ([developers.google.com/workspace/drive/api/guides/api-specific-auth](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), page dated 2026-09-03). `drive`, `drive.readonly`, `drive.metadata*` are **Restricted** scopes → restricted-scope verification + server-side storage requires a security assessment — which is exactly what D-31 refuses.
- **URL-paste without a Picker may not satisfy `drive.file`.** Community thread marked *Solved* reports Drive returns 404 *by design* for picked-but-not-"opened-with"-app files under `drive.file` ([discuss.google.dev, 2026-02-18](https://discuss.google.dev/t/how-to-download-file-from-google-drive-with-drive-file-scope/332290)). The official docs and this thread do not fully agree on whether a pure Picker selection suffices for export. **[Tier-3 inference until spiked]** — but both agree that *files never selected through the app* are outside the grant. The built vertical has **no Picker at all**, so its real-world success probability on arbitrary docs is low. This strengthens the reviewer's block: the deviation is not merely spec-fidelity, it is likely functional.
- **Consent-screen lifecycle** ([support.google.com/cloud/answer/10311615](https://support.google.com/cloud/answer/10311615)): project status *Testing* → **refresh tokens expire after 7 days** (kills any unattended nightly sync). Project *In production* + non-sensitive `drive.file` + completed basic verification → durable tokens, mild UI. Unverified app → scary warning screen once per consent + 100-new-user cap (irrelevant at 1–5 editors but the warning is real UX friction).
- **Google policy for stored tokens** ([developers.google.com/identity/protocols/oauth2/policies](https://developers.google.com/identity/protocols/oauth2/policies)): *"Never transmit tokens in plaintext, always store encrypted tokens at rest… Revoke tokens when you no longer need access."* A per-admin vault must therefore be **encrypted at rest with a key the browser never sees**, and revocation on admin-departure is a compliance requirement, not a nicety.
- 100-refresh-tokens-per-account-per-client-ID cap; oldest silently evicted ([discuss.google.dev, 2024-07-18](https://discuss.google.dev/t/oauth2-refresh-token-expiration-and-youtube-api-v3/160874)). Irrelevant at NGO scale; noted so nobody "fixes" it.

### 3.3 Comparison table A

| Dimension | **A1** per-admin OAuth + Picker (`drive.file`, vault) | **A2** shared env refresh token — *as built* | **A3** service account + Workspace shared drive | **A4** hybrid (A1 interactive + org-owned server default for schedule) | **A0** status quo (keep A2, rename + document risk) |
|---|---|---|---|---|---|
| Spec fidelity (D-31) | ✅ default mode honored | ❌ deviation the reviewer blocked | ✅ optional mode honored | ✅ both honored | ❌ requires a D-31 amendment |
| Least privilege (constraint) | ✅ per-file grants only | ⚠️ per-file *claim* but one human's whole app-visible surface | ⚠️ whole shared drive | ✅ per-file (A1 path) | ⚠️ |
| Blast radius if leaked | files ever picked per admin | that account's app-grantable files + client secret in same env | entire shared drive; key grants nothing outside it | max(A1, A3), smaller than A2+schedule alone | = A2 |
| Audit "who imported what" — DB | ✅ `requested_by` natural (token = person) | ❌ one identity for all admins | ❌ one identity for all admins | ⚠️ interactive rows attributed; schedule rows = org id | ❌ |
| Audit — Google side | ✅ real person | ❌ ghost of one person | ❌ bot | ✅/❌ split | ❌ |
| Editor UX (non-technical) | ✅ familiar: "Sign in with Google → pick doc"; ⚠️ one scary unverified screen until basic verification done | ❌ none visible… until 403s from scope mechanics (spike) | ✅ no consent at all, but docs must live in a shared drive the NGO owns | ✅ same as A1 | ⚠️ |
| Departure of credential owner | per-admin tokens revoked → only their linked docs fail; last copies keep serving (already built); another editor re-links | ❌ all imports die with the account; recovery needs their Google password | ✅ org-owned; person-independent | ✅ for schedule; A1 rules for docs | ❌ |
| Scheduled nightly revalidation | rides each doc's **link-owner** stored token (graceful degradation built in) | env token (only mode that trivially "works" unattended today) | natural fit | natural (org credential default) | env token |
| Where the secret lives | Supabase table `google_connections`, **service-role-only**, pgcrypto-encrypted, DEK in Netlify env; never `VITE_*`, never logged (resolver already enforces this discipline) | Netlify env (plaintext-equivalent, long-lived human token — contradicts Google's stored-token policy for production personal use) | Netlify env (private-key JSON); GCP project ACLs | both | Netlify env |
| Who can rotate | per-admin: consent = rotate; root deletes connection row | anyone editing Netlify env **and** knowing the Google account password (the coupling problem) | GCP project owner (must be org-owned, not the leaving dev) | both | as A2 |
| Implementation / maintenance cost | **L** — OAuth flow + vault migration + Picker component + revocation UX + tests (≈1.5× a T-042 slice; converter/persistence/schedule infra reused) | **S** — built | **M** — setup + **external dependency: Google Workspace + shared Drive must exist** | **L+** — do A1 first, A3 later as a toggle the built resolver already supports | **XS** now / **M** later cleanup |
| Scope-mechanics soundness | ✅ by construction (Picker *is* the per-file grant gesture) | ⚠️ likely broken for URL-paste docs (3.2) | ⚠️ needs spike: SA + `drive.file` on pre-existing shared-drive files; may force Restricted `drive` scope (= policy conflict) | ✅ for A1 path | ⚠️ |

### 3.4 Inversion (how to guarantee failure) — and the avoidance in each recommendation

1. Keep one *personal* Google account's refresh token in production env → employee leaves → imports die + no one can rotate. **Avoided:** A1 vault / A0 requires org-owned bot account, never personal.
2. Store per-admin tokens plaintext or client-visible → OAuth-policy violation + breach spread. **Avoided:** encrypted service-role-only vault, key server-side.
3. Request `drive.readonly` because the URL-paste flow won't see files → Restricted scope → security assessment + verification treadmill on an NGO budget. **Avoided:** Picker as the consent gesture (A1), or accepted risk in A0 labeled.
4. Ship in *Testing* consent status to avoid the scary screen → 7-day token expiry → nightly sync silently dies. **Avoided:** "publish to In production + complete basic verification" as an explicit release-checklist item in every A-option using OAuth.
5. Grant scopes from the client to make role management easy → privilege-escalation hole. **Avoided:** grants only via Admin API/service key (D-08 already decided).

---

## 4. Part B — admin granularity

### 4.1 Levels-of-abstraction check

At the *goal* level the owner wants: "a volunteer can publish the quarterly text **without** being able to delete the statute or read/edit team bios." At the *system* level today that is impossible: one claim → all 77 policies. At the *detail* level the cost is tiny precisely because of the centralized mirrors in §2.1.

### 4.2 Comparison table B

| Dimension | **B0** single admin (status quo) | **B1** root + capability scopes in `app_metadata` (recommended) | **B2** full RBAC tables (`roles`, `memberships`) |
|---|---|---|---|
| RLS complexity | none added; 77 policies, 1 predicate | 1 migration: new helper `has_capability(text)` + write policies become `is_admin() OR has_capability('<feature>:write')`; read policies **unchanged**; ~25–30 policy edits, all mechanical (grep shows the exact count) | per-request `EXISTS` subqueries into membership tables on every policy; grants become data that itself needs RLS + seed + cache invalidation; audit gets *easier*, enforcement gets *more moving parts* |
| Storage policies | `is_admin()` on all buckets | per-bucket: `media:write` for public buckets, `importer`/`sources:write` for private `content-sources`; ⚠️ `public-media` mixes features (project covers + import images) — folder-prefix refinement is the honest fix, flag as future | same as B1 plus membership lookups in storage policies (Storage RLS is slower there) |
| UI gating | binary | **hide** nav entries lacking capability (not disable: an editor seeing "Projects" they can't click is worse UX than not seeing it); route `requiresCapability` mirrors guard; denial page already built; server stays authoritative either way | UI must additionally manage role objects — screens a 1–5 person NGO will never maintain |
| Role administration UX | manual Admin API per person (already the D-08 runbook) | same runbook, + one JSON array field; grant UI deliberately **not** built until proven need (AGENTS.md rule 7) | self-service screens required → the classic escalation-hole surface; needs its own security ticket |
| Migration from today's claim | — | **purely additive**: `role='admin'` unchanged ⇒ every existing account keeps working (`is_admin()` short-circuits all policies; T-045 RPCs keep checking it *plus* capability); new editors get `role='editor'` + `scopes` array; nothing to rewrite, nothing to revoke-by-mistake | schema migration + claim re-provisioning; breaks D-17's "single enforcement point" unless still funneled through helpers |
| Least privilege (axiom) | ❌ violates it structurally (one editor = delete-everything) | ✅ default = no scopes ⇒ authenticated-but-admin? No: authenticated *non*-admin with scopes only where granted; root retains full by definition | ✅ |
| Privilege-escalation risk | none new | **zero client-side**: `app_metadata` is writable only by service-role/Admin API (same invariant that makes D-17 safe); the *new* hole can only be introduced later by a grant UI — ADR-B pins it to root-only server function with audit log | higher: mutable data = new attack surface; memberships themselves become privilege objects |
| Effort | 0 | **M** — one migration + pgTAP matrix per capability + client `adminClaim` extension (status → status + capabilities, one parser) + nav/guard + Admin-API runbook doc. ≈ a normal ticket; T-028/T-029 haven't shipped, so the pattern lands *before* it multiplies | L–XL — a mini-CMS |

### 4.3 Boundary cases (B1)

- **Zero-scope account:** behaves as today's non-admin (deny-by-default invariant D-21 preserved). ✅
- **Root leaves / is compromised:** rotate via Admin API; second root should exist before launch (runbook item — flag for T-035 release readiness, do **not** fold scope-work into it).
- **`events:write` (calendar_event_links):** its own capability; note public event data never lives in the DB (Google is the source), so an events editor only edits mappings.
- **Delete = same write capability** initially; finer `*:delete` vocabulary is easy to add later because predicates are one-greppable helper. Document the simplification.
- **T-045 rollout (T-028/T-029 RPCs):** those future RPCs will embed capability checks from day one — the *pattern* (re-check inside function, EXECUTE only to `authenticated`, service-role deliberately not granted) already isolates the decision to 1 line per function.

---

## 5. Coupling A×B

- The `importer` capability (B1) is the **DB-side gate** on the background function: `verifyAdminToken` (mirror #3) grows a `scopes` check; the **credential side** (A) decides *whose* Drive token does the fetch. Orthogonal, one shared vocabulary.
- A1 without B1 is half an answer: everyone with the single `admin` claim could still delete everything — and every import is attributed to the credential, not the person. **B1's `importer` scope + wired `requested_by` is what makes the owner's "who imported what" real.**
- A0 (interim shared credential) + B1 (scoped writes) is a coherent **staged** combination: least privilege at the DB boundary now, import auth upgraded later. It is the honest fallback if the owner rejects L-effort OAuth work before launch.

---

## 6. Recommendation (EBDV)

**A — recommend A1 (per-admin OAuth + Google Picker, `drive.file`, encrypted server-side vault), with the scheduled path riding each document's link-owner token.**
*Because*: it is the only mode that (i) satisfies the least-privilege axiom with the scope semantics Google actually enforces (§3.2), (ii) makes per-person attribution true on **both** the Google side and the DB side, (iii) degrades safely on departure (link-owner's docs stop syncing; last published copy keeps serving — the failure-handling built in `52b9724` already does this), and (iv) is already the owner's *decided* default (D-31), so it requires no amendment — only honoring. The scary-consent-screen and 7-day-expiry traps are solved by "In production + basic verification" (a setup checklist, not code).
**Alternative owner input:** if the NGO has Google Workspace and the docs already live in a shared drive, **A3** is genuinely better UX (no consent ever) at lower token risk — but it has an external dependency and an unresolved scope-mechanics spike; do not pick it blind. **Interim if effort is rejected now: A0-restricted** = dedicated **org-owned bot account** (never a personal Gmail), `requested_by` wired, residual risk documented, dated TODO to A1. — *Not recommended as terminal.*
**Abort/status-quo variant (A2-as-is):** lowest cost today; knowingly ships a spec violation the reviewer flagged, a likely 403-on-real-docs functional bug, and a departure landmine. Viable only as a dev/demo fixture (T-037).

**B — recommend B1 (root + capability scopes), implemented before T-028/T-029 replicate the single-claim mutation pattern.**
*Because*: the owner's stated need (publications-only editor) is unrepresentable in B0 and B0 structurally violates the least-privilege axiom; B2 pays CMS complexity a 1–5 person NGO won't operate (AGENTS.md rule 7); and the repo's own centralization (single `is_admin()` point, D-17; centralized client parser; re-checking RPCs) makes B1 a bounded M-effort migration whose blast radius is ~30 mechanical policy edits and one new SQL helper — the cheapest moment it will ever be: **before** T-028/T-029/T-045 rollout copy the pattern further.

**Sequencing (proposed):** B1 ticket first (unblocks the trust question + the pattern rollout), A1 ticket second (T-042 stays gated until then). Two spikes precede the A commit (≤0.5 d each, throwaway project, no repo changes):
1. Does a `drive.file` token obtained *via Picker* permit `files.export` (DOCX) on the picked doc — and does the built URL-paste variant fail? (settles §3.2 ambiguity)
2. Service-account + `drive.file` vs Restricted `drive` on shared-drive files: does A3 stay off Restricted scope?

---

## 7. ADR proposals (status: **Proposed** — owner decides; orchestrator records into `DECISIONS.md` as D-41/D-42 if accepted)

### ADR-A (proposed D-41) — Google import credential model
- **Status:** Proposed (2026-10-22). **Deciders:** owner. **Context:** reviewer block on T-041/T-042; §3–§6 above.
- **Decision:** production import uses **per-admin OAuth + Google Picker with `drive.file` only**; refresh tokens live in a service-role-only `google_connections` table, encrypted at rest (pgcrypto; data-encryption key in Netlify env, browser never sees it); background/scheduled import uses the **link-owner's** token; failed/revoked credential ⇒ last published copy persists, admin sees localized error (already built). Env `GOOGLE_OAUTH_*` shared token is **demoted to dev/demo fixture**; `service_account` mode retained behind the existing resolver toggle pending the A3 spike + Workspace fact.
- **Traces to:** architecture.md §6 (server-only secrets, least privilege), §5 (org-owned read-only credential precedent), §3 (functions = integration boundary), D-28/D-29/D-30/D-31, D-17, D-08.
- **Gaps flagged (per AGENTS.md §5, design must exist before code):** no SDD/TSS entry exists for **token vault design** (repo has no `.sdd/` or `.tss/` directory at all — design authority is architecture.md + DECISIONS.md only); architecture.md §9 env inventory names the secrets but defines no rotation/departure runbook. A1 cannot close T-042 without a short vault design section added to `docs/architecture.md` §6/§9.

### ADR-B (proposed D-42) — capability-scoped administration
- **Status:** Proposed. **Context:** owner request ("root grants partial rights, e.g. publications-only") + least-privilege axiom.
- **Decision:** D-17 unchanged (claim key canonical; `role='admin'` = **root**). Add `app_metadata.scopes: text[]` with a fixed initial vocabulary `{pages, projects, publications, documents, team, events, media, importer}:write` (delete = same as write; document the simplification); new SQL helper `public.has_capability(text)` as the **single** second enforcement point; write policies become `is_admin() OR has_capability(...)`, storage per-bucket mapped to scopes; RPCs (T-045 family) re-check capability internally exactly as they re-check `is_admin()` today; clients read scopes through the *same* `adminClaim.ts` parser; nav **hides** ungated entries; **no grant UI in V1** — grants/revokes by Admin API runbook, root-only, mirroring D-08 provisioning.
- **Traces to:** D-17 (single expression, one place), D-21 (deny-by-default: no scopes = no writes), architecture.md §4 line "admin authorization … server-controlled mechanism", §6, D-08/D-39 (provisioning channel already server-side).
- **Gaps flagged:** architecture.md §6 says "receive their admin permission through a trusted process" (singular) — needs one clarifying line that *capabilities* are also claim-carried; no SDD entry defines the capability vocabulary or its storage-bucket mapping (mixed-use `public-media` needs the folder-prefix decision before `media:write` can mean "not other features' files").

---

## 8. Impact on ALREADY-BUILT artifacts

| Artifact | If A1 + B1 adopted | If A0-acceptable fallback (bot acct + B1) | If owner rejects both (status quo) |
|---|---|---|---|
| `52b9724` vertical | Keep converter/persistence/schedule/jobs/revalidation intact. `googleCredentials.ts` splits: env resolver (demo) vs vault resolver (prod); background fn picks token by `requested_by`-link-owner; **new:** admin "Connect Google" + Picker component, `google_connections` migration, `requested_by` wired at insert; consent-status checklist item (In production + basic verification) | Same as built + bot-account credential **ownership** runbook + wire `requested_by`; reviewer block closed only with a documented D-31 amendment + dated A1 follow-up | T-041/T-042 stay open; reviewer stands; departure landmine ships to production |
| T-027 single-claim mutation path (`api.ts` flow + `cf8e005`) | No rewrite: capability check rides the *existing* RPC/pattern; list UI hides per scope; E2E fixture accounts gain `scopes` | identical | unchanged |
| T-045 RPCs (already shipped `save_project_v1`/`transition_project_v1`; planned: `published_at` constraint, T-028/T-029 rollout) | Planned rollout adopts capability args **now** (1 line each + pgTAP case per scope); constraint half unaffected; EXECUTE-grant story unchanged (`authenticated` only, service-role deliberately excluded — pattern already right) | same | same |
| RLS/Storage (`20261018120000`, `20261018140000`) | One migration; ~30 write-policy edits through helpers; storage bucket↔scope mapping incl. `content-sources` ↔ `importer`; pgTAP matrix extended for "authenticated with scope X cannot write table Y" | B1 half only | — |
| `adminGuard.ts` / `adminClaim.ts` / `verifyAdminToken` | Extend, don't replace: status stays, capabilities added; guard gains `requiresCapability`; fail-closed discipline (exact `===`, never `user_metadata`) carried to scope parsing | function gate gains importer check only | — |
| Dead `requested_by` column | Fixed regardless — it is the audit precondition for *any* A-option | Fixed | **Flag as a defect** (schema promises attribution, code doesn't deliver) |

---

## 9. Visualization appendix

Recommended auth+role flow (Mermaid source in `recommended-flow.mmd`, renders on GitHub/mermaid.live; PNG render blocked by missing headless-Chrome in this WSL env — source is the artifact):

```mermaid
%%{init: {"flowchart": {"htmlLabels": true}}}%%
flowchart TD
    subgraph ID["Identity — Supabase Auth app_metadata (server-controlled, D-17/D-42)"]
        ROOT["ROOT ADMIN<br/>app_metadata.role = 'admin'<br/>full bypass, stays canonical"]
        EDA["EDITOR A<br/>app_metadata.scopes =<br/>['publications:write','importer']"]
        EDB["EDITOR B<br/>app_metadata.scopes =<br/>['projects:write']"]
    end
    ROOT -- "grants/revokes via Admin API runbook<br/>(service-role only — never client-side)" --> EDA
    ROOT -- "grants / revokes" --> EDB

    subgraph ENF["Enforcement — PostgreSQL RLS + Storage (single helpers, D-21 deny-by-default)"]
        H1["is_admin() — unchanged"]
        H2["has_capability(text) — new,<br/>reads app_metadata.scopes from verified JWT"]
        P["write policy per table:<br/>is_admin() OR has_capability('&lt;feature&gt;:write')"]
    end
    ROOT --> H1 --> P
    EDA --> H2 --> P
    EDB --> P

    subgraph IMP["Google import — per-admin OAuth + Picker (D-31/D-41, drive.file only)"]
        CONSENT["Editor's one-time Google consent → refresh token<br/>in google_connections (pgcrypto-encrypted,<br/>service-role-only table, DEK in Netlify env)"]
        PICKER["Google Picker → doc id<br/>(this click is the per-file drive.file grant)"]
        BG["Netlify background fn:<br/>verify JWT + importer capability →<br/>use link-owner's token → export DOCX →<br/>converter → persist; requested_by = editor id"]
        SCHED["Nightly revalidation:<br/>rides link-owner's stored token;<br/>if revoked/left → last copy keeps serving,<br/>error surfaces, another editor re-links"]
    end
    EDA -- "importer scope gate" --> CONSENT
    CONSENT --> PICKER --> BG
    BG --> P
    SCHED --> BG
```

Trade-off placement (effort vs how completely the axioms hold):

```
  Blast radius / axiom gaps
  HIGH ┤ A2 (built)        A3 (SA+shared drive:
       │  ● own-departure  │  needs Workspace ── ● A4-hybrid: both paths
       │  ● ghost-audit    │     kept, most cost)
       │  ● scope-mechanics┼───────────────────────────
       │        ─────      │
       │                   │        ★ A1 (per-admin OAuth
  LOW ┤  A0-bot (interim:   │            + Picker + vault)
       │  org-owned acct)   │     ← recommended
       │                   │
       └───────────────────┴──────────────────────────→ effort
              S            M           L
```

```
        ┌─────────────────────────────────────────────┐
        │ ROOT (role='admin') — is_admin() unchanged  │
        └───────────────────┬─────────────────────────┘
                            │ Admin-API runbook grants (server-side only)
        ┌───────────────────┼─────────────────────────┐
        │                   │                         │
  publications:write   projects:write            importer
  (post quarterly      (T-027 pattern,          (gates bg fn +
   texts, nothing        hidden nav)             content-sources
   else deletable)                               + link-owner OAuth)
```

---

## 10. Questions the owner must answer (decision inputs, not blockers of B)

1. Does the NGO own a **Google Workspace** (paid) or only personal Gmail accounts? (decides whether A3 is on the table; A1 works for both.)
2. Where do the source Google Docs live today — one person's My Drive, shared drives, multiple members' drives? (if multiple members', A1 matches reality; A0/A2 concentrate on one owner's account)
3. Is the **public bot Gmail** fallback (A0-restricted) acceptable for launch *only if* dated with an A1 follow-up, or is launch gated on honoring D-31?
4. Accept the capability vocabulary in §7-ADR-B (8 write scopes, delete = write)? Cheaper to name it now than rename after T-028/T-029 ship.
5. Confirm the two pre-decision spikes (§6) are worth the 0.5 d before scoping — they settle whether A2/A3 even *work*, not just risk.

## 11. Sources

- Repo (Tier-1, read 2026-10-22): `docs/architecture.md` §1/§3/§4/§5/§6/§9 · `docs/tickets/DECISIONS.md` D-08/D-17/D-21/D-28–D-31/D-39 · `T-041`, `T-042` (+ S9 addendum), `T-027` log, `T-045` · `supabase/migrations/20261018120000_rls_policies.sql`, `20261018140000_storage_policies.sql`, `20261021130000_sync_jobs.sql`, `20261022120000_admin_project_mutations.sql` · `src/features/auth/{adminClaim,authStore,adminGuard}.ts` · `src/features/import/{googleCredentials,serverSupabase,syncJobs,serverGoogleSync}.ts` · `netlify/functions/{google-doc-sync-background,content-sync-scheduled}.ts` · commits `52b9724`, `cf8e005`.
- Web (Tier-2, dated): Google Drive scopes — [api-specific-auth](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) (2026-09-03) · consent-screen publishing status & 7-day test-token expiry — [support.google.com/cloud/answer/10311615](https://support.google.com/cloud/answer/10311615) · stored-token encryption/revocation & testing-vs-production project rule — [oauth2/policies](https://developers.google.com/identity/protocols/oauth2/policies) · restricted-scope verification — [restricted-scope-verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) (2026-08-19).
- Tier-3 [INFERENCE, spike-flagged]: the Picker-vs-"Open with" gap in `drive.file` export per [discuss.google.dev (2026-02-18, Solved)](https://discuss.google.dev/t/how-to-download-file-from-google-drive-with-drive-file-scope/332290); SA + shared-drive scope behavior. Marked in text; never used as sole basis.

## 12. Teaching notes (lane requirement)

- **Least privilege vs least *friction*:** drive.file is "share one folder" semantics; drive.readonly is "hand over the library card". A non-sensitive scope with a one-time scary screen beats a restricted scope with a security assessment — same reason the site's RLS is deny-by-default (D-21).
- **Why attribution has two layers:** the DB (`requested_by`) says *who in the org* pushed the button; Google's log says *whose consent* touched the file. They agree only when the token belongs to the person — hence A1, hence wiring the dead `requested_by` column regardless.
- **Escalation-holes are architectural, not accidental:** a client-editable role table is a hole *by construction*; `app_metadata` + Admin-API grants make self-escalation *unrepresentable*. B1 inherits that guarantee; a future grant UI is the only way to lose it (hence root-only + audit in ADR-B).
