-- iplays studio — a fixed (weekly) session is open for sign-up.
--
-- User decision 2026-12-06: in a fixed session trainees sign up by themselves; the coach MAY still book
-- fixed players or single trainees, but does not have to. studio_create_series is the same as before, plus:
-- while places are left, the group (or every active trainee when there is more than one place) is told once
-- that the fixed session is open for sign-up. Existing series and their bookings are not touched.
--
-- Run after 20261206150000_studio_coach_bookings.sql.
-- Rollback: supabase/rollback/20261206160000_studio_series_open_signup.down.sql (restores the previous body).

begin;

create or replace function public.studio_create_series(p_business uuid, p_title text, p_first timestamptz, p_minutes int,
  p_venue text, p_capacity int, p_price numeric, p_weeks int, p_group uuid, p_players uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_players uuid[]; v_coach text; v_local timestamp := p_first at time zone 'Asia/Jerusalem';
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
  -- open for sign-up: while places are left, tell the group (or every active trainee when there is more than one place);
  -- the fixed players already got the notice above
  if cardinality(coalesce(p_players, '{}')) < p_capacity then
    if p_group is not null then
      v_players := array(select m.player_id from public.coaching_group_members m
                         where m.group_id = p_group and m.left_at is null and public.coaching_link_active(p_business, m.player_id));
    elsif p_capacity > 1 then
      v_players := array(select l.player_id from public.coaching_player_links l where l.business_id = p_business and l.status = 'active');
    end if;
    v_players := array(select x from unnest(v_players) x where x <> all (coalesce(p_players, '{}')));
    if cardinality(v_players) > 0 then
      select name into v_coach from public.coaching_businesses where id = p_business;
      perform public.notify_users(public.studio_family_of(v_players), null, 'coaching_session_changed',
        'אימון קבוע נפתח לרישום: ' || trim(p_title),
        'כל יום ' || v_days[extract(dow from v_local)::int + 1] || ' ב-' || to_char(v_local, 'HH24:MI') || ' · ' || trim(p_venue) || ' · ' || v_coach
          || '. נרשמים באפליקציה לכל מפגש.',
        '#studio/family/home', v_id, null);
    end if;
  end if;
  return v_id;
end $$;


commit;
notify pgrst, 'reload schema';
