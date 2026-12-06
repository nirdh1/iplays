-- Rollback of 20261206120000_studio_plan_coupons.sql. Removes the coupon on every business.
begin;
drop function if exists public.studio_remove_coupon(uuid);
drop function if exists public.studio_apply_coupon(uuid, text);
drop function if exists public.studio_my_plan(uuid);
alter table public.coaching_businesses drop column if exists coupon_at;
alter table public.coaching_businesses drop column if exists coupon_code;
drop table if exists public.studio_coupons;
drop table if exists public.studio_plan;
commit;
notify pgrst, 'reload schema';
