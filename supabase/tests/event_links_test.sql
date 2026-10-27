-- Owner request — per-event custom links schema, RLS and replace-set RPC (pgTAP).
--
-- Design authority:
--   * supabase/migrations/20261027160000_event_links.sql — the table, the
--     public SELECT policy, the events:write policies and set_event_links_v1.
--   * docs/architecture.md §4 — an attached link is keyed by the Google event
--     identity `(calendar_id, google_event_id)`, never by title or date.
--   * docs/architecture.md §6 / §6.1 / D-42 — authorization lives at the data
--     boundary; root (`is_admin()`) and a scoped `events:write` editor may
--     write, every other caller fails. The public read has no draft state.
--   * docs/TESTING.md §3 — identity simulation uses SET LOCAL ROLE plus
--     request.jwt.claims; the whole file runs in one transaction and rolls
--     back, so fixtures never leak into the seeded database.
--
-- Expected RED before the migration: the table, policies, constraints and RPC
-- do not exist, so every assertion below fails at the shape checks.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(58);

-- ---------------------------------------------------------------------------
-- Shape, security and privilege checks
-- ---------------------------------------------------------------------------

select ok(
  to_regclass('public.event_links') is not null,
  'event_links table exists'
);

select ok(
  to_regprocedure('public.set_event_links_v1(text,text,jsonb)') is not null,
  'set_event_links_v1(text,text,jsonb) exists'
);

select is(
  (
    select prosecdef
      from pg_proc
     where oid = to_regprocedure(
       'public.set_event_links_v1(text,text,jsonb)'
     )
  ),
  false,
  'set_event_links_v1 is SECURITY INVOKER (RLS still applies)'
);

select ok(
  (
    select proconfig
      from pg_proc
     where oid = to_regprocedure(
       'public.set_event_links_v1(text,text,jsonb)'
     )
  ) @> array['search_path=""'],
  'set_event_links_v1 pins search_path to the empty path'
);

select ok(
  exists (
    select 1
      from pg_proc
     where oid = to_regprocedure(
         'public.set_event_links_v1(text,text,jsonb)'
       )
       and has_function_privilege('authenticated', oid, 'EXECUTE')
  ),
  'authenticated may execute set_event_links_v1'
);

select ok(
  not exists (
    select 1
      from pg_proc
     where oid = to_regprocedure(
         'public.set_event_links_v1(text,text,jsonb)'
       )
       and has_function_privilege('anon', oid, 'EXECUTE')
  ),
  'anon may not execute set_event_links_v1'
);

select ok(
  not exists (
    select 1
      from pg_proc
     where oid = to_regprocedure(
         'public.set_event_links_v1(text,text,jsonb)'
       )
       and has_function_privilege('service_role', oid, 'EXECUTE')
  ),
  'service_role may not execute set_event_links_v1'
);

select ok(
  (
    select relrowsecurity
      from pg_class
     where oid = 'public.event_links'::regclass
  ),
  'event_links has row level security enabled'
);

select ok(
  to_regclass(
    'public.event_links_calendar_id_google_event_id_sort_order_idx'
  ) is not null,
  'event_links has the (calendar_id, google_event_id, sort_order) index'
);

select ok(
  exists (
    select 1
      from pg_trigger
     where tgrelid = 'public.event_links'::regclass
       and tgname = 'event_links_set_updated_at'
  ),
  'event_links reuses the shared updated_at trigger'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.event_links'::regclass
       and conname = 'event_links_calendar_id_check'
       and contype = 'c'
  ),
  'event_links rejects a blank calendar_id'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.event_links'::regclass
       and conname = 'event_links_google_event_id_check'
       and contype = 'c'
  ),
  'event_links rejects a blank google_event_id'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.event_links'::regclass
       and conname = 'event_links_label_check'
       and contype = 'c'
  ),
  'event_links enforces the label length check'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.event_links'::regclass
       and conname = 'event_links_url_check'
       and contype = 'c'
  ),
  'event_links enforces the https URL check'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.event_links'::regclass
       and conname = 'event_links_kind_check'
       and contype = 'c'
  ),
  'event_links enforces the preset kind list'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.event_links'::regclass
       and conname = 'event_links_calendar_id_google_event_id_url_key'
       and contype = 'u'
  ),
  'event_links makes (calendar_id, google_event_id, url) unique'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.event_links'::regclass
       and conname = 'event_links_sort_order_check'
       and contype = 'c'
  ),
  'event_links enforces a non-negative sort_order'
);

