# T-050 — Security hardening (evidence: ana004)

**Status:** implemented; **operator actions outstanding** (hosted dashboard).
**Trigger:** owner asked whether splitting the admin into a separate SPA is more
secure. Analysis: `knowledge/ana004-admin-spa-security/` → verdict **no**
(D-55: a second SPA relocates code, not authority). The levers that do change
attacker capability were then implemented (D-56).
**Session:** 2026-10-27.

---

## 1. What shipped

| Lever | Change | Commit |
|---|---|---|
| Password floor | `minimum_password_length = 12`, `password_requirements = "lower_upper_letters_digits"` | `6db3c06` |
| MFA | TOTP `enroll_enabled` / `verify_enabled = true`; phone + WebAuthn stay off (SMS cost; no RP config) | `6db3c06` |
| Session ceiling | `[auth.sessions] timebox = "12h"`, `inactivity_timeout = "4h"`; JWT unchanged at 3600 s with refresh rotation | `6db3c06` |
| Secret naming | `serverEnv` prefers `SUPABASE_SECRET_KEY`, falls back to `SUPABASE_SERVICE_ROLE_KEY` (deprecated, vendor EOL end-2026), still fails closed; `.env.example` documents both | `6db3c06`, `64d4739` |
| CSP pin | Exact Supabase origin generated into the built meta policy + `dist/spa/_headers`; `wss://` sibling; wildcard only as a documented fallback with a build warning; `verify:deploy` fails on a real-origin wildcard | `b6bf7eb`, `92f7e02` |
| Audit trail | Append-only `admin_audit_log` + `record_admin_audit_v1()` triggers on ten admin tables; **every successful write by an authenticated user** (scoped editors included); `organization_settings` redacted to `{key, visible}`; 8 KB snapshot cap | `7f9dd22`, `c74e7e6` |

**Verification:** pgTAP **21 files / 954 tests PASS** (65 in the audit suite
alone, including a scoped-editor write, anon/service-role skips, redaction and
truncation). `serverEnv` 8/8, CSP helper 27/27, `verify:deploy` 37 + 6 checks.
Full app gate at session close (`b86ef3e`): `scripts/ci-local.sh` **8/8 PASS** —
181 files / 1761 unit tests, 290 E2E, real pgTAP, production build.

---

## 2. Operator actions (cannot be done from the repo)

`supabase/config.toml` is the **local** contract. The hosted project needs the
same values, and MFA must be enrolled — enabling the provider is not
enforcement.

1. **Hosted auth settings:** password minimum 12 + lower/upper/digit; enable
   TOTP; session timebox 12 h / inactivity 4 h; keep JWT 3600 s.
2. **Enrol every root admin and scoped editor** in TOTP (per-user Auth factor
   endpoints; there is no in-app enrolment screen in this release).
3. **Netlify:** add `SUPABASE_SECRET_KEY`, deploy, verify functions, then remove
   `SUPABASE_SERVICE_ROLE_KEY`, deploy, then revoke the legacy key at Supabase.
4. **CSP:** set `VITE_SUPABASE_URL` to the production origin before building and
   confirm the build log does **not** print `[csp] … falling back`; then run
   `pnpm verify:deploy`.

---

## 3. Residual gaps (deliberately not closed here)

| Gap | Why it is not done | Suggested next step |
|---|---|---|
| **MFA assurance (`amr`) not enforced at the data boundary** | Enforcing it now would lock out every admin who has not enrolled, including fixtures; enrolment must come first | Once all admins are enrolled, require `amr` containing `mfa` in `has_capability()` / destructive RPCs and in `verifyAdminToken` |
| **Audit log has no UI and no retention policy** | The owner asked for the trail, not a viewer; retention/purge is a superuser decision | Add a read-only admin view (root admin only) and a documented retention window |
| **Calendar API key is a server-only credential, not a secret** | It is only read by the Netlify function against a deliberately public calendar; referrer restrictions do not apply to server-to-server calls, so the restriction is API scope only | Rotate if abused; consider a server-side proxy if the calendar ever becomes private |
| **`media:write` is bucket-wide** | Pre-existing, recorded in ana004 as tracked debt | Folder-prefix policy per feature |
| **PRD §6 still lists publication admin as MVP** | D-54 parked publications; the PRD was not rewritten | Owner decision: update the PRD or re-scope the release |

---

## 4. Rejected option (for the record)

**Admin BFF** (server API holding the service key): rejected in D-55 — it moves
authorization off the data boundary, widens service-key exposure to every admin
request, and duplicates guards that RLS already enforces.
