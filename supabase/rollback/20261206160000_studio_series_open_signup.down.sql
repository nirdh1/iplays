-- Rollback of 20261206160000_studio_series_open_signup.sql: the previous studio_create_series (from 20261202160000_studio_series.sql).
begin;

create or replace function public.studio_create_series(p_business uuid, p_title text, p_first timestamptz, p_minutes int,
  p_venue text, p_capacity int, p_price numeric, p_weeks int, p_group uuid, p_players uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_local timestamp := p_first at time zone 'Asia/Jerusalem';
  v_days text[] := array['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
begin
  if not exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_weeks not between 1 and 26 then raise exception 'bad weeks' using errcode = '22023'; end if;
  if p_first < now() - interval '1 day' then raise exception 'start in the past' using errcode = '22023'; end if;
  if cardinality(coalesce(p_players, '{}')) > p_capacity then raise exception 'capacity below' using errcode = '22023'; end if;
  if exists (select 1 from unnest(coalesce(p_players, '{}')) p where not public.coaching_link_active(p_business, p)) then
    raise exception 'not linked' using errcode = '42501';
  end if;
  if p_group is not null and not exists (select 1 from public.coaching_groups where id = p_group and business_id = p_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  insert into public.coaching_series (business_id, group_id, title, minutes, venue, capacity, price)
  values (p_business, p_group, trim(p_title), p_minutes, trim(p_venue), p_capacity, p_price)
  returning id into v_id;
  insert into public.coaching_series_members (series_id, business_id, player_id)
  select distinct v_id, p_business, p from unnest(coalesce(p_players, '{}')) p;
  perform public.studio_series_add_weeks(v_id, p_first, p_weeks);
  perform public.studio_series_notify(v_id, 'נקבע אימון קבוע',
    trim(p_title) || ' · כל יום ' || v_days[extract(dow from v_local)::int + 1] || ' ב-' || to_char(v_local, 'HH24:MI'));
  return v_id;
end $$;


commit;
notify pgrst, 'reload schema';
