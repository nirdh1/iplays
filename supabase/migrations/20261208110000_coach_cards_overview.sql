-- Coach upgrade: one owner-only list of all punch cards in the business (Payments > cards tab).
-- Read-only function; no table or data changes.
begin;

create or replace function public.studio_business_cards(p_business uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', k.id, 'player_id', k.player_id, 'sessions_total', k.sessions_total, 'price', k.price,
      'started_on', k.started_on, 'expires_on', k.expires_on, 'note', k.note, 'closed', k.closed_at is not null,
      'used', (select count(*) from public.coaching_package_uses u where u.package_id = k.id))
      order by k.started_on desc, k.created_at desc), '[]'::jsonb)
  from public.coaching_packages k
  where k.business_id = p_business and public.studio_is_owner(p_business)
    and public.coaching_link_active(p_business, k.player_id)
$$;

revoke all on function public.studio_business_cards(uuid) from public, anon, authenticated;
grant execute on function public.studio_business_cards(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
