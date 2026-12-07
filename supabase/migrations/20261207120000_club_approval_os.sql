-- iPlays — new clubs wait for the platform admin; an approved club opens Club OS (user decision 2026-12-07).
--
-- Run after 20261206210000_security_club_powers.sql.
-- Rollback: supabase/rollback/20261207120000_club_approval_os.down.sql
--
-- 1. create_club_manual(): a club opened at sign-up starts as 'pending_verification' (was 'draft')
--    with a pending club_claims row, so it appears in the Super Admin's approval list.
--    Existing manual clubs still in 'draft' move to 'pending_verification' the same way.
-- 2. admin_pending_clubs(): the list for the Super Admin (name, city, kind, IFA-registered, who opened it,
--    teams). Approve / reject with the existing set_club_status(club, 'verified' | 'suspended').
-- 3. os_pilot_enabled(): also true for an owner or admin of a VERIFIED club, so Club OS opens by itself
--    after approval. The manual pilot list (os_pilot_users) still works.

begin;

create or replace function public.create_club_manual(
  p_name text, p_city text, p_kind text default 'club', p_ifa_registered boolean default false, p_force boolean default false
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_club uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_kind not in ('club', 'academy') then
    raise exception 'invalid club kind' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_city, ''))) = 0 then
    raise exception 'city is required' using errcode = '22023';
  end if;
  if not p_force and exists (
    select 1 from clubs where archived_at is null and status <> 'suspended'
      and lower(trim(name)) = lower(trim(p_name)) and lower(trim(city)) = lower(trim(p_city))
  ) then
    raise exception 'club already exists in this city' using errcode = '23505';
  end if;
  -- every new club waits for the platform admin (Super Admin) before it gets club powers and Club OS
  insert into clubs (name, city, kind, status, ifa_registered, source, created_by)
  values (trim(p_name), trim(p_city), p_kind, 'pending_verification', coalesce(p_ifa_registered, false), 'manual', auth.uid())
  returning id into v_club;
  insert into club_claims (club_id, user_id, message) values (v_club, auth.uid(), 'נפתח בהרשמה')
  on conflict do nothing;
  insert into club_staff (club_id, user_id, role, added_by) values (v_club, auth.uid(), 'owner', auth.uid());
  if p_kind = 'academy' then
    insert into club_programs (club_id, kind, name) values (v_club, 'academy', 'אקדמיה');
  else
    insert into club_programs (club_id, kind, name) values (v_club, 'league', 'ליגה'), (v_club, 'academy', 'אקדמיה');
  end if;
  update profiles set account_types = array(select distinct unnest(account_types || array['club']))
  where id = auth.uid() and not ('club' = any(account_types));
  perform write_audit('club.create', v_club, 'club', v_club, jsonb_build_object('name', trim(p_name), 'kind', p_kind));
  return v_club;
end;
$$;


-- existing manual drafts join the approval list
insert into public.club_claims (club_id, user_id, message)
select c.id, c.created_by, 'נפתח בהרשמה' from public.clubs c
where c.status = 'draft' and c.source = 'manual' and c.archived_at is null and c.created_by is not null
on conflict do nothing;
update public.clubs set status = 'pending_verification'
where status = 'draft' and source = 'manual' and archived_at is null;

create or replace function public.admin_pending_clubs()
returns table (club_id uuid, name text, city text, kind text, ifa_registered boolean,
               opened_by text, opened_email text, teams int, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then
    raise exception 'platform admins only' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, c.city, c.kind, c.ifa_registered,
         coalesce(p.full_name, ''), coalesce(u.email::text, ''),
         (select count(*)::int from teams t where t.club_id = c.id and t.archived_at is null),
         c.created_at
  from clubs c
  left join profiles p on p.id = c.created_by
  left join auth.users u on u.id = c.created_by
  where c.status = 'pending_verification' and c.archived_at is null
  order by c.created_at;
end $$;
revoke all on function public.admin_pending_clubs() from public, anon;
grant execute on function public.admin_pending_clubs() to authenticated;

create or replace function public.os_pilot_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from os_pilot_users where user_id = auth.uid())
    or exists (select 1 from club_staff s join clubs c on c.id = s.club_id
               where s.user_id = auth.uid() and s.role in ('owner', 'admin')
                 and c.status = 'verified' and c.archived_at is null));
$$;
revoke all on function public.os_pilot_enabled() from public, anon;
grant execute on function public.os_pilot_enabled() to authenticated;

commit;
notify pgrst, 'reload schema';
