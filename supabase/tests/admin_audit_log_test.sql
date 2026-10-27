-- D-56 item 3 (first half) — append-only admin audit trail (pgTAP).
--
-- Design authority:
--   * supabase/migrations/20261027140000_admin_audit_log.sql — the table, RLS
--     shape, the SECURITY DEFINER writer and the ten triggers under test.
--   * supabase/migrations/20261027150000_admin_audit_actor_scope.sql — the
--     widened actor rule: every authenticated user, scoped editors included.
--   * docs/SECURITY_AUDIT.md — the actor rule (any authenticated writer), the
--     settings redaction rule and the 8 KB truncation contract asserted here.
--   * supabase/migrations/20261018120000_rls_policies.sql — identity
--     simulation stands on the verified request.jwt.claims GUC and
--     public.is_admin(); the test never invents another admin mechanism.
--   * docs/TESTING.md §3 — SET LOCAL ROLE + request.jwt.claims fixtures; the
--     whole file runs in one transaction and rolls back.
--
-- Expected RED before the migration: the table, function, triggers and
-- indexes are absent, so the shape block and every behavioural assertion fail.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(65);

-- ---------------------------------------------------------------------------
-- Shape, security and privileges
-- ---------------------------------------------------------------------------

select ok(
  to_regclass('public.admin_audit_log') is not null,
  'admin_audit_log table exists'
);

select ok(
  (
    select relrowsecurity
      from pg_class
     where oid = 'public.admin_audit_log'::regclass
  ),
  'admin_audit_log has RLS enabled'
);

select is(
  (
    select identity_generation
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'admin_audit_log'
       and column_name = 'id'
  ),
  'ALWAYS',
  'id is a generated-always identity (callers cannot choose audit ids)'
);

select is(
  (
    select column_default
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'admin_audit_log'
       and column_name = 'actor_id'
  ),
  'auth.uid()',
  'actor_id defaults to auth.uid()'
);

select ok(
  to_regprocedure('public.record_admin_audit_v1()') is not null,
  'record_admin_audit_v1() exists'
);

select is(
  (
    select prosecdef
      from pg_proc
     where oid = to_regprocedure('public.record_admin_audit_v1()')
  ),
  true,
  'record_admin_audit_v1 is SECURITY DEFINER (the audit table has no INSERT policy)'
);

select ok(
  (
    select proconfig
      from pg_proc
     where oid = to_regprocedure('public.record_admin_audit_v1()')
  ) @> array['search_path=""'],
  'record_admin_audit_v1 pins search_path to the empty path'
);

select ok(
  (
    select proconfig
      from pg_proc
     where oid = to_regprocedure('public.record_admin_audit_v1()')
  ) @> array['row_security=off'],
  'record_admin_audit_v1 runs with row_security = off (fixed single INSERT)'
);

select ok(
  not exists (
    select 1 from pg_proc
     where oid = to_regprocedure('public.record_admin_audit_v1()')
       and has_function_privilege('authenticated', oid, 'EXECUTE')
  ),
  'authenticated cannot execute the writer directly'
);

select is(
  (
    select count(*)::integer
      from pg_trigger
     where tgname like 'admin_audit_log_%'
       and not tgisinternal
  ),
  10,
  'ten audit triggers are installed'
);

select is(
  (
    select array_agg(c.relname::text order by c.relname)
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
     where t.tgname like 'admin_audit_log_%'
       and not t.tgisinternal
  ),
  array[
    'organization_document_translations',
    'organization_documents',
    'organization_settings',
    'project_attachments',
    'project_translations',
    'projects',
    'site_page_translations',
    'site_pages',
    'team_member_translations',
    'team_members'
  ],
  'the audited table set is exactly the ten admin-mutated tables'
);

select ok(
  to_regclass('public.admin_audit_log_occurred_at_idx') is not null,
  'the newest-first index exists'
);

select ok(
  to_regclass('public.admin_audit_log_table_name_occurred_at_idx') is not null,
  'the per-table history index exists'
);

select is(
  (
    select count(*)::integer
      from pg_policies
     where schemaname = 'public'
       and tablename = 'admin_audit_log'
  ),
  1,
  'exactly one policy exists (no write policy for any role)'
);

