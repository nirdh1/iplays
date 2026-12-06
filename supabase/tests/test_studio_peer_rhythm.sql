-- Tests for 20261203185500_studio_peer_rhythm.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u::text, true);
$$;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text) to authenticated;
create or replace function pg_temp.pid(i int) returns uuid language sql immutable as $$
  select ('fe000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid
$$;
grant execute on function pg_temp.pid(int) to authenticated;
-- a1 = parent of player 1 (born 2013), a2 = parent of player 99 (born 2005, alone), c1 = coach, e1 = stranger
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000000a1', 'pr-parent@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000a2', 'pr-parent2@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000c1', 'pr-coach@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000e1', 'pr-stranger@test.invalid');
-- team e1 enters 3 trainings a week (12 in the last 4 weeks, one canceled extra); team e2 enters none
insert into teams (id, name, created_by) values
  ('fe000000-0000-4000-8000-0000000000e1', 'א', 'fe000000-0000-4000-8000-0000000000c1'),
  ('fe000000-0000-4000-8000-0000000000e2', 'ב', 'fe000000-0000-4000-8000-0000000000c1');
insert into training_sessions (team_id, starts_at)
  select 'fe000000-0000-4000-8000-0000000000e1', now() - make_interval(days => d) - interval '2 hours'
  from generate_series(1, 26, 2) d where d <> 25;              -- 12 past trainings, all inside 28 days
insert into training_sessions (team_id, starts_at, canceled)
  values ('fe000000-0000-4000-8000-0000000000e1', now() - interval '3 days', true);
-- 35 players born 2013 in team e1, 5 more born 2013 in the silent team e2, player 99 born 2005
insert into players (id, first_name, last_name, birth_year)
  select pg_temp.pid(i), 'שחקן' || i, 'ב', 2013 from generate_series(1, 40) i;
insert into players (id, first_name, last_name, birth_year) values (pg_temp.pid(99), 'בודד', 'ג', 2005);
insert into player_assignments (player_id, team_id, is_primary)
  select pg_temp.pid(i), 'fe000000-0000-4000-8000-0000000000e1', true from generate_series(1, 35) i;
insert into player_assignments (player_id, team_id, is_primary)
  select pg_temp.pid(i), 'fe000000-0000-4000-8000-0000000000e2', true from generate_series(36, 40) i;
insert into player_guardians (player_id, user_id, relation) values
  (pg_temp.pid(1), 'fe000000-0000-4000-8000-0000000000a1', 'parent'),
  (pg_temp.pid(99), 'fe000000-0000-4000-8000-0000000000a2', 'parent');
-- private: players 2..11 one a week (4 sessions); player 1 two a week (8); an absent one does not count
insert into coaching_businesses (id, owner_id, name) values
  ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000c1', 'מאמן');
insert into coaching_player_links (business_id, player_id, approved_by)
  select 'fe000000-0000-4000-8000-0000000000b1', pg_temp.pid(i), 'fe000000-0000-4000-8000-0000000000c1' from generate_series(1, 11) i;
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity)
  select pg_temp.pid(1000 + d), 'fe000000-0000-4000-8000-0000000000b1', 'פרטי',
         now() - make_interval(days => d * 3), now() - make_interval(days => d * 3) + interval '1 hour', 'מגרש', 20
  from generate_series(1, 9) d;
insert into coaching_bookings (session_id, business_id, player_id)
  select pg_temp.pid(1000 + d), 'fe000000-0000-4000-8000-0000000000b1', pg_temp.pid(i)
  from generate_series(2, 11) i, generate_series(1, 4) d;
insert into coaching_bookings (session_id, business_id, player_id)
  select pg_temp.pid(1000 + d), 'fe000000-0000-4000-8000-0000000000b1', pg_temp.pid(1) from generate_series(1, 8) d;
insert into coaching_bookings (session_id, business_id, player_id, attendance)
  values (pg_temp.pid(1009), 'fe000000-0000-4000-8000-0000000000b1', pg_temp.pid(1), 'absent');
-- player 1's own calendar: one gym item counts, a 'game' item does not, a removed item does not
insert into studio_player_events (player_id, kind, title, starts_at, ends_at, deleted_at) values
  (pg_temp.pid(1), 'fitness', 'חדר כושר', now() - interval '5 days', now() - interval '5 days' + interval '1 hour', null),
  (pg_temp.pid(1), 'game', 'משחק שכונה', now() - interval '6 days', now() - interval '6 days' + interval '1 hour', null),
  (pg_temp.pid(99), 'team', 'אימון קבוצה', now() - interval '4 days', now() - interval '4 days' + interval '1 hour', null),
  (pg_temp.pid(99), 'private', 'אימון פרטי', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', null),
  (pg_temp.pid(1), 'training', 'נמחק', now() - interval '7 days', now() - interval '7 days' + interval '1 hour', now());

set local role authenticated;

-- the parent of player 1: real figures from 35 players (team e2 enters no trainings, so its 5 are left out)
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000a1');
do $$
declare r jsonb := public.studio_peer_rhythm(pg_temp.pid(1));
begin
  perform pg_temp.check(r ->> 'source' = 'data', 'source data: ' || r::text);
  perform pg_temp.check((r ->> 'cohort')::int = 35, 'cohort 35: ' || r::text);
  perform pg_temp.check((r ->> 'typical_team')::int = 3, 'typical team 3: ' || r::text);
  perform pg_temp.check((r ->> 'typical_extra')::int = 0, 'typical extra 0 (most do none): ' || r::text);
  perform pg_temp.check((r ->> 'extra_share')::int = 31, '11 of 35 add extra = 31%: ' || r::text);
  perform pg_temp.check((r ->> 'mine_team')::numeric = 3, 'mine team 3: ' || r::text);
  perform pg_temp.check((r ->> 'mine_extra')::numeric = 2.3, 'mine extra (8 private + 1 gym)/4 = 2.3: ' || r::text);
  perform pg_temp.check(r ->> 'band' = 'top10', 'player 1 trains most = top10: ' || r::text);
  perform pg_temp.check(r::text !~ 'שחקן', 'no names in the answer');
end $$;

-- player 99 is alone in 2005: a fixed recommendation, no cohort, no band
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000a2');
do $$
declare r jsonb := public.studio_peer_rhythm(pg_temp.pid(99));
begin
  perform pg_temp.check(r ->> 'source' = 'default', 'default source: ' || r::text);
  perform pg_temp.check(r -> 'cohort' = 'null'::jsonb and r -> 'extra_share' = 'null'::jsonb and r -> 'band' = 'null'::jsonb, 'nothing about others: ' || r::text);
  perform pg_temp.check((r ->> 'typical_team')::int = 3 and (r ->> 'typical_extra')::int = 1, '3 + 1 recommendation: ' || r::text);
  perform pg_temp.check((r ->> 'mine_team')::numeric = 0.3 and (r ->> 'mine_extra')::numeric = 0.3, 'own team + private items count (1/4 each): ' || r::text);
end $$;

-- another family's child, a stranger and the coach are refused
do $$ begin
  perform public.studio_peer_rhythm(pg_temp.pid(1));
  raise exception 'FAILED: parent of 99 read player 1';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000e1');
do $$ begin
  perform public.studio_peer_rhythm(pg_temp.pid(1));
  raise exception 'FAILED: stranger read player 1';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c1');
do $$ begin
  perform public.studio_peer_rhythm(pg_temp.pid(2));
  raise exception 'FAILED: coach read the rhythm';
exception when insufficient_privilege then null; end $$;

reset role;
rollback;
