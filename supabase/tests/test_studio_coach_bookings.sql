-- Tests for 20261206150000_studio_coach_bookings.sql (run by supabase/tests/run_all.sh).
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
  ('fc000000-0000-4000-8000-0000000000c0', 'cb-owner@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000a1', 'cb-parent@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000c2', 'cb-stranger@test.invalid');
insert into coaching_businesses (id, owner_id, name) values ('fc000000-0000-4000-8000-0000000000b1', 'fc000000-0000-4000-8000-0000000000c0', 'עסק');

set local role authenticated;
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c0');
select set_config('t.p1', studio_add_trainee('fc000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('fc000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
reset role;
insert into player_guardians (player_id, user_id, relation) values (current_setting('t.p1')::uuid, 'fc000000-0000-4000-8000-0000000000a1', 'parent');
insert into players (first_name, last_name) values ('זר', 'ז') returning id \gset outsider_
select set_config('t.out', :'outsider_id', true);
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('fc000000-0000-4000-8000-0000000000e1', 'fc000000-0000-4000-8000-0000000000b1', 'אימון אחד', now() + interval '3 days', now() + interval '3 days 1 hour', 'פארק', 1),
  ('fc000000-0000-4000-8000-0000000000e2', 'fc000000-0000-4000-8000-0000000000b1', 'עבר', now() - interval '1 day', now() - interval '23 hours', 'פארק', 3);
delete from notification_outbox;
set local role authenticated;

-- only the owner
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, true)$$, 'not authorized');
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, true)$$, 'not authorized');

select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c0');
select pg_temp.expect_error($$select studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.out')::uuid, true)$$, 'not linked');
select pg_temp.expect_error($$select studio_coach_book('fc000000-0000-4000-8000-0000000000e2', current_setting('t.p1')::uuid, true)$$, 'session unavailable');

-- book: the family hears, the owner does not
select pg_temp.check(studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, true) = 'booked', 'owner books');
select pg_temp.check(studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, true) = 'booked', 'idempotent');
select pg_temp.expect_error($$select studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p2')::uuid, true)$$, 'session full');
reset role;
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000a1' and title like 'נקבע אימון ל%') = 1, 'family told once');
select pg_temp.check(not exists (select 1 from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000c0'), 'owner not told of own booking');
set local role authenticated;
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c0');

-- cancel by the coach: never late, family hears
select pg_temp.check(studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, false) = 'cancelled', 'owner cancels');
reset role;
select pg_temp.check((select status = 'cancelled' and not late_cancel from coaching_bookings where session_id = 'fc000000-0000-4000-8000-0000000000e1' and player_id = current_setting('t.p1')::uuid), 'cancelled, not late');
select pg_temp.check(exists (select 1 from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000a1' and title like 'המאמן ביטל%'), 'family told of cancel');
set local role authenticated;
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c0');
-- rebook a cancelled row
select pg_temp.check(studio_coach_book('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, true) = 'booked', 'owner rebooks');
reset role;
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000a1' and title like 'נקבע אימון ל%') = 2, 'family told of rebook');
select pg_temp.check(not exists (select 1 from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000c0'), 'owner still not told');

-- the family cancels and books itself: the coach hears both
set local role authenticated;
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000a1');
select set_coaching_booking('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, false);
select set_coaching_booking('fc000000-0000-4000-8000-0000000000e1', current_setting('t.p1')::uuid, true);
reset role;
select pg_temp.check(exists (select 1 from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000c0' and title = 'נועם ביטל/ה את אימון אחד'), 'coach told of cancel');
select pg_temp.check(exists (select 1 from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000c0' and title = 'נועם נרשם/ה לאימון אחד' and body like '%1/1 רשומים'), 'coach told of booking with count');
select pg_temp.check(not exists (select 1 from notification_outbox where user_id = 'fc000000-0000-4000-8000-0000000000a1' and title like 'נועם %'), 'family not told of own action');

rollback;
