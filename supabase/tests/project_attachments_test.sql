-- Owner request — project attachments schema, RLS and replace-set RPC (pgTAP).
--
-- Design authority:
--   * supabase/migrations/20261027120000_project_attachments.sql — the table,
--     the publication-gated public read, the projects:write write policies and
--     set_project_attachments_v1.
--   * docs/architecture.md §6 — authorization lives at the data boundary; the
--     public read follows the parent project, and the RPC re-checks
--     is_admin() or has_capability('projects:write') exactly like
--     save_project_v1 (T-045/T-046).
--   * docs/architecture.md §6.1 / D-42 — a scoped projects:write editor may
--     manage attachments; another feature's scope must fail with 42501.
--   * docs/TESTING.md §3 — identity simulation uses SET LOCAL ROLE plus
--     request.jwt.claims; the whole file runs in one transaction and rolls
--     back, so fixtures never leak into the seeded database.
--
-- Expected RED before the migration: the table, policies, constraints, trigger
-- and RPC do not exist, so every assertion below fails at the shape checks.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(62);

-- ---------------------------------------------------------------------------
-- Shape, security and privilege checks
-- ---------------------------------------------------------------------------

select ok(
  to_regclass('public.project_attachments') is not null,
  'project_attachments table exists'
);

select ok(
  to_regprocedure('public.set_project_attachments_v1(uuid,jsonb)') is not null,
  'set_project_attachments_v1(uuid,jsonb) exists'
);

select is(
  (
    select prosecdef
      from pg_proc
     where oid = to_regprocedure(
       'public.set_project_attachments_v1(uuid,jsonb)'
     )
  ),
  false,
  'set_project_attachments_v1 is SECURITY INVOKER (RLS still applies)'
);

select ok(
  (
    select proconfig
      from pg_proc
     where oid = to_regprocedure(
       'public.set_project_attachments_v1(uuid,jsonb)'
     )
  ) @> array['search_path=""'],
  'set_project_attachments_v1 pins search_path to the empty path'
);

select ok(
  exists (
    select 1
      from pg_proc
     where oid = to_regprocedure(
         'public.set_project_attachments_v1(uuid,jsonb)'
       )
       and has_function_privilege('authenticated', oid, 'EXECUTE')
  ),
  'authenticated may execute set_project_attachments_v1'
);

select ok(
  not exists (
    select 1
      from pg_proc
     where oid = to_regprocedure(
         'public.set_project_attachments_v1(uuid,jsonb)'
       )
       and has_function_privilege('anon', oid, 'EXECUTE')
  ),
  'anon may not execute set_project_attachments_v1'
);

select ok(
  not exists (
    select 1
      from pg_proc
     where oid = to_regprocedure(
         'public.set_project_attachments_v1(uuid,jsonb)'
       )
       and has_function_privilege('service_role', oid, 'EXECUTE')
  ),
  'service_role may not execute set_project_attachments_v1'
);

select ok(
  (
    select relrowsecurity
      from pg_class
     where oid = 'public.project_attachments'::regclass
  ),
  'project_attachments has row level security enabled'
);

select ok(
  to_regclass(
    'public.project_attachments_project_id_sort_order_idx'
  ) is not null,
  'project_attachments has the (project_id, sort_order) index'
);

select ok(
  exists (
    select 1
      from pg_trigger
     where tgrelid = 'public.project_attachments'::regclass
       and tgname = 'project_attachments_set_updated_at'
  ),
  'project_attachments reuses the shared updated_at trigger'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.project_attachments'::regclass
       and conname = 'project_attachments_label_check'
       and contype = 'c'
  ),
  'project_attachments enforces the label length check'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.project_attachments'::regclass
       and conname = 'project_attachments_url_check'
       and contype = 'c'
  ),
  'project_attachments enforces the https URL check'
);

select ok(
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.project_attachments'::regclass
       and conname = 'project_attachments_sort_order_check'
       and contype = 'c'
  ),
  'project_attachments enforces a non-negative sort_order'
);

-- ---------------------------------------------------------------------------
-- Fictional fixtures (inserted as superuser; RLS bypassed here)
-- ---------------------------------------------------------------------------

