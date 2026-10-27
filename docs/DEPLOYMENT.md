# Production deployment runbook

**Owner:** release operator · **Last reviewed:** 2026-10-27
**Authority:** `docs/environment.md` owns the environment-variable inventory and the
deployment shape; `docs/architecture.md` §9 owns the deployment constraints;
`docs/tickets/DECISIONS.md` owns decision state (D-19). This runbook is the ordered
operator path for turning the repository into a production site. It contains
placeholders and variable names, **never real values**.

Related runbooks:

- [`GOOGLE_CALENDAR.md`](./GOOGLE_CALENDAR.md) — Google Cloud key, calendar sharing,
  adapter contract and failure modes.
- [`RELEASE_HANDOFF.md`](./RELEASE_HANDOFF.md) — release scope, known limitations,
  backup/export and the launch checklist this runbook expands.

---

## 0. Placeholders used in this document

| Placeholder | Replace with |
|---|---|
| `<project-ref>` | Supabase project reference (the subdomain label in `https://<project-ref>.supabase.co`). |
| `<database-password>` | The production database password. Enter it at the prompt; do not paste it into a command or a ticket. |
| `<site-host>` | The public site origin without a scheme, for example `www.example.org`. |
| `<admin-email>` | The first administrator's email address. |
| `<service-role-key>` | The Supabase service-role key, read from the Supabase dashboard and used only in a trusted shell. |
| `<calendar-id>` | The public Google Calendar ID, for example `<id>@group.calendar.google.com`. |

**Rules that apply to every step**

- Never commit a real value. Never put a server-only value in
  `apps/web/barykadyKultury/.env.local` (that file is for browser-safe `VITE_*`
  values only).
- The variable inventory is owned by [`environment.md`](./environment.md).
  Do not add a `VITE_*` alias for a server-only name.
- Demo fixtures (`supabase/seed.demo.sql`, `.demo/assets/`, the demo users) are
  local-only. Never run them against production (`RELEASE_HANDOFF.md` §3.4).

---

## 0.5 Zero to live — the ordered path

Use this as the index; each step links to the detailed section below. Nothing
here is optional, and the order matters: the admin user can only be created
after the hosted project exists, and the CSP pin only works when the production
URL is known at build time.

| # | Step | Why it matters | Detail |
|---|---|---|---|
| 1 | Create the Supabase project; note URL, publishable key, secret key | Every later step addresses this project; the keys are the only credentials the app and functions use | §2.1 |
| 2 | `supabase link` + `supabase db push` | The schema, RLS and RPCs are the authorization boundary — a dashboard-only schema drifts from the repo and cannot be reviewed | §2.2 |
| 3 | Confirm the three storage buckets | Buckets are created by migrations; manual creation silently loses the policies that police uploads | §2.3 |
| 4 | Hosted auth settings (password ≥12, TOTP, 12 h/4 h sessions) | `config.toml` is local-only; without this the hosted project keeps the permissive defaults | §2.4 |
| 5 | Create the root administrator, send the set-password link, enrol TOTP | There is no sign-up; the first admin cannot exist any other way, and MFA is only effective once enrolled | §2.5 |
| 6 | Create the Netlify site with the exact base/build/publish | Netlify resolves paths from `base`; the lockfile lives in the app workspace, so the install step is mandatory | §3.1–§3.2 |
| 7 | Set browser and server env vars in their correct scopes | A server secret in a `VITE_*` name is inlined into the public bundle; the reverse leaves functions failing closed | §3.4 |
| 8 | Deploy and check the build log for `[csp] … falling back` | That warning means the CSP kept the wildcard instead of pinning your origin | §3.5 |
| 9 | Create the public calendar + restricted API key, set both env vars | The calendar is read server-side only; a private calendar or a key without Calendar API access fails closed | §4 |
| 10 | Run `pnpm verify:deploy` and the smoke list | Catches misconfigured paths, CSP, function reachability and security headers before real visitors do | §5 |
| 11 | First sign-in, enrol TOTP, publish the first pinned project | Proves the whole admin path end to end on the real project | §2.5, §5 |

**Root user — create it now?** No. Local `admin@demo.local` is a demo fixture and
must never reach production. The root administrator is a production step (§2.5)
because the Admin API call needs the **hosted** project's secret key and a real
email address. Create it after step 4, before the first deploy sign-in.

## 1. Prerequisites

### 1.1 Toolchain

