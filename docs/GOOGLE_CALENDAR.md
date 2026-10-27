# Google Calendar integration guide

**Owner:** integration operator · **Last reviewed:** 2026-10-27
**Authority:** `docs/architecture.md` §5 owns the adapter contract and the
read-only boundary; [`environment.md`](./environment.md) owns the
environment-variable inventory; `docs/tickets/DECISIONS.md` owns decision state
(D-19). This guide is operational: it explains how to provision the Google side,
configure Netlify, verify the endpoint and diagnose failures. It contains
placeholders and variable names, **never real credentials**.

Related documents:

- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — full production runbook.
- [`DEMO_ENVIRONMENT.md`](./DEMO_ENVIRONMENT.md) — local demo stack, mock
  scenarios and demo credentials.

---

## 1. Model

The website reads **one dedicated, public Google Calendar** through a
**read-only Netlify Function**. There is no OAuth consent screen, no service
account and no write-back.

| Concern | V1 contract |
|---|---|
| Calendar scope | Exactly one calendar, configured server-side. A browser cannot choose a different calendar. |
| Authentication | A Google API key, stored only in Netlify server-side environment variables. |
| Backend | `netlify/functions/calendar-events.ts` is the only component that calls Google. |
| Browser access | The browser calls the same-origin path `/.netlify/functions/calendar-events`; it never receives the key or the Google URL. |
| Write-back | **Not implemented and explicitly deferred** (D-07; `docs/architecture.md` §5). The integration cannot create or edit Google events. |
| Event-project links | Supabase stores the optional `calendar_event_links` row; the frontend joins by `(calendarId, event.id)`. Google remains the event source. |

Consequences:

- Do not point the integration at a private calendar. A private calendar cannot
  be read with an API key alone.
- Do not add a client-side query parameter that selects a calendar or supplies a
  key. The handler ignores unknown parameters and always uses the configured
  values.
- Editing an event happens in Google Calendar, not in the website admin.

---

## 2. Google Cloud setup

### 2.1 Create or select a project

1. Open the Google Cloud console and create a project for this site, or select
   the organization's existing project.
2. Record the project name for the operator handover. It is not a secret.
3. Do not enable billing features you do not need; the Calendar API has a free
   quota tier.

### 2.2 Enable the Google Calendar API

1. Go to **APIs & Services → Library**.
2. Search for **Google Calendar API**.
3. Open it and select **Enable**.

The API must be enabled in the same project that owns the API key. A key from a
different project returns `403`.

### 2.3 Create the API key

1. Go to **APIs & Services → Credentials**.
2. Select **Create credentials → API key**.
3. Copy the key into the password manager or directly into the Netlify
   server-only variable. Do not paste it into a ticket, chat, source file or
   browser console.

### 2.4 Restrict the key

1. **API restrictions:** restrict the key to **Google Calendar API** only.
2. **Application restrictions:** choose the restriction that matches how the key
   is used:
   - **HTTP referrers** are **not** suitable here. The Netlify function calls
     Google server-to-server and does not send a browser `Referer`; a referrer
     restriction would reject the legitimate function call.
   - **IP addresses** are suitable only if your Netlify function egress addresses
     are stable and known. Netlify's function egress is generally dynamic, so do
     not assume a fixed IP without verifying it.
   - If neither restriction applies, leave the application restriction unset,
     keep the key strictly server-side, cap the API quota, and rotate the key on
     any suspicion of exposure.
3. Set a quota or budget alert appropriate to the site's traffic. A public
   calendar feed is low-volume, but an exposed key can still burn quota.

### 2.5 Why an API key is acceptable here

The data is **public by design**: the calendar is intentionally shared publicly,
and anyone with the calendar ID can read it through Google's own interfaces. The
API key identifies the Google Cloud project for quota and abuse control; it is
not the authorization boundary for the calendar.

What the key **does not** protect:

- It does not make a private calendar readable. If the calendar is not public,
  the request fails instead of exposing private events.
