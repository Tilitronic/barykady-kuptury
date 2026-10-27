-- 20261027170000_remove_org_privacy_url.sql
--
-- WHY a new migration instead of editing 20261026120000 in place: applied
-- migrations are history, not working copies. Retiring the key inside the old
-- file would have left every database that already applied it on the previous
-- function body (still accepting org.privacy_url) while fresh checkouts got
-- the new one — two contracts for one schema. This migration converges both:
-- it deletes the row and redefines the two functions without the key, so all
-- databases land on the same contract whatever they previously applied.
-- Owner directive 2026-10-28: the footer privacy-policy link and the whole
-- org.privacy_url settings chain are removed (dead link to a placeholder).
--
-- NOTE for future key retirements: copy this pattern — DELETE the row here,
-- CREATE OR REPLACE the two functions below (they are the complete current
-- definitions minus the retired key), and point the registry-drift guard at
-- the newest *organization_settings*.sql file.

-- The row: gone everywhere, including databases seeded before this change.
delete from public.organization_settings where key = 'org.privacy_url';

-- validate_organization_setting_v1: identical to 20261026120000 except the
-- org.privacy_url branch is gone (social.* URL validation is untouched).
create or replace function public.validate_organization_setting_v1(
  p_key text,
  p_value jsonb
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_entry record;
begin
  if p_value is null
     or jsonb_typeof(p_value) <> 'object'
     or p_value = '{}'::jsonb then
    raise exception 'value for % must be a non-empty JSON object', p_key
      using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_each(p_value) as entry(locale, text_value)
     where entry.locale not in ('en', 'pl', 'uk')
        or jsonb_typeof(entry.text_value) <> 'string'
  ) then
    raise exception 'value for % may only contain en/pl/uk string entries', p_key
      using errcode = '22023';
  end if;

  for v_entry in
    select value from jsonb_each_text(p_value)
  loop
    if v_entry.value = '' then
      continue;
    end if;

    case p_key
      when 'org.nip' then
        if not public.is_valid_nip_v1(v_entry.value) then
          raise exception 'invalid NIP for %', p_key
            using errcode = '22023';
        end if;
      when 'org.regon' then
        if not public.is_valid_regon_v1(v_entry.value) then
          raise exception 'invalid REGON for %', p_key
            using errcode = '22023';
        end if;
      when 'contact.email' then
        if not public.is_valid_email_v1(v_entry.value) then
          raise exception 'invalid email address for %', p_key
            using errcode = '22023';
        end if;
      else
        if p_key like 'social.%'
           and not public.is_valid_public_url_v1(v_entry.value) then
          raise exception 'invalid social URL for %', p_key
            using errcode = '22023';
        end if;
    end case;
  end loop;
end;
$$;

comment on function public.validate_organization_setting_v1(text, jsonb) is
  'T-048 FIX-2: key-aware kind validation for one settings value; raises 22023 '
  'for malformed email/URL/NIP/REGON and invalid locale shapes.';

revoke all on function public.validate_organization_setting_v1(text, jsonb)
  from public, anon, authenticated, service_role;

-- save_settings_v1: identical to 20261026120000 except org.privacy_url is no
-- longer in the accepted vocabulary (unknown keys raise 22023).
create or replace function public.save_settings_v1(p_changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry jsonb;
  v_key text;
  v_value jsonb;
  v_visible boolean;
  v_actor uuid := auth.uid();
  v_actor_email text := nullif(auth.jwt() ->> 'email', '');
begin
  if not (
    public.is_admin() or public.has_capability('settings:write')
  ) then
    raise exception 'settings:write capability required'
      using errcode = '42501',
            hint = 'Caller must be root or carry app_metadata.scopes with settings:write.';
  end if;

  if p_changes is null or jsonb_typeof(p_changes) <> 'array' then
    raise exception 'p_changes must be a JSON array'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_changes) = 0 then
    raise exception 'p_changes must not be empty'
      using errcode = '22023';
  end if;

  for v_entry in
    select value from jsonb_array_elements(p_changes)
  loop
    if jsonb_typeof(v_entry) <> 'object' then
      raise exception 'each change must be a JSON object'
        using errcode = '22023';
    end if;

    v_key := v_entry ->> 'key';
    v_value := v_entry -> 'value';

    if v_key is null
       or v_key not in (
         'org.name',
         'org.seat',
         'org.nip',
         'org.regon',
         'contact.email',
         'contact.phone',
         'contact.address',
         'contact.office_hours',
         'contact.paper_mail_address',
         'social.facebook',
         'social.instagram',
         'social.telegram',
         'social.youtube',
         'social.twitter',
         'social.linkedin'
       ) then
      raise exception 'unknown organization setting key: %', coalesce(v_key, '<null>')
        using errcode = '22023';
    end if;

    -- Shape + key-aware kind validation (FIX-2) live in one reusable
    -- function so the invariants cannot drift between the RPC and its tests.
    perform public.validate_organization_setting_v1(v_key, v_value);

    if v_entry ? 'visible'
       and jsonb_typeof(v_entry -> 'visible') <> 'boolean' then
      raise exception 'visible for % must be a JSON boolean', v_key
        using errcode = '22023';
    end if;

    v_visible := coalesce((v_entry ->> 'visible')::boolean, true);

    insert into public.organization_settings (
      key, value, visible, updated_by, updated_by_email, updated_at
    )
    values (
      v_key, v_value, v_visible, v_actor, v_actor_email, now()
    )
    on conflict (key) do update
      set value = excluded.value,
          visible = excluded.visible,
          updated_by = excluded.updated_by,
          updated_by_email = excluded.updated_by_email,
          updated_at = excluded.updated_at;
  end loop;

  -- Provisioning marker: presence means the table is authoritative even when
  -- every editable fact is hidden. It is never rendered and never editable.
  insert into public.organization_settings (
    key, value, visible, updated_by, updated_by_email, updated_at
  )
  values (
    'org.settings_initialized', '{"en":"1"}'::jsonb, true,
    v_actor, v_actor_email, now()
  )
  on conflict (key) do nothing;
end;
$$;

comment on function public.save_settings_v1(jsonb) is
  'T-048: the SOLE organization-settings write path. SECURITY DEFINER (client '
  'table write grants are revoked), pinned search_path, re-checks is_admin() '
  'OR has_capability(''settings:write''), validates the fixed key vocabulary, '
  'en/pl/uk string values and key-aware email/URL/NIP/REGON kinds, stamps '
  'updated_by + updated_at, and provisions the sentinel marker.';

-- Supabase default function ACL grants EXECUTE explicitly to anon,
-- authenticated AND service_role: revoking `public` alone does not remove
-- those. Revoke each explicitly (same trap as T-045), then grant back only
-- the caller role. service_role stays denied: this is a caller-rights admin
-- operation, not a server integration.
revoke all on function public.save_settings_v1(jsonb) from public;
revoke all on function public.save_settings_v1(jsonb) from anon;
revoke all on function public.save_settings_v1(jsonb) from authenticated;
revoke all on function public.save_settings_v1(jsonb) from service_role;
grant execute on function public.save_settings_v1(jsonb) to authenticated;


commit;
