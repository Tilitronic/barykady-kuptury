-- Owner request — per-event custom links (admin-attached label + URL).
--
-- Design authority:
--   * docs/PRODUCT_REQUIREMENTS.md §4-Events — the event card shows the
--     registration/description link when one is provided. Google Calendar
--     remains the event source; this table carries the extra, admin-curated
--     links the owner wants beside it ("registration form" is expected to be
--     one preset label, not the only supported link).
--   * docs/architecture.md §4 — `calendar_event_links` is keyed by
--     `(calendar_id, google_event_id)` and never by title/date. This table
--     reuses that composite identity, so renaming or rescheduling an event in
--     Google keeps its attached links.
--   * docs/architecture.md §6 / §6.1 / D-42 — authorization lives at the data
--     boundary and the write predicate is the exact
--     `public.is_admin() or public.has_capability('events:write')` pair used by
--     the event-mapping table (T-046), so an events editor gains exactly this
--     feature and nothing else.
--   * supabase/migrations/20261027120000_project_attachments.sql — the closest
--     analogue: an ordered URL child table with an atomic replace-set RPC and
--     the same validate-then-replace contract and stable 22023 codes.
--
-- Why there is NO parent foreign key:
--   The parent entity is a Google Calendar event, not a Postgres row. No table
--   exists to reference, so the identity is stored as text and ON DELETE cannot
--   be declared. A row can therefore outlive the Google event. That is
--   intentional and harmless: the public join starts from the calendar feed, so
--   a link with no matching event is never rendered, and
--   set_event_links_v1 removes every stale row the next time that event's links
--   are edited. Introducing a local event table would duplicate Google's data
--   and create a sync problem the MVP explicitly avoids (architecture §4).
--
-- Why the public read is ungated:
--   There is no draft/public lifecycle for an attached link: it is authored for
--   an event that is already public in the calendar feed. Hiding rows here would
--   not hide the event, so a single `true` SELECT policy covers both anon and
--   authenticated readers, and no separate admin-read policy is needed (unlike
--   project_attachments, whose parent project can be a draft).
--
-- Why `kind` is text + CHECK instead of a Postgres enum:
--   Presets are a UI vocabulary that will grow. A CHECK over the known values
--   keeps invalid data out while making a new preset a one-line constraint
--   change rather than an enum migration (enum alterations cannot run inside
--   the transaction block used by these migrations). `custom` is the default, so
--   any free-form label the owner types is valid without an extra input.
--
-- Why the unique key includes the URL and not the label:
--   The URL is the destination. Attaching the same destination twice would
--   render two indistinguishable actions and make display order meaningless,
--   regardless of how the labels differ. Re-labelling an existing link happens
--   through the replace-set RPC, which rewrites the row set.
--
-- Expected RED before this migration: the table, policies and
-- set_event_links_v1 do not exist, so supabase/tests/event_links_test.sql
-- fails every shape assertion.

begin;

-- ---------------------------------------------------------------------------
-- Store
-- ---------------------------------------------------------------------------

create table public.event_links (
  id uuid primary key default gen_random_uuid(),
  -- Google Calendar identity of the owning event (architecture §4). Text, not a
  -- FK: the event lives in Google, never in this database.
  calendar_id text not null,
  google_event_id text not null,
  -- One editorial label shared by every locale. A registration form, a ticket
  -- shop or a livestream has the same name for all readers, and the owner
  -- request did not ask for translated labels; a translation child table would
  -- have no product requirement behind it.
  label text not null,
  -- Absolute https URL, stored trimmed. The UI renders it as an external link
  -- with rel="noopener noreferrer".
  url text not null,
  -- Preset/free-form vocabulary: registration | tickets | livestream | project |
  -- custom. The list is a CHECK (not an enum) so presets can grow with a small
  -- constraint change; see the header comment.
  kind text not null default 'custom',
  -- Dense 0-based display order within one event's complete set. Derived from
  -- the JSON array order by set_event_links_v1, so callers never invent gaps.
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_links_calendar_id_check
    check (length(btrim(calendar_id)) > 0),
  constraint event_links_google_event_id_check
    check (length(btrim(google_event_id)) > 0),
  constraint event_links_label_check
    check (length(label) between 1 and 120 and length(btrim(label)) > 0),
  -- Mirrors project_attachments: https only, so http mixed content and
  -- javascript:/data:/relative values cannot reach an anchor href.
  constraint event_links_url_check
    check (
      length(url) <= 2048
      and url ~* '^https://[^[:space:]]+$'
    ),
  constraint event_links_kind_check
    check (kind in ('registration', 'tickets', 'livestream', 'project', 'custom')),
  constraint event_links_sort_order_check
    check (sort_order >= 0),
  -- The same destination must not attach twice to one event. Scoped by the
  -- event identity, so two events may legitimately share a registration form.
  constraint event_links_calendar_id_google_event_id_url_key
    unique (calendar_id, google_event_id, url)
);

