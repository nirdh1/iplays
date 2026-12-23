-- Finance lookup helpers answer only people who may see the row.
-- charge_row is used by row policies and by the payment functions; it now returns
-- the charge only to the child's family or to club/team finance staff, so nobody
-- else can read a charge by its id. The id-only helpers are not for anonymous visitors.

create or replace function public.charge_row(p_charge uuid)
returns club_charges
language sql stable security definer set search_path = public
as $$
  select c.* from club_charges c
  where c.id = p_charge
    and (is_my_child(c.player_id) or can_club_finance(c.club_id, c.team_id, 1));
$$;

revoke execute on function public.charge_row(uuid) from public, anon;
revoke execute on function public.activity_club(uuid) from public, anon;
revoke execute on function public.collection_team(uuid) from public, anon;
revoke execute on function public.team_has_fund_manager(uuid) from public, anon;
grant execute on function public.charge_row(uuid) to authenticated;
grant execute on function public.activity_club(uuid) to authenticated;
grant execute on function public.collection_team(uuid) to authenticated;
grant execute on function public.team_has_fund_manager(uuid) to authenticated;
