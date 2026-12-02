-- Tests for 20261203120000_studio_trainee_games.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u::text, true);
$$;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
create or replace function pg_temp.expect_error(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if position(p_msg in sqlerrm) = 0 then raise exception 'expected "%" got "%"', p_msg, sqlerrm; end if;
    return;
  end;
  raise exception 'expected error "%" for: %', p_msg, p_sql;
end $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text), pg_temp.expect_error(text, text) to authenticated;
-- a1 parent of p1 (team member), a2 parent of p2 (other team), c1 private coach of both, c2 another coach
insert into auth.users (id, email) values
  ('f9000000-0000-4000-8000-0000000000a1', 'tg-parent@test.invalid'),
  ('f9000000-0000-4000-8000-0000000000a2', 'tg-parent2@test.invalid'),
  ('f9000000-0000-4000-8000-0000000000c1', 'tg-coach@test.invalid'),
  ('f9000000-0000-4000-8000-0000000000c2', 'tg-coach2@test.invalid');
insert into teams (id, name, created_by) values
  ('f9000000-0000-4000-8000-0000000000e1', 'הפועל', 'f9000000-0000-4000-8000-0000000000a1'),
  ('f9000000-0000-4000-8000-0000000000e2', 'מכבי', 'f9000000-0000-4000-8000-0000000000a2');
insert into players (id, first_name, last_name, birth_year) values
  ('f9000000-0000-4000-8000-000000000001', 'נועם', 'ל', 2014),
  ('f9000000-0000-4000-8000-000000000002', 'יעל', 'כ', 2014);
insert into player_guardians (player_id, user_id, relation) values
  ('f9000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-0000000000a1', 'parent'),
  ('f9000000-0000-4000-8000-000000000002', 'f9000000-0000-4000-8000-0000000000a2', 'parent');
insert into player_assignments (player_id, team_id, is_primary) values
  ('f9000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-0000000000e1', true),
  ('f9000000-0000-4000-8000-000000000002', 'f9000000-0000-4000-8000-0000000000e2', true);
insert into team_members (team_id, user_id, role) values
  ('f9000000-0000-4000-8000-0000000000e1', 'f9000000-0000-4000-8000-0000000000a1', 'parent'),
  ('f9000000-0000-4000-8000-0000000000e2', 'f9000000-0000-4000-8000-0000000000a2', 'parent');
insert into coaching_businesses (id, owner_id, name) values
  ('f9000000-0000-4000-8000-0000000000b1', 'f9000000-0000-4000-8000-0000000000c1', 'דני'),
  ('f9000000-0000-4000-8000-0000000000b2', 'f9000000-0000-4000-8000-0000000000c2', 'אחר');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('f9000000-0000-4000-8000-0000000000b1', 'f9000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-0000000000c1'),
  ('f9000000-0000-4000-8000-0000000000b1', 'f9000000-0000-4000-8000-000000000002', 'f9000000-0000-4000-8000-0000000000c1');
insert into team_matches (team_id, starts_at, opponent) values
  ('f9000000-0000-4000-8000-0000000000e2', now() + interval '2 days', 'בני יהודה');

set local role authenticated;
-- the parent loads the team's schedule (existing import) and sees the games in the studio calendar
select pg_temp.as_user('f9000000-0000-4000-8000-0000000000a1');
select import_team_matches('f9000000-0000-4000-8000-0000000000e1', jsonb_build_array(
  jsonb_build_object('starts_at', now() + interval '3 days', 'time_known', true, 'opponent', 'הכח', 'home', true, 'venue', 'רמת גן', 'competition', 'league', 'note', ''),
  jsonb_build_object('starts_at', now() + interval '10 days', 'time_known', false, 'opponent', 'שמשון', 'home', false, 'venue', '', 'competition', 'league', 'note', '')));
select pg_temp.check((select count(*) from jsonb_array_elements(studio_family_team_events(21)) e where e ->> 'kind' = 'match') = 2, 'imported games in the family calendar');
select pg_temp.check(studio_family_game_setup() -> 'teams' -> 0 ->> 'team_name' = 'הפועל'
  and (studio_family_game_setup() -> 'teams' -> 0 ->> 'games_ahead')::int = 2, 'setup: my team with 2 games');
select pg_temp.check(jsonb_array_length(studio_family_game_setup() -> 'coaches') = 1
  and not (studio_family_game_setup() -> 'coaches' -> 0 ->> 'share_games')::boolean, 'setup: one coach, not shared');

-- the coach sees nothing until the family shares
select pg_temp.as_user('f9000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '30 days') = '[]'::jsonb, 'nothing before consent');
select pg_temp.as_user('f9000000-0000-4000-8000-0000000000a1');
select studio_set_share_games('f9000000-0000-4000-8000-0000000000b1', 'f9000000-0000-4000-8000-000000000001', true);
select pg_temp.expect_error($$select studio_set_share_games('f9000000-0000-4000-8000-0000000000b1', 'f9000000-0000-4000-8000-000000000002', true)$$, 'not authorized');
select pg_temp.expect_error($$select studio_set_share_games('f9000000-0000-4000-8000-0000000000b2', 'f9000000-0000-4000-8000-000000000001', true)$$, 'not authorized');
select pg_temp.as_user('f9000000-0000-4000-8000-0000000000c1');
select pg_temp.check(jsonb_array_length(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '30 days')) = 2, 'shared child: two games');
select pg_temp.check(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '30 days') -> 0 ->> 'opponent' = 'הכח', 'first game');
select pg_temp.check(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '5 days') -> 1 is null, 'range respected');
select pg_temp.check(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '90 days') = '[]'::jsonb, 'range capped');
-- the other child's games (not shared) never show
select pg_temp.check(not exists (select 1 from jsonb_array_elements(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '30 days')) e
  where e ->> 'opponent' = 'בני יהודה'), 'unshared child hidden');
-- another coach sees nothing
select pg_temp.as_user('f9000000-0000-4000-8000-0000000000c2');
select pg_temp.check(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '30 days') = '[]'::jsonb, 'other coach: nothing');
-- turning it off hides again; an ended link hides too
select pg_temp.as_user('f9000000-0000-4000-8000-0000000000a1');
select studio_set_share_games('f9000000-0000-4000-8000-0000000000b1', 'f9000000-0000-4000-8000-000000000001', false);
select pg_temp.as_user('f9000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '30 days') = '[]'::jsonb, 'off again');
reset role;
update coaching_player_links set share_games = true, status = 'ended', ended_at = now() where player_id = 'f9000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.check(studio_trainee_games('f9000000-0000-4000-8000-0000000000b1', now(), now() + interval '30 days') = '[]'::jsonb, 'ended link hidden');
-- no direct client access to the links table
select pg_temp.expect_error($$update coaching_player_links set share_games = true$$, 'permission denied');
rollback;