-- ---------------------------------------------------------------------------
-- Fictional fixtures (inserted as superuser; RLS bypassed here)
-- ---------------------------------------------------------------------------

insert into public.event_links
  (id, calendar_id, google_event_id, label, url, kind, sort_order)
values
  ('f1000000-0000-4000-8000-000000000001',
   'pgtap-links@example.org', 'pgtap-event-one',
   'Register', 'https://forms.example.org/register', 'registration', 0),
  ('f1000000-0000-4000-8000-000000000002',
   'pgtap-links@example.org', 'pgtap-event-one',
   'Tickets', 'https://tickets.example.org/one', 'tickets', 1),
  ('f1000000-0000-4000-8000-000000000003',
   'pgtap-links@example.org', 'pgtap-event-two',
   'Livestream', 'https://video.example.org/live', 'livestream', 0);

-- Direct table CHECKs (superuser): the database refuses the same values the
-- RPC rejects, so a future direct write path cannot smuggle a bad link in.
select throws_ok(
  $sql$
    insert into public.event_links (calendar_id, google_event_id, label, url)
    values ('pgtap-links@example.org', 'pgtap-event-one', '   ',
            'https://forms.example.org/blank')
  $sql$,
  '23514',
  null,
  'the label check rejects a blank label'
);

select throws_ok(
  $sql$
    insert into public.event_links (calendar_id, google_event_id, label, url)
    values ('pgtap-links@example.org', 'pgtap-event-one', repeat('a', 121),
            'https://forms.example.org/long-label')
  $sql$,
  '23514',
  null,
  'the label check rejects a label longer than 120 characters'
);

select throws_ok(
  $sql$
    insert into public.event_links (calendar_id, google_event_id, label, url)
    values ('pgtap-links@example.org', 'pgtap-event-one', 'HTTP',
            'http://forms.example.org/http')
  $sql$,
  '23514',
  null,
  'the URL check rejects http (https only)'
);

select throws_ok(
  $sql$
    insert into public.event_links (calendar_id, google_event_id, label, url)
    values ('pgtap-links@example.org', 'pgtap-event-one', 'Script',
            'javascript:alert(1)')
  $sql$,
  '23514',
  null,
  'the URL check rejects javascript:'
);

select throws_ok(
  $sql$
    insert into public.event_links
      (calendar_id, google_event_id, label, url, kind)
    values ('pgtap-links@example.org', 'pgtap-event-one', 'Unknown',
            'https://forms.example.org/unknown-kind', 'giveaway')
  $sql$,
  '23514',
  null,
  'the kind check rejects a value outside the preset list'
);

select throws_ok(
  $sql$
    insert into public.event_links
      (calendar_id, google_event_id, label, url, sort_order)
    values ('pgtap-links@example.org', 'pgtap-event-one', 'Negative',
            'https://forms.example.org/negative', -1)
  $sql$,
  '23514',
  null,
  'the sort_order check rejects a negative position'
);

select throws_ok(
  $sql$
    insert into public.event_links (calendar_id, google_event_id, label, url)
    values ('pgtap-links@example.org', 'pgtap-event-one', 'Register again',
            'https://forms.example.org/register')
  $sql$,
  '23505',
  null,
  'the unique key rejects the same URL for the same event even with another label'
);

-- ---------------------------------------------------------------------------
-- Public read is ungated; anon cannot write
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', $json${"role":"anon"}$json$, true);
set local role anon;

select is(
  (select count(*) from public.event_links
    where calendar_id = 'pgtap-links@example.org'
      and google_event_id = 'pgtap-event-one'),
  2::bigint,
  'anon reads every link attached to an event'
);

