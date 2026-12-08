-- Tests for 20261207120000_club_approval_os.sql (run by supabase/tests/run_all.sh).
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
  ('fc000000-0000-4000-8000-0000000000c0', 'ca-owner@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000a0', 'ca-admin@test.invalid');
insert into platform_admins (user_id) values ('fc000000-0000-4000-8000-0000000000a0');

set local role authenticated;
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c0');
select set_config('t.club', create_club_manual('מכבי בדיקה', 'עיר בדיקה', 'club', true)::text, true);
select pg_temp.check((select status = 'pending_verification' from clubs where id = current_setting('t.club')::uuid), 'new club waits for approval');
select pg_temp.check(not os_pilot_enabled(), 'no Club OS before approval');
select pg_temp.expect_error($$select * from admin_pending_clubs()$$, 'platform admins only');
select pg_temp.expect_error($$select set_club_status(current_setting('t.club')::uuid, 'verified')$$, 'platform admins only');

select pg_temp.as_user('fc000000-0000-4000-8000-0000000000a0');
select pg_temp.check((select count(*) = 1 from admin_pending_clubs() where club_id = current_setting('t.club')::uuid and ifa_registered and opened_email = 'ca-owner@test.invalid'), 'admin sees the pending club');
select set_club_status(current_setting('t.club')::uuid, 'verified');
select pg_temp.check((select count(*) = 0 from admin_pending_clubs() where club_id = current_setting('t.club')::uuid), 'gone from the list after approval');

select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c0');
select pg_temp.check(os_pilot_enabled(), 'Club OS opens for the owner of the approved club');
reset role;
rollback;
