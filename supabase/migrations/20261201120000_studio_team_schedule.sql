-- iplays studio — one schedule for the player: team trainings and games next to
-- private sessions.
--
-- Run after 20261201100000_studio_profile.sql.
-- Rollback: supabase/rollback/20261201120000_studio_team_schedule.down.sql
-- Additive only: two functions. Absence rows are the same player_absences rows the
-- team app uses, so the team's coach sees "not coming" exactly as before.
--
--   1. studio_family_team_events(p_days): the team trainings and games of all the
--      caller's children (parent or 18+ self), only in teams the caller is a member
--      of (the same rule as the team calendar), with "not coming" status and a
--      carpool summary. Private sessions stay in parent_coaching_sessions(): the
--      team coach never sees private sessions and the private coach never sees
--      team events through these functions.
--   2. studio_set_team_attendance(): coming / not coming to one team training or
--      game. "Not coming" adds a one-day absence for that event (a training by its
--      id, a game by its date and applies_to 'match'). "Coming" removes only the
--      one-day absences this function's shape creates for that event; longer
--      ranges (a vacation) are left alone and reported back.

begin;

create or replace function public.studio_family_team_events(p_days int default 21)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.e order by x.starts_at, x.first_name), '[]'::jsonb)
  from (
    select ev.starts_at, p.first_name, jsonb_build_object(
             'kind', ev.kind, 'id', ev.id, 'player_id', p.id, 'first_name', p.first_name,
             'team_id', t.id, 'team_name', t.name, 'title', ev.title, 'starts_at', ev.starts_at,
             'minutes', ev.minutes, 'venue', ev.venue, 'canceled', ev.canceled,
             'absent', exists (select 1 from public.absence_at(p.id, ev.kind, ev.id, (ev.starts_at at time zone 'Asia/Jerusalem')::date)
                               where kind = 'absent'),
             'drivers', (select count(*) from public.rides r
                         where r.session_id is not distinct from ev.sid and r.match_id is not distinct from ev.mid),
             'free_seats', (select coalesce(sum(r.seats - (select count(*) from public.ride_passengers rp where rp.ride_id = r.id)), 0)
                            from public.rides r where r.session_id is not distinct from ev.sid and r.match_id is not distinct from ev.mid),
             'needs', (select count(*) from public.ride_needs n
                       where n.session_id is not distinct from ev.sid and n.match_id is not distinct from ev.mid),
             'seated', exists (select 1 from public.rides r join public.ride_passengers rp on rp.ride_id = r.id
                               where rp.player_id = p.id and r.session_id is not distinct from ev.sid and r.match_id is not distinct from ev.mid),
             'needs_ride', exists (select 1 from public.ride_needs n where n.player_id = p.id
                                     and n.session_id is not distinct from ev.sid and n.match_id is not distinct from ev.mid)
           ) as e
    from public.player_guardians g
    join public.players p on p.id = g.player_id
    join public.player_assignments a on a.player_id = p.id and a.ended_on is null
    join public.teams t on t.id = a.team_id
    join (
      select 'training'::text as kind, s.id, s.team_id, s.title::text as title, s.starts_at, s.duration_min as minutes,
             s.location::text as venue, s.canceled, s.id as sid, null::uuid as mid
      from public.training_sessions s
      union all
      select 'match', m.id, m.team_id, ('משחק מול ' || m.opponent)::text, m.starts_at, 90, m.venue::text,
             m.status = 'canceled', null, m.id
      from public.team_matches m
      where m.status <> 'played'
    ) ev on ev.team_id = t.id
    where g.user_id = auth.uid() and g.relation in ('parent', 'self')
      and public.is_team_member(t.id)
      and ev.starts_at between now() - interval '3 hours'
                           and now() + make_interval(days => least(greatest(coalesce(p_days, 21), 1), 60))
  ) x
$$;

create or replace function public.studio_set_team_attendance(p_player uuid, p_kind text, p_event uuid, p_coming boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_team uuid;
  v_day date;
  v_canceled boolean;
  v_left int;
begin
  if auth.uid() is null or not (public.is_player_parent_or_self(p_player) or public.family_can(p_player, 'report')) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_kind not in ('training', 'match') then raise exception 'unknown event kind' using errcode = '22023'; end if;
  select e.team_id, e.on_date, e.canceled into v_team, v_day, v_canceled from public.event_team_and_date(p_kind, p_event) e;
  if v_team is null then raise exception 'event not found' using errcode = 'P0002'; end if;
  if not public.is_team_member(v_team)
     or not exists (select 1 from public.player_assignments a where a.player_id = p_player and a.team_id = v_team and a.ended_on is null) then
    raise exception 'not in this team' using errcode = '42501';
  end if;
  if v_canceled then raise exception 'event canceled'; end if;

  if p_coming then
    delete from public.player_absences x
    where x.player_id = p_player
      and ((p_kind = 'training' and x.session_id = p_event)
           or (x.session_id is null and x.from_date = v_day and x.to_date = v_day and x.applies_to = p_kind));
    select count(*) into v_left from public.absence_at(p_player, p_kind, p_event, v_day) where kind = 'absent';
    return case when v_left > 0 then 'range' else 'ok' end;
  end if;

  if exists (select 1 from public.absence_at(p_player, p_kind, p_event, v_day) where kind = 'absent') then
    return 'ok';
  end if;
  insert into public.player_absences (player_id, kind, from_date, to_date, session_id, reason, note, applies_to, reported_by)
  values (p_player, 'absent', v_day, v_day, case when p_kind = 'training' then p_event end, 'other', '',
          case when p_kind = 'training' then 'all' else 'match' end, auth.uid());
  return 'ok';
end $$;

revoke all on function public.studio_family_team_events(int), public.studio_set_team_attendance(uuid, text, uuid, boolean) from public, anon;
grant execute on function public.studio_family_team_events(int), public.studio_set_team_attendance(uuid, text, uuid, boolean) to authenticated;

commit;