select is(
  (
    select cmd
      from pg_policies
     where schemaname = 'public'
       and tablename = 'admin_audit_log'
  ),
  'SELECT',
  'the only policy is SELECT'
);

select is(
  has_table_privilege('anon', 'public.admin_audit_log', 'SELECT'),
  false,
  'anon has no SELECT grant on the audit trail'
);

select is(
  has_table_privilege('authenticated', 'public.admin_audit_log', 'SELECT'),
  true,
  'authenticated has SELECT (RLS narrows it to admins)'
);

select is(
  has_table_privilege('authenticated', 'public.admin_audit_log', 'INSERT'),
  false,
  'authenticated cannot INSERT audit rows'
);

select is(
  has_table_privilege('authenticated', 'public.admin_audit_log', 'UPDATE'),
  false,
  'authenticated cannot UPDATE audit rows'
);

select is(
  has_table_privilege('authenticated', 'public.admin_audit_log', 'DELETE'),
  false,
  'authenticated cannot DELETE audit rows'
);

select is(
  has_table_privilege('service_role', 'public.admin_audit_log', 'UPDATE'),
  false,
  'service_role cannot UPDATE audit rows either'
);

select is(
  has_table_privilege('service_role', 'public.admin_audit_log', 'DELETE'),
  false,
  'service_role cannot DELETE audit rows either'
);

select is(
  has_sequence_privilege('anon', 'public.admin_audit_log_id_seq', 'USAGE'),
  false,
  'anon cannot burn audit ids through the identity sequence'
);

-- ---------------------------------------------------------------------------
-- Root administrator: insert / update / delete are recorded
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  $json${"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated","email":"audit@demo.local","app_metadata":{"role":"admin"}}$json$,
  true
);
set local role authenticated;

insert into public.projects (id, slug, status)
values ('d0000000-0000-4000-8000-0000000000a1', 'audit-log-project-a', 'draft');

select is(
  (select count(*)::integer from public.admin_audit_log),
  1,
  'an admin INSERT produces exactly one audit row'
);

select is(
  (select action from public.admin_audit_log order by id desc limit 1),
  'insert',
  'the action is insert'
);

select is(
  (select actor_id from public.admin_audit_log order by id desc limit 1),
  'd0000000-0000-4000-8000-000000000001'::uuid,
  'the actor id is the verified JWT subject'
);

select is(
  (select actor_email from public.admin_audit_log order by id desc limit 1),
  'audit@demo.local',
  'the actor email is snapshotted from the JWT at write time'
);

select is(
  (select table_name from public.admin_audit_log order by id desc limit 1),
  'projects',
  'the table name identifies the mutated table'
);

select is(
  (select row_id from public.admin_audit_log order by id desc limit 1),
  'd0000000-0000-4000-8000-0000000000a1',
  'the row id is the mutated primary key'
);

select is(
  (select before from public.admin_audit_log order by id desc limit 1),
  null::jsonb,
  'an INSERT has no before snapshot'
);

select is(
  (
    select after ->> 'status'
      from public.admin_audit_log
     order by id desc
     limit 1
  ),
  'draft',
  'the after snapshot holds the inserted row'
);

update public.projects
   set status = 'archived'
 where id = 'd0000000-0000-4000-8000-0000000000a1';

select is(
  (select count(*)::integer from public.admin_audit_log),
  2,
  'an admin UPDATE adds one audit row'
);

select is(
  (select action from public.admin_audit_log order by id desc limit 1),
  'update',
  'the action is update'
);

select is(
  (
    select before ->> 'status'
      from public.admin_audit_log
     order by id desc
     limit 1
  ),
  'draft',
  'the update records the previous value'
);

select is(
  (
    select after ->> 'status'
      from public.admin_audit_log
     order by id desc
     limit 1
  ),
  'archived',
  'the update records the new value'
);

delete from public.projects
 where id = 'd0000000-0000-4000-8000-0000000000a1';

select is(
  (select count(*)::integer from public.admin_audit_log),
  3,
  'an admin DELETE adds one audit row'
);

select is(
  (select action from public.admin_audit_log order by id desc limit 1),
  'delete',
  'the action is delete'
);

select is(
  (
    select before ->> 'status'
      from public.admin_audit_log
     order by id desc
     limit 1
  ),
  'archived',
  'the delete records the removed row'
);

