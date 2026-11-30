-- iPlays Studio dashboards (additive only).
--   1. coaching_ledger: the coach's own income and expense entries (lessons, assistant coaches,
--      equipment, venue rental...). Only the business owner can see or change them.
--      Families never see the ledger. Nothing is charged through iPlays.
--   2. coaching_development.achieved_at: a coach marks a goal as achieved, so the family
--      dashboard can show goals reached. Set through studio_set_goal_achieved().
begin;

create table if not exists public.coaching_ledger (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses(id) on delete restrict,
  kind text not null check (kind in ('income', 'expense')),
  category text not null check (category in ('lesson', 'package', 'other_income', 'coach', 'equipment', 'venue', 'transport', 'other_expense')),
  amount numeric(10, 2) not null check (amount > 0 and amount <= 1000000),
  occurred_on date not null default current_date,
  note text not null default '' check (char_length(note) <= 200),
  player_id uuid references public.players(id) on delete set null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'income') = (category in ('lesson', 'package', 'other_income')))
);
create index if not exists coaching_ledger_business_day on public.coaching_ledger (business_id, occurred_on);
alter table public.coaching_ledger enable row level security;
revoke all on public.coaching_ledger from anon, authenticated;
grant select, insert, delete on public.coaching_ledger to authenticated;
drop policy if exists ledger_owner_read on public.coaching_ledger;
create policy ledger_owner_read on public.coaching_ledger for select to authenticated using (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists ledger_owner_insert on public.coaching_ledger;
create policy ledger_owner_insert on public.coaching_ledger for insert to authenticated with check (
  created_by = auth.uid()
  and exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
  and (player_id is null or exists (select 1 from public.coaching_player_links l where l.business_id = coaching_ledger.business_id and l.player_id = coaching_ledger.player_id)));
-- an owner may remove a wrong entry of their own business
drop policy if exists ledger_owner_delete on public.coaching_ledger;
create policy ledger_owner_delete on public.coaching_ledger for delete to authenticated using (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));

alter table public.coaching_development add column if not exists achieved_at timestamptz;

create or replace function public.studio_set_goal_achieved(p_entry uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.coaching_development d join public.coaching_businesses b on b.id = d.business_id
    where d.id = p_entry and d.kind = 'goal' and b.owner_id = auth.uid()
  ) then raise exception 'not authorized'; end if;
  update public.coaching_development set achieved_at = case when p_on then coalesce(achieved_at, now()) else null end where id = p_entry;
end $$;
revoke all on function public.studio_set_goal_achieved(uuid, boolean) from public, anon;
grant execute on function public.studio_set_goal_achieved(uuid, boolean) to authenticated;

commit;
notify pgrst, 'reload schema';
