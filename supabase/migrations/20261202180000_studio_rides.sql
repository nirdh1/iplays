-- iplays studio — rides (טרמפים) to and from a coach's session.
--
-- Run after 20261202160000_studio_series.sql.
-- Rollback: supabase/rollback/20261202180000_studio_rides.down.sql
-- Additive only: one new table and new functions. No existing row is changed.
--
--   * A parent (or an 18+ player) asks for a ride for a child booked to a session:
--     to, from or both, with the area they live in and, optionally, a pickup address.
--   * Other families with a child booked to the same session see the request with the
--     child's first name and the AREA only. One of them can take it.
--   * The exact address and the asking parent's phone are shown only to the driver who
--     took it; the asking family sees the driver's name and phone. Both sides are notified.
--   * The coach sees the requests of their session (names and areas, no address).
-- Reads and writes go through the functions below; the table is closed to clients.

begin;

create table if not exists public.coaching_ride_needs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  business_id uuid not null,
  player_id uuid not null,
  direction text not null default 'both' check (direction in ('to', 'from', 'both')),
  area text not null check (char_length(trim(area)) between 1 and 60),
  address text not null default '' check (char_length(address) <= 120),
  note text not null default '' check (char_length(note) <= 200),
  taken_by uuid references auth.users (id) on delete set null,
  taken_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (session_id, player_id),
  foreign key (session_id, business_id) references public.coaching_sessions (id, business_id) on delete restrict,
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
alter table public.coaching_ride_needs enable row level security;
revoke all on public.coaching_ride_needs from anon, authenticated;

-- Is the caller a parent (or the player) of a child booked to this session? Internal.
create or replace function public.studio_session_family(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.coaching_bookings x
    where x.session_id = p_session and x.status = 'booked' and public.is_player_parent_or_self(x.player_id))
$$;

create or replace function public.studio_ride_family_users(p_player uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct g.user_id), '{}') from public.player_guardians g
   where g.player_id = p_player and g.relation in ('parent', 'self')
$$;

