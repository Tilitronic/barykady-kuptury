-- D-56 item 3 (first half) — append-only server-side audit trail for admin
-- mutations.
--
-- Design authority:
--   * docs/architecture.md §6 — authorization and enforcement live at the data
--     boundary. The audit trail is therefore a database object, not a UI log:
--     a client that bypasses the admin screens still leaves the same trace.
--   * docs/tickets/DECISIONS.md D-56 (item 3) — "server-side audit trail for
--     admin mutations". This migration delivers the trail; session timeboxing
--     is the other half of item 3 and is out of scope here.
--   * supabase/migrations/20261018120000_rls_policies.sql — the single admin
--     predicate is public.is_admin() (D-17). The audit function reuses it
--     rather than re-reading the JWT, so "who is an admin" cannot drift.
--   * supabase/migrations/20261026120000_organization_settings.sql — the
--     settings store is the one table that can hold values the public boundary
--     must never see; its `value` column is the reason for the mandatory
--     redaction below (T-048 visibility rule).
--   * supabase/migrations/20261027120000_project_attachments.sql — the
--     closest trigger/RPC conventions: pinned empty search_path, explicit
--     revokes for every client role, and defensive comments.
--
-- What is recorded (and what is deliberately not):
--   * Only rows written by a root administrator (auth.uid() present AND
--     public.is_admin() true). Anonymous, service-role, importer and
--     scoped-editor writes are skipped. The product requirement for this half
--     is "admin mutations"; recording system writes would make automation look
--     like human admin activity. Scoped editors (projects:write, settings:write
--     …) are a known gap of this half and are not recorded.
--   * before/after JSON snapshots, truncated at 8 KB with an explicit
--     `{"_truncated": true, "_original_bytes": N}` marker (see below).
--   * organization_settings never stores `value`; only `{key, visible}`.
--
-- Why the table is append-only at the privilege layer:
--   An audit trail that its subject can edit is not evidence. RLS is enabled
--   with one SELECT policy (root admins); no INSERT/UPDATE/DELETE policy exists
--   for any role, and write privileges are revoked even from service_role. The
--   SECURITY DEFINER trigger function (owned by postgres, which bypasses RLS) is
--   the only writer. The table is not exposed to the client as writable.
--
-- Why `set row_security = off` on the trigger function:
--   The function must be able to INSERT without an INSERT policy. That is safe
--   only because the function body performs a single fixed INSERT, has an empty
--   search_path, and cannot be called by client roles (EXECUTE is revoked).
--
-- Expected RED before this migration: supabase/tests/admin_audit_log_test.sql
-- fails at the table/function/trigger shape assertions.

begin;

-- ---------------------------------------------------------------------------
-- Store
-- ---------------------------------------------------------------------------

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  -- Actor identity is snapshotted, not joined: auth.users is not readable by
  -- client roles, and an administrator removal must not erase the evidence.
  actor_id uuid default auth.uid(),
  -- Verified JWT email at write time, so the audit screen can name the actor
  -- without a join (same rationale as organization_settings.updated_by_email).
  actor_email text default (auth.jwt() ->> 'email'),
  action text not null,
  table_name text not null,
  -- Text, not uuid: organization_settings has a text key, the other audited
  -- tables have a uuid id. The trigger picks whichever exists.
  row_id text,
  before jsonb,
  after jsonb,
  constraint admin_audit_log_action_check
    check (action in ('insert', 'update', 'delete')),
  constraint admin_audit_log_table_name_check
    check (length(btrim(table_name)) > 0)
);

comment on table public.admin_audit_log is
  'D-56 item 3: append-only record of root-administrator mutations. Written '
  'only by the SECURITY DEFINER trigger function; admins may read, nobody may '
  'insert/update/delete directly.';

comment on column public.admin_audit_log.actor_id is
  'auth.uid() at write time. Null is impossible for recorded rows (non-admin '
  'actors are skipped), but the column stays nullable so a future system actor '
  'is representable without a migration.';

comment on column public.admin_audit_log.row_id is
  'Primary-key value of the mutated row as text: id for uuid-keyed tables, '
  'key for organization_settings.';

comment on column public.admin_audit_log.before is
  'Row snapshot before UPDATE/DELETE; null for INSERT. organization_settings '
  'payloads are redacted to {key, visible} and never contain `value`.';

comment on column public.admin_audit_log.after is
  'Row snapshot after INSERT/UPDATE; null for DELETE. Same redaction rule as '
  'before. Payloads over 8 KB are replaced by a truncation marker.';

-- Two query shapes: newest first (the admin list) and one table's history.
create index admin_audit_log_occurred_at_idx
  on public.admin_audit_log (occurred_at desc);