- It does not authorize writes. The integration never asks for a write scope.
- It does not prevent quota abuse if the key leaks. Treat leakage as an
  operational incident: restrict or delete the key, create a replacement, update
  Netlify, redeploy, and review quota usage.
- It does not replace the server-only environment boundary. A key placed in a
  `VITE_*` variable is shipped to every visitor.

---

## 3. Calendar sharing and the calendar ID

### 3.1 Share the calendar publicly

Use a **dedicated** calendar that contains public events only.

1. Open Google Calendar on the web.
2. Select the calendar, then **Settings and sharing**.
3. Under **Access permissions for events**, enable **Make available to public**.
4. Choose **See all event details**.
5. Save.

**Do not use "See only free/busy (hide details)."** The adapter needs event
titles, times and descriptions; a free/busy feed does not provide them, and the
normalizer drops events without a usable title, so the site would show an empty
calendar.

Trade-off: every event in that calendar becomes publicly readable, including
descriptions and locations. Do not put internal notes, private meeting links or
personal data in this calendar. If an event must stay private, keep it in a
different calendar that is not configured on the site.

Per-locale calendar descriptions are not implemented in V1 (D-14). Event text is
shown as authored, with one language note on the Events page.

### 3.2 Find the calendar ID

1. In **Settings and sharing**, scroll to **Integrate calendar**.
2. Copy the **Calendar ID**. It usually looks like
   `<id>@group.calendar.google.com`.

Use the calendar ID, not the calendar's display name. The display name can
change; the ID is the stable key. Store the value as `GOOGLE_CALENDAR_ID` in
Netlify and never in the browser.

---

## 4. Netlify environment

Set these in the Netlify **Production** scope, server-only:

| Variable | Value |
|---|---|
| `GOOGLE_CALENDAR_ID` | The public calendar ID from §3.2. |
| `GOOGLE_CALENDAR_API_KEY` | The restricted API key from §2.3. |

The value contract is owned by [`environment.md`](./environment.md) §2. Do not
add a `VITE_*` alias: a `VITE_` prefix is inlined into the browser bundle.

The function reads both names from `process.env` **per request**, not at module
load:

```ts
// netlify/functions/calendar-events.ts
config: {
  calendarId: process.env.GOOGLE_CALENDAR_ID,
  apiKey: process.env.GOOGLE_CALENDAR_API_KEY
}
```

