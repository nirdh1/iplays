-- Rollback of 20261207160000_studio_price_list.sql. Removes the card offers (the list only; trainees' cards stay).
begin;
create or replace function public.studio_public_coach(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', p.slug, 'name', b.name, 'sport', b.sport, 'bio', b.bio, 'area', p.area,
    'phone', case when p.show_phone and b.phone <> '' then b.phone end,
    'price', case when p.show_price then b.default_price end,
    'minutes', b.default_minutes,
    'trial_on', p.trial_on, 'trial_price', p.trial_price,
    'slots', coalesce((select jsonb_agg(jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.starts_at)
                         from (select x.starts_at, x.ends_at from public.studio_slots(b.id, 14) x order by x.starts_at limit 12) s), '[]'::jsonb))
  from public.coaching_public_pages p
  join public.coaching_businesses b on b.id = p.business_id
  where p.slug = lower(trim(coalesce(p_slug, ''))) and p.published
$$;
drop function if exists public.studio_family_prices(uuid);
drop function if exists public.studio_delete_price_card(uuid);
drop function if exists public.studio_save_price_card(uuid, uuid, int, numeric, int, text);
drop function if exists public.studio_price_list(uuid);
drop function if exists public.studio_cards_json(uuid);
drop table if exists public.coaching_price_cards;
commit;
notify pgrst, 'reload schema';