create index admin_audit_log_table_name_occurred_at_idx
  on public.admin_audit_log (table_name, occurred_at desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.admin_audit_log enable row level security;

-- The only policy: root administrators may read the trail. There is
-- deliberately no INSERT/UPDATE/DELETE policy for any role — deny-by-default
-- applies in addition to the revoked privileges below.
create policy admin_audit_log_select_admin
  on public.admin_audit_log
  for select to authenticated
  using (public.is_admin());

-- anon loses SELECT; authenticated keeps SELECT (RLS narrows it to admins) and
-- loses every write privilege. service_role loses writes too: append-only is a
-- property of the evidence, not a convenience for the platform credential.
revoke all on public.admin_audit_log from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.admin_audit_log
  from authenticated, service_role;
grant select on public.admin_audit_log to authenticated;

-- The identity sequence is not a client object either: a client has no
-- legitimate INSERT path, so no client role needs nextval, and a denied client
-- must not be able to burn audit ids.
revoke all on sequence public.admin_audit_log_id_seq
  from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- record_admin_audit_v1 — the sole writer
-- ---------------------------------------------------------------------------

create or replace function public.record_admin_audit_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare
  -- 8 KB is deliberately far below the 1 MB TOAST threshold and small enough
  -- that 1000 audit rows (the PostgREST max_rows default) stay a manageable
  -- payload. A larger single row cannot produce an unbounded audit row.
  c_max_payload_bytes constant integer := 8192;
  v_actor uuid := auth.uid();
  v_actor_email text := nullif(auth.jwt() ->> 'email', '');
  v_before jsonb;
  v_after jsonb;
  v_row_id text;
  v_payload_bytes integer;
begin
  -- Actor rule: record only verified root administrators. A null auth.uid()
  -- (seed, migration, service key) or a scoped editor is skipped so public and
  -- system writes never masquerade as admin activity. AFTER-trigger return
  -- values are ignored, so null is a safe "no work done" result.
  if v_actor is null or not public.is_admin() then
    return null;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    v_after := to_jsonb(new);
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    v_before := to_jsonb(old);
  end if;

  -- organization_settings can hold hidden facts and is the one store the
  -- public boundary must never see (T-048). Persisting `value` here would copy
  -- every hidden or future secret into a second table with a different access
  -- path, so the audit row deliberately keeps only identity and visibility.
  -- If another table gains a value that must not be copied, add it to this
  -- redaction branch — do not rely on remembering that rule at the call site.
  if tg_table_name = 'organization_settings' then
    v_before := case
      when v_before is null then null
      else jsonb_build_object(
        'key', v_before ->> 'key',
        'visible', v_before -> 'visible'
      )
    end;
    v_after := case
      when v_after is null then null
      else jsonb_build_object(
        'key', v_after ->> 'key',
        'visible', v_after -> 'visible'
      )
    end;
  end if;

  -- Identity is resolved before any truncation: a truncated snapshot no longer
  -- contains `id`, so row_id must be captured from the full payload first.
  v_row_id := coalesce(
    v_after ->> 'id',
    v_before ->> 'id',
    v_after ->> 'key',
    v_before ->> 'key'
  );

  -- Truncation: keep the row identifiable but bounded. The marker is a stable
  -- contract for readers: a non-null `_truncated` means the snapshot was
  -- dropped, and `_original_bytes` says how large it was.
  if v_before is not null then
    v_payload_bytes := octet_length(v_before::text);
    if v_payload_bytes > c_max_payload_bytes then
      v_before := jsonb_build_object(
        '_truncated', true,
        '_original_bytes', v_payload_bytes
      );
    end if;
  end if;

  if v_after is not null then
    v_payload_bytes := octet_length(v_after::text);
    if v_payload_bytes > c_max_payload_bytes then
      v_after := jsonb_build_object(
        '_truncated', true,
        '_original_bytes', v_payload_bytes
      );
    end if;
  end if;

  -- clock_timestamp(), not now(): a multi-row RPC (save_settings_v1,
  -- set_project_attachments_v1) writes several audit rows in one transaction,
  -- and now() would give them the same occurred_at. The column default stays
  -- now() for any future manual insert.
  insert into public.admin_audit_log (
    occurred_at,
    actor_id,
    actor_email,
    action,
    table_name,
    row_id,
    before,
    after
  )
  values (
    clock_timestamp(),
    v_actor,
    v_actor_email,
    lower(tg_op),
    tg_table_name,
    v_row_id,
    v_before,
    v_after
  );

  return null;
end;
$$;

comment on function public.record_admin_audit_v1() is
  'D-56 item 3: sole writer for admin_audit_log. Records root-admin INSERT/'
  'UPDATE/DELETE snapshots on the ten admin-mutated tables; skips non-admin '
  'actors; redacts organization_settings to {key, visible}; truncates each '
  'snapshot over 8 KB to {_truncated, _original_bytes}. SECURITY DEFINER with '
  'an empty search_path because the audit table has no INSERT policy.';

-- The trigger function must never be callable as an RPC. Supabase grants
-- EXECUTE explicitly to client roles, so revoking `public` alone is not enough.
revoke all on function public.record_admin_audit_v1()
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Triggers — one per admin-mutated table, covering insert/update/delete
-- ---------------------------------------------------------------------------
-- One trigger per table (not one per event) keeps the surface small and makes
-- the audited table list a single readable block. A missing trigger is a
-- silent blind spot, so the pgTAP suite asserts the exact table set.

create trigger admin_audit_log_projects
  after insert or update or delete on public.projects
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_project_translations
  after insert or update or delete on public.project_translations
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_project_attachments
  after insert or update or delete on public.project_attachments
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_site_pages
  after insert or update or delete on public.site_pages
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_site_page_translations
  after insert or update or delete on public.site_page_translations
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_team_members
  after insert or update or delete on public.team_members
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_team_member_translations
  after insert or update or delete on public.team_member_translations
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_organization_documents
  after insert or update or delete on public.organization_documents
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_organization_document_translations
  after insert or update or delete
  on public.organization_document_translations
  for each row execute function public.record_admin_audit_v1();

create trigger admin_audit_log_organization_settings
  after insert or update or delete on public.organization_settings
  for each row execute function public.record_admin_audit_v1();

commit;
