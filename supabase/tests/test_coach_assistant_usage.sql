-- Tests for 20261218100000_coach_assistant_usage.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000006c0', 'as-coach@test.invalid'),
  ('fe000000-0000-4000-8000-0000000006c1', 'as-other@test.invalid');

select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000006c0', true);
select pg_temp.check(coach_assistant_tick(3) = 2, 'first command leaves 2');
select pg_temp.check(coach_assistant_tick(3) = 1, 'second leaves 1');
select pg_temp.check(coach_assistant_tick(3) = 0, 'third leaves 0');
do $$ begin
  perform public.coach_assistant_tick(3);
  raise exception 'FAILED: fourth command allowed';
exception when sqlstate '22023' then null; end $$;

-- another user has their own count
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000006c1', true);
select pg_temp.check(coach_assistant_tick(3) = 2, 'other user counted apart');

-- signed out: refused
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  perform public.coach_assistant_tick(3);
  raise exception 'FAILED: anonymous tick allowed';
exception when sqlstate '42501' then null; end $$;

select pg_temp.check(not has_function_privilege('anon', 'public.coach_assistant_tick(int)', 'execute'), 'no execute for anon');
select pg_temp.check(has_function_privilege('authenticated', 'public.coach_assistant_tick(int)', 'execute'), 'execute for authenticated');
select pg_temp.check(not has_table_privilege('authenticated', 'public.coach_assistant_usage', 'select'), 'table hidden from users');
rollback;
