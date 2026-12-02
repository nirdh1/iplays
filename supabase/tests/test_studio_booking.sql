-- Tests for 20261202200000_studio_booking.sql (run by supabase/tests/run_all.sh).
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
  ('f7000000-0000-4000-8000-0000000000c1', 'bk-coach@test.invalid'),
  ('f7000000-0000-4000-8000-0000000000a1', 'bk-a@test.invalid'),
  ('f7000000-0000-4000-8000-0000000000a2', 'bk-b@test.invalid'),
  ('f7000000-0000-4000-8000-0000000000a3', 'bk-c@test.invalid');
insert into coaching_businesses (id, owner_id, name, default_price) values
  ('f7000000-0000-4000-8000-0000000000b1', 'f7000000-0000-4000-8000-0000000000c1', 'דני', 100);

set local role authenticated;
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
select set_config('t.p1', studio_add_trainee('f7000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('f7000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
select set_config('t.p3', studio_add_trainee('f7000000-0000-4000-8000-0000000000b1', 'גיא', '', 2014)::text, true);
-- a session in 10 hours (inside the 24h window) with one place, one in 3 days
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('f7000000-0000-4000-8000-000000000051', 'f7000000-0000-4000-8000-0000000000b1', 'קרוב', now() + interval '10 hours', now() + interval '11 hours', 'מגרש', 1),
  ('f7000000-0000-4000-8000-000000000052', 'f7000000-0000-4000-8000-0000000000b1', 'רחוק', now() + interval '3 days', now() + interval '3 days 1 hour', 'מגרש', 1);
reset role;
insert into player_guardians (player_id, user_id, relation) values
  (current_setting('t.p1')::uuid, 'f7000000-0000-4000-8000-0000000000a1', 'parent'),
  (current_setting('t.p2')::uuid, 'f7000000-0000-4000-8000-0000000000a2', 'parent'),
  (current_setting('t.p3')::uuid, 'f7000000-0000-4000-8000-0000000000a3', 'parent');
set local role authenticated;

-- late cancel: charged at the default price
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select set_coaching_booking('f7000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, true);
select set_coaching_booking('f7000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, false);
reset role;
select pg_temp.check((select late_cancel from coaching_bookings where session_id = 'f7000000-0000-4000-8000-000000000051' and player_id = current_setting('t.p1')::uuid), 'late cancel marked');
set local role authenticated;
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select balance from studio_accounts('f7000000-0000-4000-8000-0000000000b1') where player_id = current_setting('t.p1')::uuid) = 100, 'late cancel charged');
select pg_temp.check(jsonb_array_length(studio_session_extras('f7000000-0000-4000-8000-000000000051')->'late') = 1, 'coach sees late cancel');
select studio_waive_late_cancel('f7000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid);
select pg_temp.check((select balance from studio_accounts('f7000000-0000-4000-8000-0000000000b1') where player_id = current_setting('t.p1')::uuid) = 0, 'waived');
-- a late cancel punches a card
select set_config('t.k', studio_add_package('f7000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 5, 400, current_date, null, '')::text, true);
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select set_coaching_booking('f7000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, true);
select set_coaching_booking('f7000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, false);
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select sessions_left from studio_accounts('f7000000-0000-4000-8000-0000000000b1') where player_id = current_setting('t.p1')::uuid) = 4, 'late cancel punched');
-- early cancel is free
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select set_coaching_booking('f7000000-0000-4000-8000-000000000052', current_setting('t.p1')::uuid, true);
select set_coaching_booking('f7000000-0000-4000-8000-000000000052', current_setting('t.p1')::uuid, false);
reset role;
select pg_temp.check(not (select late_cancel from coaching_bookings where session_id = 'f7000000-0000-4000-8000-000000000052' and player_id = current_setting('t.p1')::uuid), 'early cancel free');
set local role authenticated;

-- waitlist: B books the far session, C waits, B cancels -> C is in
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a2');
select set_coaching_booking('f7000000-0000-4000-8000-000000000052', current_setting('t.p2')::uuid, true);
select pg_temp.expect_error($$select studio_set_waitlist('f7000000-0000-4000-8000-000000000052', current_setting('t.p2')::uuid, true)$$, 'already booked');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a3');
select pg_temp.expect_error($$select set_coaching_booking('f7000000-0000-4000-8000-000000000052', current_setting('t.p3')::uuid, true)$$, 'session full');
select studio_set_waitlist('f7000000-0000-4000-8000-000000000052', current_setting('t.p3')::uuid, true);
select pg_temp.check((select place from studio_my_waitlist()) = 1, 'first in line');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select studio_set_waitlist('f7000000-0000-4000-8000-000000000052', current_setting('t.p1')::uuid, true);
select pg_temp.check((select place from studio_my_waitlist()) = 2, 'second in line');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a2');
select set_coaching_booking('f7000000-0000-4000-8000-000000000052', current_setting('t.p2')::uuid, false);
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a3');
select pg_temp.check(exists (select 1 from parent_coaching_sessions() where session_id = 'f7000000-0000-4000-8000-000000000052' and is_booked), 'promoted');
select pg_temp.check(not exists (select 1 from studio_my_waitlist()), 'off the waitlist');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select place from studio_my_waitlist()) = 1, 'moved up');
select studio_set_waitlist('f7000000-0000-4000-8000-000000000052', current_setting('t.p1')::uuid, false);
select pg_temp.check(not exists (select 1 from studio_my_waitlist()), 'left the waitlist');

-- free hours and self booking
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
insert into coaching_availability (business_id, weekday, start_time, end_time, slot_minutes, venue, price)
select 'f7000000-0000-4000-8000-0000000000b1', d, '16:00', '18:00', 60, 'פארק', 180 from generate_series(0, 6) d;
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select pg_temp.check(not exists (select 1 from studio_family_slots(current_setting('t.p1')::uuid)), 'self booking off: no slots');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
update coaching_businesses set self_booking = true, cancel_hours = 12 where id = 'f7000000-0000-4000-8000-0000000000b1';
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from studio_family_slots(current_setting('t.p1')::uuid, 7)) between 10 and 14, 'two slots a day');
select set_config('t.slot', (select starts_at from studio_family_slots(current_setting('t.p1')::uuid, 7) order by starts_at offset 2 limit 1)::text, true);
select set_config('t.s', studio_book_slot(current_setting('t.p1')::uuid, 'f7000000-0000-4000-8000-0000000000b1', current_setting('t.slot')::timestamptz)::text, true);
select pg_temp.check(not exists (select 1 from studio_family_slots(current_setting('t.p1')::uuid, 7) where starts_at = current_setting('t.slot')::timestamptz), 'slot gone');
select pg_temp.check(exists (select 1 from parent_coaching_sessions() where session_id = current_setting('t.s')::uuid and is_booked), 'booked');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select studio_book_slot(current_setting('t.p2')::uuid, 'f7000000-0000-4000-8000-0000000000b1', current_setting('t.slot')::timestamptz)$$, 'slot unavailable');
select pg_temp.expect_error($$select studio_book_slot(current_setting('t.p1')::uuid, 'f7000000-0000-4000-8000-0000000000b1', current_setting('t.slot')::timestamptz)$$, 'not authorized');
select pg_temp.check((select cancel_hours from studio_family_policies()) = 12, 'policy visible');
select pg_temp.check(not exists (select 1 from coaching_availability), 'family cannot read free hours');
select pg_temp.check(studio_session_extras('f7000000-0000-4000-8000-000000000052') is null, 'family cannot read extras');
select pg_temp.expect_error($$select * from coaching_waitlist$$, 'permission denied');
reset role;
select pg_temp.check((select price from coaching_sessions where id = current_setting('t.s')::uuid) = 180, 'slot price');
rollback;
