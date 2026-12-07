-- iPlays Studio — free trial for coaches (user decision 2026-12-07).
--
-- Run after 20261206120000_studio_plan_coupons.sql.
-- Rollback: supabase/rollback/20261207100000_studio_coach_trial.down.sql
-- Additive: new columns on studio_plan, studio_coupons and coaching_businesses; one new function;
-- studio_my_plan returns more fields (old fields unchanged).
--
-- Every coach business gets a free trial (studio_plan.trial_days, 30) from trial_started_at.
-- A trial coupon (studio_coupons.trial_days, VIPCO = 60) makes the trial that long instead.
-- Businesses that exist when this runs start their trial NOW (nobody is locked the day it runs).
-- When the trial ends the coach app is closed (status 'expired'); nothing is ever charged here.
-- Parents and players are never part of this.

begin;

alter table public.studio_plan add column if not exists trial_days int not null default 30 check (trial_days >= 0);
update public.studio_plan set trial_days = 30, updated_at = now() where id = 1;

alter table public.studio_coupons add column if not exists trial_days int check (trial_days is null or trial_days > 0);
alter table public.studio_coupons drop constraint if exists studio_coupons_percent_off_check;
alter table public.studio_coupons add constraint studio_coupons_percent_off_check check (percent_off between 0 and 100);
alter table public.studio_coupons drop constraint if exists studio_coupons_gives_something;
-- VIPCO: same code as before, now a 2-month trial instead of a permanent 100% discount
update public.studio_coupons set percent_off = 0, trial_days = 60, note = 'התנסות חודשיים' where code = 'vipco';
alter table public.studio_coupons add constraint studio_coupons_gives_something check (percent_off > 0 or trial_days is not null);

alter table public.coaching_businesses add column if not exists trial_started_at timestamptz;
update public.coaching_businesses set trial_started_at = now() where trial_started_at is null;
alter table public.coaching_businesses alter column trial_started_at set default now();
alter table public.coaching_businesses alter column trial_started_at set not null;

-- a new business: the trial starts now (or when the owner's first business started), with no coupon;
-- a coupon is added only through studio_apply_coupon
create or replace function public.studio_business_trial_start()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.trial_started_at := least(now(), coalesce((select min(trial_started_at) from coaching_businesses where owner_id = new.owner_id), now()));
  new.coupon_code := null;
  new.coupon_at := null;
  return new;
end $$;
drop trigger if exists studio_business_trial_start on public.coaching_businesses;
create trigger studio_business_trial_start before insert on public.coaching_businesses
  for each row execute function public.studio_business_trial_start();

-- the coach's plan: price, coupon, trial, and whether the coach app is open
--   status: 'trial' (open until trial_ends_at), 'free' (a 100% coupon), 'expired' (closed)
create or replace function public.studio_my_plan(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_price numeric; v_plan_days int; v_code text; v_pct int; v_at timestamptz; v_cdays int; v_start timestamptz;
  v_days int; v_end timestamptz; v_net numeric;
begin
  if not studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  select monthly_price, trial_days into v_price, v_plan_days from studio_plan where id = 1;
  select b.coupon_code, b.coupon_at, c.percent_off, c.trial_days, b.trial_started_at
    into v_code, v_at, v_pct, v_cdays, v_start
    from coaching_businesses b left join studio_coupons c on c.code = b.coupon_code where b.id = p_business;
  v_days := greatest(coalesce(v_plan_days, 30), coalesce(v_cdays, 0));
  v_end := v_start + make_interval(days => v_days);
  v_net := round(v_price * (100 - coalesce(v_pct, 0)) / 100.0, 2);
  return jsonb_build_object(
    'monthly_price', v_price, 'currency', 'ILS',
    'coupon', v_code, 'percent_off', coalesce(v_pct, 0), 'coupon_at', v_at,
    'net_price', v_net,
    'trial_days', v_days, 'trial_started_at', v_start, 'trial_ends_at', v_end,
    'days_left', greatest(0, ceil(extract(epoch from (v_end - now())) / 86400.0))::int,
    'status', case when v_net = 0 then 'free' when now() < v_end then 'trial' else 'expired' end);
end $$;

-- is this code valid? (for the sign-up form, before the business exists)
create or replace function public.studio_check_coupon(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c studio_coupons;
begin
  if auth.uid() is null then raise exception 'not authorized'; end if;
  select * into c from studio_coupons where code = lower(trim(coalesce(p_code, '')));
  if not found or not c.active then raise exception 'coupon not valid'; end if;
  if c.max_uses is not null and (select count(*) from coaching_businesses where coupon_code = c.code) >= c.max_uses then
    raise exception 'coupon used up';
  end if;
  return jsonb_build_object('percent_off', c.percent_off, 'trial_days', c.trial_days);
end $$;

revoke all on function public.studio_check_coupon(text) from public, anon;
grant execute on function public.studio_check_coupon(text) to authenticated;

commit;
notify pgrst, 'reload schema';
