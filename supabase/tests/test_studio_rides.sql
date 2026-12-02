-- Tests for 20261202180000_studio_rides.sql (run by supabase/tests/run_all.sh).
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
create or replace function pg_temp.rides() returns jsonb language sql as $$
  select studio_session_rides('f6000000-0000-4000-8000-000000000051')
$$;
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text), pg_temp.expect_error(text, text), pg_temp.rides() to authenticated;

insert into auth.users (id, email) values
  ('f6000000-0000-4000-8000-0000000000c1', 'rd-coach@test.invalid'),
  ('f6000000-0000-4000-8000-0000000000a1', 'rd-parent-a@test.invalid'),
  ('f6000000-0000-4000-8000-0000000000a2', 'rd-parent-b@test.invalid'),
  ('f6000000-0000-4000-8000-0000000000a3', 'rd-stranger@test.invalid');
insert into profiles (id, full_name, phone) values
  ('f6000000-0000-4000-8000-0000000000a1', 'מיכל', '050-1111111'),
  ('f6000000-0000-4000-8000-0000000000a2', 'רונית', '050-2222222')
on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone;
insert into coaching_businesses (id, owner_id, name) values
  ('f6000000-0000-4000-8000-0000000000b1', 'f6000000-0000-4000-8000-0000000000c1', 'דני');

set local role authenticated;
select pg_temp.as_user('f6000000-0000-4000-8000-0000000000c1');
select set_config('t.p1', studio_add_trainee('f6000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('f6000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity)
values ('f6000000-0000-4000-8000-000000000051', 'f6000000-0000-4000-8000-0000000000b1', 'קבוצה', now() + interval '2 days', now() + interval '2 days 1 hour', 'מגרש', 6);
reset role;
insert into player_guardians (player_id, user_id, relation) values
  (current_setting('t.p1')::uuid, 'f6000000-0000-4000-8000-0000000000a1', 'parent'),
  (current_setting('t.p2')::uuid, 'f6000000-0000-4000-8000-0000000000a2', 'parent');
set local role authenticated;

select pg_temp.as_user('f6000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_ride_request('f6000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, 'to', 'רמת החייל', '', '')$$, 'not booked');
select set_coaching_booking('f6000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, true);
select pg_temp.expect_error($$select studio_ride_request('f6000000-0000-4000-8000-000000000051', current_setting('t.p2')::uuid, 'to', 'x', '', '')$$, 'not authorized');
select set_config('t.n', studio_ride_request('f6000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, 'to', 'רמת החייל', 'הברזל 3', 'יוצאים ב-16:30')::text, true);
select pg_temp.check(pg_temp.rides()->0->>'address' = 'הברזל 3' and (pg_temp.rides()->0->>'mine')::boolean, 'asker sees own address');
select pg_temp.expect_error($$select studio_ride_take(current_setting('t.n')::uuid, true)$$, 'own request');

-- parent B, child not booked yet: sees nothing, cannot take
select pg_temp.as_user('f6000000-0000-4000-8000-0000000000a2');
select pg_temp.check(pg_temp.rides() = '[]'::jsonb, 'not in session: nothing');
select pg_temp.expect_error($$select studio_ride_take(current_setting('t.n')::uuid, true)$$, 'not authorized');
select set_coaching_booking('f6000000-0000-4000-8000-000000000051', current_setting('t.p2')::uuid, true);
select pg_temp.check(pg_temp.rides()->0->>'area' = 'רמת החייל' and pg_temp.rides()->0->>'address' is null, 'area only before taking');
select pg_temp.check((select open_needs from studio_family_rides() where session_id = 'f6000000-0000-4000-8000-000000000051') = 1, 'badge');
select studio_ride_take(current_setting('t.n')::uuid, true);
select pg_temp.check(pg_temp.rides()->0->>'address' = 'הברזל 3' and pg_temp.rides()->0->>'asker_phone' = '050-1111111', 'driver sees address and phone');

-- asker sees driver
select pg_temp.as_user('f6000000-0000-4000-8000-0000000000a1');
select pg_temp.check(pg_temp.rides()->0->>'driver_name' = 'רונית' and pg_temp.rides()->0->>'driver_phone' = '050-2222222', 'asker sees driver');
select pg_temp.check((select my_status from studio_family_rides()) = 'taken', 'my status taken');

-- stranger and coach
select pg_temp.as_user('f6000000-0000-4000-8000-0000000000a3');
select pg_temp.check(pg_temp.rides() = '[]'::jsonb, 'stranger sees nothing');
select pg_temp.as_user('f6000000-0000-4000-8000-0000000000c1');
select pg_temp.check(pg_temp.rides()->0->>'area' = 'רמת החייל' and pg_temp.rides()->0->>'address' is null and pg_temp.rides()->0->>'driver_phone' is null, 'coach: area, no address');

-- driver gives it back, then the asker withdraws
select pg_temp.as_user('f6000000-0000-4000-8000-0000000000a2');
select studio_ride_take(current_setting('t.n')::uuid, false);
select pg_temp.check(not (pg_temp.rides()->0->>'taken')::boolean, 'released');
select pg_temp.as_user('f6000000-0000-4000-8000-0000000000a1');
select studio_ride_withdraw(current_setting('t.n')::uuid);
select pg_temp.check(pg_temp.rides() = '[]'::jsonb, 'withdrawn');
select pg_temp.expect_error($$select * from coaching_ride_needs$$, 'permission denied');
reset role;
select pg_temp.check((select count(*) from notification_outbox where ref_id = 'f6000000-0000-4000-8000-000000000051') >= 2, 'families told');
rollback;
