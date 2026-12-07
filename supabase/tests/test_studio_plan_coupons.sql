-- Tests for 20261206120000_studio_plan_coupons.sql (run by supabase/tests/run_all.sh).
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
  ('fd000000-0000-4000-8000-0000000000c0', 'pc-coach@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000c1', 'pc-other@test.invalid');
insert into coaching_businesses (id, owner_id, name) values ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-0000000000c0', 'עסק');
insert into studio_coupons (code, percent_off, active) values ('off', 50, false);
-- a full discount coupon of its own (VIPCO became a trial coupon in 20261207100000_studio_coach_trial)
insert into studio_coupons (code, percent_off) values ('full', 100) on conflict (code) do update set percent_off = 100;

set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select pg_temp.check((studio_my_plan('fd000000-0000-4000-8000-0000000000b1') ->> 'monthly_price')::numeric = 79, 'price 79');
select pg_temp.check((studio_my_plan('fd000000-0000-4000-8000-0000000000b1') ->> 'net_price')::numeric = 79, 'no coupon: pays 79');
select pg_temp.expect_error($$select studio_apply_coupon('fd000000-0000-4000-8000-0000000000b1', 'nope')$$, 'coupon not valid');
select pg_temp.expect_error($$select studio_apply_coupon('fd000000-0000-4000-8000-0000000000b1', 'off')$$, 'coupon not valid');
select pg_temp.check((studio_apply_coupon('fd000000-0000-4000-8000-0000000000b1', '  FULL ') ->> 'net_price')::numeric = 0, 'full coupon: pays 0');
select pg_temp.check(studio_my_plan('fd000000-0000-4000-8000-0000000000b1') ->> 'coupon' = 'full', 'coupon kept');
select pg_temp.expect_error($$select * from studio_coupons$$, 'permission denied');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select studio_my_plan('fd000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
select pg_temp.expect_error($$select studio_apply_coupon('fd000000-0000-4000-8000-0000000000b1', 'full')$$, 'not authorized');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select pg_temp.check((studio_remove_coupon('fd000000-0000-4000-8000-0000000000b1') ->> 'net_price')::numeric = 79, 'removed: pays 79');
reset role;
rollback;