comment on table public.event_links is
  'Owner request: ordered custom links (label + URL) attached to one Google '
  'Calendar event by (calendar_id, google_event_id). The event itself lives in '
  'Google, so there is deliberately no parent FK; the complete set is written '
  'atomically by set_event_links_v1.';
comment on column public.event_links.calendar_id is
  'Google Calendar ID of the event. Part of the composite identity; never keyed '
  'by event title or date.';
comment on column public.event_links.google_event_id is
  'Stable Google Calendar event ID. Renaming/rescheduling the event in Google '
  'keeps every attached link.';
comment on column public.event_links.label is
  'Single editorial label shared by all locales (1–120 characters after trim). '
  '"Registration form" is one preset value the UI may offer, not a constraint.';
comment on column public.event_links.url is
  'Absolute https URL only (≤2048 characters). http, javascript:, data: and '
  'relative values are rejected by the check and by set_event_links_v1.';
comment on column public.event_links.kind is
  'Preset bucket: registration, tickets, livestream, project or custom. Text + '
  'CHECK rather than an enum so a new preset is a one-line constraint change.';
comment on column public.event_links.sort_order is
  'Dense 0-based display order within one event''s set; assigned from array '
  'order by set_event_links_v1.';

-- The only query shape: one event's links in display order.
create index event_links_calendar_id_google_event_id_sort_order_idx
  on public.event_links (calendar_id, google_event_id, sort_order);

-- Reuse the shared trigger (T-012) instead of duplicating the timestamp rule.
create trigger event_links_set_updated_at
  before update on public.event_links
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.event_links enable row level security;

-- Public projection: every attached link. Unlike calendar_event_links there is
-- no project publication state to consult; the event is public by virtue of
-- being in the feed, and its curated links are public with it.
create policy event_links_select_public
  on public.event_links
  for select to anon, authenticated
  using (true);

-- Write opening: root admin or the events:write scope, exactly like
-- calendar_event_links (T-046). RLS is the authorization boundary; the RPC
-- below re-checks the same predicate so a direct PostgREST call cannot bypass
-- the intended contract.
create policy event_links_insert_admin
  on public.event_links
  for insert to authenticated
  with check (
    public.is_admin() or public.has_capability('events:write')
  );

create policy event_links_update_admin
  on public.event_links
  for update to authenticated
  using (
    public.is_admin() or public.has_capability('events:write')
  )
  with check (
    public.is_admin() or public.has_capability('events:write')
  );

create policy event_links_delete_admin
  on public.event_links
  for delete to authenticated
  using (
    public.is_admin() or public.has_capability('events:write')
  );

-- Defence in depth, matching the T-013 REVOKE block: anon must never write even
-- if a future policy mistake opens a write path. SELECT is left in place
-- because the public policy above depends on it.
revoke insert, update, delete, truncate, references, trigger
  on public.event_links
  from anon;

-- ---------------------------------------------------------------------------
-- set_event_links_v1 — atomic replace of one event's complete link set
-- ---------------------------------------------------------------------------
-- p_links shape (array order is the display order):
--   [{"label":"Registration form","url":"https://forms.example.org/x",
--     "kind":"registration"}, …]
--
-- The optional `sort_order` key is accepted for forward compatibility but its
-- value is ignored: deriving the position from the array index makes a
-- renumbering call deterministic and prevents a caller from creating gaps.
-- `kind` may be omitted or blank and defaults to `custom`.
--
-- All-or-nothing: validation raises before the DELETE, and the DELETE + INSERT
-- are one statement pair inside one transaction, so a rejected payload leaves
-- the previous set untouched. An empty array is a deliberate clear, not an
-- error.
--
-- SECURITY INVOKER mirrors save_project_v1: the table policies remain a second,
-- independent authorization boundary.

