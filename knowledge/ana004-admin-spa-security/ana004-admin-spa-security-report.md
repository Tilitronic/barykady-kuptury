# Analysis Report: Is a Separate Admin SPA More Secure Than the Single-SPA Layout?

**Ticket type:** decision analysis (security architecture — question only, no refactor proposed)
**Question:** Compare, on security grounds (operationally secondarily):
**A** single Quasar SPA (public + admin routes, RLS + capability scopes + client guard) vs
**B** a second, separately deployed admin-only Quasar SPA vs
**C** middle options (separate origin same build, chunk splitting, admin BFF, Netlify-level access control).
**Date:** 2026-10-27 · **Author:** @analyzer · **Build measured:** local `dist/spa` at `456c119`+dirty tree (note §3.6)
**Methods applied:** threat modeling (adversary × capability matrix), 5-Whys (root question), inversion, MECE (identity vs delta), trade-off + impact/effort matrix, security-theater check, OODA-style verdict.

---

## 0. Verdict up front

**B (separate admin SPA) does not change the security of any data.** In this architecture, authority
lives entirely in PostgreSQL (RLS policies, capability re-checks inside RPCs, grants) and in Netlify
functions that hold the service key — none of which move, weaken, or strengthen when the admin *UI*
is relocated. The one scenario where B helps materially is **token theft via XSS on the public
origin** (separate-origin `localStorage` isolation) — and that scenario is already unlikely here
(structured AST rendering, no `v-html`, strict CSP) and can be bought almost entirely by cheaper,
non-split controls. The one scenario where B does **not** help, despite the intuition behind the
question: **a stolen/compromised admin session token works identically against `supabase.co`
whichever SPA on whichever origin minted it** — the API is shared, so a second SPA is a door hidden,
not a door locked.

**Recommendation: keep A. Run the lever ladder (§6). Adopt C1 (same build, second origin gated at the
host) only if the owner wants host-level restrictions (Netlify team-login/SSO/IP rules) on the admin
UI — never C3 (BFF: it *moves* authority off the data boundary, a regression) and treat C4 (path-level
password on one site) as theater.**

---

## 1. Ground-truth inventory (all facts cited to file:line)

### 1.1 Where authority actually lives

| Layer | Fact | Evidence |
|---|---|---|
| RLS | `is_admin()` reads only the verified JWT's `app_metadata.role` — single enforcement point | `supabase/migrations/20261018120000_rls_policies.sql:47-64` |
| RLS | `is_published()` is the single public-visibility predicate | same file `:69-81` |
| RLS | every table RLS-enabled with zero policies at creation (deny-by-default) | `docs/tickets/DECISIONS.md:28` (D-21); `docs/architecture.md:163` |
| RLS | 148 `create policy` statements across 28 migrations; 221 `is_admin()` references | measured via grep, `supabase/migrations/*.sql` |
| RLS | explicit `REVOKE insert, update, delete, truncate, references, trigger … FROM anon` (grant layer, not just policy layer) | `20261018120000_rls_policies.sql:436-449`; vendor rationale: Supabase, *Row Level Security* ("Adding policies doesn't take those grants back") |
| Scopes | `has_capability(text)` — second and single scope enforcement point; `app_metadata.scopes` only; malformed/missing fail closed | `20261022130000_capability_scope_helper.sql:31-64` |
| RPCs | admin mutation RPCs are **SECURITY INVOKER** and re-check `is_admin() OR has_capability('<scope>:write')` *inside*, raising 42501 | `20261022134000_scoped_rpc_checks.sql:41-48, 131-138`; `20261027120000_project_attachments.sql:300-308`; grants `to authenticated` only `:163-175` |
| RPCs | 7 distinct `SECURITY DEFINER` functions exist (10 creation sites); all pin `search_path=''` | grep `security definer` across migrations; `20261026120000_organization_settings.sql:339-342`, `20261023130000_admin_featured_ordering.sql:99-104`, `20261021140000/141000/142000/181000/182000` |
| RPC grants | **only one browser-reachable definer**: `save_settings_v1` → `authenticated`, guarded internally; the other 6 are `service_role`-only grants (4 RPC-privilege migrations) or owner-only (`densify_featured_ranks_v1` revoked from all API roles, `admin_featured_ordering.sql:127-128`) | `service_rpc_privileges.sql:19-26`; `organization_settings.sql:460` |
| Server keys | 5 of 6 Netlify functions hold `SUPABASE_SERVICE_ROLE_KEY` (`content-check.ts:23`, `content-original.ts:31-37,63,108`, `content-sync-scheduled.ts:25-28`, `google-oauth.ts`, `google-doc-sync-background.ts`); only `calendar-events.ts` uses the Google API key alone (`:105`) | read from `netlify/functions/` |
| Function auth | the two interactive privileged functions verify the caller's bearer token against Auth *and* re-mirror `is_admin() OR has_capability('importer')` server-side | `google-oauth.ts:70`, `google-doc-sync-background.ts:85`, `src/features/import/serverSupabase.ts:181-220` |
| Vault | Google refresh tokens live in a service-role-only column, AES-256-GCM at rest, key never in the browser | `googleConnections.ts:13-19`; `docs/architecture.md:238-256`; `docs/environment.md:81` |

