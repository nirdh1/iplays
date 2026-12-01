-- Tests for 20261201120000_studio_team_schedule.sql (run by supabase/tests/run_all.sh).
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

-- a1 parent of p1 (team t1 member); a2 parent of p2 (same team but not a member yet); team coach c1
insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-0000000000a1', 'sched-parent@test.invalid'),
  ('f1000000-0000-4000-8000-0000000000a2', 'sched-parent2@test.invalid'),
  ('f1000000-0000-4000-8000-0000000000c1', 'sched-coach@test.invalid');
insert into teams (id, name, created_by) values ('f1000000-0000-4000-8000-0000000000e1', 'הפועל', 'f1000000-0000-4000-8000-0000000000c1');
insert into players (id, first_name, last_name, birth_year) values
  ('f1000000-0000-4000-8000-000000000001', 'A', 'B', 2014),
  ('f1000000-0000-4000-8000-000000000002', 'C', 'D', 2014);
insert into player_guardians (player_id, user_id, relation) values
  ('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-0000000000a1', 'parent'),
  ('f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-0000000000a2', 'parent');
insert into player_assignments (player_id, team_id, is_primary) values
  ('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-0000000000e1', true),
  ('f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-0000000000e1', true);
insert into team_matches (id, team_id, starts_at, opponent) values
  ('f1000000-0000-4000-8000-0000000000d1', 'f1000000-0000-4000-8000-0000000000e1', now() + interval '3 days', 'מכבי');
insert into training_sessions (id, team_id, starts_at) values
  ('f1000000-0000-4000-8000-0000000000d2', 'f1000000-0000-4000-8000-0000000000e1', now() + interval '1 day'),
  ('f1000000-0000-4000-8000-0000000000d3', 'f1000000-0000-4000-8000-0000000000e1', now() + interval '40 days');
insert into team_members (team_id, user_id, role) values
  ('f1000000-0000-4000-8000-0000000000e1', 'f1000000-0000-4000-8000-0000000000a1', 'parent'),
  ('f1000000-0000-4000-8000-0000000000e1', 'f1000000-0000-4000-8000-0000000000c1', 'coach');

set local role authenticated;
select pg_temp.as_user('f1000000-0000-4000-8000-0000000000a1');
select pg_temp.check(jsonb_array_length(studio_family_team_events(21)) = 2, 'training + game within 21 days');
select pg_temp.check(not (studio_family_team_events(21)->0->>'absent')::boolean, 'coming by default');
-- not coming to the training, then to the game
select pg_temp.check(studio_set_team_attendance('f1000000-0000-4000-8000-000000000001', 'training', 'f1000000-0000-4000-8000-0000000000d2', false) = 'ok', 'absent training');
select pg_temp.check(studio_set_team_attendance('f1000000-0000-4000-8000-000000000001', 'training', 'f1000000-0000-4000-8000-0000000000d2', false) = 'ok', 'idempotent');
select studio_set_team_attendance('f1000000-0000-4000-8000-000000000001', 'match', 'f1000000-0000-4000-8000-0000000000d1', false);
select pg_temp.check((select count(*) from jsonb_array_elements(studio_family_team_events(21)) e where (e->>'absent')::boolean) = 2, 'both absent');
-- the team coach sees the same absence rows
select pg_temp.as_user('f1000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from player_absences where player_id = 'f1000000-0000-4000-8000-000000000001') = 2, 'coach sees absences');
-- back to coming
select pg_temp.as_user('f1000000-0000-4000-8000-0000000000a1');
select pg_temp.check(studio_set_team_attendance('f1000000-0000-4000-8000-000000000001', 'training', 'f1000000-0000-4000-8000-0000000000d2', true) = 'ok', 'coming again');
select pg_temp.check((select count(*) from jsonb_array_elements(studio_family_team_events(21)) e where (e->>'absent')::boolean) = 1, 'one absent left');
-- a vacation range is not removed by "coming"
insert into player_absences (player_id, kind, from_date, to_date, reason, reported_by)
values ('f1000000-0000-4000-8000-000000000001', 'absent', current_date, current_date + 5, 'vacation', 'f1000000-0000-4000-8000-0000000000a1');
select pg_temp.check(studio_set_team_attendance('f1000000-0000-4000-8000-000000000001', 'training', 'f1000000-0000-4000-8000-0000000000d2', true) = 'range', 'range kept');
-- another parent cannot report for this child; a non-member parent sees no team events
select pg_temp.as_user('f1000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select studio_set_team_attendance('f1000000-0000-4000-8000-000000000001', 'training', 'f1000000-0000-4000-8000-0000000000d2', false)$$, 'not authorized');
select pg_temp.expect_error($$select studio_set_team_attendance('f1000000-0000-4000-8000-000000000002', 'training', 'f1000000-0000-4000-8000-0000000000d2', false)$$, 'not in this team');
select pg_temp.check(jsonb_array_length(studio_family_team_events(21)) = 0, 'not a member: nothing');
reset role;
rollback;
