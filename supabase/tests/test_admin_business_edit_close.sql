-- Tests for 20261209120000_admin_business_edit_close.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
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
  ('fe000000-0000-4000-8000-0000000006a0', 'be-admin@test.invalid'),
  ('fe000000-0000-4000-8000-0000000006c0', 'be-coach@test.invalid');
insert into platform_admins (user_id) values ('fe000000-0000-4000-8000-0000000006a0');
insert into coaching_businesses (id, owner_id, name, sport) values ('fe000000-0000-4000-8000-0000000006b0', 'fe000000-0000-4000-8000-0000000006c0', 'דני', 'football');
insert into coaching_public_pages (business_id, slug, published) values ('fe000000-0000-4000-8000-0000000006b0', 'dani-close-test', true);

-- the coach himself cannot use the admin tools
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000006c0', true);
select pg_temp.expect_error($$select studio_admin_update_business('fe000000-0000-4000-8000-0000000006b0', 'x', '', 'football', '')$$, 'not authorized');
select pg_temp.expect_error($$select studio_admin_close_business('fe000000-0000-4000-8000-0000000006b0', 'סיבה')$$, 'not authorized');

-- admin edits, then undoes
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000006a0', true);
select set_config('t.a', studio_admin_update_business('fe000000-0000-4000-8000-0000000006b0', 'דני כדורסל', '050-1111111', 'basketball', 'מאמן')::text, true);
reset role;
select pg_temp.check((select name = 'דני כדורסל' and sport = 'basketball' and phone = '050-1111111' from coaching_businesses where id = 'fe000000-0000-4000-8000-0000000006b0'), 'edited');
set local role authenticated;
select studio_admin_restore_business_edit(current_setting('t.a')::bigint);
select pg_temp.check((studio_admin_user('fe000000-0000-4000-8000-0000000006c0') -> 'log' -> 1 ->> 'undone')::boolean, 'log shows the edit as undone');
reset role;
select pg_temp.check((select name = 'דני' and sport = 'football' from coaching_businesses where id = 'fe000000-0000-4000-8000-0000000006b0'), 'undo restored');

-- close: needs a reason, hides the public page, data kept; reopen restores the page
set local role authenticated;
select pg_temp.expect_error($$select studio_admin_close_business('fe000000-0000-4000-8000-0000000006b0', '')$$, 'reason required');
select studio_admin_close_business('fe000000-0000-4000-8000-0000000006b0', 'חשבון בדיקה');
select pg_temp.check(studio_public_coach('dani-close-test') is null, 'public page hidden');
select pg_temp.check((studio_admin_business('fe000000-0000-4000-8000-0000000006b0') ->> 'closed_at') is not null, 'card shows closed');
select studio_admin_reopen_business('fe000000-0000-4000-8000-0000000006b0');
select pg_temp.check(studio_public_coach('dani-close-test') is not null, 'public page back');
reset role;
select pg_temp.check((select closed_at is null from coaching_businesses where id = 'fe000000-0000-4000-8000-0000000006b0'), 'reopened');
select pg_temp.check(not has_function_privilege('anon', 'public.studio_admin_close_business(uuid, text)', 'execute'), 'no anon execute');
rollback;