### 1.2 Where the client guard sits (and does not)

- `adminGuard.ts` is documented, by its own header, as "a UX convenience only. Authorization is
  enforced by Supabase RLS and the capability helper at the data boundary" (`:10-14`). It awaits
  session restore, fails closed on `loading`/`anonymous` (`:154-165`), and terminates redirect loops —
  correct UX hardening, zero authority.
- `adminClaim.ts` is the single client mirror of the SQL claim (`:86-135`); no component re-parses
  claims (invariant stated at `:9-10`).
- PRD mandates the same separation: "UI route guards improve navigation but must not be treated as
  authorization enforcement" (`docs/PRODUCT_REQUIREMENTS.md:132`), echoed at `docs/architecture.md:162`
  and in the route table itself (`src/router/routes.ts:28-40`).
- 16 named admin routes, 15 admin page components, each lazy (`routes.ts:236-477`; T-044 F1 comment
  `:64-71`). The `noindex` flag is on the admin parent and inherited by every child (`:239-242`);
  `robots.txt` disallows `/*/admin` (`docs/environment.md:120-121`).

### 1.3 Where the session lives

- The browser client is created with defaults: `createClient(url, publishableKey)` — no custom
  storage/options (`src/boot/supabase.ts:37-40`). The installed auth library defaults to
  `globalThis.localStorage` (`@supabase/auth-js@2.118.0` `dist/main/GoTrueClient.js:255`). ⇒
  **Access + refresh tokens live in `localStorage` keyed to the site's origin** — today the same
  origin as every public page.
- Only the URL + publishable key are in the bundle; a unit test asserts no
  `SERVICE_ROLE|SERVICE_KEY|SECRET` pattern can reach client config
  (`src/features/content/__tests__/supabaseConfig.test.ts:92`); env contract separates browser-safe
  from server-only names (`docs/environment.md:19-59`, `AGENTS.md` rule 4).

### 1.4 Deployment & CSP shape

- One Netlify site: `publish = apps/web/barykadyKultury/dist/spa`, functions inside base
  (`netlify.toml:6-13`; D-23, `DECISIONS.md:30`). Security headers apply to `/*`
  (`netlify.toml:37-44`); a mirror `meta` CSP is baked into `index.html` (`:23-26`) with a dev branch.
- `connect-src`/`img-src` use the **wildcard `https://*.supabase.co`**, "provisional until T-034 pins
  the hosted project origin (D-08)" (`netlify.toml:33-34,40`; `docs/environment.md:169-171`).
- `style-src 'unsafe-inline'` is knowingly present (Quasar inline bindings) (`docs/environment.md:174-176`).
- Supabase Auth config: `jwt_expiry = 3600`, `enable_refresh_token_rotation = true` (10 s reuse),
  signup disabled, **`minimum_password_length = 6`, `password_requirements = ""`**, `[auth.sessions]`
  timebox/inactivity **commented out**, **MFA `enroll_enabled/verify_enabled = false` for TOTP, phone,
  WebAuthn** (`supabase/config.toml:170-192, 204-211, 285-290, 311-327`).

### 1.5 Measured quantities (local build, `dist/spa`)