select ok(
  (select after is null from public.admin_audit_log order by id desc limit 1),
  'a DELETE has no after snapshot'
);

reset role;

-- ---------------------------------------------------------------------------
-- Scoped editors are audited (D-56 follow-up)
-- ---------------------------------------------------------------------------
-- RLS/RPC guards already decide whether a projects:write editor may write; the
-- trail must record that they did. This editor is deliberately not a root
-- admin (no is_admin()), so only the widened auth.uid() rule can pass.

select set_config(
  'request.jwt.claims',
  $json${"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated","email":"audit@demo.local","app_metadata":{"role":"admin"}}$json$,
  true
);
set local role authenticated;

insert into public.projects (id, slug, status)
values ('d0000000-0000-4000-8000-0000000000a5', 'audit-log-editor-project', 'draft');

reset role;

select is(
  (select count(*)::integer from public.admin_audit_log),
  4,
  'the admin setup INSERT is recorded before the editor writes'
);

select set_config(
  'request.jwt.claims',
  $json${"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated","email":"editor@demo.local","app_metadata":{"role":"editor","scopes":["projects:write"]}}$json$,
  true
);
set local role authenticated;

update public.projects
   set status = 'archived'
 where id = 'd0000000-0000-4000-8000-0000000000a5';

reset role;

select is(
  (select count(*)::integer from public.admin_audit_log),
  5,
  'a scoped editor UPDATE produces one audit row'
);

select is(
  (
    select action
      from public.admin_audit_log
     where row_id = 'd0000000-0000-4000-8000-0000000000a5'
     order by id desc
     limit 1
  ),
  'update',
  'the editor mutation is recorded as an update'
);

select is(
  (
    select actor_id
      from public.admin_audit_log
     where row_id = 'd0000000-0000-4000-8000-0000000000a5'
     order by id desc
     limit 1
  ),
  'd0000000-0000-4000-8000-000000000002'::uuid,
  'the editor row names the scoped editor, not a root admin'
);

select is(
  (
    select actor_email
      from public.admin_audit_log
     where row_id = 'd0000000-0000-4000-8000-0000000000a5'
     order by id desc
     limit 1
  ),
  'editor@demo.local',
  'the editor email is snapshotted from the JWT'
);

select is(
  (
    select before ->> 'status'
      from public.admin_audit_log
     where row_id = 'd0000000-0000-4000-8000-0000000000a5'
     order by id desc
     limit 1
  ),
  'draft',
  'the editor update keeps the before snapshot'
);

select is(
  (
    select after ->> 'status'
      from public.admin_audit_log
     where row_id = 'd0000000-0000-4000-8000-0000000000a5'
     order by id desc
     limit 1
  ),
  'archived',
  'the editor update keeps the after snapshot'
);

-- ---------------------------------------------------------------------------
-- Anonymous writes: denied, and never recorded
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  $json${"role":"anon"}$json$,
  true
);
set local role anon;

select throws_ok(
  $sql$
    insert into public.projects (slug, status)
    values ('audit-log-anon-project', 'draft')
  $sql$,
  '42501',
  null,
  'an anonymous INSERT into an audited table is denied'
);

select throws_ok(
  $sql$select count(*) from public.admin_audit_log$sql$,
  '42501',
  null,
  'anon cannot select the audit trail'
);

reset role;

select is(
  (select count(*)::integer from public.admin_audit_log),
  5,
  'the denied anonymous write produced no audit row'
);

-- ---------------------------------------------------------------------------
-- Unauthenticated/system actors are skipped, not anonymised
-- ---------------------------------------------------------------------------
-- service_role is the clearest "system" actor: it bypasses RLS and its write
-- succeeds, so the absence of a row proves the actor rule rather than a failed
-- statement. It has no auth.uid(), so it must not look like a human action.

select set_config('request.jwt.claims', '', true);
set local role service_role;

insert into public.projects (id, slug, status)
values ('d0000000-0000-4000-8000-0000000000b2', 'audit-log-system-project', 'draft');

reset role;

select is(
  (select count(*)::integer from public.admin_audit_log),
  5,
  'a successful service-role write produces no audit row'
);

select is(
  (
    select count(*)::integer
      from public.admin_audit_log
     where row_id = 'd0000000-0000-4000-8000-0000000000b2'
  ),
  0,
  'the system-written row is not masqueraded as human activity'
);

