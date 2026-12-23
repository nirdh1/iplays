-- Rollback of 20261223100000_security_finance_lookups.sql (previous definition and grants).
create or replace function public.charge_row(p_charge uuid)
returns club_charges
language sql stable security definer set search_path = public
as $$
  select * from club_charges where id = p_charge;
$$;
grant execute on function public.charge_row(uuid) to anon, authenticated;
grant execute on function public.activity_club(uuid) to anon, authenticated;
grant execute on function public.collection_team(uuid) to anon, authenticated;
grant execute on function public.team_has_fund_manager(uuid) to anon, authenticated;