insert into public.projects (id, slug, status, published_at) values
  ('e2000000-0000-4000-8000-000000000001', 't-attachments-published',
   'published', '2026-09-01T00:00:00Z'),
  ('e2000000-0000-4000-8000-000000000002', 't-attachments-draft', 'draft', null),
  ('e2000000-0000-4000-8000-000000000003', 't-attachments-direct', 'draft', null),
  ('e2000000-0000-4000-8000-000000000004', 't-attachments-scoped', 'draft', null),
  ('e2000000-0000-4000-8000-000000000005', 't-attachments-cascade', 'draft', null);

insert into public.project_attachments
  (id, project_id, label, url, sort_order)
values
  ('e2100000-0000-4000-8000-000000000001',
   'e2000000-0000-4000-8000-000000000001',
   'Old A', 'https://drive.google.com/file/d/old-a/view', 0),
  ('e2100000-0000-4000-8000-000000000002',
   'e2000000-0000-4000-8000-000000000001',
   'Old B', 'https://drive.google.com/file/d/old-b/view', 1),
  ('e2100000-0000-4000-8000-000000000003',
   'e2000000-0000-4000-8000-000000000002',
   'Draft link', 'https://drive.google.com/file/d/draft/view', 0),
  ('e2100000-0000-4000-8000-000000000004',
   'e2000000-0000-4000-8000-000000000005',
   'Cascade link', 'https://drive.google.com/file/d/cascade/view', 0);

-- Direct table CHECKs (superuser): the database refuses the same values the
-- RPC rejects, so a future direct write path cannot smuggle a bad link in.
select throws_ok(
  $sql$
    insert into public.project_attachments (project_id, label, url)
    values ('e2000000-0000-4000-8000-000000000001', '   ',
            'https://drive.google.com/file/d/blank/view')
  $sql$,
  '23514',
  null,
  'the label check rejects a blank label'
);

select throws_ok(
  $sql$
    insert into public.project_attachments (project_id, label, url)
    values ('e2000000-0000-4000-8000-000000000001', repeat('a', 121),
            'https://drive.google.com/file/d/long-label/view')
  $sql$,
  '23514',
  null,
  'the label check rejects a label longer than 120 characters'
);

select throws_ok(
  $sql$
    insert into public.project_attachments (project_id, label, url)
    values ('e2000000-0000-4000-8000-000000000001', 'HTTP',
            'http://drive.google.com/file/d/http/view')
  $sql$,
  '23514',
  null,
  'the URL check rejects http (https only)'
);

select throws_ok(
  $sql$
    insert into public.project_attachments (project_id, label, url)
    values ('e2000000-0000-4000-8000-000000000001', 'Script',
            'javascript:alert(1)')
  $sql$,
  '23514',
  null,
  'the URL check rejects javascript:'
);

select throws_ok(
  $sql$
    insert into public.project_attachments (project_id, label, url)
    values ('e2000000-0000-4000-8000-000000000001', 'Long URL',
            'https://drive.google.com/' || repeat('a', 2048))
  $sql$,
  '23514',
  null,
  'the URL check rejects a URL longer than 2048 characters'
);

-- ---------------------------------------------------------------------------
-- Public read follows the parent project's publication state
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', $json${"role":"anon"}$json$, true);
set local role anon;

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  2::bigint,
  'anon reads the attachments of a published project'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000002'),
  0::bigint,
  'anon cannot read the attachments of a draft project'
);

select throws_ok(
  $sql$
    insert into public.project_attachments (project_id, label, url)
    values ('e2000000-0000-4000-8000-000000000001', 'Anon',
            'https://drive.google.com/file/d/anon/view')
  $sql$,
  '42501',
  null,
  'anon cannot insert an attachment'
);

select throws_ok(
  $sql$
    update public.project_attachments
       set label = 'Anon edit'
     where project_id = 'e2000000-0000-4000-8000-000000000001'
  $sql$,
  '42501',
  null,
  'anon cannot update an attachment'
);

