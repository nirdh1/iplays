-- iplays studio — the child's team games in the studio, and (only if the family agrees) in the
-- private coach's calendar.
--
-- Run after 20261203110000_studio_pay_reports.sql.
-- Rollback: supabase/rollback/20261203120000_studio_trainee_games.down.sql
-- Additive only: one column with a default (off), new functions. No existing row is changed.
--
-- Families load the team's game schedule from a screenshot / PDF with the existing
-- import_team_matches() (team members, parents included). The games already reach the family
-- calendar through studio_family_team_events(). New here:
--   1. coaching_player_links.share_games (default false): the family lets this private coach see
--      the child's team game times. Until then the private coach sees nothing of the team.
--   2. studio_family_game_setup(): the caller's children's teams (to load a schedule into) and
--      each private coach with the share switch.
--      studio_set_share_games(p_business, p_player, p_on): the family turns sharing on or off.
--   3. studio_trainee_games(p_business, p_from, p_to): the coach's view: upcoming games of
--      trainees whose family shares them (time, opponent, team, venue; no roster, no score).

begin;

-- 1. the family's consent, per coach and child ------------------------------------------------
alter table public.coaching_player_links add column if not exists share_games boolean not null default false;

-- 2. family -------------------------------------------------------------------------------------
create or replace function public.studio_family_game_setup()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('team_id', x.team_id, 'team_name', x.team_name, 'first_names', x.first_names,
                                          'games_ahead', x.games_ahead) order by x.team_name)
      from (
        select t.id as team_id, t.name as team_name,
               jsonb_agg(distinct p.first_name) as first_names,
               (select count(*) from public.team_matches m where m.team_id = t.id and m.status = 'scheduled' and m.starts_at > now()) as games_ahead
        from public.player_guardians g
        join public.players p on p.id = g.player_id
        join public.player_assignments a on a.player_id = p.id and a.ended_on is null
        join public.teams t on t.id = a.team_id
        where g.user_id = auth.uid() and g.relation in ('parent', 'self') and public.is_team_member(t.id)
        group by t.id, t.name
      ) x), '[]'::jsonb),
    'coaches', coalesce((
      select jsonb_agg(jsonb_build_object('business_id', b.id, 'business_name', b.name, 'player_id', p.id,
                                          'first_name', p.first_name, 'share_games', l.share_games) order by b.name, p.first_name)
      from public.player_guardians g
      join public.players p on p.id = g.player_id
      join public.coaching_player_links l on l.player_id = p.id and l.status = 'active'
      join public.coaching_businesses b on b.id = l.business_id
      where g.user_id = auth.uid() and g.relation in ('parent', 'self')), '[]'::jsonb))
  where auth.uid() is not null
$$;

create or replace function public.studio_set_share_games(p_business uuid, p_player uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.coaching_player_links set share_games = coalesce(p_on, false)
  where business_id = p_business and player_id = p_player;
end $$;

-- 3. coach --------------------------------------------------------------------------------------
create or replace function public.studio_trainee_games(p_business uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'player_id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
      'team_name', t.name, 'opponent', m.opponent, 'home', m.home, 'starts_at', m.starts_at,
      'time_known', m.time_confirmed, 'venue', m.venue, 'canceled', m.status = 'canceled'
    ) order by m.starts_at, p.first_name), '[]'::jsonb)
  from public.coaching_player_links l
  join public.players p on p.id = l.player_id
  join public.player_assignments a on a.player_id = p.id and a.ended_on is null
  join public.teams t on t.id = a.team_id
  join public.team_matches m on m.team_id = t.id and m.status <> 'played'
  where l.business_id = p_business and l.status = 'active' and l.share_games
    and exists (select 1 from public.coaching_businesses b where b.id = p_business and b.owner_id = auth.uid())
    and m.starts_at >= p_from and m.starts_at < p_to
    and p_to <= p_from + interval '62 days'
$$;

revoke all on function public.studio_family_game_setup(), public.studio_set_share_games(uuid, uuid, boolean),
  public.studio_trainee_games(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.studio_family_game_setup(), public.studio_set_share_games(uuid, uuid, boolean),
  public.studio_trainee_games(uuid, timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';
commit;
