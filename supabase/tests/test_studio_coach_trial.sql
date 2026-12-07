-- Tests for 20261207100000_studio_coach_trial.sql (run by supabase/tests/run_all.sh).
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
  ('fe000000-0000-4000-8000-0000000000c0', 'tr-coach@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000c1', 'tr-old@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000c2', 'tr-other@test.invalid');
-- a new business, and one whose trial started 45 days ago
insert into coaching_businesses (id, owner_id, name) values ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000c0', 'חדש');
insert into coaching_businesses (id, owner_id, name, trial_started_at) values ('fe000000-0000-4000-8000-0000000000b2', 'fe000000-0000-4000-8000-0000000000c1', 'ותיק', now() - interval '45 days');
select pg_temp.check((select trial_started_at > now() - interval '1 minute' from coaching_businesses where id = 'fe000000-0000-4000-8000-0000000000b2'), 'insert cannot backdate or postdate the trial');
update coaching_businesses set trial_started_at = now() - interval '45 days' where id = 'fe000000-0000-4000-8000-0000000000b2';
insert into studio_coupons (code, percent_off) values ('full100', 100);
select pg_temp.expect_error($$insert into studio_coupons (code, percent_off) values ('nothing', 0)$$, 'studio_coupons_gives_something');
select pg_temp.check((select percent_off = 0 and trial_days = 60 from studio_coupons where code = 'vipco'), 'vipco is a 60-day trial');

set local role authenticated;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c0');
select pg_temp.check(studio_my_plan('fe000000-0000-4000-8000-0000000000b1') ->> 'status' = 'trial', 'new business: trial');
select pg_temp.check((studio_my_plan('fe000000-0000-4000-8000-0000000000b1') ->> 'trial_days')::int = 30, '30 days');
select pg_temp.check((studio_my_plan('fe000000-0000-4000-8000-0000000000b1') ->> 'days_left')::int = 30, '30 days left');
select pg_temp.check((studio_my_plan('fe000000-0000-4000-8000-0000000000b1') ->> 'net_price')::numeric = 79, 'price after trial 79');
select pg_temp.check((studio_check_coupon(' VipCo ') ->> 'trial_days')::int = 60, 'check vipco');
select pg_temp.expect_error($$select studio_check_coupon('nope')$$, 'coupon not valid');
select pg_temp.check((studio_apply_coupon('fe000000-0000-4000-8000-0000000000b1', 'VIPCO') ->> 'trial_days')::int = 60, 'vipco: 60 days');
select pg_temp.check(studio_my_plan('fe000000-0000-4000-8000-0000000000b1') ->> 'status' = 'trial', 'vipco: still a trial, not free');

select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_my_plan('fe000000-0000-4000-8000-0000000000b2') ->> 'status' = 'expired', 'day 45 without coupon: expired');
select pg_temp.check((studio_my_plan('fe000000-0000-4000-8000-0000000000b2') ->> 'days_left')::int = 0, 'no days left');
select pg_temp.check(studio_apply_coupon('fe000000-0000-4000-8000-0000000000b2', 'vipco') ->> 'status' = 'trial', 'day 45 with vipco: open again');
select pg_temp.check((studio_my_plan('fe000000-0000-4000-8000-0000000000b2') ->> 'days_left')::int = 15, '15 days left');
select pg_temp.check(studio_apply_coupon('fe000000-0000-4000-8000-0000000000b2', 'full100') ->> 'status' = 'free', '100% coupon: free');
select pg_temp.expect_error($$select studio_my_plan('fe000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
-- a second business does not restart the trial, and a coupon cannot be written on insert
insert into coaching_businesses (id, owner_id, name, trial_started_at, coupon_code) values ('fe000000-0000-4000-8000-0000000000b3', 'fe000000-0000-4000-8000-0000000000c1', 'שני', now() + interval '1 year', 'full100');
select pg_temp.check(studio_my_plan('fe000000-0000-4000-8000-0000000000b3') ->> 'status' = 'expired', 'second business: same (expired) trial, no coupon');
select pg_temp.expect_error($$update coaching_businesses set trial_started_at = now() where id = 'fe000000-0000-4000-8000-0000000000b2'$$, 'permission denied');
reset role;
-- signed out: no coupon checks
set local role anon;
select pg_temp.expect_error($$select studio_check_coupon('vipco')$$, 'permission denied');
reset role;
rollback;
