-- Tests for 20261209100000_parent_join_no_approval.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000002c0', 'pj-coach@test.invalid'),
  ('fe000000-0000-4000-8000-0000000002a1', 'pj-parent1@test.invalid'),
  ('fe000000-0000-4000-8000-0000000002a2', 'pj-parent2@test.invalid'),
  ('fe000000-0000-4000-8000-0000000002a3', 'pj-stranger@test.invalid');
insert into teams (id, name, club, sport, created_by) values
  ('fe000000-0000-4000-8000-0000000002f1', 'קבוצת בדיקה', 'בדיקה', 'football', 'fe000000-0000-4000-8000-0000000002c0');
insert into team_members (team_id, user_id, role) values ('fe000000-0000-4000-8000-0000000002f1', 'fe000000-0000-4000-8000-0000000002c0', 'coach');
select pg_temp.check(team_has_staff('fe000000-0000-4000-8000-0000000002f1'), 'team has staff');

-- 1. a parent with a new child joins a staffed team at once
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a1', true);
select set_config('t.r1', request_join('fe000000-0000-4000-8000-0000000002f1', null, 'נועה', 'בדיקה', 2016, '', 'parent', true)::text, true);
reset role;
select pg_temp.check((select status from join_requests where id = current_setting('t.r1')::uuid) = 'approved', 'parent approved at once');
select pg_temp.check(exists (select 1 from team_members where team_id = 'fe000000-0000-4000-8000-0000000002f1' and user_id = 'fe000000-0000-4000-8000-0000000002a1' and role = 'parent'), 'parent is a member');
select set_config('t.kid', (select player_id from join_requests where id = current_setting('t.r1')::uuid)::text, true);
select pg_temp.check(exists (select 1 from player_guardians where player_id = current_setting('t.kid')::uuid and user_id = 'fe000000-0000-4000-8000-0000000002a1' and relation = 'parent'), 'declared parent');
select pg_temp.check(not exists (select 1 from notification_outbox where ref_id = current_setting('t.r1')::uuid), 'no approval notification');

-- 2. someone claiming a child that already has a declared parent still waits
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a3', true);
select set_config('t.r2', request_join('fe000000-0000-4000-8000-0000000002f1', current_setting('t.kid')::uuid, '', '', null, '', 'parent', true)::text, true);
reset role;
select pg_temp.check((select status from join_requests where id = current_setting('t.r2')::uuid) = 'pending', 'second claim waits');
select pg_temp.check(not exists (select 1 from team_members where team_id = 'fe000000-0000-4000-8000-0000000002f1' and user_id = 'fe000000-0000-4000-8000-0000000002a3'), 'stranger not a member');

-- 3. a follower (family) still waits for the parent
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a2', true);
select set_config('t.r3', request_join('fe000000-0000-4000-8000-0000000002f1', current_setting('t.kid')::uuid, '', '', null, '', 'family', false)::text, true);
reset role;
select pg_temp.check((select status from join_requests where id = current_setting('t.r3')::uuid) = 'pending', 'follower waits');
rollback;
