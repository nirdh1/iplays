-- iplays studio — "players your age": the player's weekly training rhythm next to what players
-- of the same birth year usually do.
--
-- Run after 20261203170000_studio_club_staff.sql.
-- Rollback: supabase/rollback/20261203185500_studio_peer_rhythm.down.sql
-- Additive only: one new function. No table, no row is changed.
--
-- studio_peer_rhythm(p_player) returns, for the parent or the 18+ player only:
--   * the player's own trainings per week over the last 4 weeks, and this week (Sunday to
--     Saturday, Israel time; planned items count, so the week can be planned ahead):
--       team  = the trainings of the player's teams (not canceled),
--              + the family's own calendar items of kind 'team',
--       extra = private sessions booked with a coach (not marked absent) + the player's own
--               'private' / 'training' / 'fitness' items in the family calendar.
--   * what players of the same birth year usually do: the median team and extra trainings per
--     week, and the share who add at least one extra training. Counted only over players whose
--     team holds its trainings in iPlays or who trained privately in the last 4 weeks (a team that
--     never enters trainings says nothing about its players).
--   * only when that group has at least 30 players (source 'data'). With fewer the figures are a
--     fixed recommendation, 3 team + 1 extra (source 'default'), and the screen says it is a
--     recommendation, not what others do.
--   * a band of the player's own weekly total in the group (top10 / top25 / top50), only with
--     30+ players, only for a player in the group, never a rank, names or another player's figure.
-- Effort only (trainings), never ability or body: body measurements are not read here.

begin;

create or replace function public.studio_peer_rhythm(p_player uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_year int;
  v_from timestamptz := now() - interval '28 days';
  v_week timestamptz := ((date_trunc('day', now() at time zone 'Asia/Jerusalem')
                          - make_interval(days => extract(dow from now() at time zone 'Asia/Jerusalem')::int))
                         at time zone 'Asia/Jerusalem');
  v_out jsonb;
  k_min constant int := 30;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select birth_year into v_year from public.players where id = p_player;

  with team_tr as (      -- one row per (player, team training) in the last 4 weeks and this week
    select distinct a.player_id, s.id, s.starts_at
    from public.player_assignments a
    join public.players p on p.id = a.player_id
    join public.training_sessions s on s.team_id = a.team_id
    where a.ended_on is null and not s.canceled
      and s.starts_at >= least(v_from, v_week) and s.starts_at < v_week + interval '7 days'
      and (p.id = p_player or (v_year is not null and p.birth_year = v_year))
    union
    select e.player_id, e.id, e.starts_at          -- a team training the family put in its own calendar
    from public.studio_player_events e
    join public.players p on p.id = e.player_id
    where e.deleted_at is null and e.kind = 'team'
      and e.starts_at >= least(v_from, v_week) and e.starts_at < v_week + interval '7 days'
      and (p.id = p_player or (v_year is not null and p.birth_year = v_year))
  ), extra as (
    select k.player_id, s.starts_at
    from public.coaching_bookings k
    join public.coaching_sessions s on s.id = k.session_id
    join public.players p on p.id = k.player_id
    where k.status = 'booked' and s.status = 'scheduled' and k.attendance <> 'absent'
      and s.starts_at >= least(v_from, v_week) and s.starts_at < v_week + interval '7 days'
      and (p.id = p_player or (v_year is not null and p.birth_year = v_year))
    union all
    select e.player_id, e.starts_at
    from public.studio_player_events e
    join public.players p on p.id = e.player_id
    where e.deleted_at is null and e.kind in ('private', 'training', 'fitness')
      and e.starts_at >= least(v_from, v_week) and e.starts_at < v_week + interval '7 days'
      and (p.id = p_player or (v_year is not null and p.birth_year = v_year))
  ), per as (           -- trainings per week over the 4 finished-or-current weeks
    select player_id,
           sum(t)::numeric / 4 as team_w, sum(x)::numeric / 4 as extra_w,
           sum(t + x)::numeric / 4 as total_w
    from (
      select player_id, 1 as t, 0 as x from team_tr where starts_at >= v_from and starts_at < now()
      union all
      select player_id, 0, 1 from extra where starts_at >= v_from and starts_at < now()
    ) u
    group by player_id
  ), cohort as (
    select per.*, percent_rank() over (order by total_w desc) as pr
    from per join public.players p on p.id = per.player_id
    where v_year is not null and p.birth_year = v_year
  ), agg as (
    select count(*)::int as n,
           percentile_cont(0.5) within group (order by team_w) as team_med,
           percentile_cont(0.5) within group (order by extra_w) as extra_med,
           avg(case when extra_w > 0 then 1 else 0 end) as extra_share
    from cohort
  )
  select jsonb_build_object(
    'birth_year', v_year,
    'cohort', case when agg.n >= k_min then agg.n end,
    'source', case when agg.n >= k_min then 'data' else 'default' end,
    'typical_team', case when agg.n >= k_min then round(agg.team_med)::int else 3 end,
    'typical_extra', case when agg.n >= k_min then round(agg.extra_med)::int else 1 end,
    'extra_share', case when agg.n >= k_min then round(agg.extra_share * 100)::int end,
    'mine_team', coalesce((select round(team_w, 1) from per where player_id = p_player), 0),
    'mine_extra', coalesce((select round(extra_w, 1) from per where player_id = p_player), 0),
    'week_team', (select count(*) from team_tr where player_id = p_player and starts_at >= v_week),
    'week_extra', (select count(*) from extra where player_id = p_player and starts_at >= v_week),
    'week_done', (select count(*) from team_tr where player_id = p_player and starts_at >= v_week and starts_at < now())
               + (select count(*) from extra where player_id = p_player and starts_at >= v_week and starts_at < now()),
    'band', case when agg.n >= k_min then
              (select case when c.pr < 0.10 then 'top10' when c.pr < 0.25 then 'top25' when c.pr < 0.50 then 'top50' end
               from cohort c where c.player_id = p_player and c.total_w > 0) end
  ) into v_out
  from agg;
  return v_out;
end $$;

revoke all on function public.studio_peer_rhythm(uuid) from public, anon;
grant execute on function public.studio_peer_rhythm(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