-- ---------------------------------------------------------------------------
-- organization_settings: mandatory redaction
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  $json${"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated","email":"audit@demo.local","app_metadata":{"role":"admin"}}$json$,
  true
);
set local role authenticated;

select lives_ok(
  $sql$
    select public.save_settings_v1(
      '[{"key":"contact.email","value":{"en":"hidden@example.test"},"visible":false}]'::jsonb
    )
  $sql$,
  'an admin saves a hidden setting'
);

reset role;

select is(
  (select count(*)::integer from public.admin_audit_log),
  6,
  'the settings update adds one audit row'
);

select is(
  (
    select action
      from public.admin_audit_log
     where table_name = 'organization_settings'
     order by id desc
     limit 1
  ),
  'update',
  'the settings row is recorded as an update'
);

select is(
  (
    select after
      from public.admin_audit_log
     where table_name = 'organization_settings'
     order by id desc
     limit 1
  ),
  '{"key":"contact.email","visible":false}'::jsonb,
  'the settings after snapshot is exactly {key, visible}'
);

select ok(
  not (
    select after ? 'value'
      from public.admin_audit_log
     where table_name = 'organization_settings'
     order by id desc
     limit 1
  ),
  'the settings after snapshot stores no value'
);

select ok(
  not (
    select before ? 'value'
      from public.admin_audit_log
     where table_name = 'organization_settings'
     order by id desc
     limit 1
  ),
  'the settings before snapshot stores no value'
);

select is(
  (
    select before
      from public.admin_audit_log
     where table_name = 'organization_settings'
     order by id desc
     limit 1
  ),
  '{"key":"contact.email","visible":true}'::jsonb,
  'the redacted before snapshot keeps only key and visibility'
);

-- ---------------------------------------------------------------------------
-- Payload cap: oversized snapshots are replaced by the marker
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  $json${"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated","email":"audit@demo.local","app_metadata":{"role":"admin"}}$json$,
  true
);
set local role authenticated;

insert into public.site_pages (id, page_key, status)
values ('d0000000-0000-4000-8000-0000000000c3', 'audit-log-page', 'draft');

insert into public.site_page_translations (id, page_id, locale, title)
values (
  'd0000000-0000-4000-8000-0000000000c4',
  'd0000000-0000-4000-8000-0000000000c3',
  'en',
  repeat('x', 9000)
);

reset role;

select is(
  (
    select count(*)::integer
      from public.admin_audit_log
     where table_name = 'site_page_translations'
       and row_id = 'd0000000-0000-4000-8000-0000000000c4'
  ),
  1,
  'the oversized translation write is still recorded'
);

select ok(
  (
    select after ? '_truncated'
      from public.admin_audit_log
     where table_name = 'site_page_translations'
       and row_id = 'd0000000-0000-4000-8000-0000000000c4'
  ),
  'the oversized snapshot carries the _truncated marker'
);

select ok(
  (
    select (after ->> '_original_bytes')::integer > 8192
      from public.admin_audit_log
     where table_name = 'site_page_translations'
       and row_id = 'd0000000-0000-4000-8000-0000000000c4'
  ),
  'the marker records the original payload size'
);

select ok(
  not (
    select after ? 'title'
      from public.admin_audit_log
     where table_name = 'site_page_translations'
       and row_id = 'd0000000-0000-4000-8000-0000000000c4'
  ),
  'the oversized payload itself is not persisted'
);

-- ---------------------------------------------------------------------------
-- Append-only: even an admin cannot rewrite or erase the trail
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  $json${"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated","email":"audit@demo.local","app_metadata":{"role":"admin"}}$json$,
  true
);
set local role authenticated;

select throws_ok(
  $sql$insert into public.admin_audit_log (action, table_name) values ('insert', 'projects')$sql$,
  '42501',
  null,
  'an admin cannot INSERT an audit row directly'
);

select throws_ok(
  $sql$update public.admin_audit_log set action = 'delete'$sql$,
  '42501',
  null,
  'an admin cannot UPDATE audit rows'
);

select throws_ok(
  $sql$delete from public.admin_audit_log$sql$,
  '42501',
  null,
  'an admin cannot DELETE audit rows'
);

reset role;

select * from finish();

rollback;