The repository's `engines` range is `>= 26 || ^24 || ^22.12`. CI pins the
reproducible baseline:

| Tool | Version used by CI | Notes |
|---|---|---|
| Node.js | `24` | Matches the documented local toolchain; satisfies `engines`. |
| pnpm | `10.33.0` | Exact pin in `.github/workflows/ci.yml`. |
| Supabase CLI | `2.121.0` | App-local devDependency (D-22); invoke it through `pnpm exec`. |
| Bun | `1.4` | Local demo/mock only; not an app runtime or production server. |
| Docker | Current stable | Required by the local Supabase stack and `supabase test db` (pgTAP). |

Install the app workspace once:

```bash
pnpm --dir apps/web/barykadyKultury install --frozen-lockfile
```

Run the local gate before provisioning anything:

```bash
pnpm format:check
pnpm lint:check
pnpm typecheck
pnpm test
pnpm test:e2e:install
pnpm test:e2e
pnpm build
```

`pnpm build` runs the Quasar build and then `scripts/generate-seo-files.mjs`.
See `docs/TESTING.md` §5 for the gate definitions and
`docs/environment.md` §5 for the deploy-contract verifier.

### 1.2 Accounts and access

Have these before starting:

1. A **Netlify** team that can create a site from the Git repository.
2. A **Supabase** organization that can create a project.
3. A **Google Cloud** project where you can enable the Calendar API and create an
   API key (see [`GOOGLE_CALENDAR.md`](./GOOGLE_CALENDAR.md)).
4. Access to the domain's DNS records.
5. A password manager or secret store for the database password, service-role key,
   API keys and the previous values you replace during a rollback.

---

## 2. Supabase production

### 2.1 Create the project

1. Create a Supabase project in the organization's chosen region.
2. Store the database password in the password manager. Do not commit it.
3. Record the project reference (`<project-ref>`) and the project URL
   (`https://<project-ref>.supabase.co`).

### 2.2 Link and apply migrations

Migrations are the only schema source of truth (AGENTS.md rule 5). Do not make
dashboard-only schema edits.

```bash
export SUPABASE_PROJECT_REF="<project-ref>"

pnpm --dir apps/web/barykadyKultury exec supabase --workdir "$PWD" \
  link --project-ref "$SUPABASE_PROJECT_REF"

pnpm --dir apps/web/barykadyKultury exec supabase --workdir "$PWD" db push
```

`supabase db push` applies every committed file in `supabase/migrations/` in
order. Enter the database password at the prompt (`<database-password>`); do not
put it in the command line. Do **not** run `supabase/seed.sql` or
`supabase/seed.demo.sql` against production.

Verify the applied head before moving on:

```bash
pnpm --dir apps/web/barykadyKultury exec supabase --workdir "$PWD" \
  migration list --linked
```

Operational rules:

- Migrations are **append-only**. Never edit a migration that has been applied to
  production; ship a new forward migration instead.
- If `db push` stops on a failure, fix forward with a new migration. Do not
  delete or reorder applied files to make the push pass.
- Record the migration head in the release notes (`RELEASE_HANDOFF.md` §5 item 10).

### 2.3 Storage buckets and policies

The migrations create the buckets and their Storage policies. Do not create
buckets by hand in the dashboard.

| Bucket | Visibility | Created by | Contents |
|---|---|---|---|
| `public-documents` | Public read, admin write | `supabase/migrations/20261018140000_storage_policies.sql` | PDF and DOCX files. |
| `public-media` | Public read, admin write | Same migration | PNG, JPEG and WebP images; no SVG/HTML/JS. |
| `content-sources` | Private, admin-only | `supabase/migrations/20261020160000_reader_ast.sql` | Private imported originals (D-30). |

Verify in **Storage** that all three buckets exist with the expected public/
private flag. RLS is enabled on the content tables and Storage policies are
bucket-scoped; if a bucket is missing, re-check that `db push` completed rather
than creating it manually.

### 2.4 Auth settings

`supabase/config.toml` is the **local** stack contract. It is not pushed to the
hosted project by `supabase db push`, so every auth setting below must be set
again in the hosted dashboard. Local values take effect on the next
`supabase start`; hosted values take effect when you save them.

In the hosted project:

1. **Authentication → Providers → Email:** keep the email provider **enabled**.
2. **Authentication → Settings → Allow new users to sign up:** turn **off**.
   There is no public registration (D-08).
