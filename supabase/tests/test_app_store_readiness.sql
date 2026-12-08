-- Tests for 20261208200000_app_store_readiness.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000002a0', 'del-admin@test.invalid'),
  ('fe000000-0000-4000-8000-0000000002a1', 'del-user@test.invalid'),
  ('fe000000-0000-4000-8000-0000000002a2', 'del-other@test.invalid');
insert into platform_admins (user_id) values ('fe000000-0000-4000-8000-0000000002a0');

-- push tokens: saved for the signed-in user, moved when another user signs in on the same phone
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a1', true);
select save_native_push_token('tok-aaaaaaaaaaaa', 'android');
select pg_temp.check((select count(*) from native_push_tokens) = 1, 'user sees own token');
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a2', true);
select pg_temp.check((select count(*) from native_push_tokens) = 0, 'other user does not see it');
select save_native_push_token('tok-aaaaaaaaaaaa', 'android');
select pg_temp.check((select count(*) from native_push_tokens) = 1, 'token moved to new user');
select forget_native_push_token('tok-aaaaaaaaaaaa');
select pg_temp.check((select count(*) from native_push_tokens) = 0, 'token forgotten');
do $$ begin
  insert into native_push_tokens (token, platform) values ('tok-direct-insert', 'ios');
  raise exception 'FAILED: direct insert allowed';
exception when insufficient_privilege then null; end $$;

-- deletion request: one pending per user, admins notified
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a1', true);
select set_config('t.r', request_account_deletion('בדיקה')::text, true);
select pg_temp.check(request_account_deletion('') = current_setting('t.r')::uuid, 'second request returns the same id');
select pg_temp.check((select count(*) from account_deletion_requests) = 1, 'user sees own request');
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a2', true);
select pg_temp.check((select count(*) from account_deletion_requests) = 0, 'other user sees nothing');
do $$ begin
  perform admin_delete_account(current_setting('t.r')::uuid);
  raise exception 'FAILED: non-admin could delete';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
reset role;
select pg_temp.check((select count(*) from notification_outbox where ref_id = current_setting('t.r')::uuid
  and user_id = 'fe000000-0000-4000-8000-0000000002a0') = 1, 'admin notified');
select pg_temp.check((select email from account_deletion_requests where id = current_setting('t.r')::uuid) = 'del-user@test.invalid', 'email kept');

-- cancel, then request again
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a1', true);
select cancel_account_deletion();
select set_config('t.r2', request_account_deletion('')::text, true);
select pg_temp.check(current_setting('t.r2') <> current_setting('t.r'), 'new request after cancel');

-- admin deletes: the login is gone, the request is done
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a0', true);
select pg_temp.check((select count(*) from account_deletion_requests) = 2, 'admin sees all requests');
select pg_temp.check(admin_delete_account(current_setting('t.r2')::uuid) = 'done', 'admin delete done');
reset role;
select pg_temp.check(not exists (select 1 from auth.users where id = 'fe000000-0000-4000-8000-0000000002a1'), 'auth user deleted');
select pg_temp.check((select status from account_deletion_requests where id = current_setting('t.r2')::uuid) = 'done', 'status done');

-- blocked: an account still needed by a restrict reference is not deleted
insert into auth.users (id, email) values ('fe000000-0000-4000-8000-0000000002a3', 'del-blocked@test.invalid');
create table public.hold_ref (u uuid references auth.users (id) on delete restrict);
insert into hold_ref values ('fe000000-0000-4000-8000-0000000002a3');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a3', true);
select set_config('t.r3', request_account_deletion('')::text, true);
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000002a0', true);
select pg_temp.check(admin_delete_account(current_setting('t.r3')::uuid) like 'blocked:%', 'blocked when referenced');
reset role;
select pg_temp.check(exists (select 1 from auth.users where id = 'fe000000-0000-4000-8000-0000000002a3'), 'blocked user kept');

select pg_temp.check(not has_function_privilege('anon', 'public.request_account_deletion(text)', 'execute'), 'anon cannot request');
select pg_temp.check(not has_function_privilege('anon', 'public.save_native_push_token(text, text)', 'execute'), 'anon cannot save token');
rollback;