See
[`netlify/functions/calendar-events.ts#L99-L109`](../netlify/functions/calendar-events.ts#L99-L109).
Reading per request keeps the server-only boundary obvious and avoids a
container that cached configuration from an earlier environment. Netlify still
applies an environment-variable change on the next deploy, so trigger a deploy
after editing a value.

---

## 5. What the adapter does

### 5.1 Request contract

The public endpoint is:

```text
GET /.netlify/functions/calendar-events
```

Optional query parameters (all validated; unknown parameters are ignored):

| Parameter | Meaning | Default and bounds |
|---|---|---|
| `from` | Inclusive lower bound, ISO 8601 with `Z` or an offset. | Defaults to now. A past value is clamped to now. |
| `to` | Exclusive upper bound, ISO 8601 with `Z` or an offset. | Defaults to now + 90 days. Must be after `from` and no later than now + 90 days. |
| `maxResults` | Maximum events requested. | Default 50; integer 1–50. |

`calendarId` and `key` cannot be supplied by the browser. Supplying them has no
effect. `GET` and `HEAD` are allowed; every other method returns `405`. The full
validation lives in
[`calendarHandler.ts#L134-L173`](../apps/web/barykadyKultury/src/features/events/calendarHandler.ts#L134-L173).

### 5.2 Google request

For each valid request the function calls the Google Calendar v3 events
endpoint with:

- `singleEvents=true` — recurring events are expanded by Google.
- `orderBy=startTime` — chronological upstream order.
- `showDeleted=false` — deleted events stay out at the source.
- the validated `timeMin`, `timeMax` and `maxResults`.

Cancellation is still filtered again during normalization because Google may
include cancelled instances. The upstream request is in
[`netlify/functions/calendar-events.ts#L42-L88`](../netlify/functions/calendar-events.ts#L42-L88).

### 5.3 Normalization, timezone and filtering

Each Google event is mapped to the minimal public shape:

| Output | Rule |
|---|---|
| `id` | The stable Google event ID. A missing/blank ID drops the event. |
| `title` | Plain text. A missing/blank title drops the event; placeholder copy is never invented. |
| `start` / `end` | Timed events keep Google's offset-bearing ISO 8601 value. All-day events use a date-only value so no timezone shifts the day. `end` may be `null`. |
| `allDay` | `true` only when Google supplied `start.date`. |
| `timezone` | The event's own `start.timeZone`, then `end.timeZone`, otherwise `Europe/Warsaw` (D-11). |
| `location` / `description` | Untrusted HTML is reduced to single-line plain text. |
| `registrationUrl` | The first `http(s)` URL from an anchor `href` or plain text; other schemes are ignored. |

Events are dropped when they are cancelled or lack a usable ID, start or title.
Descriptions and locations are never rendered as HTML. The implementation is in
[`normalize.ts#L52-L71`](../apps/web/barykadyKultury/src/features/events/normalize.ts#L52-L71)
and
[`normalize.ts#L303-L345`](../apps/web/barykadyKultury/src/features/events/normalize.ts#L303-L345).

The window is **upcoming-only**: a past `from` clamps to now, and the UI does not
show past events. The Events page's past anchor is a navigation/search contract,
not a promise that historical events are available.

### 5.4 Caching and response shape

Successful responses use:

```text
cache-control: public, max-age=300, stale-while-revalidate=600
```

That is a 5-minute fresh window with up to 10 minutes of stale-while-revalidate,
defined by `CALENDAR_CACHE_CONTROL` in
[`calendarHandler.ts#L78-L79`](../apps/web/barykadyKultury/src/features/events/calendarHandler.ts#L78-L79).
Error responses always use `cache-control: no-store`. Whether an intermediary
actually caches a function response depends on the platform and client; the
header is the contract, not a guarantee of a global cache.

Success body:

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

The types are `CalendarEventsPayload` and `NormalizedEvent` in
[`calendarHandler.ts#L58-L68`](../apps/web/barykadyKultury/src/features/events/calendarHandler.ts#L58-L68)
and
[`normalize.ts#L52-L71`](../apps/web/barykadyKultury/src/features/events/normalize.ts#L52-L71).

Error bodies are stable and contain no upstream detail:

```json
{ "error": "calendar_unavailable" }
```

---

## 6. Verification

### 6.1 Call the deployed function

From a trusted shell:

```bash
curl -sS -D - "https://<site-host>/.netlify/functions/calendar-events?maxResults=3"
```

Expected on success:

```text
HTTP/2 200
content-type: application/json; charset=utf-8
cache-control: public, max-age=300, stale-while-revalidate=600
```

Then confirm the body has the shape in §5.4 and that `calendarId` equals the
configured calendar ID (the ID is public, not a secret). Confirm that at least
one known upcoming event appears. Do not print the API key.

To exercise the time window explicitly:

```bash
curl -sS \
  "https://<site-host>/.netlify/functions/calendar-events?from=<ISO-instant>&to=<ISO-instant>&maxResults=10"
```

### 6.2 Failure modes

| Result | Meaning | Action |
|---|---|---|
| `500 {"error":"calendar_unavailable"}` | `GOOGLE_CALENDAR_ID` or `GOOGLE_CALENDAR_API_KEY` is missing/blank in the active scope. | Set both in Netlify, then redeploy. Check the scope (Production vs deploy preview). |
| `502 {"error":"calendar_unavailable"}` | Google returned non-2xx, the network failed, or the payload was malformed. | Diagnose with §6.3; check API enablement, key restriction, calendar visibility and quota. |
| `400 {"error":"invalid_request"}` | `from`/`to` is not an ISO instant, the window is empty/too wide, or `maxResults` is outside 1–50. | Fix the query. `to` must be after `from` and within 90 days of now. |
| `405 {"error":"method_not_allowed"}` | A method other than `GET`/`HEAD`. | Use `GET`. |
| `200 {"events":[]}` | The calendar is genuinely empty, all events are outside the window, or every event was filtered. | See the empty-events row in §8. |

Missing configuration intentionally fails closed. It is not an empty calendar and
must not be cached as one.

### 6.3 Diagnose Google directly

If the function returns `502`, reproduce the upstream call from a trusted shell.
This prints only the HTTP status; it never prints the key.

```bash
export GOOGLE_CALENDAR_ID="<calendar-id>"
export GOOGLE_CALENDAR_API_KEY="<api-key>"

CALENDAR_ID="$GOOGLE_CALENDAR_ID"
CALENDAR_ID_ENCODED="$(printf '%s' "$CALENDAR_ID" | jq -sRr @uri)"

curl -sS -o /dev/null -w "%{http_code}\n" \
  "https://www.googleapis.com/calendar/v3/calendars/$CALENDAR_ID_ENCODED/events?key=$GOOGLE_CALENDAR_API_KEY&maxResults=1"
```

Do not paste the expanded URL into a ticket, chat or browser. If the direct call
succeeds but the function fails, re-check the Netlify scope and redeploy; if both
fail, use §8.

---

## 7. Local development

### 7.1 `pnpm dev` starts the mock

`pnpm dev` now starts the Bun calendar mock and then runs the Quasar dev server in
the foreground. The mock lifecycle is owned by the dev entry point added alongside
this guide (`scripts/dev.mjs`): a mock started by this run is stopped on exit,
while a mock started by `pnpm demo` is reused and left running.

The Quasar dev server proxies the production path to the mock:

```ts
// apps/web/barykadyKultury/quasar.config.ts
proxy: {
  "/.netlify/functions/calendar-events": {
    target: `http://127.0.0.1:${process.env.CALENDAR_MOCK_PORT || "8787"}`
  }
}
```

See
[`quasar.config.ts#L129-L138`](../apps/web/barykadyKultury/quasar.config.ts#L129-L138).
Client code keeps calling `/.netlify/functions/calendar-events`, so the
production wiring does not change. The proxy block is development-only; a
production build never reads it.

`pnpm dev` does **not** start Supabase, apply migrations or seed demo content. It
starts only the mock and the app, which is enough for the Events page to render.
Use `pnpm demo` when you need the seeded database and demo users.

### 7.2 The demo environment

```bash
pnpm demo
```

`pnpm demo` starts the real local Supabase stack, applies migrations and demo
fixtures, writes browser-safe `VITE_*` values to
`apps/web/barykadyKultury/.env.local`, then starts the mock and the dev server.

Useful commands:

```bash
pnpm demo:calendar   # run the mock standalone in the foreground
pnpm demo:check      # read-only smoke test of a running demo environment
pnpm demo:stop       # stop demo-owned processes and the local stack
pnpm demo:reset      # reset the local database and reapply demo data
```

The mock serves the production path and delegates to the real handler factory,
so validation, normalization, caching headers and error codes cannot drift into a
second implementation. Switch scenarios with `?scenario=…`:

| Scenario | Behaviour |
|---|---|
| `default` | Upcoming events. |
| `empty` | `200` with zero events. |
| `unavailable` | `502 {"error":"calendar_unavailable"}`. |
| `dense` | Many events for list stress. |
| `long` | Long Polish/Ukrainian titles. |
| `dst` | Events around the Europe/Warsaw DST boundary. |

Example:

```text
http://127.0.0.1:9000/.netlify/functions/calendar-events?scenario=unavailable
```

The mock uses a sentinel API key that satisfies the handler's configuration
guard and makes no Google call. It carries no real credential. See
[`DEMO_ENVIRONMENT.md` §Calendar scenarios](./DEMO_ENVIRONMENT.md#calendar-scenarios)
for the full fixture description and port overrides.

### 7.3 Testing without touching production

- Use the mock (`pnpm dev`, `pnpm demo:calendar`, or `pnpm demo`) for all UI work.
- Use a deploy preview for a real-Google smoke test. Do not put
  `GOOGLE_CALENDAR_ID` or `GOOGLE_CALENDAR_API_KEY` in
  `apps/web/barykadyKultury/.env.local`; that file is for browser-safe `VITE_*`
  values only.
- Never point local scripts at the production Supabase project or production
  calendar for destructive tests.
- Demo data is fictional and local-only; never migrate or deploy it.

---

## 8. Troubleshooting

| Symptom | Likely cause | Action |
|---|---|---|
| **403 from Google** (seen as a `502` from the function) | Calendar API not enabled in the key's project; key restricted to a different API; calendar not public; quota exhausted; billing/quota restriction. | Enable the Calendar API, restrict the key to the Calendar API, confirm "Make available to public" + "See all event details", and check quotas in Google Cloud. |
| **404 from Google** (seen as a `502` from the function) | Wrong calendar ID; deleted calendar; malformed URL encoding. | Re-copy the ID from **Integrate calendar** and URL-encode it in diagnostics. Do not use the calendar's display name. |
| **Empty events with a `200`** | Calendar is empty; sharing is free/busy only; all events are outside now…+90 days; all events were filtered as cancelled or missing an ID/start/title. | Check sharing is "See all event details", add an upcoming test event with a title, and call the function with `maxResults=50`. Remember the adapter is upcoming-only. |
| **Wrong timezone** | The event has no `timeZone`, so the adapter uses `Europe/Warsaw` (D-11); or the event is all-day and uses a date-only value by design. | Set the event/calendar timezone in Google Calendar, or confirm D-11 with the organization. Do not "fix" a date-only event by adding a time. |
| **CSP `connect-src` blocks a request** | A client is calling Google or a Supabase custom domain directly, or the deployed CSP is out of sync with the project origin. | The calendar must go through the same-origin function. For a Supabase custom domain, set `VITE_SUPABASE_URL` to it and rebuild — the CSP origin is generated at build time (D-56) and `pnpm verify:deploy` fails if the wildcard still ships. Do not widen CSP for a direct Google call. |
| **Stale events** | The success response may be cached for 5 minutes fresh plus up to 10 minutes stale-while-revalidate. | Check the `cache-control` and `age` headers. Wait out the TTL, or bypass with a unique query parameter. Do not lower the TTL without reviewing the platform's caching behavior. |
| **`500 calendar_unavailable` after an env change** | The value is missing/blank, set in the wrong Netlify scope, or the deploy has not picked it up. | Set both calendar names in the active scope, then trigger a new deploy. Names must match exactly. |
| **`502 calendar_unavailable` after rotating the key** | Netlify still has the old key, or the new key is restricted incorrectly. | Update `GOOGLE_CALENDAR_API_KEY`, redeploy, and re-check the API restriction. |
| **Local proxy connection refused** | The mock is not running, or the app was started with bare `quasar dev` instead of `pnpm dev`. | Run `pnpm dev` (starts the mock), or start `pnpm demo:calendar` separately. Keep `CALENDAR_MOCK_PORT` consistent with the dev server. |
| **Mock returns `502` locally** | `?scenario=unavailable` was selected, or a stale query parameter is still in the URL. | Use `?scenario=default` or remove the scenario parameter. |
| **`pnpm dev` fails immediately** | Bun is missing; the dev script treats that as a hard error rather than silently serving without a calendar. | Install Bun and re-run `pnpm dev`. |
