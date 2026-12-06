-- Tests for 20261206140000_studio_series_coach.sql (run by supabase/tests/run_all.sh).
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
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000000c0', 'sc-owner@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000c1', 'sc-staff@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000c2', 'sc-stranger@test.invalid');
insert into coaching_businesses (id, owner_id, name) values ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000c0', 'מועדון');
insert into coaching_staff (business_id, user_id) values ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000c1');
insert into coaching_series (id, business_id, title, minutes, venue, capacity) values
  ('fe000000-0000-4000-8000-0000000000a1', 'fe000000-0000-4000-8000-0000000000b1', 'קבוצת שלישי', 60, 'מגרש', 10);
insert into coaching_sessions (id, business_id, series_id, title, starts_at, ends_at, venue, capacity) values
  ('fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'קבוצת שלישי', now() - interval '7 days', now() - interval '7 days' + interval '1 hour', 'מגרש', 10),
  ('fe000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'קבוצת שלישי', now() + interval '1 day', now() + interval '1 day 1 hour', 'מגרש', 10),
  ('fe000000-0000-4000-8000-000000000003', 'fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'קבוצת שלישי', now() + interval '8 days', now() + interval '8 days 1 hour', 'מגרש', 10),
  ('fe000000-0000-4000-8000-000000000009', 'fe000000-0000-4000-8000-0000000000b1', null, 'אישי', now() + interval '2 days', now() + interval '2 days 1 hour', 'מגרש', 1);

set local role authenticated;
-- a stranger and the staff coach cannot assign
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_assign_coach_series('fe000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-0000000000c1')$$, 'not authorized');
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select studio_assign_coach_series('fe000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-0000000000c1')$$, 'not authorized');
-- the owner: only staff, only fixed sessions
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c0');
select pg_temp.expect_error($$select studio_assign_coach_series('fe000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-0000000000c2')$$, 'not on staff');
select pg_temp.expect_error($$select studio_assign_coach_series('fe000000-0000-4000-8000-000000000009', 'fe000000-0000-4000-8000-0000000000c1')$$, 'not a fixed session');
select pg_temp.check(studio_assign_coach_series('fe000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-0000000000c1') = 2, 'two coming sessions assigned');
reset role;
select pg_temp.check((select count(*) from coaching_sessions where series_id = 'fe000000-0000-4000-8000-0000000000a1' and coach_user_id = 'fe000000-0000-4000-8000-0000000000c1') = 2, 'past session untouched');
select pg_temp.check((select coach_user_id from coaching_sessions where id = 'fe000000-0000-4000-8000-000000000001') is null, 'past session has no coach');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000000c1') = 1, 'one notice for the coach');
-- a session the series adds later takes the series coach
insert into coaching_sessions (id, business_id, series_id, title, starts_at, ends_at, venue, capacity) values
  ('fe000000-0000-4000-8000-000000000004', 'fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'קבוצת שלישי', now() + interval '15 days', now() + interval '15 days 1 hour', 'מגרש', 10);
select pg_temp.check((select coach_user_id from coaching_sessions where id = 'fe000000-0000-4000-8000-000000000004') = 'fe000000-0000-4000-8000-0000000000c1', 'new session inherits');
-- a removed coach is not given new sessions
update coaching_staff set status = 'removed', removed_at = now() where user_id = 'fe000000-0000-4000-8000-0000000000c1';
insert into coaching_sessions (id, business_id, series_id, title, starts_at, ends_at, venue, capacity) values
  ('fe000000-0000-4000-8000-000000000005', 'fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'קבוצת שלישי', now() + interval '22 days', now() + interval '22 days 1 hour', 'מגרש', 10);
select pg_temp.check((select coach_user_id from coaching_sessions where id = 'fe000000-0000-4000-8000-000000000005') is null, 'removed coach not inherited');
-- back to the owner (null)
update coaching_staff set status = 'active', removed_at = null where user_id = 'fe000000-0000-4000-8000-0000000000c1';
set local role authenticated;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c0');
select pg_temp.check(studio_assign_coach_series('fe000000-0000-4000-8000-000000000003', null) >= 2, 'back to owner');
reset role;
select pg_temp.check((select coach_user_id from coaching_sessions where id = 'fe000000-0000-4000-8000-000000000002') = 'fe000000-0000-4000-8000-0000000000c1', 'earlier session keeps its coach');
select pg_temp.check((select coach_user_id from coaching_series where id = 'fe000000-0000-4000-8000-0000000000a1') is null, 'series coach cleared');
rollback;