3. Set the **Site URL** to `https://<site-host>`.
4. Add the production origin to the allowed redirect URLs. Add
   `http://127.0.0.1:9000` only if local auth testing is needed.
5. Keep anonymous sign-ins disabled.
6. **Password policy:** set the minimum length to **12** and require lower
   case, upper case and digits. The repository contract is
   `minimum_password_length = 12` and
   `password_requirements = "lower_upper_letters_digits"`. Only admin accounts
   exist, so this is the account-takeover control, not visitor friction.
7. **MFA:** enable **TOTP** enrollment and verification under
   **Authentication → Multi-Factor Authentication**. Leave phone MFA off (no SMS
   provider contract) and WebAuthn/passkeys off (the project has no
   relying-party domain configured).
8. **Sessions:** set the timebox to **12 hours** and the inactivity timeout to
   **4 hours** (**Authentication → Sessions** / **Session settings**, depending
   on dashboard version). Keep the JWT expiry at **3600 seconds** and refresh
   token rotation on.

**MFA enrollment is not enforcement.** Enabling TOTP only lets an admin enrol;
it does not block a password-only session yet. Requiring `amr` in RLS, the admin
RPCs and `verifyAdminToken` is a deliberate follow-up (D-56 item 1). Shipping
that enforcement in the same change would lock out every already-provisioned
admin and the local/demo fixtures, so enrolment comes first. Until enforcement
lands, enrolling every admin is an **operator checklist item**, not a technical
guarantee.

**Do not "fix" sign-up by disabling `[auth.email] enable_signup` in
`supabase/config.toml`.** The Supabase CLI maps that key onto
`GOTRUE_EXTERNAL_EMAIL_ENABLED`, which controls the whole email provider, not
just new registrations. Setting it to `false` disables password sign-in for every
existing user with `422 email_provider_disabled` (upstream
`supabase/cli#7055`, observed with CLI 2.121 + GoTrue v2.197). The repository
configuration is deliberate: `[auth.email] enable_signup = true` (provider on)
and `[auth] enable_signup = false` (public sign-up off). See D-39.

### 2.5 Provision the first administrator through the Admin API

Use a trusted local shell. The service-role key bypasses RLS; it must never enter
the browser, the repository, a ticket, or a log. The complete grant/revoke
runbook is the Appendix of
[`docs/tickets/T-046-capability-scoped-admin.md`](./tickets/T-046-capability-scoped-admin.md).

```bash
export SUPABASE_URL="https://<project-ref>.supabase.co"
export SUPABASE_SECRET_KEY="<secret-key>"

AUTH=(
  -H "apikey: $SUPABASE_SECRET_KEY"
  -H "Authorization: Bearer $SUPABASE_SECRET_KEY"
  -H "Content-Type: application/json"
)
```

> `SUPABASE_SECRET_KEY` is the preferred server name (§3.4); if your project
> still issues the legacy project-wide key, set it as
> `SUPABASE_SERVICE_ROLE_KEY` and the same snippet works unchanged. Never commit
> or log either value.

Create a **root** administrator. The canonical root claim is
`app_metadata.role = "admin"` (D-17); root does not need scopes.

```bash
curl -sS -X POST "$SUPABASE_URL/auth/v1/admin/users" "${AUTH[@]}" -d '{
  "email": "<admin-email>",
  "email_confirm": true,
  "app_metadata": { "role": "admin", "scopes": [] }
}'
```

For a scoped editor, use a non-root role and the exact scope vocabulary
(D-42). Unknown scope strings are inert, so a typo fails closed.

```bash
curl -sS -X POST "$SUPABASE_URL/auth/v1/admin/users" "${AUTH[@]}" -d '{
  "email": "<editor-email>",
  "email_confirm": true,
  "app_metadata": { "role": "editor", "scopes": ["settings:write"] }
}'
```

Generate a set-password link and deliver it out-of-band. No email is sent by the
Admin API.

```bash
curl -sS -X POST "$SUPABASE_URL/auth/v1/admin/generate_link" "${AUTH[@]}" -d '{
  "type": "recovery",
  "email": "<admin-email>"
}'
```

Verify the claim before the first sign-in:

```bash
curl -sS "$SUPABASE_URL/auth/v1/admin/users/<user-id>" "${AUTH[@]}" \
  | jq '.app_metadata'
```

