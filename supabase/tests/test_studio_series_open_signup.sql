-- Tests for 20261206160000_studio_series_open_signup.sql (run by supabase/tests/run_all.sh).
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
insert into auth.users (id, email) values
  ('fd000000-0000-4000-8000-0000000000c0', 'so-owner@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000a1', 'so-parent1@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000a2', 'so-parent2@test.invalid');
insert into coaching_businesses (id, owner_id, name) values ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-0000000000c0', 'דני');
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select set_config('t.p1', studio_add_trainee('fd000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('fd000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
reset role;
insert into player_guardians (player_id, user_id, relation) values
  (current_setting('t.p1')::uuid, 'fd000000-0000-4000-8000-0000000000a1', 'parent'),
  (current_setting('t.p2')::uuid, 'fd000000-0000-4000-8000-0000000000a2', 'parent');
delete from notification_outbox;
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');

-- no fixed players: everyone hears it is open, nobody is booked
select set_config('t.s1', studio_create_series('fd000000-0000-4000-8000-0000000000b1', 'שלישי', now() + interval '2 days', 60, 'פארק', 4, null, 4, null, '{}')::text, true);
reset role;
select pg_temp.check((select count(*) from notification_outbox where title = 'אימון קבוע נפתח לרישום: שלישי' and body like 'כל יום %· פארק · דני%') = 2, 'both families told it is open');
select pg_temp.check(not exists (select 1 from coaching_bookings b join coaching_sessions s on s.id = b.session_id where s.series_id = current_setting('t.s1')::uuid), 'nobody booked');
-- a family signs up for one session by itself
select set_config('t.e1', (select id from coaching_sessions where series_id = current_setting('t.s1')::uuid order by starts_at limit 1)::text, true);
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a2');
select set_coaching_booking(current_setting('t.e1')::uuid, current_setting('t.p2')::uuid, true);
reset role;
select pg_temp.check((select count(*) from coaching_bookings b join coaching_sessions s on s.id = b.session_id where s.series_id = current_setting('t.s1')::uuid and b.status = 'booked') = 1, 'self sign-up to one session');

-- one fixed player: he hears "fixed", the other family hears "open"
delete from notification_outbox;
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select studio_create_series('fd000000-0000-4000-8000-0000000000b1', 'חמישי', now() + interval '4 days', 60, 'פארק', 4, null, 2, null, array[current_setting('t.p1')]::uuid[]);
reset role;
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fd000000-0000-4000-8000-0000000000a1') = 1
  and exists (select 1 from notification_outbox where user_id = 'fd000000-0000-4000-8000-0000000000a1' and title = 'נקבע אימון קבוע'), 'fixed family: one notice');
select pg_temp.check(exists (select 1 from notification_outbox where user_id = 'fd000000-0000-4000-8000-0000000000a2' and title = 'אימון קבוע נפתח לרישום: חמישי'), 'other family told it is open');

-- full with fixed players: no open notice
delete from notification_outbox;
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select studio_create_series('fd000000-0000-4000-8000-0000000000b1', 'מלא', now() + interval '5 days', 60, 'פארק', 1, null, 1, null, array[current_setting('t.p1')]::uuid[]);
reset role;
select pg_temp.check(not exists (select 1 from notification_outbox where title like 'אימון קבוע נפתח%'), 'no open notice when full');

rollback;
