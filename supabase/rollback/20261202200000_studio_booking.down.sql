-- Rollback for 20261202200000_studio_booking.sql.
-- WARNING: drops the coach's free hours and the waitlists. Sessions already booked stay.
-- The new columns stay (defaults, harmless); late cancels stop being charged.
begin;
drop trigger if exists coaching_bookings_waitlist on public.coaching_bookings;
drop trigger if exists coaching_bookings_late on public.coaching_bookings;
drop function if exists public.studio_session_extras(uuid);
drop function if exists public.studio_waitlist_trg();
drop function if exists public.studio_my_waitlist();
drop function if exists public.studio_set_waitlist(uuid, uuid, boolean);
drop function if exists public.studio_book_slot(uuid, uuid, timestamptz);
drop function if exists public.studio_family_slots(uuid, int);
drop function if exists public.studio_slots(uuid, int);
drop function if exists public.studio_family_policies();
drop function if exists public.studio_waive_late_cancel(uuid, uuid);
drop function if exists public.studio_booking_late_trg();
drop table if exists public.coaching_waitlist;
drop table if exists public.coaching_availability;
-- card functions as in 20261202140000_studio_packages.sql
create or replace function public.studio_package_booking_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'booked' and new.attendance in ('present', 'late') then
    perform public.studio_punch_session(new.business_id, new.player_id, new.session_id);
  else
    delete from public.coaching_package_uses where session_id = new.session_id and player_id = new.player_id;
  end if;
  return new;
end $$;
drop trigger if exists coaching_bookings_punch on public.coaching_bookings;
create trigger coaching_bookings_punch after insert or update of attendance, status on public.coaching_bookings
  for each row execute function public.studio_package_booking_trg();
create or replace function public.studio_add_package(p_business uuid, p_player uuid, p_sessions int, p_price numeric,
  p_started date, p_expires date, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; r record;
begin
  if not public.studio_is_owner(p_business) or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  insert into public.coaching_packages (business_id, player_id, sessions_total, price, started_on, expires_on, note)
  values (p_business, p_player, p_sessions, p_price, coalesce(p_started, current_date), p_expires, left(trim(coalesce(p_note, '')), 200))
  returning id into v_id;
  for r in
    select x.session_id from public.coaching_bookings x join public.coaching_sessions s on s.id = x.session_id
     where x.business_id = p_business and x.player_id = p_player and x.status = 'booked' and x.attendance in ('present', 'late')
       and (s.starts_at at time zone 'Asia/Jerusalem')::date >= coalesce(p_started, current_date)
       and not exists (select 1 from public.coaching_package_uses u where u.session_id = x.session_id and u.player_id = p_player)
     order by s.starts_at
  loop
    exit when public.studio_punch_session(p_business, p_player, r.session_id) is null;
  end loop;
  return v_id;
end $$;
create or replace function public.studio_account_rows(p_business uuid, p_player uuid default null)
returns table (player_id uuid, charged numeric, paid numeric, balance numeric, uncovered int,
  sessions_left int, cards_open int, next_expiry date)
language sql stable security definer set search_path = '' as $$
  with links as (
    select l.player_id from public.coaching_player_links l
     where l.business_id = p_business and l.status = 'active' and (p_player is null or l.player_id = p_player)
  ), cards as (
    select k.player_id, k.price, k.closed_at, k.expires_on, k.sessions_total,
      (select count(*) from public.coaching_package_uses u where u.package_id = k.id)::int as used
    from public.coaching_packages k join links using (player_id) where k.business_id = p_business
  ), open_cards as (
    select * from cards where closed_at is null and used < sessions_total
      and (expires_on is null or expires_on >= (now() at time zone 'Asia/Jerusalem')::date)
  ), loose as (
    select x.player_id, count(*)::int as n,
      sum(coalesce(s.price, d.price, b.default_price, 0)) as amount
    from public.coaching_bookings x
    join links using (player_id)
    join public.coaching_sessions s on s.id = x.session_id
    join public.coaching_businesses b on b.id = x.business_id
    left join public.coaching_trainee_details d on d.business_id = x.business_id and d.player_id = x.player_id
    where x.business_id = p_business and x.status = 'booked' and x.attendance in ('present', 'late') and s.status <> 'cancelled'
      and not exists (select 1 from public.coaching_package_uses u where u.session_id = x.session_id and u.player_id = x.player_id)
    group by x.player_id
  ), pay as (
    select g.player_id, sum(g.amount) as amount from public.coaching_ledger g join links using (player_id)
     where g.business_id = p_business and g.kind = 'income' group by g.player_id
  )
  select l.player_id,
    coalesce((select sum(c.price) from cards c where c.player_id = l.player_id), 0) + coalesce(lo.amount, 0),
    coalesce(pa.amount, 0),
    coalesce((select sum(c.price) from cards c where c.player_id = l.player_id), 0) + coalesce(lo.amount, 0) - coalesce(pa.amount, 0),
    coalesce(lo.n, 0),
    coalesce((select sum(o.sessions_total - o.used) from open_cards o where o.player_id = l.player_id), 0)::int,
    (select count(*) from open_cards o where o.player_id = l.player_id)::int,
    (select min(o.expires_on) from open_cards o where o.player_id = l.player_id)
  from links l
  left join loose lo using (player_id)
  left join pay pa using (player_id)
$$;

notify pgrst, 'reload schema';
commit;
