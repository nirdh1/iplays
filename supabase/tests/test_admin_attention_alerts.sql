-- Tests for 20261223130000_admin_attention_alerts.sql (run by supabase/tests/run_all.sh). Sample data only.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;

insert into auth.users (id, email) values ('fe000000-0000-4000-8000-0000000006a0', 'aa-admin@test.invalid');
insert into platform_admins (user_id) values ('fe000000-0000-4000-8000-0000000006a0');

-- 1. a new user signs up (no session at sign-up): the admin gets one alert, the new user none
select set_config('request.jwt.claim.sub', '', true);
insert into auth.users (id, email, raw_user_meta_data) values
  ('fe000000-0000-4000-8000-0000000006a1', 'aa-new@test.invalid', '{"full_name": "הורה לדוגמה"}');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000006a0'
  and kind = 'admin_alert' and ref_id = 'fe000000-0000-4000-8000-0000000006a1' and body = 'הורה לדוגמה'
  and url = '#studio/admin/users') = 1, 'admin notified about the new user');
select pg_temp.check(not exists (select 1 from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000006a1'),
  'new user not notified');

-- 2. a coach opens a business: the admin is notified, the coach is not
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000006a1', true);
insert into coaching_businesses (id, owner_id, name) values ('fe000000-0000-4000-8000-0000000006b0', 'fe000000-0000-4000-8000-0000000006a1', 'עסק לדוגמה');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000006a0'
  and kind = 'admin_alert' and ref_id = 'fe000000-0000-4000-8000-0000000006b0' and url = '#studio/admin/coaches') = 1, 'admin notified about the new business');
select pg_temp.check(not exists (select 1 from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000006a1'),
  'coach not notified about own business');

-- 3. admin_attention: refused to a non-admin, counts for the admin
do $$ begin
  perform public.admin_attention();
  raise exception 'FAILED: non-admin got admin_attention';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;

insert into clubs (id, name, status) values ('fe000000-0000-4000-8000-0000000006c0', 'מועדון לדוגמה', 'pending_verification');
insert into app_feedback (user_id, kind, message) values ('fe000000-0000-4000-8000-0000000006a1', 'bug', 'בדיקה');
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000006a0', true);
select pg_temp.check((public.admin_attention() ->> 'clubs')::int >= 1, 'pending club counted');
select pg_temp.check((public.admin_attention() ->> 'feedback')::int >= 1, 'new feedback counted');
select pg_temp.check((public.admin_attention() ->> 'new_users')::int >= 2, 'sign-ups in last 24h counted');
select pg_temp.check(public.admin_attention() ? 'deletions' and public.admin_attention() ? 'team_claims', 'all keys present');

select pg_temp.check(not has_function_privilege('anon', 'public.admin_attention()', 'execute'), 'anon cannot call admin_attention');
select pg_temp.check(not has_function_privilege('authenticated', 'public.admin_alert_new_user_trg()', 'execute'), 'trigger fn closed');
select pg_temp.check(not has_function_privilege('authenticated', 'public.admin_alert_new_business_trg()', 'execute'), 'trigger fn closed 2');
rollback;