select throws_ok(
  $sql$
    insert into public.event_links (calendar_id, google_event_id, label, url)
    values ('pgtap-links@example.org', 'pgtap-event-one', 'Anon',
            'https://forms.example.org/anon')
  $sql$,
  '42501',
  null,
  'anon cannot insert a link'
);

select throws_ok(
  $sql$
    update public.event_links
       set label = 'Anon edit'
     where calendar_id = 'pgtap-links@example.org'
       and google_event_id = 'pgtap-event-one'
  $sql$,
  '42501',
  null,
  'anon cannot update a link'
);

select throws_ok(
  $sql$
    delete from public.event_links
     where calendar_id = 'pgtap-links@example.org'
       and google_event_id = 'pgtap-event-one'
  $sql$,
  '42501',
  null,
  'anon cannot delete a link'
);

-- ---------------------------------------------------------------------------
-- A signed-in reader without a scope may read but not write
-- ---------------------------------------------------------------------------

reset role;
select set_config(
  'request.jwt.claims',
  $json${"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}$json$,
  true
);
set local role authenticated;

select is(
  (select count(*) from public.event_links
    where calendar_id = 'pgtap-links@example.org'
      and google_event_id = 'pgtap-event-one'),
  2::bigint,
  'a non-admin authenticated reader sees the public links'
);

select throws_ok(
  $sql$
    insert into public.event_links (calendar_id, google_event_id, label, url)
    values ('pgtap-links@example.org', 'pgtap-event-one', 'Nope',
            'https://forms.example.org/nope')
  $sql$,
  '42501',
  null,
  'a non-admin authenticated user cannot insert a link'
);

-- ---------------------------------------------------------------------------
-- A scoped events:write editor replaces the complete set
-- ---------------------------------------------------------------------------

reset role;
select set_config(
  'request.jwt.claims',
  $json${"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{"role":"editor","scopes":["events:write"]}}$json$,
  true
);
set local role authenticated;

select lives_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '[
        {"label":"Register 2027","url":"https://forms.example.org/register-2027","kind":"registration"},
        {"label":"Tickets 2027","url":"https://tickets.example.org/2027","kind":"tickets"}
      ]'::jsonb
    )
  $sql$,
  'an events:write editor replaces the complete link set in one RPC call'
);

select is(
  (select count(*) from public.event_links
    where calendar_id = 'pgtap-links@example.org'
      and google_event_id = 'pgtap-event-one'),
  2::bigint,
  'the RPC leaves exactly the supplied links'
);

select is(
  (
    select array_agg(label order by sort_order)
      from public.event_links
     where calendar_id = 'pgtap-links@example.org'
       and google_event_id = 'pgtap-event-one'
  ),
  array['Register 2027', 'Tickets 2027']::text[],
  'the RPC preserves the array order as the display order'
);

select is(
  (
    select array_agg(sort_order order by sort_order)
      from public.event_links
     where calendar_id = 'pgtap-links@example.org'
       and google_event_id = 'pgtap-event-one'
  ),
  array[0, 1],
  'the RPC renumbers sort_order densely from zero'
);

select is(
  (
    select array_agg(kind order by sort_order)
      from public.event_links
     where calendar_id = 'pgtap-links@example.org'
       and google_event_id = 'pgtap-event-one'
  ),
  array['registration', 'tickets']::text[],
  'the RPC stores the supplied preset kinds'
);

select is(
  (select count(*) from public.event_links
    where calendar_id = 'pgtap-links@example.org'
      and google_event_id = 'pgtap-event-one'
      and label in ('Register', 'Tickets')),
  0::bigint,
  'the RPC removes the previous set instead of appending'
);

-- The unique key is scoped by the event identity: the same registration URL is
-- legitimate on a second event.
select lives_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-two',
      '[{"label":"Register 2027","url":"https://forms.example.org/register-2027","kind":"registration"}]'::jsonb
    )
  $sql$,
  'the same URL may be attached to a different event'
);

select is(
  (select count(*) from public.event_links
    where calendar_id = 'pgtap-links@example.org'
      and google_event_id = 'pgtap-event-two'),
  1::bigint,
  'the second event holds its own single link'
);

