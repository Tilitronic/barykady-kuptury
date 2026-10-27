-- Owner request — project attachments (Google Drive document links).
--
-- Design authority:
--   * docs/PRODUCT_REQUIREMENTS.md §4-Projects — a project detail page presents
--     the project's own material; attachments are supplemental document links,
--     not a new content type. The public UI hides the section when empty, so an
--     empty set must be a valid, explicitly representable state.
--   * docs/architecture.md §4 — localized text lives in translation rows, while
--     locale-independent metadata lives on the project root. An attachment is a
--     link with a single editorial label for every locale, so it belongs to a
--     child table of the root, not to a translation.
--   * docs/architecture.md §6 — authorization lives at the data boundary. The
--     public read follows the parent project's publication state, and the write
--     path re-checks the same predicate as the project RPCs.
--   * docs/architecture.md §6.1 / D-42 — `projects:write` is the scoped
--     capability for every project child. The policies below use the exact
--     `public.is_admin() or public.has_capability('projects:write')` predicate
--     introduced by T-046, so a project editor can manage attachments without
--     gaining another feature's drafts.
--   * supabase/migrations/20261023120000_admin_publication_document_mutations.sql
--     — the closest existing analogue: a URL-bearing child table owned by an
--     admin mutation RPC, with a replace-the-set contract.
--   * src/i18n/{en,pl,uk} — `projects.attachments.title` and
--     `admin.projects.attachments*` already define the UI contract this schema
--     feeds (the UI lane is a follow-up; this lane only provides data access).
--
-- Why the public SELECT is gated by the parent's status:
--   An attachment URL is authored material. Exposing it for a draft project
--   would leak the existence and contents of unpublished work even though the
--   project row itself is hidden (the same reasoning as project_translations
--   and publication_files in T-013). The EXISTS subquery is itself subject to
--   the parent table's RLS, so the child can never become visible through a
--   join that bypasses the parent policy.
--
-- Why ON DELETE CASCADE:
--   Attachments have no identity outside their project. Deleting a project must
--   not leave orphaned Drive links that no admin screen can reach; the cascade
--   is the database-level guarantee (the RPC also replaces the set, but that is
--   a different operation).
--
-- Why the URL check requires https:
--   The owner requirement is Google Drive document links. Drive shares are
--   https; allowing http or a relative/javascript:/data: value would create a
--   mixed-content or script-execution path in the UI. The check is deliberately
--   duplicated in the RPC so a direct caller receives a stable 22023 code
--   instead of a generic 23514 constraint error.
--
-- Expected RED before this migration: the table, policies, and
-- set_project_attachments_v1 do not exist, so supabase/tests/
-- project_attachments_test.sql fails every shape assertion.

begin;

-- ---------------------------------------------------------------------------
-- Store
-- ---------------------------------------------------------------------------

create table public.project_attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  -- One editorial label shared by every locale: a Drive document has the same
  -- name for all readers, and the owner request did not ask for translated
  -- attachment labels. Keeping it here avoids a translation table with no
  -- product requirement.
  label text not null,
  -- Absolute https URL. Stored verbatim (the RPC trims surrounding whitespace);
  -- the UI renders it as an external link with rel="noopener noreferrer".
  url text not null,
  -- Dense 0-based position within the project's complete set. The RPC derives
  -- it from the JSON array order, so callers never invent gaps.
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_attachments_label_check
    check (length(label) between 1 and 120 and length(btrim(label)) > 0),
  constraint project_attachments_url_check
    check (
      length(url) <= 2048
      and url ~* '^https://[^[:space:]]+$'
    ),
  constraint project_attachments_sort_order_check check (sort_order >= 0)
);

comment on table public.project_attachments is
  'Owner request: ordered external document links (Google Drive) for one '
  'project. Public read follows the parent project''s published status; the '
  'complete set is written atomically by set_project_attachments_v1.';
comment on column public.project_attachments.project_id is
  'Owning project. ON DELETE CASCADE removes the links with the project so no '
  'unreachable orphan survives a project deletion.';
comment on column public.project_attachments.label is
  'Single editorial label shared by all locales (1–120 characters after trim).';
comment on column public.project_attachments.url is
  'Absolute https URL only (≤2048 characters). http, javascript:, data: and '
  'relative values are rejected by the check and by the RPC.';
comment on column public.project_attachments.sort_order is
  'Dense 0-based display order within the project set; assigned from array '
  'order by set_project_attachments_v1.';

-- The only query shape: one project's attachments in display order.
create index project_attachments_project_id_sort_order_idx
  on public.project_attachments (project_id, sort_order);

-- Reuse the shared trigger (T-012) instead of duplicating the timestamp rule.
create trigger project_attachments_set_updated_at
  before update on public.project_attachments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.project_attachments enable row level security;

-- Public projection: only attachments whose parent project is published.
-- Permissive policies OR together, so a signed-in project editor also gets the
-- broader admin read below without widening anonymous access.
create policy project_attachments_select_published
  on public.project_attachments
  for select to anon, authenticated
  using (exists (
    select 1
      from public.projects p
     where p.id = project_attachments.project_id
       and public.is_published(p.status)
  ));

-- Admin/scoped read: every attachment, including those of drafts, for root and
-- projects:write holders. This is the same predicate as the project policies
-- (T-046) so the editor can see the rows it is allowed to mutate.
create policy project_attachments_select_admin
  on public.project_attachments
  for select to authenticated
  using (
    public.is_admin() or public.has_capability('projects:write')
  );