Expected root metadata: `{"role":"admin","scopes":[]}`. Provision a **second
root** before launch; a single root is a release-readiness risk (T-046 Appendix
D). Never edit `app_metadata` from a user session or the dashboard's
user-editable metadata form.

**Enrol every admin in TOTP before launch.** Enrolment is per user and happens
from that user's own authenticated session; the Admin API cannot enrol a factor
on someone else's behalf, the dashboard has no "enrol this user" button, and this
release ships no in-app enrolment screen. The operator path is the Auth factor
endpoints, authenticated with the user's access token and the **publishable**
key (never the secret key):

1. Sign in as the admin with the publishable key to obtain an access token.
2. `POST $SUPABASE_URL/auth/v1/factors` with
   `{"factor_type":"totp","friendly_name":"<device label>"}` and
   `Authorization: Bearer <user-access-token>`. Add the returned TOTP secret/URI
   to the authenticator app and store the recovery path per the organisation's
   policy; do not paste the secret into a ticket.
3. `POST $SUPABASE_URL/auth/v1/factors/<factor-id>/challenge`, then
   `POST $SUPABASE_URL/auth/v1/factors/<factor-id>/verify` with the challenge ID
   and the 6-digit code.

Repeat for every root and scoped editor. An admin without a verified factor is
still able to sign in until the `amr` enforcement follow-up lands (§2.4), so
track this as an explicit launch checklist item rather than assuming MFA
enabled globally means MFA required globally. A first-party enrolment screen is
follow-up UI work and is intentionally out of this change.

### 2.6 Generate and commit database types

The committed generator is local-only by design: `pnpm types:db` runs
`supabase gen types typescript --local` with the app-pinned CLI. Before running
it, make sure the local stack is at the same migration head as production; then
commit the regenerated file.

```bash
pnpm --dir apps/web/barykadyKultury exec supabase --workdir "$PWD" \
  migration up --local
pnpm types:db
```

`pnpm types:db` writes and formats
`apps/web/barykadyKultury/src/types/database.types.ts`. Never hand-edit that
file.

> **Contract note:** the production schema is applied with `db push`, but the
> type generator in `package.json` is `--local`. If the local database is not at
> the production migration head, the generated types will not describe
> production. Keep the two heads identical before generating, or generate from a
> local database that has been migrated to the same head.

---

## 3. Netlify

### 3.1 Create the site

1. Create a new Netlify site from the Git repository.
2. Set the production branch to `main`.
3. Keep the repository root as the Netlify **base directory**. `netlify.toml`
   already declares `base = "."` (D-23).
4. Do not override the build command, publish directory or functions directory in
   the Netlify UI. `netlify.toml` is authoritative.

### 3.2 Build settings (exact)

These values are copied from `netlify.toml` and must match it exactly:

| Setting | Value |
|---|---|
| Base directory | `.` |
| Build command | `pnpm --dir apps/web/barykadyKultury install --frozen-lockfile && pnpm --dir apps/web/barykadyKultury build` |
| Publish directory | `apps/web/barykadyKultury/dist/spa` |
| Functions directory | `netlify/functions` |

Build-only toolchain pins (not application environment variables): set
`NODE_VERSION=24` and `PNPM_VERSION=10.33.0` in the Netlify build environment so
the build matches CI. These are not part of the runtime variable contract in
[`environment.md`](./environment.md).

### 3.3 Deploy contexts

Leave the default contexts unless you add an explicit `[context.*]` block:

- **Production:** `main`.
- **Deploy previews:** pull requests.
- **Branch deploys:** off unless requested.

If you add a context, keep the same base, build command, publish path and
functions directory. Scope server-only variables to **Production** unless a
separate preview Supabase project exists; otherwise a preview could write to the
production database.

### 3.4 Environment variables

Do not duplicate the inventory here. The owner is
[`environment.md`](./environment.md):

- **Browser-safe (`VITE_*`):** the three names in §1. They are inlined into the
  client bundle and must be publishable by definition.
- **Server-only:** everything in §2. Read from `process.env` by Netlify
  functions; never bundled. The Supabase pair is required by the content
  functions; the Google Calendar pair is required by the calendar adapter; the
  Google Drive/import set is required only if import/sync is enabled.
- **Never** create a `VITE_` alias for a server-only name.

#### Supabase secret key: migration and rotation