-- ---------------------------------------------------------------------------
-- Payload rejections are stable 22023 codes and leave the set untouched
-- ---------------------------------------------------------------------------

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '[
        {"label":"Register 2027","url":"https://forms.example.org/register-2027"},
        {"label":"Register duplicate","url":"https://forms.example.org/register-2027"}
      ]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a duplicate URL with 22023'
);

select is(
  (select count(*) from public.event_links
    where calendar_id = 'pgtap-links@example.org'
      and google_event_id = 'pgtap-event-one'),
  2::bigint,
  'a rejected duplicate payload leaves the previous set count unchanged'
);

select is(
  (
    select array_agg(label order by sort_order)
      from public.event_links
     where calendar_id = 'pgtap-links@example.org'
       and google_event_id = 'pgtap-event-one'
  ),
  array['Register 2027', 'Tickets 2027']::text[],
  'a rejected duplicate payload leaves the previous labels unchanged'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '[{"label":"HTTP","url":"http://forms.example.org/http"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-https URL with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '[{"label":"Script","url":"javascript:alert(1)"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects javascript: with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '[{"label":"   ","url":"https://forms.example.org/blank"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a blank label with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      jsonb_build_array(
        jsonb_build_object(
          'label', repeat('a', 121),
          'url', 'https://forms.example.org/long-label'
        )
      )
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a label longer than 120 characters with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '[{"label":"Giveaway","url":"https://forms.example.org/giveaway","kind":"giveaway"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects an unknown kind with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      (
        select jsonb_agg(
          jsonb_build_object(
            'label', 'Link ' || series.i,
            'url', 'https://forms.example.org/' || series.i
          )
        )
          from generate_series(1, 21) as series(i)
      )
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects more than 20 links with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '{"label":"Not an array"}'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-array payload with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '["https://forms.example.org/not-an-object"]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-object entry with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      '[{"label":"Ordered","url":"https://forms.example.org/ordered","sort_order":"first"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-numeric sort_order with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org',
      'pgtap-event-one',
      jsonb_build_array(
        jsonb_build_object(
          'label', 'Long URL',
          'url', 'https://forms.example.org/' || repeat('a', 2048)
        )
      )
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a URL longer than 2048 characters with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1('   ', 'pgtap-event-one', '[]'::jsonb)
  $sql$,
  '22023',
  null,
  'the RPC rejects a blank calendar identity with 22023'
);

select throws_ok(
  $sql$
    select public.set_event_links_v1('pgtap-links@example.org', '   ', '[]'::jsonb)
  $sql$,
  '22023',
  null,
  'the RPC rejects a blank event identity with 22023'
);

select lives_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org', 'pgtap-event-one', '[]'::jsonb
    )
  $sql$,
  'the RPC accepts an empty array as the deliberate clear'
);

select is(
  (select count(*) from public.event_links
    where calendar_id = 'pgtap-links@example.org'
      and google_event_id = 'pgtap-event-one'),
  0::bigint,
  'an empty array removes every link for that event'
);

-- ---------------------------------------------------------------------------
-- Authorization: out-of-scope, non-admin and anon callers cannot effect a write
-- ---------------------------------------------------------------------------

reset role;
select set_config(
  'request.jwt.claims',
  $json${"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated","app_metadata":{"role":"editor","scopes":["publications:write"]}}$json$,
  true
);
set local role authenticated;

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org', 'pgtap-event-one', '[]'::jsonb
    )
  $sql$,
  '42501',
  null,
  'a publications:write editor cannot execute the event-link RPC'
);

reset role;
select set_config(
  'request.jwt.claims',
  $json${"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}$json$,
  true
);
set local role authenticated;

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org', 'pgtap-event-one', '[]'::jsonb
    )
  $sql$,
  '42501',
  null,
  'an authenticated non-admin cannot execute the event-link RPC'
);

reset role;
select set_config('request.jwt.claims', $json${"role":"anon"}$json$, true);
set local role anon;

select throws_ok(
  $sql$
    select public.set_event_links_v1(
      'pgtap-links@example.org', 'pgtap-event-one', '[]'::jsonb
    )
  $sql$,
  '42501',
  null,
  'anon cannot execute the event-link RPC'
);

select * from finish();
rollback;