select throws_ok(
  $sql$
    delete from public.project_attachments
     where project_id = 'e2000000-0000-4000-8000-000000000001'
  $sql$,
  '42501',
  null,
  'anon cannot delete an attachment'
);

reset role;

select set_config(
  'request.jwt.claims',
  $json${"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}$json$,
  true
);
set local role authenticated;

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  2::bigint,
  'a non-admin authenticated reader sees a published project''s attachments'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000002'),
  0::bigint,
  'a non-admin authenticated reader cannot see a draft project''s attachments'
);

select throws_ok(
  $sql$
    insert into public.project_attachments (project_id, label, url)
    values ('e2000000-0000-4000-8000-000000000003', 'Nope',
            'https://drive.google.com/file/d/nope/view')
  $sql$,
  '42501',
  null,
  'a non-admin cannot insert an attachment'
);

with updated as (
  update public.project_attachments
     set label = 'Nope'
   where project_id = 'e2000000-0000-4000-8000-000000000001'
  returning 1
)
select is(
  (select count(*) from updated),
  0::bigint,
  'a non-admin update affects no attachment rows'
);

with deleted as (
  delete from public.project_attachments
   where project_id = 'e2000000-0000-4000-8000-000000000001'
  returning 1
)
select is(
  (select count(*) from deleted),
  0::bigint,
  'a non-admin delete affects no attachment rows'
);

-- ---------------------------------------------------------------------------
-- Root admin may write the table directly (policy, not only the RPC)
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  $json${"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{"role":"admin"}}$json$,
  true
);
set local role authenticated;

insert into public.project_attachments (project_id, label, url, sort_order)
values (
  'e2000000-0000-4000-8000-000000000003',
  'Direct', 'https://drive.google.com/file/d/direct/view', 0
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000003'),
  1::bigint,
  'root admin may insert an attachment directly'
);

update public.project_attachments
   set label = 'Direct updated'
 where project_id = 'e2000000-0000-4000-8000-000000000003';

select is(
  (select label from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000003'),
  'Direct updated',
  'root admin may update an attachment directly'
);

delete from public.project_attachments
 where project_id = 'e2000000-0000-4000-8000-000000000003';

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000003'),
  0::bigint,
  'root admin may delete an attachment directly'
);

-- ---------------------------------------------------------------------------
-- Admin RPC replaces the complete set and renumbers from array order
-- ---------------------------------------------------------------------------

select lives_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[
        {"label":"Budget 2026","url":"https://drive.google.com/file/d/budget/view"},
        {"label":"Report","url":"https://drive.google.com/file/d/report/view"},
        {"label":"Minutes","url":"https://drive.google.com/file/d/minutes/view"}
      ]'::jsonb
    )
  $sql$,
  'admin replaces the complete attachment set in one RPC call'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  3::bigint,
  'the RPC leaves exactly the supplied attachments'
);

select is(
  (
    select array_agg(label order by sort_order)
      from public.project_attachments
     where project_id = 'e2000000-0000-4000-8000-000000000001'
  ),
  array['Budget 2026', 'Report', 'Minutes']::text[],
  'the RPC preserves the array order as the display order'
);

select is(
  (
    select array_agg(sort_order order by sort_order)
      from public.project_attachments
     where project_id = 'e2000000-0000-4000-8000-000000000001'
  ),
  array[0, 1, 2],
  'the RPC renumbers sort_order densely from zero'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'
      and label in ('Old A', 'Old B')),
  0::bigint,
  'the RPC removes the previous set instead of appending'
);

select lives_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[{"label":"Only","url":"https://drive.google.com/file/d/only/view"}]'::jsonb
    )
  $sql$,
  'a second replace call shrinks the set'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  1::bigint,
  'the second replace leaves only the new attachment'
);