create policy project_attachments_insert_admin
  on public.project_attachments
  for insert to authenticated
  with check (
    public.is_admin() or public.has_capability('projects:write')
  );

create policy project_attachments_update_admin
  on public.project_attachments
  for update to authenticated
  using (
    public.is_admin() or public.has_capability('projects:write')
  )
  with check (
    public.is_admin() or public.has_capability('projects:write')
  );

create policy project_attachments_delete_admin
  on public.project_attachments
  for delete to authenticated
  using (
    public.is_admin() or public.has_capability('projects:write')
  );

-- Defence in depth, matching the T-013 REVOKE block: anon must never write even
-- if a future policy mistake opens a write path. SELECT is left in place
-- because the public policy above depends on it.
revoke insert, update, delete, truncate, references, trigger
  on public.project_attachments
  from anon;

-- ---------------------------------------------------------------------------
-- set_project_attachments_v1 — atomic replace of the complete set
-- ---------------------------------------------------------------------------
-- p_attachments shape (array order is the display order):
--   [{"label":"Budget 2026","url":"https://drive.google.com/…"}, …]
--
-- The optional `sort_order` key is accepted for forward compatibility but its
-- value is ignored: deriving the position from the array index makes a
-- renumbering call deterministic and prevents a caller from creating gaps.
--
-- All-or-nothing: validation raises before the DELETE, and the DELETE + INSERT
-- are one statement pair inside one transaction, so a rejected payload leaves
-- the previous set untouched. An empty array is a deliberate clear (the UI then
-- hides the section), not an error.
--
-- SECURITY INVOKER mirrors save_project_v1: the table policies remain a second,
-- independent authorization boundary.

create or replace function public.set_project_attachments_v1(
  p_project_id uuid,
  p_attachments jsonb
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
begin
  if not (
    public.is_admin()
    or public.has_capability('projects:write')
  ) then
    raise exception 'admin role or projects:write capability required'
      using errcode = '42501',
            hint = 'Caller must carry app_metadata.role=admin or projects:write.';
  end if;

  if p_project_id is null then
    raise exception 'project_attachments_invalid_project: p_project_id is required'
      using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.projects where id = p_project_id
  ) then
    raise exception 'project not found'
      using errcode = 'P0002',
            hint = 'No project row is visible for this id.';
  end if;

  if p_attachments is null or jsonb_typeof(p_attachments) <> 'array' then
    raise exception 'project_attachments_invalid_payload: p_attachments must be a JSON array'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_attachments) > 20 then
    raise exception 'project_attachments_too_many: at most 20 attachments are allowed'
      using errcode = '22023';
  end if;

  for v_entry in
    select value from jsonb_array_elements(p_attachments)
  loop
    if jsonb_typeof(v_entry) <> 'object' then
      raise exception 'project_attachments_invalid_entry: each attachment must be a JSON object'
        using errcode = '22023';
    end if;

    v_label := btrim(coalesce(v_entry ->> 'label', ''));
    v_url := btrim(coalesce(v_entry ->> 'url', ''));

    if v_label = '' or length(v_label) > 120 then
      raise exception 'project_attachments_invalid_label: label must be 1–120 characters'
        using errcode = '22023';
    end if;

    -- The same https-only rule as the table check. javascript:/data:/http and
    -- relative values all fail this predicate; the stable code lets the client
    -- map the rejection to a localized field error.
    if length(v_url) > 2048
       or v_url !~* '^https://[^[:space:]]+$' then
      raise exception 'project_attachments_invalid_url: url must be an absolute https URL'
        using errcode = '22023';
    end if;

    if v_entry ? 'sort_order'
       and jsonb_typeof(v_entry -> 'sort_order') <> 'number' then
      raise exception 'project_attachments_invalid_entry: sort_order must be a number when present'
        using errcode = '22023';
    end if;
  end loop;

  -- Duplicate (label, url) pairs would render the same link twice with no way
  -- for a reader to tell the rows apart. The RPC is the only writer that can
  -- produce a set, so the rule lives here rather than in a table constraint
  -- (which would also reject a legitimate future re-labelled duplicate).
  if exists (
    select 1
      from (
        select
          btrim(entry ->> 'label') as label,
          btrim(entry ->> 'url') as url
          from jsonb_array_elements(p_attachments) as entry
      ) as normalized
     group by normalized.label, normalized.url
    having count(*) > 1
  ) then
    raise exception 'project_attachments_duplicate: label/url pairs must be unique'
      using errcode = '22023';
  end if;

  delete from public.project_attachments
   where project_id = p_project_id;

  insert into public.project_attachments (
    project_id, label, url, sort_order
  )
  select
    p_project_id,
    btrim(entry.value ->> 'label'),
    btrim(entry.value ->> 'url'),
    (entry.ordinality - 1)::integer
  from jsonb_array_elements(p_attachments)
    with ordinality as entry(value, ordinality);
end;
$$;

comment on function public.set_project_attachments_v1(uuid, jsonb) is
  'Owner request: atomic replace of one project''s attachment set. Validates '
  '0–20 {label,url} objects (https-only, ≤2048 chars, unique pairs), derives '
  'dense 0-based sort_order from array order, and clears the set on []. '
  'SECURITY INVOKER, search_path pinned, re-checks is_admin() or '
  'projects:write.';

-- Privileges mirror save_project_v1: authenticated only; service_role is
-- deliberately excluded because this is a caller-rights operation.
revoke all on function public.set_project_attachments_v1(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.set_project_attachments_v1(uuid, jsonb)
  to authenticated;

commit;