```
╔═══════════════════════════════════════════════╗
║ Bundle surface (measured, dist/spa/assets)    ║
╠═══════════════════════════════════════════════╣
║ JS chunks total          88 files · 1.17 MB   ║
║   single-stream gzip     ≈ 334 KB             ║
║ Admin* chunks            18 files · 168 KB    ║
║   single-stream gzip     ≈ 46 KB  (13–14%)    ║
║ Entry chunk (index-*.js) 464,281 B — shared   ║
║  (contains guard+claim+route table, by design)║
║ Public page chunks       70 files             ║
╠═══════════════════════════════════════════════╣
║ API surface (measured, migrations)            ║
║ 148 RLS policies · 221 is_admin() references  ║
║ 16 browser-reachable admin RPCs (auth-only)   ║
║  7 SECURITY DEFINER fns; only save_settings_v1║
║  is browser-reachable (internal guard)        ║
║  5/6 Netlify functions hold the service key   ║
╠═══════════════════════════════════════════════╣
║ Test surface (measured)                       ║
║ 43 E2E spec files, 10 named admin-*           ║
║ 1,631 unit / 275 E2E green at T-049 close     ║
║  (docs/tickets/STATUS.md:59)                  ║
╚═══════════════════════════════════════════════╝
```
Note: "admin leakage" is bounded twice over — every admin route is already a separate lazy chunk
(T-044 F1, `routes.ts:64-71`; the mechanism is standard Vue Router dynamic import → Vite code
splitting, Vue Router docs), and admin *chunks*, though fetchable by an anonymous CDN visitor,
contain no secrets (§1.3 test, §1.5). What they leak is *design* (validation shapes, RPC names) —
information whose confidentiality the architecture explicitly does not rely on (publishable key is
public by design: `docs/environment.md:27`; Supabase, *API keys*: "The publishable key is taped to
the front door, and it only opens the lobby").

---

## 2. Threat model (the core table)

Adversary capabilities measured against **today (A)**; "B" column = same adversary, same stolen
credential, against the same Supabase project through the second SPA.

```
╔════════════════╦══════════════════════╦══════════════════════╦══════════════╗
║ Adversary      ║ Can do TODAY (A)     ║ Under B             ║ Δ             ║
╠════════════════╬══════════════════════╬══════════════════════╬══════════════╣
║ Anonymous      ║ published reads only ║ identical + admin   ║ admin UI      ║
║ visitor        ║ (is_published), pub- ║ assets behind       ║ assets + URLs ║
║                ║ lic buckets, 3 public║ second origin       ║ hidden. API   ║
║                ║ functions; fetch any ║ (Netlify gate);     ║ identical.    ║
║                ║ admin JS chunk by URL║ admin origin can    ║ −exposure,    ║
║                ║ (entry embeds import║ be team-login/SSO/IP║ −discovery     ║
║                ║ map; names hashed)   ║ gated               ║               ║
║ Auth NON-admin ║ same as anon + a     ║ identical — their   ║ ZERO          ║
║ (real account) ║ 42501 on every admin ║ valid JWT still     ║               ║
║                ║ RPC (re-check        ║ reaches supabase.co ║               ║
║                ║ :41-48; grants)      ║ regardless of SPA   ║               ║
║ Compromised    ║ full admin API via   ║ identical. A stolen ║ ZERO (the     ║
║ admin session  ║ bearer token — the   ║ token is valid      ║ scenario B is ║
║ (token theft)  ║ SPA is irrelevant;   ║ against the shared  ║ often bought  ║
║                ║ attacker needs no    ║ Auth + PostgREST    ║ for, and it   ║
║                ║ browser at all       ║ endpoint            ║ does NOT help ║
║ XSS in public  ║ *if it occurred*:    ║ tokens are in the   ║ REAL (only    ║
║ content        ║ read localStorage    ║ admin origin's      ║ meaningful    ║
║ (A: same       ║ (same origin!) →     ║ localStorage;       ║ security      ║
║  origin!)      ║ steal session + call ║ public-site XSS     ║ delta; but    ║
║                ║ admin API           ║ cannot read it      ║ preconditions  ║
║                ║                      ║ (same-origin policy)║ unlikely:     ║
║                ║                      ║                     ║ no v-html,    ║
║                ║                      ║                     ║ AST render,   ║
║                ║                      ║                     ║ sanitizer     ║
║ Stolen          ║ nothing beyond anon: ║ identical (same    ║ ZERO          ║
║ publishable key ║ RLS applies to every ║ key, same project, ║               ║
║                ║ query; this is the   ║ same grants).       ║               ║
║                ║ vendor's intended    ║ Public-by-design.   ║               ║
║                ║ posture              ║                     ║               ║
║ Malicious      ║ full legit admin     ║ identical — UI      ║ ZERO (audit   ║
║ insider        ║ powers; only         ║ hiding gates        ║ is the real   ║
║                ║ (weak) attribution:  ║ nothing; they have  ║ control here) ║
║                ║ settings.updated_by, ║ a Netlify seat      ║               ║
║                ║ sync attribution     ║ anyway              ║               ║
║ Stolen          ║ TOTAL database     ║ identical — same    ║ ZERO; BFF      ║
║ service key    ║ bypass (BYPASSRLS),  ║ functions keep      ║ (C3) would    ║
║                ║ incl. vault column;  ║ holding it; a 2nd   ║ *widen* this  ║
║                ║ Supabase now 401s    ║ site doubles the    ║ to admin-app  ║
║                ║ it in browsers       ║ config surface      ║  env slots    ║
║               ║                      ║                     ║                ║
║ Supply-chain   ║ one package.json +   ║ same unless a 2nd   ║ ≈ZERO (or     ║
║ (npm dep)      ║ lockfile; no audit   ║ app = 2 manifests;  ║ negative:     ║
║                ║ gate in CI (ci.yml   ║ shared seam needs   ║ more moving   ║
║                ║ 8 gates, none audit) ║ a workspace (D-15)  ║ parts)        ║
╚════════════════╩══════════════════════╩══════════════════════╩══════════════╝
```

5-Whys (why the question is asked): separate SPA → because "admin code next to public code feels
unsafe" → because of a fear that a public-site compromise reaches admin functions → because the
session token lives in the **same origin** as every public page (true, §1.3) → because both audiences
share one deployment → because D-01 chose one app (true, `DECISIONS.md:8`) — but *the data itself*
already lives on a third origin (`supabase.co`) that neither A nor B gates. **Root cause of the
perceived risk: token storage co-location, which is one of the few things B genuinely fixes — and
also one of the few risks the repo has already made structurally hard to hit.**

Inversion ("guarantee failure of the split"): skip the shared-seam decision, copy-paste `adminClaim`
and `adminGuard` into app #2, forget the headers in the second site's `netlify.toml`, leave preview
URLs of the admin site publicly indexed, run one E2E project against two sites, and let the two claim
mirrors drift. Every one of those is a *new* failure mode that does not exist today — and two of them
(duplicated parser, divergent CSP) recreate exactly the drift the current single-source-of-truth
invariants were raised to prevent (D-17 single `is_admin()` point, `adminClaim.ts:9-10`,
architecture §6.1 "Policies never repeat the claim expression").

---

## 3. What actually changes — identity vs delta (MECE)

**Identical under A and B (authority, by construction):**
1. All 148 RLS policies, `is_admin()`, `has_capability()`, `is_published()` — same DB.
2. All function/table grants; the `REVOKE … FROM anon` hardening; the `authenticated`-only RPC grants.
3. The service key's location: 5 Netlify functions in the same `netlify/functions` dir, which cannot
   be "moved into the admin SPA" — they must stay server-side (and stay reachable only via
   `supabase.co`/`*.netlify.app`, *not* via any UI origin).
4. Supabase Auth itself: password policy, MFA flag, JWT lifetime — §1.4 — unchanged by any UI split.
5. A bearer token's power: `Authorization: Bearer <jwt>` + publishable key → full admin API, from any
   terminal, browser or not. **No frontend topology makes a stolen admin token less useful.**

**Genuinely different under B:**
| # | Dimension | A → B delta | Worth |
|---|---|---|---|
| D1 | `localStorage` origin isolation | admin tokens not readable by public-origin XSS | the only real security win; precondition currently unlikely (§2 row 4) |
| D2 | Anonymous-reachable UI code | admin assets behind a second site, gateable (password/team-login/SSO/IP rules) | disclosure-only benefit; no API benefit |
| D3 | CSP scope | public origin can drop Picker/`apis.google.com`/`frame-src` docs/*google.com/`worker-src blob:`; admin gets its own | real hardening against the XSS that D1 assumes; also halves the wildcard blast area |
| D4 | Deploy blast radius | bad public deploy ≠ dead admin panel (and vice versa); independent rollback | availability/ops, not confidentiality |
| D5 | Discovery | admin URL need not exist in public robots/sitemap/entry-chunk import map | obscurity only; the API was always public |
| D6 | Host-level identity | Netlify team login + `context.user` + 1-h SSO tokens + team audit log on the admin site | genuinely new pre-auth layer — but on the *UI*, not on the data |
| −| New failure modes | 2nd misconfigurable site, duplicated guards (D-17 invariant), 2× E2E matrix, 2× dependency manifests or a premature workspace (D-15), session-sharing UX, docs churn (§4) | cost side |

## 4. Migration cost & failure modes of B (repo-specific)

```
Shared seam .............. D-01/D-15 defer workspaces until "a second consumer exists";
                           B *creates* that consumer — shared code must become a workspace
                           package (pnpm-workspace.yaml today only gates allowBuilds) or be
                           copy-pasted (guard/claim/i18n EN+PL+UK strings × 2 — AGENTS rule 9).
Auth across origins ...... supabase-js persists per-origin; signing into admin.<x> while
                           browsing <x> means two sessions, two restores, two onAuthStateChange
                           subscriptions; cross-tab sync (authStore.ts:141-144) silently breaks
                           across sites. "Back to public site" links (AdminLayout) become
                           cross-origin.
CSP / connect-src ........ two policies to author and verify; verify:deploy + verify-deploy-config
                           cover one site; Netlify headers live in two places + two meta tags
                           (today already two, with a documented sync rule: environment.md §4).
Deploy pipeline .......... D-23 base-dir build must be split or run twice; RELEASE_HANDOFF,
                           rollback runbook (architecture §9), preview-branch routing.
Test matrix .............. 10 admin E2E specs re-targeted (+ a cross-site auth setup), unit
                           suites duplicated per app or hoisted; pgTAP unaffected.
Two-guards risk .......... the deepest cost: today ONE client mirror (adminClaim.ts) mirrors
                           TWO SQL points (is_admin, has_capability) + ONE function mirror
                           (verifyAdminToken). B's copy-paste variant adds a 4th mirror; the
                           workspace variant needs a build system the project hasn't adopted.
Docs/decisions ........... architecture §10 explicitly defers "Multiple frontend apps"
                           (:290); §9's deployment section (line 275, itself stale — see §7)
                           would need rewrite; new ADR superseding D-01-adjacent scope.
```

## 5. The middle options (C)

- **C2 — route-level chunk splitting of admin code: already shipped.** T-044 F1 made every route
  lazy (`routes.ts:64-71`), producing the 18 measured `Admin*` chunks; grouping them via Vite
  `manualChunks` (Vue Router docs, "Grouping Components in the Same Chunk") is cosmetic. No security
  delta remains (chunks are CDN-fetchable either way — D2 covers that).
- **C1 — same build, second origin (recommended if any split happens).** Deploy the *same* artifact
  to an `admin.` subdomain/site; the public site strips the admin subtree at build time (the route
  table is one file, one `define:` flag — `routes.ts` is already the single source). The admin site
  gets: its own stricter CSP, full-site Netlify protection (project visibility / team login / SSO
  strict / IP+country traffic rules / rate limiting — Netlify docs), robots-disallowed everything,
  and the D1 origin isolation. Cost: deploy config + link/env wiring, not a code fork. This buys
  ~90% of B's delta at an estimated S–M effort because Quasar/Vite need no second package.
- **C3 — admin BFF (server API holding the service key behind auth): reject.** It would *move*
  authorization from Postgres into hand-written function code — duplicating every policy as TypeScript
  (the "two guards" disease at its worst), making the service key the app's only permission model, and
  contradicting the project's own non-negotiable rule ("Security belongs at the data boundary",
  `AGENTS.md` rule 4; architecture §6; Supabase, *Securing your data*: frontend access with RLS is the
  sanctioned pattern). It also adds a new credential-bearing tier to defend. The functions that exist
  today already prove the correct pattern: they are *operation* endpoints (vault, signed URLs,
  revalidation), guarded by `verifyAdminToken` mirroring the SQL predicate (`serverSupabase.ts:205-214`),
  never a second authorization plane for ordinary CRUD.
- **C4 — Netlify password/IP on the admin *paths* of the single site: theater.** Protection is
  site-scoped, and a single SPA cannot password-protect `/admin/*` HTML while keeping `/index.html`
  and `/assets/*` public — the SPA fallback serves the same entry for every path
  (`netlify.toml:25-28`) and admin chunks live under shared `/assets/*` (`:47-50`). A bespoke
  path-gating edge function would add a third CSP/guard surface to hide code that gates nothing (§3).
  Choose C1 instead when a host-level gate is genuinely wanted.

## 6. Better levers (ranked) — what would actually move admin security

Impact is against the threat model in §2; status = present/partial per §1.4.

```
╔════╦════════════════════════════════════╦═══════════════╦═══════════════╦═══════════════════════════════════╗
║ #  ║ Lever                              ║ Effort        ║ Status        ║ Why (threat-model row)            ║
╠════╬════════════════════════════════════╬═══════════════╬═══════════════╬═══════════════════════════════════╣
║ 1  ║ MFA for admins: enroll +           ║ M (enr. S;    ║ OFF           ║ kills the compromised-            ║
║    ║ verify (TOTP/WebAuthn),            ║ enf. M-L)     ║               ║ session row at the root;          ║
║    ║ require amr in policies /          ║               ║               ║ amr check closes the              ║
║    ║ verifyAdminToken                     ║               ║               ║ token-works-anywhere gap        ║
║    ║                                    ║               ║               ║ (Pro plan needed)                 ║
║ 2  ║ Password floor: min 12 +           ║ S             ║ WEAK          ║ same root; admins today           ║
║    ║ complexity                         ║               ║               ║ allowed 6 chars;                  ║
║    ║ (config.toml:189-192)              ║               ║               ║ password_requirements empty       ║
║ 3  ║ Pin D-08 hosted origin;            ║ S             ║ WILD-         ║ closes a live exfil               ║
║    ║ replace wildcard                   ║               ║ CARD          ║ channel: any *.supabase.co        ║
║    ║ https://*.supabase.co              ║               ║ (docs say     ║ project is CSP-allowed            ║
║    ║ in netlify.toml + index            ║               ║ provisional)  ║ today; enables stricter           ║
║    ║ meta + verify script               ║               ║               ║ CSP split later                   ║
║ 4  ║ Server-side audit trail            ║ M             ║ MISSING       ║ the one control that helps        ║
║    ║ of admin writes (event             ║               ║               ║ the insider - B fixes             ║
║    ║ table / RPC invocation             ║               ║               ║ this not at all; today            ║
║    ║ log; widen beyond                  ║               ║               ║ only settings.updated_by          ║
║    ║ settings.updated_by)               ║               ║               ║ + sync attribution                ║
║ 5  ║ Session ceiling: enable            ║ S             ║ PARTIAL       ║ shrinks stolen-token window;      ║
║    ║ [auth.sessions] timebox +          ║               ║ (JWT 1h +     ║ rotation already on               ║
║    ║ inactivity_timeout                 ║               ║ rot. on;      ║ (config.toml:176-179;             ║
║    ║ (currently commented)              ║               ║ timebox off)  ║ timebox at :285-290)              ║
║ 6  ║ Migrate service_role to            ║ S-M           ║ LEGACY        ║ vendor deprecates anon/           ║
║    ║ sb_secret per-service keys         ║               ║ (name +       ║ service_role by end of            ║
║    ║ (single resolver:                  ║               ║ one shared    ║ 2026; per-purpose keys            ║
║    ║ serverEnv.ts:25)                   ║               ║ key)          ║ halve leak blast radius           ║
║ 7  ║ Narrow the 5 service-key           ║ M             ║ 5 FN          ║ content-check/original could      ║
║    ║ functions                          ║               ║ HOLD IT       ║ run on narrower grants;           ║
║    ║                                    ║               ║               ║ vault ops keep secret key         ║
║ 8  ║ CI supply-chain gate:              ║ S             ║ MISSING       ║ ci.yml has 8 gates, none          ║
║    ║ pnpm audit + Renovate              ║               ║               ║ is a dependency audit             ║
║ 9  ║ media:write folder-prefix          ║ M             ║ KNOWN         ║ closes documented bucket-         ║
║    ║ scoping in public-media            ║               ║ OVERGRANT     ║ wide over-grant (arch:230)        ║
║ 10 ║ Rate limiting at                   ║ M             ║ PARTIAL       ║ GoTrue limits exist               ║
║    ║ functions/PostgREST                ║               ║ (GoTrue       ║ (config.toml:204-211);            ║
║    ║ paths                              ║               ║ only)         ║ site-level Netlify RL avail.      ║
║ 11 ║ Step-up re-auth for                ║ L             ║ MISSING       ║ nice-to-have; depends on          ║
║    ║ destructive RPCs                   ║               ║               ║ #1 landing first                  ║
║ 12 ║ Admin session binding              ║ L             ║ n/a           ║ low value for NGO staff on        ║
║    ║ (IP/UA)                            ║               ║               ║ mobile networks; skip             ║
║ 13 ║ C1 separate admin origin           ║ S-M           ║ n/a           ║ the honest version of B:          ║
║    ║ (host-gated, same build)           ║               ║               ║ origin isolation without          ║
║    ║                                    ║               ║               ║ the seam/mirror costs             ║
╚════╩════════════════════════════════════╩═══════════════╩═══════════════╩═══════════════════════════════════╝
Impact-vs-effort (for the owner's 2x2 instinct):

        High │  #1 MFA          #4 audit
    Impact   │  #3 CSP-pin      #6 key migration
             │  #2 passwords
             │  #5 timebox  #8 audit-gate   #9 media   #13 C1
        Low  │                  #7 fn-narrow    #11 step-up
             └────────────────────────────────────────────
                S            M            L        Effort
```

Already present and correctly done (do not re-buy): deny-by-default + enable-at-creation (D-21),
single-point claim parsing (D-17, `adminClaim.ts`), capability scopes with fail-closed parsing
(T-046/D-42), INVOKER + internal re-checks on admin RPCs, explicit anon write `REVOKE`, refresh-token
rotation on, signup disabled, no public registration (D-39/D-08), sanitizer + structured-AST rendering
(no `v-html` anywhere — measured), no secrets in client bundle (test-enforced), service key out of
`VITE_*` with fail-closed resolvers (T-042 review fix), signed-URL pattern for private originals (D-30),
per-admin OAuth vault with at-rest encryption (D-41/§6.2), CSP + `frame-ancestors 'none'` + nosniff +
Referrer/Permissions-Policy on every path, and the E2E/unit rejection tests for unauthorized contexts
(PRD §6 acceptance `:156`; TESTING §3 proof matrix).

## 7. Security-theater check (stated plainly)

- **B as commonly pictured ("admin lives on its own site, so hackers can't reach admin") is mostly
  theater for this threat model.** Every authoritative gate — RLS, grants, RPC guards, function auth —
  is origin-independent and sits *behind* both SPAs at `supabase.co`. An attacker with an admin bearer
  token never opens the admin SPA at all: `curl -H "Authorization: Bearer <jwt>" …/rest/v1/…` works
  identically. The leaked-admin-session scenario — the one the question most often actually fears —
  is exactly the one B cannot improve.
- **Where B (or its honest form, C1) helps materially:** (a) origin isolation of tokens from a
  public-site XSS (§2 row 4); (b) a pre-auth host gate (team login/SSO/IP rules) that hides the admin
  UI entirely and adds a second, independently logged identity layer (`context.user`, Netlify docs);
  (c) a genuinely smaller CSP on the public origin (no Picker scripts/frames at all).
- **Where B helps operationally but not adversarially:** deploy blast radius, indexing/discovery,
  per-site headers. These are real benefits — they are just not "more secure data."
- **The false-sense-of-security risk is concrete:** after the split, the easy-to-believe fiction is
  "the API is protected by the site gate." Netlify protection never wraps `supabase.co`; any doc that
  implies it does must say otherwise. The current docs already say it correctly (`architecture:162`,
  `PRD:132`, `AGENTS.md` rule 4) — a second site doubles the places that must keep saying it.

## 8. Verdict & conditions

**Verdict — A + ladder, B only under conditions.**

1. Keep the single SPA. The split relocates code, not authority (§3); the authority facts are
   identical by construction, and the repo's own governance (§10 "multiple frontend apps" deferred;
   D-01/D-15) already decided against the split *for non-security reasons* — the security case does
   not overturn it.
2. Do the ladder: #1 MFA, #2 password floor, #3 CSP pin/D-08, #5 session ceiling, #6 key migration
   (hard deadline: vendor deprecation end-2026), #4 audit log, #8 CI audit gate. All of it is S/M and
   none of it requires touching the app topology.
3. **Do B (and even then, prefer C1: one build, two origins) only if at least one holds:**
   (a) a host-level gate (corporate SSO / IP allowlist / Netlify team-login) is required for the admin
   UI; (b) a public-origin XSS or token-theft incident actually occurs; (c) admin scope grows to
   PII/payments/operations beyond content editing; (d) admin deployment must be decoupled from public
   release cadence for availability reasons.
4. **Never** C3 (admin BFF) as a security measure — it relocates authority *off* the data boundary,
   against the project's non-negotiable rule 4 and the vendor's own model. C4 (path passwords, single
   site) is theater for the reasons in §5.
5. If C1 is adopted, write it as an ADR superseding the §10 deferral, share the seam via a workspace
   package (finally triggering D-15), and keep *one* client mirror (`adminClaim`) — the two-guards risk
   is the price, not the architecture's.

Minimal ordered path if the owner wants more admin security without the split: §6 items 1→2→3→5→6→4→8,
≈ the effort of one small ticket each, first three in a single PR-sized config + docs change
(`supabase/config.toml`, hosted dashboard parity, `netlify.toml` + `index.html` + `verify-deploy-config.mjs`).

## 9. Repo facts that contradict current documentation (flagged, not edited)

1. **`docs/architecture.md:275`** ("Netlify serves the built Quasar SPA and **the read-only Calendar
   function**") is stale against `netlify.toml:11-12` and six shipped functions — five of which read
   `SUPABASE_SERVICE_ROLE_KEY` (`content-check.ts:23`, `content-original.ts:33`,
   `content-sync-scheduled.ts:25`, `google-oauth.ts`, `google-doc-sync-background.ts`) and two of
   which perform *writes* (import/sync paths). §9's deployment sentence predates T-041/T-042.
2. **`docs/PRODUCT_REQUIREMENTS.md` §6 MVP list (`:127`)** still requires "Manage publication metadata
   and approved document/file uploads," while **D-54 (`DECISIONS.md:81`)** parked the publications
   admin UI (and its import/search/coverage wiring) to the next release; `routes.ts` has no
   publications editor route (the schema/RPCs — `save_publication_v1` grants — remain). PRD was not
   updated when D-54 was recorded (D-19 single-source rule suggests the PRD should now point at D-54).
3. **`supabase/config.toml` + `docs/environment.md` §2** carry the *legacy* `SUPABASE_SERVICE_ROLE_KEY`
   contract while the vendor deprecates `anon`/`service_role` keys **by the end of 2026** in favor of
   `sb_publishable`/`sb_secret` keys — the browser side already uses the new-style publishable env name
   (`VITE_SUPABASE_PUBLISHABLE_KEY`, `boot/supabase.ts:28`), so the project is half-migrated on a
   dated vendor deadline. (Also: MFA off / password floor 6 in the committed local contract vs.
   architecture §6's promise that admins "authenticate via a trusted process" — the docs are not
   *wrong*, but the config as shipped would not meet the owner's implicit bar.)
4. Minor: `netlify.toml`'s `frame-ancestors`/`X-Frame-Options` pair and the dual CSP (header + meta)
   are *documented* intentional asymmetries (`environment.md:147-176`) — not drift; recorded here so
   the next reviewer does not re-file it.

## 10. Sources

Repo (primary, cited inline): `docs/architecture.md`, `docs/environment.md`,
`docs/PRODUCT_REQUIREMENTS.md`, `docs/TESTING.md`, `docs/tickets/DECISIONS.md`,
`docs/tickets/STATUS.md`, `supabase/config.toml`, all 28 `supabase/migrations/*.sql`,
`netlify.toml`, `netlify/functions/*.ts`, `apps/web/barykadyKultury/{quasar.config.ts,package.json,index.html}`,
`src/{boot/supabase.ts,router/routes.ts,features/auth/*,features/import/{serverSupabase,googleConnections}.ts,features/content/__tests__/supabaseConfig.test.ts}`,
`@supabase/auth-js@2.118.0` (installed dependency, `GoTrueClient.js:255`), local `dist/spa` build output.

External (MLA; all accessed 27 October 2026):

- OWASP Foundation. "Authorization Cheat Sheet." *OWASP Cheat Sheet Series*, updated 26 Oct. 2026,
  cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html. ("Developers must never rely
  on client-side access control checks … performed server-side, at the gateway, or using serverless
  functions"; cites OWASP ASVS V1.4.1 / V4.1.1; deny-by-default, least privilege, validate every
  request, log failures.)
- Supabase. "API Keys." *Supabase Documentation*, supabase.com/docs/guides/getting-started/api-keys.
  (Publishable key "taped to the front door … only opens the lobby"; secret keys carry `BYPASSRLS`,
  401 in browsers, and the legacy `anon`/`service_role` deprecation at end of 2026.)
- Supabase. "Row Level Security." *Supabase Documentation*,
  supabase.com/docs/guides/database/postgres/row-level-security. (Grants vs. policies; "A table
  protected only by policies still hands `anon` an insert path if you never revoke the grant.")
- Supabase. "Securing Your Data." *Supabase Documentation*,
  supabase.com/docs/guides/database/secure-data. (Frontend-with-RLS is the sanctioned access model;
  Edge/Functions reserved for server-side secrets.)
- Netlify. "Protect Deploys." *Netlify Docs*, docs.netlify.com/deploy/protect-deploys/. (Project
  visibility, password protection, firewall traffic rules by IP/country, rate limiting.)
- Netlify. "Password Protection Overview." *Netlify Docs*,
  docs.netlify.com/manage/security/secure-access-to-sites/password-protection/. (Team-login/SSO strict
  mode, 1-hour SSO tokens, `context.user` identification for functions on protected sites.)
- The Vue.js Team. "Lazy Loading Routes." *Vue Router Guide*,
  router.vuejs.org/guide/advanced/lazy-loading.html. (Dynamic-import route components → bundler code
  splitting; Vite `rollupOptions.output.manualChunks` grouping — the mechanism T-044 F1 already uses.)

Prior shelf context: `knowledge/ana002-admin-access-model/` (four enforcement mirrors, scopes design).

## 11. Teaching notes (for the owner, 60 seconds)

Mental model: **the door and the safe.** The SPA is a door; Supabase + RLS is the safe. Building a
second, hidden door (admin SPA on another origin) does not re-lock the safe — the keypad (your JWT)
opens it from anywhere. It *does* mean the lobby vandal (XSS on the public page) can no longer read
the keypad you left in your pocket (localStorage on the shared origin). Hidden doors are mostly
obscurity; pocket isolation is real but only matters if the vandal gets in at all. Before buying the
door, add the deadbolts that work on the safe itself: MFA on the account, shorter session life, an
exact-address CSP, and a log of who opened it.

---

*No application code, docs, or tickets were modified by this analysis. Practice-protected-zone note:
if the owner adopts a verdict item (e.g., an ADR superseding architecture §10 for C1), the proposal
should be drafted by the owner/architect per AGENTS.md §8/§10, not silently implemented by an agent.*
