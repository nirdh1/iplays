-- Rollback of 20261207100000_studio_coach_trial.sql. VIPCO goes back to 100% off; trials are forgotten.
begin;
drop function if exists public.studio_check_coupon(text);
drop trigger if exists studio_business_trial_start on public.coaching_businesses;
drop function if exists public.studio_business_trial_start();
create or replace function public.studio_my_plan(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_price numeric; v_code text; v_pct int; v_at timestamptz;
begin
  if not studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  select monthly_price into v_price from studio_plan where id = 1;
  select b.coupon_code, b.coupon_at, c.percent_off into v_code, v_at, v_pct
    from coaching_businesses b left join studio_coupons c on c.code = b.coupon_code where b.id = p_business;
  return jsonb_build_object(
    'monthly_price', v_price, 'currency', 'ILS',
    'coupon', v_code, 'percent_off', coalesce(v_pct, 0), 'coupon_at', v_at,
    'net_price', round(v_price * (100 - coalesce(v_pct, 0)) / 100.0, 2));
end $$;
alter table public.studio_coupons drop constraint if exists studio_coupons_gives_something;
update public.studio_coupons set percent_off = 100, note = 'VIP: 100% הנחה' where code = 'vipco';
delete from public.studio_coupons where percent_off = 0 and code <> 'vipco' and not exists (select 1 from public.coaching_businesses b where b.coupon_code = studio_coupons.code);
alter table public.studio_coupons drop constraint if exists studio_coupons_percent_off_check;
alter table public.studio_coupons add constraint studio_coupons_percent_off_check check (percent_off between 1 and 100) not valid;
alter table public.studio_coupons drop column if exists trial_days;
alter table public.studio_plan drop column if exists trial_days;
alter table public.coaching_businesses drop column if exists trial_started_at;
commit;
notify pgrst, 'reload schema';
