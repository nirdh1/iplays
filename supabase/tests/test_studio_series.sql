-- Tests for 20261202160000_studio_series.sql (run by supabase/tests/run_all.sh).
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
  ('f5000000-0000-4000-8000-0000000000c1', 'se-coach@test.invalid'),
  ('f5000000-0000-4000-8000-0000000000a1', 'se-parent@test.invalid'),
  ('f5000000-0000-4000-8000-0000000000c2', 'se-other@test.invalid');
insert into coaching_businesses (id, owner_id, name) values
  ('f5000000-0000-4000-8000-0000000000b1', 'f5000000-0000-4000-8000-0000000000c1', 'דני');

set local role authenticated;
select pg_temp.as_user('f5000000-0000-4000-8000-0000000000c1');
select set_config('t.p1', studio_add_trainee('f5000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('f5000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
reset role;
insert into player_guardians (player_id, user_id, relation) values (current_setting('t.p1')::uuid, 'f5000000-0000-4000-8000-0000000000a1', 'parent');
set local role authenticated;

-- next Tuesday 16:00 Israel time
select set_config('t.first', (((date_trunc('week', (now() at time zone 'Asia/Jerusalem')::date + 7) + interval '1 day' + interval '16 hours')::timestamp) at time zone 'Asia/Jerusalem')::text, true);
select pg_temp.expect_error($$select studio_create_series('f5000000-0000-4000-8000-0000000000b1', 'קבוע', current_setting('t.first')::timestamptz, 60, 'פארק', 1, 150, 4, null,
  array[current_setting('t.p1'), current_setting('t.p2')]::uuid[])$$, 'capacity below');
select pg_temp.as_user('f5000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_create_series('f5000000-0000-4000-8000-0000000000b1', 'קבוע', current_setting('t.first')::timestamptz, 60, 'פארק', 2, 150, 4, null, '{}')$$, 'not authorized');
select pg_temp.as_user('f5000000-0000-4000-8000-0000000000c1');
select set_config('t.s', studio_create_series('f5000000-0000-4000-8000-0000000000b1', 'נועם ויעל', current_setting('t.first')::timestamptz, 60, 'פארק', 2, 150, 4, null,
  array[current_setting('t.p1'), current_setting('t.p2')]::uuid[])::text, true);
select pg_temp.check((select count(*) from coaching_sessions where series_id = current_setting('t.s')::uuid) = 4, 'four sessions');
select pg_temp.check((select count(*) from coaching_bookings x join coaching_sessions s on s.id = x.session_id
  where s.series_id = current_setting('t.s')::uuid and x.status = 'booked') = 8, 'both booked to all four');
select pg_temp.check((select count(distinct to_char(starts_at at time zone 'Asia/Jerusalem', 'D HH24:MI')) from coaching_sessions where series_id = current_setting('t.s')::uuid) = 1,
  'same weekday and time every week');
select pg_temp.check((select price from coaching_sessions where series_id = current_setting('t.s')::uuid limit 1) = 150, 'price copied');

-- extend by two weeks
select studio_extend_series(current_setting('t.s')::uuid, 2);
select pg_temp.check((select count(*) from coaching_sessions where series_id = current_setting('t.s')::uuid) = 6, 'extended');
select pg_temp.check((select max(starts_at) - min(starts_at) from coaching_sessions where series_id = current_setting('t.s')::uuid) between interval '34 days 23 hours' and interval '35 days 1 hour', 'weekly spacing');

-- the family sees its fixed sessions, the parent cannot end it
select pg_temp.as_user('f5000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from studio_family_fixed()) = 6, 'family sees fixed sessions');
select pg_temp.check(exists (select 1 from parent_coaching_sessions() where is_booked), 'family is booked');
select pg_temp.expect_error($$select studio_end_series(current_setting('t.s')::uuid)$$, 'not authorized');
select pg_temp.check(not exists (select 1 from coaching_series), 'family cannot read series rows');

-- end the series: future sessions cancelled, cannot extend after
select pg_temp.as_user('f5000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_end_series(current_setting('t.s')::uuid, '') = 6, 'six cancelled');
select pg_temp.check(not exists (select 1 from coaching_sessions where series_id = current_setting('t.s')::uuid and status = 'scheduled'), 'none left');
select pg_temp.expect_error($$select studio_extend_series(current_setting('t.s')::uuid, 2)$$, 'series ended');
reset role;
select pg_temp.check((select count(*) from notification_outbox where ref_id = current_setting('t.s')::uuid) >= 2, 'families told (created + ended)');
rollback;
