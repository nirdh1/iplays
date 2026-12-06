-- iPlays Studio — coach subscription price and discount coupons (display + record only).
--
-- Run after 20261203210000_studio_admin_users.sql.
-- Rollback: supabase/rollback/20261206120000_studio_plan_coupons.down.sql
-- Additive: two new tables, two new columns on coaching_businesses, three functions.
--
-- Nothing is charged here and nothing is locked: the coach sees the monthly price (79 ₪) and can
-- enter a coupon; the price after the discount is shown and kept on the business. Charging, if it
-- comes, will read the same fields.

begin;

-- one row: the coach plan's monthly price
create table if not exists public.studio_plan (
  id int primary key default 1 check (id = 1),
  monthly_price numeric(10,2) not null check (monthly_price >= 0),
  currency text not null default 'ILS',
  updated_at timestamptz not null default now()
);
insert into public.studio_plan (id, monthly_price) values (1, 79)
on conflict (id) do update set monthly_price = 79, updated_at = now();

create table if not exists public.studio_coupons (
  code text primary key check (code = lower(code) and code ~ '^[a-z0-9_-]{3,32}$'),
  percent_off int not null check (percent_off between 1 and 100),
  active boolean not null default true,
  max_uses int check (max_uses is null or max_uses > 0),
  note text not null default '',
  created_at timestamptz not null default now()
);
insert into public.studio_coupons (code, percent_off, note) values ('vipco', 100, 'VIP: 100% הנחה')
on conflict (code) do nothing;

alter table public.coaching_businesses add column if not exists coupon_code text references public.studio_coupons (code);
alter table public.coaching_businesses add column if not exists coupon_at timestamptz;

-- no direct access: read and apply through the functions below
alter table public.studio_plan enable row level security;
alter table public.studio_coupons enable row level security;
revoke all on public.studio_plan, public.studio_coupons from public, anon, authenticated;

-- the coach's plan: price, coupon, price after the discount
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

create or replace function public.studio_apply_coupon(p_business uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code text := lower(trim(coalesce(p_code, '')));
  c studio_coupons;
begin
  if not studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  select * into c from studio_coupons where code = v_code;
  if not found or not c.active then raise exception 'coupon not valid'; end if;
  if c.max_uses is not null and (select count(*) from coaching_businesses where coupon_code = c.code and id <> p_business) >= c.max_uses then
    raise exception 'coupon used up';
  end if;
  update coaching_businesses set coupon_code = c.code, coupon_at = now() where id = p_business;
  return studio_my_plan(p_business);
end $$;

create or replace function public.studio_remove_coupon(p_business uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  update coaching_businesses set coupon_code = null, coupon_at = null where id = p_business;
  return studio_my_plan(p_business);
end $$;

revoke all on function public.studio_my_plan(uuid) from public, anon;
revoke all on function public.studio_apply_coupon(uuid, text) from public, anon;
revoke all on function public.studio_remove_coupon(uuid) from public, anon;
grant execute on function public.studio_my_plan(uuid) to authenticated;
grant execute on function public.studio_apply_coupon(uuid, text) to authenticated;
grant execute on function public.studio_remove_coupon(uuid) to authenticated;

commit;
notify pgrst, 'reload schema';
