-- iPlays Studio, pro redesign: what the new coach / family / player screens read.
-- Rollback: supabase/rollback/20261130200000_studio_pro.down.sql
--
-- Additive only. No data is changed or deleted.
--   1. coaching_businesses.sport: the coach's sport (picked in the 1-minute setup).
--   2. studio_roster(): the coach's active trainees with shirt number, position, birth year.
--   3. studio_children(): the family's children with shirt number and position.
--   4. studio_set_player_card(): a parent (or an 18+ player) sets position, and the
--      shirt number of a child with no team (a team's number stays the team's).
--   5. studio_player_summary(): attended / past sessions and the current streak.
--   6. studio_cohort_bands(): for each of the child's measurements, the band in their
--      birth year (top 10% / top 25% / top half) among ALL players measured the same way.
--      Only a band is returned, never names, ranks or other players' values, and only
--      when at least 30 players were measured. Body measurements are never compared.
--   7. studio_team_private_count(): how many teammates trained privately in the last
--      14 days. Only a number, only when the team has 10+ players and the count is 3+.

begin;

alter table public.coaching_businesses
  add column if not exists sport text not null default 'football';
alter table public.coaching_businesses drop constraint if exists coaching_businesses_sport_check;
alter table public.coaching_businesses add constraint coaching_businesses_sport_check
  check (sport in ('football', 'basketball', 'tennis', 'swimming', 'athletics', 'other'));

create or replace function public.studio_roster(p_business uuid)
returns table (player_id uuid, first_name text, last_name text, shirt_number int, "position" text, birth_year int)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name::text, p.last_name::text, p.shirt_number, p.position::text, p.birth_year
  from public.coaching_player_links l
  join public.players p on p.id = l.player_id
  join public.coaching_businesses b on b.id = l.business_id
  where b.id = p_business and b.owner_id = auth.uid() and l.status = 'active'
  order by p.first_name, p.last_name
$$;

create or replace function public.studio_children()
returns table (player_id uuid, first_name text, last_name text, birth_year int, shirt_number int,
               "position" text, team_names text[], is_self boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name::text, p.last_name::text, p.birth_year, p.shirt_number, p.position::text,
         coalesce(array_agg(t.name::text order by a.is_primary desc, t.name) filter (where t.id is not null), '{}'),
         g.relation = 'self'
  from public.player_guardians g
  join public.players p on p.id = g.player_id
  left join public.player_assignments a on a.player_id = p.id and a.ended_on is null
  left join public.teams t on t.id = a.team_id
  where g.user_id = auth.uid() and g.relation in ('parent', 'self')
  group by p.id, p.first_name, p.last_name, p.birth_year, p.shirt_number, p.position, g.relation
  order by g.relation = 'self' desc, p.first_name
$$;

create or replace function public.studio_set_player_card(p_player uuid, p_number int, p_position text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_team uuid;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_number is not null and p_number not between 0 and 99 then raise exception 'invalid number'; end if;
  if char_length(coalesce(p_position, '')) > 30 then raise exception 'position too long'; end if;
  select team_id into v_team from public.players where id = p_player for update;
  update public.players
     set position = coalesce(trim(p_position), ''),
         shirt_number = case when v_team is null then p_number else shirt_number end
   where id = p_player;
end $$;

create or replace function public.studio_player_summary(p_player uuid)
returns table (attended int, past_sessions int, streak int)
language plpgsql stable security definer set search_path = '' as $$
declare r record; v_att int := 0; v_past int := 0; v_streak int := 0; v_counting boolean := true;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  for r in
    select k.attendance
    from public.coaching_bookings k
    join public.coaching_sessions s on s.id = k.session_id
    where k.player_id = p_player and k.status = 'booked' and s.status = 'scheduled' and s.ends_at < now()
      and k.attendance <> 'pending'
    order by s.starts_at desc
  loop
    v_past := v_past + 1;
    if r.attendance in ('present', 'late') then
      v_att := v_att + 1;
      if v_counting then v_streak := v_streak + 1; end if;
    else
      v_counting := false;
    end if;
  end loop;
  return query select v_att, v_past, v_streak;
end $$;

create or replace function public.studio_cohort_bands(p_player uuid)
returns table (title text, unit text, band text, cohort int)
language plpgsql stable security definer set search_path = '' as $$
declare v_year int;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select birth_year into v_year from public.players where id = p_player;
  if v_year is null then return; end if;
  return query
  with m as (
    select d.player_id, lower(trim(d.title)) as t, lower(trim(d.unit)) as u, d.measured_value as v
    from public.coaching_development d
    join public.players p on p.id = d.player_id
    where d.kind = 'measurement' and d.visibility = 'family' and p.birth_year = v_year
      and d.title !~* '(גובה|משקל|bmi|היקף|שומן|weight|height|body)'
  ), lower_better as (
    select distinct t, u, (u ~* '^(s|sec|שנ)') as lb from m
  ), best as (
    select m.t, m.u, m.player_id,
           case when lb.lb then min(m.v) else max(m.v) end as v
    from m join lower_better lb using (t, u)
    group by m.t, m.u, m.player_id, lb.lb
  ), ranked as (
    select b.*, count(*) over (partition by b.t, b.u) as n,
           percent_rank() over (partition by b.t, b.u order by case when lb.lb then b.v else -b.v end) as pr
    from best b join lower_better lb using (t, u)
  )
  select (select d.title from public.coaching_development d where d.player_id = p_player and lower(trim(d.title)) = r.t
          and d.kind = 'measurement' order by d.recorded_at desc limit 1)::text,
         (select d.unit from public.coaching_development d where d.player_id = p_player and lower(trim(d.unit)) = r.u
          and d.kind = 'measurement' order by d.recorded_at desc limit 1)::text,
         case when r.pr < 0.10 then 'top10' when r.pr < 0.25 then 'top25' when r.pr < 0.50 then 'top50' else 'progress' end,
         r.n::int
  from ranked r
  where r.player_id = p_player and r.n >= 30;
end $$;

create or replace function public.studio_team_private_count(p_player uuid)
returns int language plpgsql stable security definer set search_path = '' as $$
declare v_team uuid; v_size int; v_count int;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select team_id into v_team from public.player_assignments
   where player_id = p_player and ended_on is null order by is_primary desc, started_on desc limit 1;
  if v_team is null then return null; end if;
  select count(*) into v_size from public.player_assignments where team_id = v_team and ended_on is null;
  if v_size < 10 then return null; end if;
  select count(distinct a.player_id) into v_count
  from public.player_assignments a
  join public.coaching_bookings k on k.player_id = a.player_id and k.status = 'booked'
  join public.coaching_sessions s on s.id = k.session_id and s.status = 'scheduled'
  where a.team_id = v_team and a.ended_on is null and a.player_id <> p_player
    and s.starts_at > now() - interval '14 days' and s.starts_at < now();
  if v_count < 3 then return null; end if;
  return v_count;
end $$;

revoke all on function public.studio_roster(uuid), public.studio_children(), public.studio_set_player_card(uuid, int, text),
  public.studio_player_summary(uuid), public.studio_cohort_bands(uuid), public.studio_team_private_count(uuid) from public, anon;
grant execute on function public.studio_roster(uuid), public.studio_children(), public.studio_set_player_card(uuid, int, text),
  public.studio_player_summary(uuid), public.studio_cohort_bands(uuid), public.studio_team_private_count(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