select is(
  (select label from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  'Only',
  'the second replace writes the new label'
);

select is(
  (select sort_order from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  0,
  'the second replace renumbers the single row to zero'
);

-- A rejected payload must leave the previous set untouched (all-or-nothing).
select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[{"label":"HTTP","url":"http://drive.google.com/file/d/http/view"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-https URL with 22023'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  1::bigint,
  'a rejected payload leaves the previous set count unchanged'
);

select is(
  (select label from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  'Only',
  'a rejected payload leaves the previous label unchanged'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[{"label":"Script","url":"javascript:alert(1)"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects javascript: with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[{"label":"Data","url":"data:text/html,<script>alert(1)</script>"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects data: with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      (
        select jsonb_agg(
          jsonb_build_object(
            'label', 'Attachment ' || series.i,
            'url', 'https://drive.google.com/file/d/' || series.i || '/view'
          )
        )
          from generate_series(1, 21) as series(i)
      )
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects more than 20 attachments with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[
        {"label":"Same","url":"https://drive.google.com/file/d/same/view"},
        {"label":"Same","url":"https://drive.google.com/file/d/same/view"}
      ]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects duplicate label/url pairs with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[{"label":"   ","url":"https://drive.google.com/file/d/blank/view"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a blank label with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      jsonb_build_array(
        jsonb_build_object(
          'label', repeat('a', 121),
          'url', 'https://drive.google.com/file/d/long-label/view'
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
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '{"label":"Not an array"}'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-array payload with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '["https://drive.google.com/file/d/not-an-object/view"]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-object entry with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[{"label":"Ordered","url":"https://drive.google.com/file/d/ordered/view","sort_order":"first"}]'::jsonb
    )
  $sql$,
  '22023',
  null,
  'the RPC rejects a non-numeric sort_order with 22023'
);

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      jsonb_build_array(
        jsonb_build_object(
          'label', 'Long URL',
          'url', 'https://drive.google.com/' || repeat('a', 2048)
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
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-0000000000ff',
      '[]'::jsonb
    )
  $sql$,
  'P0002',
  null,
  'the RPC rejects an unknown project with P0002'
);

select lives_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[]'::jsonb
    )
  $sql$,
  'the RPC accepts an empty array as the deliberate clear'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000001'),
  0::bigint,
  'an empty array removes every attachment'
);

-- ---------------------------------------------------------------------------
-- Authorization: non-admin, anon and out-of-scope callers cannot effect a write
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  $json${"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}$json$,
  true
);
set local role authenticated;

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[{"label":"Nope","url":"https://drive.google.com/file/d/nope/view"}]'::jsonb
    )
  $sql$,
  '42501',
  null,
  'an authenticated non-admin cannot execute the attachment RPC'
);

reset role;

select set_config('request.jwt.claims', $json${"role":"anon"}$json$, true);
set local role anon;

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000001',
      '[]'::jsonb
    )
  $sql$,
  '42501',
  null,
  'anon cannot execute the attachment RPC'
);

reset role;

select set_config(
  'request.jwt.claims',
  $json${"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated","app_metadata":{"role":"editor","scopes":["projects:write"]}}$json$,
  true
);
set local role authenticated;

select lives_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000004',
      '[{"label":"Scoped","url":"https://drive.google.com/file/d/scoped/view"}]'::jsonb
    )
  $sql$,
  'a projects:write editor may replace attachments'
);

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000004'),
  1::bigint,
  'the projects:write editor wrote the attachment row'
);

reset role;

select set_config(
  'request.jwt.claims',
  $json${"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated","app_metadata":{"role":"editor","scopes":["publications:write"]}}$json$,
  true
);
set local role authenticated;

select throws_ok(
  $sql$
    select public.set_project_attachments_v1(
      'e2000000-0000-4000-8000-000000000004',
      '[]'::jsonb
    )
  $sql$,
  '42501',
  null,
  'a publications:write editor cannot execute the project attachment RPC'
);

reset role;

-- ---------------------------------------------------------------------------
-- Cascade: deleting the project removes its attachments
-- ---------------------------------------------------------------------------

delete from public.projects
 where id = 'e2000000-0000-4000-8000-000000000005';

select is(
  (select count(*) from public.project_attachments
    where project_id = 'e2000000-0000-4000-8000-000000000005'),
  0::bigint,
  'deleting a project cascades its attachment rows'
);

select * from finish();
rollback;