create or replace function public.set_event_links_v1(
  p_calendar_id text,
  p_google_event_id text,
  p_links jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_entry jsonb;
  v_label text;
  v_url text;
  v_kind text;
begin
  if not (
    public.is_admin()
    or public.has_capability('events:write')
  ) then
    raise exception 'admin role or events:write capability required'
      using errcode = '42501',
            hint = 'Caller must carry app_metadata.role=admin or events:write.';
  end if;

  if p_calendar_id is null or btrim(p_calendar_id) = '' then
    raise exception 'event_links_invalid_identity: p_calendar_id is required'
      using errcode = '22023';
  end if;

  if p_google_event_id is null or btrim(p_google_event_id) = '' then
    raise exception 'event_links_invalid_identity: p_google_event_id is required'
      using errcode = '22023';
  end if;

  if p_links is null or jsonb_typeof(p_links) <> 'array' then
    raise exception 'event_links_invalid_payload: p_links must be a JSON array'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_links) > 20 then
    raise exception 'event_links_too_many: at most 20 links are allowed per event'
      using errcode = '22023';
  end if;

  for v_entry in
    select value from jsonb_array_elements(p_links)
  loop
    if jsonb_typeof(v_entry) <> 'object' then
      raise exception 'event_links_invalid_entry: each link must be a JSON object'
        using errcode = '22023';
    end if;

    v_label := btrim(coalesce(v_entry ->> 'label', ''));
    v_url := btrim(coalesce(v_entry ->> 'url', ''));
    -- Missing, null and blank all mean "use the free-form bucket"; a non-empty
    -- unknown value is a client bug and is rejected below instead of guessed.
    v_kind := coalesce(nullif(btrim(coalesce(v_entry ->> 'kind', '')), ''), 'custom');

    if v_label = '' or length(v_label) > 120 then
      raise exception 'event_links_invalid_label: label must be 1–120 characters'
        using errcode = '22023';
    end if;

    -- The same https-only rule as the table check. javascript:/data:/http and
    -- relative values all fail this predicate; the stable code lets the client
    -- map the rejection to a localized field error.
    if length(v_url) > 2048
       or v_url !~* '^https://[^[:space:]]+$' then
      raise exception 'event_links_invalid_url: url must be an absolute https URL'
        using errcode = '22023';
    end if;

    if v_kind not in (
      'registration', 'tickets', 'livestream', 'project', 'custom'
    ) then
      raise exception 'event_links_invalid_kind: unknown kind %', v_kind
        using errcode = '22023',
              hint = 'Allowed kinds: registration, tickets, livestream, project, custom.';
    end if;

    if v_entry ? 'sort_order'
       and jsonb_typeof(v_entry -> 'sort_order') <> 'number' then
      raise exception 'event_links_invalid_entry: sort_order must be a number when present'
        using errcode = '22023';
    end if;
  end loop;

  -- Duplicate destinations in one set would render the same action twice. The
  -- table's unique key is the final authority; this check runs first so the
  -- client receives the stable 22023 vocabulary token instead of 23505.
  if exists (
    select 1
      from (
        select btrim(entry ->> 'url') as url
          from jsonb_array_elements(p_links) as entry
      ) as normalized
     group by normalized.url
    having count(*) > 1
  ) then
    raise exception 'event_links_duplicate: url must be unique within one event'
      using errcode = '22023';
  end if;

  delete from public.event_links
   where calendar_id = btrim(p_calendar_id)
     and google_event_id = btrim(p_google_event_id);

  insert into public.event_links (
    calendar_id, google_event_id, label, url, kind, sort_order
  )
  select
    btrim(p_calendar_id),
    btrim(p_google_event_id),
    btrim(entry.value ->> 'label'),
    btrim(entry.value ->> 'url'),
    coalesce(
      nullif(btrim(coalesce(entry.value ->> 'kind', '')), ''),
      'custom'
    ),
    (entry.ordinality - 1)::integer
  from jsonb_array_elements(p_links)
    with ordinality as entry(value, ordinality);
end;
$$;

comment on function public.set_event_links_v1(text, text, jsonb) is
  'Owner request: atomic replace of one Google Calendar event''s custom link '
  'set. Validates 0–20 {label,url,kind?} objects (https-only, ≤2048 chars, '
  'unique URLs, known kind), derives dense 0-based sort_order from array order, '
  'and clears the set on []. SECURITY INVOKER, search_path pinned, re-checks '
  'is_admin() or events:write.';

-- Privileges mirror the neighbouring admin RPCs: authenticated only;
-- service_role is deliberately excluded because this is a caller-rights
-- operation whose authorization must remain the caller''s JWT.
revoke all on function public.set_event_links_v1(text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.set_event_links_v1(text, text, jsonb)
  to authenticated;

commit;
