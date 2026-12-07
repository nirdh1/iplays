-- iplays security — pen test 2026-12-06: a brand-new club gets no power over other people's data.
--
-- Rollback: supabase/rollback/20261206210000_security_club_powers.down.sql
-- Changes two functions and some permissions. No row is changed or deleted.
--
-- Found on a local copy (Supabase grants emulated):
--   1. Anyone can create a club (create_club makes them its owner, status 'draft'), then
--      adopt_team() any team that has no staff and no club - most imported IFA teams - and
--      gets full staff rights on it: children's names, contacts, medical clearances,
--      absences, trainings, charges (can(team,'medical',3) = true).
--      Fix: adopting a team needs a club verified by the platform admin, or a platform admin.
--   2. set_venue_location() treated an admin of ANY club as 'admin', so the same new club
--      could move the map pin of any venue name for every team that plays there.
--      Fix: 'admin' = platform admin, or admin of a club whose own team plays at that venue.
--   3. Two internal helpers were callable through the API by anyone: player_team_ids(),
--      player_in_club(). They are only used inside other functions. Revoked.

begin;

create or replace function public.adopt_team(p_team uuid, p_club uuid, p_program uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_club_admin(p_club) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- a club someone just opened cannot take over existing teams until iPlays verifies it
  if not is_platform_admin() and not exists (select 1 from clubs where id = p_club and status = 'verified') then
    raise exception 'club not verified yet' using errcode = '42501';
  end if;
  if not exists (select 1 from teams where id = p_team and archived_at is null and club_id is null) then
    raise exception 'team not found' using errcode = 'P0002';
  end if;
  if team_has_staff(p_team) then
    raise exception 'team already has staff' using errcode = '42501';
  end if;
  if p_program is not null and not exists (select 1 from club_programs where id = p_program and club_id = p_club) then
    raise exception 'program not in this club' using errcode = '22023';
  end if;
  update teams set club_id = p_club, program_id = p_program where id = p_team;
  perform write_audit('team.adopt', p_club, 'team', p_team, '{}'::jsonb);
end;
$$;

create or replace function public.set_venue_location(p_name text, p_address text,
  p_lat double precision default null, p_lng double precision default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_role text;
  cur venue_locations%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if char_length(v_name) = 0 or (char_length(trim(coalesce(p_address, ''))) = 0 and p_lat is null) then
    raise exception 'venue name and an address or a map point are required' using errcode = '22023';
  end if;
  v_role := case
    when is_platform_admin() then 'admin'
    -- a club admin, only for a venue where one of that club's own teams plays
    when exists (select 1 from team_matches tm join teams t on t.id = tm.team_id
                 where v_name in (tm.venue, tm.venue_hint) and t.club_id is not null and is_club_admin(t.club_id)) then 'admin'
    when exists (select 1 from team_matches tm where v_name in (tm.venue, tm.venue_hint) and can(tm.team_id, 'matches', 2)) then 'staff'
    when exists (select 1 from team_matches tm where v_name in (tm.venue, tm.venue_hint) and is_team_member(tm.team_id)) then 'parent'
  end;
  if v_role is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into cur from venue_locations where name = v_name;
  if found and v_role = 'parent' and cur.set_by_role <> 'parent' then
    raise exception 'set by the team staff; ask the coach to change it' using errcode = '42501';
  end if;
  insert into venue_locations (name, address, lat, lng, set_by_role, updated_by)
  values (v_name, trim(coalesce(p_address, '')), p_lat, p_lng, v_role, auth.uid())
  on conflict (name) do update set address = excluded.address, lat = excluded.lat, lng = excluded.lng,
    set_by_role = excluded.set_by_role, updated_by = excluded.updated_by, updated_at = now();
  insert into venue_location_history (name, old_address, new_address, lat, lng, set_by_role, changed_by)
  values (v_name, cur.address, trim(coalesce(p_address, '')), p_lat, p_lng, v_role, auth.uid());
  return v_role;
end;
$$;

revoke all on function public.player_team_ids(uuid) from public, anon, authenticated;
revoke all on function public.player_in_club(uuid, uuid) from public, anon, authenticated;

commit;
