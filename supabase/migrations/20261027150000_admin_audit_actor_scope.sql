-- D-56 item 3 (first half) — follow-up: audit every authenticated write.
--
-- Why this supersedes the actor predicate in 20261027140000_admin_audit_log.sql:
--   The first delivery recorded only `public.is_admin()`. That is wrong for the
--   trail's purpose: scoped editors (`projects:write`, `settings:write`, …) are
--   the normal write path for several of the audited tables, and RLS/RPC
--   guards — not is_admin() — already decide whether an authenticated user may
--   write at all. The audit must record *that* they wrote, not re-litigate the
--   permission decision. The trigger therefore now records whenever
--   `auth.uid()` is present, which is exactly "a successful write by an
--   authenticated user" (the trigger is AFTER, so the write already succeeded).
--
--   Anonymous and system writes still have no `auth.uid()`: seed, migrations,
--   service_role and importer activity keep producing no rows, so public and
--   system activity never masquerades as a human action.
--
--   The actor_id / actor_email snapshot, the organization_settings redaction
--   and the 8 KB truncation contract are unchanged. Only the predicate and its
--   explanatory comments move; `CREATE OR REPLACE FUNCTION` keeps the function
--   OID, so the ten existing triggers continue to bind to it.
--
-- Design authority:
--   * docs/tickets/DECISIONS.md D-56 item 3 — server-side audit trail.
--   * docs/architecture.md §6 / §6.1 — authorization lives at the data
--     boundary; scoped editors are a first-class write path (D-42/T-046).
--   * docs/SECURITY_AUDIT.md — the actor rule owners read.
--
-- Expected before this migration: a projects:write editor's UPDATE produces no
-- audit row, so supabase/tests/admin_audit_log_test.sql fails the editor
-- assertions.

begin;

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
  -- Actor rule: record every successful write by an authenticated user.
  -- RLS and the mutation RPCs already decided that the caller may perform this
  -- write; the audit's job is to record that they did. A null auth.uid() means
  -- an anonymous or system actor (seed, migration, service_role, importer),
  -- which must stay invisible so it never masquerades as a human action.
  -- AFTER-trigger return values are ignored, so null is a safe "no work done"
  -- result.
  if v_actor is null then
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
  'D-56 item 3: sole writer for admin_audit_log. Records every successful '
  'INSERT/UPDATE/DELETE by an authenticated user (scoped editors included) on '
  'the ten audited tables; skips actors with no auth.uid() (anonymous, seed, '
  'migration, service_role, importer) so system activity never masquerades as '
  'human activity; redacts organization_settings to {key, visible}; truncates '
  'each snapshot over 8 KB to {_truncated, _original_bytes}. SECURITY DEFINER '
  'with an empty search_path because the audit table has no INSERT policy.';

comment on table public.admin_audit_log is
  'D-56 item 3: append-only record of successful authenticated-user mutations, '
  'including scoped editors. Written only by the SECURITY DEFINER trigger '
  'function; admins may read, nobody may insert/update/delete directly.';

comment on column public.admin_audit_log.actor_id is
  'auth.uid() at write time. Never null for recorded rows: anonymous and '
  'system actors are skipped, so every row names a real authenticated user.';

-- CREATE OR REPLACE preserves the ACL, but restating the revoke keeps this
-- file self-contained and mirrors the original migration's defence in depth.
revoke all on function public.record_admin_audit_v1()
  from public, anon, authenticated, service_role;

commit;
