-- Tests for 20261220100000_studio_admin_activity_list.sql (run by supabase/tests/run_all.sh).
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
  ('f2000000-0000-4000-8000-0000000000ad', 'al-admin@test.invalid'),
  ('f2000000-0000-4000-8000-0000000000c1', 'al-coach1@test.invalid'),
  ('f2000000-0000-4000-8000-0000000000c2', 'al-coach2@test.invalid'),
  ('f2000000-0000-4000-8000-0000000000a1', 'al-parent@test.invalid'),
  ('f2000000-0000-4000-8000-0000000000a2', 'al-kid@test.invalid');
insert into platform_admins (user_id) values ('f2000000-0000-4000-8000-0000000000ad');
insert into coaching_businesses (id, owner_id, name) values
  ('f2000000-0000-4000-8000-0000000000b1', 'f2000000-0000-4000-8000-0000000000c1', 'AL One'),
  ('f2000000-0000-4000-8000-0000000000b2', 'f2000000-0000-4000-8000-0000000000c2', 'AL Two');
insert into players (id, first_name, last_name, birth_year) values
  ('f2000000-0000-4000-8000-000000000001', 'A', 'B', 2014),
  ('f2000000-0000-4000-8000-000000000002', 'C', 'D', 2013);
insert into player_guardians (player_id, user_id, relation) values
  ('f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-0000000000a1', 'parent'),
  ('f2000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-0000000000a2', 'self');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('f2000000-0000-4000-8000-0000000000b1', 'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-0000000000c1'),
  ('f2000000-0000-4000-8000-0000000000b2', 'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-0000000000c2'),
  ('f2000000-0000-4000-8000-0000000000b1', 'f2000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-0000000000c1');
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('f2000000-0000-4000-8000-0000000000e1', 'f2000000-0000-4000-8000-0000000000b1', 'past', now() - interval '2 days', now() - interval '2 days' + interval '1 hour', 'x', 5),
  ('f2000000-0000-4000-8000-0000000000e2', 'f2000000-0000-4000-8000-0000000000b1', 'next', now() + interval '2 days', now() + interval '2 days' + interval '1 hour', 'x', 5);
insert into coaching_bookings (session_id, business_id, player_id, attendance) values
  ('f2000000-0000-4000-8000-0000000000e1', 'f2000000-0000-4000-8000-0000000000b1', 'f2000000-0000-4000-8000-000000000001', 'present'),
  ('f2000000-0000-4000-8000-0000000000e1', 'f2000000-0000-4000-8000-0000000000b1', 'f2000000-0000-4000-8000-000000000002', 'absent');
insert into user_presence (user_id, last_seen_at) values
  ('f2000000-0000-4000-8000-0000000000c1', now()),
  ('f2000000-0000-4000-8000-0000000000a1', now() - interval '3 days')
on conflict (user_id) do update set last_seen_at = excluded.last_seen_at;
insert into user_activity_days (user_id, day) values
  ('f2000000-0000-4000-8000-0000000000c1', il_today()),
  ('f2000000-0000-4000-8000-0000000000a1', il_today() - 3),
  ('f2000000-0000-4000-8000-0000000000a2', il_today() - 20)
on conflict do nothing;

set local role authenticated;

-- not an admin: refused
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select studio_admin_activity_list('week')$$, 'not authorized');
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_admin_activity_list('online')$$, 'not authorized');

select pg_temp.as_user('f2000000-0000-4000-8000-0000000000ad');
select pg_temp.expect_error($$select studio_admin_activity_list('bogus')$$, 'unknown kind');
create temp table al as select k, studio_admin_activity_list(k, 30) as j
  from unnest(array['online', 'today', 'week', 'month', 'coaches_week', 'teaching']) k;
create or replace function pg_temp.has(p_kind text, p_key text, p_field text, p_val text) returns boolean language sql as $$
  select exists (select 1 from al, jsonb_array_elements(al.j->p_key) e where al.k = p_kind and e->>p_field = p_val);
$$;
grant execute on function pg_temp.has(text, text, text, text) to authenticated;
select pg_temp.check(pg_temp.has('online', 'users', 'email', 'al-coach1@test.invalid'), 'online: coach seen now');
select pg_temp.check(not pg_temp.has('online', 'users', 'email', 'al-parent@test.invalid'), 'online: parent seen 3 days ago is not online');
select pg_temp.check(pg_temp.has('today', 'users', 'email', 'al-coach1@test.invalid'), 'today: coach');
select pg_temp.check(not pg_temp.has('today', 'users', 'email', 'al-parent@test.invalid'), 'today: not parent');
select pg_temp.check(pg_temp.has('week', 'users', 'email', 'al-parent@test.invalid'), 'week: parent');
select pg_temp.check(not pg_temp.has('week', 'users', 'email', 'al-kid@test.invalid'), 'week: not kid (20 days ago)');
select pg_temp.check(pg_temp.has('month', 'users', 'email', 'al-kid@test.invalid'), 'month: kid');
select pg_temp.check(pg_temp.has('coaches_week', 'coaches', 'business', 'AL One'), 'coaches_week: coach 1');
select pg_temp.check(not pg_temp.has('coaches_week', 'coaches', 'business', 'AL Two'), 'coaches_week: not coach 2');
select pg_temp.check(pg_temp.has('teaching', 'coaches', 'business', 'AL One'), 'teaching: coach 1 held a session');
select pg_temp.check(not pg_temp.has('teaching', 'coaches', 'business', 'AL Two'), 'teaching: coach 2 held none');
-- totals match the overview tile for the same definitions
select pg_temp.check((select (j->>'total')::int from al where k = 'month') = (select (studio_admin_overview(30)->'users'->>'active_30d')::int), 'month total = overview');
select pg_temp.check((select (j->>'total')::int from al where k = 'teaching') = (select (studio_admin_overview(30)->'coaches'->>'teaching_period')::int), 'teaching total = overview');
-- no money in the coach rows
select pg_temp.check((select bool_and(not (c ? 'income') and not (c ? 'amount')) from al, jsonb_array_elements(al.j->'coaches') c where al.k = 'teaching'), 'no per-coach money');
select pg_temp.check((select bool_and(e ? 'kids' and e ? 'is_coach') from al, jsonb_array_elements(al.j->'users') e where al.k = 'month'), 'user rows have roles');

rollback;