-- Ask for a ride (or change the request).
create or replace function public.studio_ride_request(p_session uuid, p_player uuid, p_direction text, p_area text,
  p_address text default '', p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_id uuid;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into s from public.coaching_sessions where id = p_session;
  if not found or s.status <> 'scheduled' or s.starts_at <= now() then raise exception 'session unavailable' using errcode = '22023'; end if;
  if not exists (select 1 from public.coaching_bookings where session_id = p_session and player_id = p_player and status = 'booked') then
    raise exception 'not booked' using errcode = '22023';
  end if;
  if p_direction not in ('to', 'from', 'both') then raise exception 'bad direction' using errcode = '22023'; end if;
  insert into public.coaching_ride_needs (session_id, business_id, player_id, direction, area, address, note)
  values (p_session, s.business_id, p_player, p_direction, trim(p_area), left(trim(coalesce(p_address, '')), 120), left(trim(coalesce(p_note, '')), 200))
  on conflict (session_id, player_id) do update
    set direction = excluded.direction, area = excluded.area, address = excluded.address, note = excluded.note
  returning id into v_id;
  return v_id;
end $$;

-- Withdraw a request. A driver who had taken it is told.
create or replace function public.studio_ride_withdraw(p_need uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare n public.coaching_ride_needs%rowtype; v_first text;
begin
  select * into n from public.coaching_ride_needs where id = p_need for update;
  if not found or not public.is_player_parent_or_self(n.player_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  delete from public.coaching_ride_needs where id = p_need;
  if n.taken_by is not null then
    select first_name into v_first from public.players where id = n.player_id;
    perform public.notify_users(array[n.taken_by], null, 'coaching_session_changed', 'כבר לא צריך טרמפ',
      v_first || ' כבר לא צריך טרמפ לאימון', '#studio/family/calendar', n.session_id, null);
  end if;
end $$;

-- Take a ride request (p_take) or give it back.
create or replace function public.studio_ride_take(p_need uuid, p_take boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare n public.coaching_ride_needs%rowtype; v_first text; v_driver text;
begin
  select * into n from public.coaching_ride_needs where id = p_need for update;
  if not found or auth.uid() is null or not public.studio_session_family(n.session_id) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if public.is_player_parent_or_self(n.player_id) then raise exception 'own request' using errcode = '22023'; end if;
  select first_name into v_first from public.players where id = n.player_id;
  select coalesce(nullif(full_name, ''), 'הורה מהאימון') into v_driver from public.profiles where id = auth.uid();
  if p_take then
    if n.taken_by is not null and n.taken_by <> auth.uid() then raise exception 'ride taken' using errcode = '23505'; end if;
    if n.taken_by = auth.uid() then return; end if;
    update public.coaching_ride_needs set taken_by = auth.uid(), taken_at = now() where id = p_need;
    perform public.notify_users(public.studio_ride_family_users(n.player_id), null, 'coaching_session_changed', 'יש טרמפ',
      coalesce(v_driver, 'הורה מהאימון') || ' ייקח את ' || v_first, '#studio/family/calendar', n.session_id, null);
  else
    if n.taken_by is distinct from auth.uid() then raise exception 'not authorized' using errcode = '42501'; end if;
    update public.coaching_ride_needs set taken_by = null, taken_at = null where id = p_need;
    perform public.notify_users(public.studio_ride_family_users(n.player_id), null, 'coaching_session_changed', 'הטרמפ בוטל',
      coalesce(v_driver, 'הורה מהאימון') || ' לא יוכל לקחת את ' || v_first || '. הבקשה פתוחה שוב.', '#studio/family/calendar', n.session_id, null);
  end if;
end $$;

-- The requests of one session, as the caller may see them.
create or replace function public.studio_session_rides(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', n.id, 'player_id', n.player_id, 'first_name', p.first_name, 'direction', n.direction,
      'area', n.area, 'note', n.note,
      'mine', public.is_player_parent_or_self(n.player_id),
      'taken', n.taken_by is not null,
      'taken_by_me', n.taken_by = auth.uid(),
      'driver_name', case when n.taken_by is not null then coalesce(nullif(dr.full_name, ''), 'הורה מהאימון') end,
      'driver_phone', case when public.is_player_parent_or_self(n.player_id) then dr.phone end,
      'address', case when public.is_player_parent_or_self(n.player_id) or n.taken_by = auth.uid() then n.address end,
      'asker_phone', case when n.taken_by = auth.uid() then ask.phone end
    ) order by n.created_at), '[]'::jsonb)
  from public.coaching_ride_needs n
  join public.players p on p.id = n.player_id
  left join public.profiles dr on dr.id = n.taken_by
  left join public.profiles ask on ask.id = n.created_by
  where n.session_id = p_session and auth.uid() is not null
    and (public.studio_session_family(p_session)
         or exists (select 1 from public.coaching_businesses b where b.id = n.business_id and b.owner_id = auth.uid()))
$$;

-- Open requests per coming session of my children (for a badge on the calendar).
create or replace function public.studio_family_rides()
returns table (session_id uuid, open_needs int, my_status text)
language sql stable security definer set search_path = '' as $$
  select x.session_id,
    (select count(*) from public.coaching_ride_needs n where n.session_id = x.session_id and n.taken_by is null
       and not public.is_player_parent_or_self(n.player_id))::int,
    (select case when n.taken_by is null then 'waiting' else 'taken' end from public.coaching_ride_needs n
      where n.session_id = x.session_id and public.is_player_parent_or_self(n.player_id) limit 1)
  from public.coaching_bookings x join public.coaching_sessions s on s.id = x.session_id
  where x.status = 'booked' and s.status = 'scheduled' and s.starts_at > now() and s.starts_at < now() + interval '60 days'
    and auth.uid() is not null and public.is_player_parent_or_self(x.player_id)
  group by x.session_id
$$;

revoke all on function public.studio_session_family(uuid), public.studio_ride_family_users(uuid),
  public.studio_ride_request(uuid, uuid, text, text, text, text), public.studio_ride_withdraw(uuid),
  public.studio_ride_take(uuid, boolean), public.studio_session_rides(uuid), public.studio_family_rides()
  from public, anon, authenticated;
grant execute on function public.studio_ride_request(uuid, uuid, text, text, text, text), public.studio_ride_withdraw(uuid),
  public.studio_ride_take(uuid, boolean), public.studio_session_rides(uuid), public.studio_family_rides() to authenticated;

notify pgrst, 'reload schema';
commit;
