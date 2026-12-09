-- Tests for 20261209110000_unverified_club_not_team_staff.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
insert into auth.users (id, email) values ('fe000000-0000-4000-8000-0000000004c0', 'uc-owner@test.invalid');
insert into clubs (id, name, city, kind, status, source) values ('fe000000-0000-4000-8000-0000000004b0', 'ממתין', 'עיר', 'club', 'pending_verification', 'manual');
insert into club_staff (club_id, user_id, role) values ('fe000000-0000-4000-8000-0000000004b0', 'fe000000-0000-4000-8000-0000000004c0', 'owner');
insert into teams (id, name, club, sport, created_by, club_id) values ('fe000000-0000-4000-8000-0000000004f1', 'קבוצה', 'ממתין', 'football', 'fe000000-0000-4000-8000-0000000004c0', 'fe000000-0000-4000-8000-0000000004b0');
select pg_temp.check(not team_has_staff('fe000000-0000-4000-8000-0000000004f1'), 'pending club is not team staff');
select pg_temp.check(cardinality(team_staff_ids('fe000000-0000-4000-8000-0000000004f1')) = 0, 'pending club owner gets no team notifications');
update clubs set status = 'verified' where id = 'fe000000-0000-4000-8000-0000000004b0';
select pg_temp.check(team_has_staff('fe000000-0000-4000-8000-0000000004f1'), 'verified club is team staff');
select pg_temp.check('fe000000-0000-4000-8000-0000000004c0' = any(team_staff_ids('fe000000-0000-4000-8000-0000000004f1')), 'verified club owner notified');
rollback;
