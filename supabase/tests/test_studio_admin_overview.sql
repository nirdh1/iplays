-- Tests for 20261203090000_studio_admin_overview.sql (run by supabase/tests/run_all.sh).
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

-- clean slate inside this transaction so totals are exact
delete from coaching_ledger;

insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-0000000000ad', 'ov-admin@test.invalid'),
  ('f1000000-0000-4000-8000-0000000000c1', 'ov-coach1@test.invalid'),
  ('f1000000-0000-4000-8000-0000000000c2', 'ov-coach2@test.invalid'),
  ('f1000000-0000-4000-8000-0000000000a1', 'ov-parent@test.invalid'),
  ('f1000000-0000-4000-8000-0000000000a2', 'ov-kid@test.invalid');
insert into platform_admins (user_id) values ('f1000000-0000-4000-8000-0000000000ad');
insert into coaching_businesses (id, owner_id, name) values
  ('f1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-0000000000c1', 'OV One'),
  ('f1000000-0000-4000-8000-0000000000b2', 'f1000000-0000-4000-8000-0000000000c2', 'OV Two');
insert into players (id, first_name, last_name, birth_year) values
  ('f1000000-0000-4000-8000-000000000001', 'A', 'B', 2014),
  ('f1000000-0000-4000-8000-000000000002', 'C', 'D', 2013);
insert into player_guardians (player_id, user_id, relation) values
  ('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-0000000000a1', 'parent'),
  ('f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-0000000000a2', 'self');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('f1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-0000000000c1'),
  ('f1000000-0000-4000-8000-0000000000b2', 'f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-0000000000c2'),
  ('f1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-0000000000c1');
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('f1000000-0000-4000-8000-0000000000e1', 'f1000000-0000-4000-8000-0000000000b1', 'past', now() - interval '2 days', now() - interval '2 days' + interval '1 hour', 'x', 5),
  ('f1000000-0000-4000-8000-0000000000e2', 'f1000000-0000-4000-8000-0000000000b1', 'next', now() + interval '2 days', now() + interval '2 days' + interval '1 hour', 'x', 5);
insert into coaching_bookings (session_id, business_id, player_id, attendance) values
  ('f1000000-0000-4000-8000-0000000000e1', 'f1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-000000000001', 'present'),
  ('f1000000-0000-4000-8000-0000000000e1', 'f1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-000000000002', 'absent');
insert into coaching_ledger (business_id, kind, category, amount, created_by) values
  ('f1000000-0000-4000-8000-0000000000b1', 'income', 'lesson', 200, 'f1000000-0000-4000-8000-0000000000c1'),
  ('f1000000-0000-4000-8000-0000000000b2', 'income', 'lesson', 100, 'f1000000-0000-4000-8000-0000000000c2'),
  ('f1000000-0000-4000-8000-0000000000b2', 'expense', 'venue', 50, 'f1000000-0000-4000-8000-0000000000c2');

set local role authenticated;

-- not an admin: refused (coach, parent)
select pg_temp.as_user('f1000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select studio_admin_overview()$$, 'not authorized');
select pg_temp.expect_error($$select studio_admin_business('f1000000-0000-4000-8000-0000000000b2')$$, 'not authorized');
-- a coach still cannot read another coach's business row
select pg_temp.check((select count(*) from coaching_businesses where id = 'f1000000-0000-4000-8000-0000000000b2') = 0, 'coach sees only own business');
select pg_temp.as_user('f1000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_admin_business('f1000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
select pg_temp.expect_error($$select studio_admin_overview()$$, 'not authorized');

select pg_temp.as_user('f1000000-0000-4000-8000-0000000000ad');
create temp table r as select studio_admin_overview(30) as j;
select pg_temp.check((select (j->'coaches'->>'total')::int >= 2 from r), 'coaches counted');
select pg_temp.check((select (j->'players'->>'with_two_coaches')::int >= 1 from r), 'player with two coaches');
select pg_temp.check((select (j->'players'->>'with_own_account')::int >= 1 from r), 'player with own account');
select pg_temp.check((select (j->'money'->>'income_total')::numeric = 300 from r), 'income total across coaches');
select pg_temp.check((select (j->'money'->>'expense_total')::numeric = 50 from r), 'expense total');
select pg_temp.check((select (j->'money'->>'coaches_using')::int = 2 from r), 'two coaches use the ledger');
-- fewer than 3 coaches: no average per coach
select pg_temp.check((select j->'money'->'avg_income_per_coach_period' = 'null'::jsonb from r), 'no average under 3 coaches');
select pg_temp.check((select j->'money'->'subscriptions' = 'null'::jsonb from r), 'no invented subscription revenue');
select pg_temp.check((select (j->'sessions'->>'present_period')::int >= 1 and (j->'sessions'->>'upcoming_7d')::int >= 1 from r), 'sessions');
select pg_temp.check((select jsonb_array_length(j->'daily') = 30 from r), '30 daily points');
-- the coach list never carries money
select pg_temp.check((select bool_and(not (c ? 'income') and not (c ? 'amount')) from r, jsonb_array_elements(j->'coach_list') c), 'no per-coach money');
select pg_temp.check((select exists (select 1 from jsonb_array_elements(j->'coach_list') c where c->>'business' = 'OV One' and (c->>'trainees')::int = 2) from r), 'coach list trainees');
-- admin opens one business card: details, trainees, sessions, never money
create temp table c as select studio_admin_business('f1000000-0000-4000-8000-0000000000b1') as j;
select pg_temp.check((select j->>'business' = 'OV One' and (j->'stats'->>'trainees')::int = 2 and jsonb_array_length(j->'trainees') = 2 from c), 'business card');
select pg_temp.check((select jsonb_array_length(j->'sessions') = 2 and (j->'stats'->>'present_30d')::int = 1 from c), 'business sessions');
select pg_temp.check((select not (j::text like '%income%') and not (j::text like '%ledger%') from c), 'no money on the card');
select pg_temp.check((select studio_admin_business('f1000000-0000-4000-8000-0000000000ff') is null), 'unknown business');
rollback;