`readServerSupabaseConfig` prefers `SUPABASE_SECRET_KEY` (the new per-purpose
`sb_secret_*` key) and falls back to the legacy `SUPABASE_SERVICE_ROLE_KEY`
during migration. Supabase retires the legacy project-wide `service_role` keys
at the end of 2026 (D-56 item 4). Both names are server-only: never in a
`VITE_*` variable, `.env.local`, `netlify.toml`, a ticket, or a log.

Migrate without a deploy gap:

1. **Supabase dashboard → Project Settings → API keys:** create a new secret
   key, store it in the password manager, and note when it was created.
2. **Netlify → Site configuration → Environment variables:** add
   `SUPABASE_SECRET_KEY` in the **Production** scope (and any other scope that
   has a Supabase project), leaving the legacy
   `SUPABASE_SERVICE_ROLE_KEY` in place.
3. **Redeploy.** Netlify reads environment variables at deploy time, so a
   running site does not pick up the new value until the next deploy.
4. Verify the privileged functions (`/api/content-check`, a signed original
   download, and the import/sync paths) still succeed. The new key wins when
   both are present.
5. Remove `SUPABASE_SERVICE_ROLE_KEY` from Netlify and redeploy. Revoke the old
   `service_role` key only after every consumer outside this repository is
   migrated.

Rotate on a schedule or suspected exposure with the same shape: create the new
key, add it alongside, deploy, verify, remove the old value, redeploy, then
revoke the old key. Provider-side revocation — not git history — is what makes
a leaked value inert (§6.3).

Set the three browser-safe names from [`environment.md`](./environment.md) §1.
At deploy time the two value rules that matter are:

- `VITE_SUPABASE_URL` is `https://<project-ref>.supabase.co`.
- `VITE_SITE_URL` is the absolute public origin, `https://<site-host>`, with
  **no trailing slash**.

`VITE_SITE_URL` rules:

- It is the single source of truth for canonical/`og:url` links and the
  generated sitemap.
- If it is omitted, the browser falls back to `location.origin` (correct for
  previews), but the production build **skips** `sitemap.xml` and writes
  `robots.txt` without a `Sitemap:` line. Set it for production.
- Update it whenever the domain changes, then redeploy.

### 3.5 CSP and `connect-src`

`netlify.toml` sets the response-level CSP; `index.html` carries the matching
production meta policy. Relevant to this deployment:

```text
# as built, with VITE_SUPABASE_URL=https://<project-ref>.supabase.co
connect-src 'self' https://<project-ref>.supabase.co wss://<project-ref>.supabase.co https://*.googleapis.com
```

The exact Supabase origin is **generated at build time** (D-56): the post-build
step rewrites the `index.html` meta policy and emits `dist/spa/_headers`; the
`netlify.toml` wildcard is only a fallback. Verify with
`VITE_SUPABASE_URL=https://<project-ref>.supabase.co pnpm verify:deploy`, which
fails when a real origin still ships `*.supabase.co`.

- The browser talks to the calendar adapter **same-origin**
  (`/.netlify/functions/calendar-events`), so the calendar does not need a Google
  origin in `connect-src`.
- The Supabase origin comes from `VITE_SUPABASE_URL`; a custom Supabase domain
  therefore needs no manual CSP edit — set the variable and rebuild. A missing
  variable (or a localhost value) keeps the wildcard **with a build warning**, so
  never deploy a production build whose log shows `[csp] … falling back`.
- `https://*.googleapis.com` is for the Google import/Picker path, not for the
  calendar adapter.

### 3.6 Redirect order

`netlify.toml` defines, in order:

1. `/api/content-check` → `/.netlify/functions/content-check` (status 200).
2. `/*` → `/index.html` (status 200), the SPA history fallback.

Netlify evaluates functions before redirects, so the calendar function is not
shadowed by the catch-all. Do not add a redirect or `_redirects` rule that
places a catch-all before `/api/content-check` or before the function paths.

### 3.7 Custom domain and HTTPS

1. Add the custom domain in Netlify and follow its DNS instructions.
2. Wait for the managed HTTPS certificate to become active.
3. Set `VITE_SITE_URL=https://<site-host>` (no trailing slash) in the Production
   scope and trigger a new deploy.
4. Re-check canonical tags, `og:url`, `robots.txt` and `sitemap.xml` for the new
   host.

---

## 4. Calendar backend

The Google-side setup is owned by [`GOOGLE_CALENDAR.md`](./GOOGLE_CALENDAR.md).
This section is the deploy-side checklist.

