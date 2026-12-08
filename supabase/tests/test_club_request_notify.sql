-- Tests for 20261208150000_club_request_notify.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000001a0', 'cr-admin@test.invalid'),
  ('fe000000-0000-4000-8000-0000000001a1', 'cr-user@test.invalid');
insert into platform_admins (user_id) values ('fe000000-0000-4000-8000-0000000001a0');

-- a user opens a club at sign-up -> the platform admin gets one notification, the user none
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000001a1', true);
select set_config('t.c', create_club_manual('מועדון בדיקה התראה', 'רמת גן', 'club', false)::text, true);
reset role;
select pg_temp.check((select count(*) from notification_outbox where ref_id = current_setting('t.c')::uuid
  and user_id = 'fe000000-0000-4000-8000-0000000001a0' and url = '#clubrequests') = 1, 'admin notified once');
select pg_temp.check(not exists (select 1 from notification_outbox where ref_id = current_setting('t.c')::uuid
  and user_id = 'fe000000-0000-4000-8000-0000000001a1'), 'opener not notified');

-- approving does not notify again
update clubs set status = 'verified' where id = current_setting('t.c')::uuid;
select pg_temp.check((select count(*) from notification_outbox where ref_id = current_setting('t.c')::uuid) = 1, 'no extra on approve');

-- the trigger function is not callable by app users
select pg_temp.check(not has_function_privilege('authenticated', 'public.notify_club_request()', 'execute'), 'no execute for authenticated');
select pg_temp.check(not has_function_privilege('anon', 'public.notify_club_request()', 'execute'), 'no execute for anon');
rollback;
