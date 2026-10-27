# Security audit trail

**Owner:** D-56 item 3 (first half) · **Last reviewed:** 2026-10-27
**Authority:** `docs/architecture.md` §6 (authorization at the data boundary),
`docs/tickets/DECISIONS.md` D-56, `supabase/migrations/20261027140000_admin_audit_log.sql`.

`public.admin_audit_log` is a server-side, append-only record of **root
administrator** mutations. It is written in PostgreSQL by triggers, so a client
that bypasses the admin screens still leaves the same trace. There is no UI in
this delivery; admins can read the trail, nobody can write it directly.

## What is recorded

One row per mutated row on these ten tables:

`projects`, `project_translations`, `project_attachments`, `site_pages`,
`site_page_translations`, `team_members`, `team_member_translations`,
`organization_documents`, `organization_document_translations`,
`organization_settings`.

| Column | Meaning |
|---|---|
| `occurred_at` | `clock_timestamp()` at write time (orderable within a multi-row RPC). |
| `actor_id`, `actor_email` | `auth.uid()` and the verified JWT `email` at write time, snapshotted so a later user deletion does not erase the evidence. |
| `action` | `insert`, `update`, `delete`. |
| `table_name`, `row_id` | Mutated table and its primary key (`id`, or `key` for settings) as text. |
| `before`, `after` | Row snapshots; `before` is null for inserts, `after` is null for deletes. |

### Actor rule

A row is recorded only when `auth.uid()` is present **and**
`public.is_admin()` is true. Anonymous, service-role, importer, migration/seed
and scoped-editor (`projects:write`, `settings:write`, …) writes are skipped, so
public and system writes never masquerade as admin activity. Scoped-editor
activity is a known gap of this first half and is not recorded.

### Redaction rule (mandatory)

`organization_settings` may hold hidden facts. For that table the snapshots are
**redacted to `{key, visible}` only** — `value` is never persisted, in either
`before` or `after`. The redaction lives in one branch of the trigger function;
if another table later gains a secret column, extend that branch rather than
relying on call-site discipline.

### Payload cap

Each snapshot is capped at 8 KB. An oversized snapshot is replaced by
`{"_truncated": true, "_original_bytes": N}`; `row_id` is resolved before
truncation so the row stays identifiable. A reader must treat `_truncated` as
"snapshot dropped", not as the row's contents.

## Retention

Rows are kept indefinitely; there is no TTL or automatic pruning. Deleting
audit evidence is a security decision, not routine maintenance: `DELETE` is
revoked from `authenticated` **and** `service_role`, so a manual purge requires
a superuser session and an explicit, recorded owner decision. Revisit retention
only with a documented policy.

## Append-only guarantees

RLS is enabled with exactly one policy (root-admin `SELECT`). No
INSERT/UPDATE/DELETE policy exists for any role, and write privileges are
revoked from `anon`, `authenticated` and `service_role`. The only writer is
`public.record_admin_audit_v1()` (`SECURITY DEFINER`, empty `search_path`,
`row_security = off`, `EXECUTE` revoked from client roles).

## How to query

Newest first (the default admin view):

```sql
select occurred_at, actor_email, action, table_name, row_id
  from public.admin_audit_log
 order by occurred_at desc, id desc
 limit 50;
```

History of one row:

```sql
select occurred_at, actor_email, action, before, after
  from public.admin_audit_log
 where table_name = 'projects'
   and row_id = '<project-uuid>'
 order by occurred_at desc, id desc;
```

Settings history stays redacted by construction — `value` is absent:

```sql
select occurred_at, actor_email, before, after
  from public.admin_audit_log
 where table_name = 'organization_settings'
 order by occurred_at desc, id desc;
```

The table is also reachable through PostgREST for admins; RLS returns rows only
when the caller carries `app_metadata.role = 'admin'`.

## Verification

`supabase/tests/admin_audit_log_test.sql` (58 pgTAP assertions) covers admin
insert/update/delete, the anonymous and system skip rule, `anon` read denial,
settings redaction, the truncation marker, and append-only insert/update/delete
denial. Run `supabase test db` after `supabase db push --local`.