### 4.1 Environment

Set both names in the Netlify **Production** scope, server-only:

- `GOOGLE_CALENDAR_ID`
- `GOOGLE_CALENDAR_API_KEY`

The value contract is owned by [`environment.md`](./environment.md) §2 (Google
Calendar, read-only). They are read from `process.env` per request by
[`netlify/functions/calendar-events.ts`](../netlify/functions/calendar-events.ts#L99-L109).
Never rename them to `VITE_*`; a `VITE_` prefix would inline the key into the
browser bundle.

### 4.2 Verify the endpoint

After the deploy, call the function from a trusted shell:

```bash
curl -sS -D - "https://<site-host>/.netlify/functions/calendar-events?maxResults=3"
```

Expected success:

```text
HTTP/2 200
content-type: application/json; charset=utf-8
cache-control: public, max-age=300, stale-while-revalidate=600
```

Body shape (values elided; this is the contract, not production content):

```json
{
  "calendarId": "<calendar-id>",
  "events": [
    {
      "id": "<google-event-id>",
      "title": "<event title>",
      "start": "<ISO 8601 instant or date>",
      "end": "<ISO 8601 instant or date> | null",
      "allDay": false,
      "timezone": "Europe/Warsaw",
      "location": "<plain text> | null",
      "description": "<plain text> | null",
      "registrationUrl": "<http(s) URL> | null"
    }
  ],
  "generatedAt": "<ISO 8601 instant>"
}
```

The authoritative response types are `CalendarEventsPayload` and
`NormalizedEvent` in
[`calendarHandler.ts`](../apps/web/barykadyKultury/src/features/events/calendarHandler.ts#L58-L68)
and [`normalize.ts`](../apps/web/barykadyKultury/src/features/events/normalize.ts#L52-L71).

### 4.3 Fail-closed behaviour

- Missing/blank `GOOGLE_CALENDAR_ID` or `GOOGLE_CALENDAR_API_KEY` returns
  **`500 {"error":"calendar_unavailable"}`** with `cache-control: no-store`.
  This is a server fault, not a client error.
- An upstream failure (Google non-2xx, network error, malformed payload) returns
  **`502 {"error":"calendar_unavailable"}`**, also `no-store`.
- Invalid query parameters return **`400 {"error":"invalid_request"}`**.
- Methods other than `GET`/`HEAD` return **`405 {"error":"method_not_allowed"}`**.
- The UI treats every non-200, unparseable or structurally wrong payload as the
  calendar-unavailable state; it never renders a blank success. The Events page
  shows the localized "calendar temporarily unavailable" message, a retry
  control and the contact fallback, while the header, navigation and footer stay
  functional. See
  [`src/features/events/client.ts`](../apps/web/barykadyKultury/src/features/events/client.ts)
  and [`src/pages/[locale]/events.vue`](<../apps/web/barykadyKultury/src/pages/[locale]/events.vue>).

An empty calendar is **not** an error: it returns `200` with `"events": []` and
the UI shows its empty state.

---

## 5. Post-deploy verification

Run these in order. Record the result in the release notes.

1. **Root locale resolution.** Open `https://<site-host>/` in a browser with no
   saved preference. It must land on `/{en|pl|uk}` (saved choice, then browser
   language, then English). The redirect is client-side; the HTTP response for
   `/` is the SPA entry point.
2. **Three locales.** Check that each locale URL loads the public shell:

   ```bash
   for locale in en pl uk; do
     curl -sS -o /dev/null -w "%{http_code} /$locale\n" "https://<site-host>/$locale"
   done
   ```

3. **Unknown locale.** Open `https://<site-host>/xx`; it must render the
   not-found view, not a broken layout or a redirect loop.
4. **Theme.** Toggle the theme, reload, and confirm the choice persists. Confirm
   the page remains usable with reduced motion enabled.
5. **Search.** Search for a published page, project and event. Confirm the empty
   state and keyboard operation.
6. **Reader.** Open a published long-form document; confirm the sanitized body,
   language switcher, heading anchors and (if enabled) the original download.
7. **Admin sign-in and anonymous rejection.** Sign in at
   `https://<site-host>/en/admin` with the provisioned root account. Then open the
   same URL in a private window: expect the sign-in screen, never admin content.
   With a scoped editor, confirm a route outside its scopes renders the
   scope-denial state. RLS, not the route guard, is the authorization boundary.
8. **Calendar events.** Open `/{locale}/events`; confirm upcoming events render
   and a published project link is joined only when the project and translation
   are public. Confirm the function response from §4.2. If the calendar is
   intentionally empty, confirm the empty state; if the env is missing, confirm
   the unavailable state and `500 calendar_unavailable`.
9. **Content revalidation endpoint.** Confirm the public shortcut is reachable
   and returns JSON, not `index.html`:

   ```bash
   curl -sS "https://<site-host>/api/content-check?kind=document&slug=<published-slug>"
   ```

   Expected: `{"updateAvailable":false}` or
   `{"updateAvailable":true,"jobId":"<id>"}`. It must not expose a source path,
   file ID or credential.
10. **Security headers.**

    ```bash
    curl -sSI "https://<site-host>/en" \
      | grep -iE "^(content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy):"
    ```

    Compare the CSP with `netlify.toml` and the production meta policy in
    `index.html`. Confirm `frame-ancestors 'none'` is present in the header.

11. **Sitemap and robots.**

    ```bash
    curl -sS "https://<site-host>/robots.txt"
    curl -sS "https://<site-host>/sitemap.xml" | head -n 5
    ```

    `robots.txt` must disallow `/*/admin` and `/api/` and include
    `Sitemap: https://<site-host>/sitemap.xml`. `sitemap.xml` must exist and use
    the production origin. If it is missing, `VITE_SITE_URL` was unset at build
    time.

12. **Secret scan of the built bundle.** Run this against the artifact built from
    the deployed commit, or against the downloaded deployed JS bundle:

    ```bash
    grep -riE "service_role|SUPABASE_SERVICE_ROLE|PRIVATE KEY|BEGIN [A-Z ]*PRIVATE KEY|GOOGLE_CALENDAR_API_KEY|GOOGLE_OAUTH_CLIENT_SECRET" \
      apps/web/barykadyKultury/dist/spa
    ```

    Expect **no matches** (grep exits 1). The release gate runs an equivalent
    scan (`RELEASE_HANDOFF.md` §8).

13. **Deploy-contract verifier.** Run the local static contract and function
    reachability checks before or immediately after the deploy:

    ```bash
    pnpm --dir apps/web/barykadyKultury verify:deploy
    ```

---

## 6. Rollback

### 6.1 Code (Netlify)

Netlify deploys are immutable. Roll back by republishing the last known-good
deploy:

- **UI:** **Deploys** → select the known-good deploy → **Publish deploy**.
- **API:** `restoreSiteDeploy` for the site/deploy ID.

Record the deployed commit SHA with every release so the code and database
heads can be restored as a pair (`RELEASE_HANDOFF.md` §6.2).

### 6.2 Database (migrations)

- Migrations are **forward-only** and append-only. Never edit an applied
  migration and never run a reverse migration against production.
- A code rollback does **not** roll back Supabase. If the bad release included a
  destructive migration, restore the database from the pre-release logical
  export or point-in-time recovery **first**, then republish the matching code
  deploy.
- A schema defect that is not destructive is fixed with a new forward migration.
- Do not rely on a free-tier hosted database as a backup. Follow
  `RELEASE_HANDOFF.md` §6.1 for the export and restore procedure.

### 6.3 Environment variables

- Netlify does not version secrets for you. Record the previous value in the
  password manager **before** changing any production variable.
- To roll back, restore the previous value in **Site configuration →
  Environment variables**, then trigger a new deploy so the build and functions
  use it.
- Calendar and content functions read `process.env` at request time, but a
  Netlify environment change still needs a deploy to take effect on the running
  site.
- Rotate a leaked value at the provider. Removing it from Git history is not
  sufficient.

### 6.4 What a schema rollback would actually require

A true schema rollback is a data-restore operation, not a migration edit:

1. Stop writes (maintenance notice or admin lock-out).
2. Restore the pre-release database export/PITR.
3. Restore the matching Storage manifest/objects if the release changed files.
4. Republish the code deploy that matches the restored schema head.
5. Re-run the smoke checks in §5.

---

## 7. Known limitations

Launch limitations are owned by
[`RELEASE_HANDOFF.md` §4](./RELEASE_HANDOFF.md#4-known-limitations). Read it
before signing off. It records the outstanding observer visual pass, the SPA
sitemap detail-URL boundary, and the Docker requirement for pgTAP. Do not mark
the deployment complete while any item there is unacknowledged.
