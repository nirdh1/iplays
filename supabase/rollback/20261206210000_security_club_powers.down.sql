-- Rollback of 20261206210000_security_club_powers.sql (REOPENS the holes; only if the fix breaks something).
begin;
CREATE OR REPLACE FUNCTION public.adopt_team(p_team uuid, p_club uuid, p_program uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not is_club_admin(p_club) then
    raise exception 'not allowed' using errcode = '42501';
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
$function$

;
CREATE OR REPLACE FUNCTION public.set_venue_location(p_name text, p_address text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    when is_platform_admin() or exists (select 1 from clubs c where is_club_admin(c.id)) then 'admin'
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
$function$

;
grant execute on function public.player_team_ids(uuid) to anon, authenticated;
grant execute on function public.player_in_club(uuid, uuid) to anon, authenticated;
commit;
