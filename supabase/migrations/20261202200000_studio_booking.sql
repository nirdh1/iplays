-- iplays studio — booking a free time slot, a waitlist for full sessions, and a cancellation policy.
--
-- Run after 20261202180000_studio_rides.sql.
-- Rollback: supabase/rollback/20261202200000_studio_booking.down.sql
-- Additive only: new columns with defaults, two new tables, new and replaced functions.
-- No existing row is changed (self booking starts OFF for every coach).
--
--   1. Cancellation policy per business: cancel_hours (default 24) and late_cancel_charge (default on).
--      A family that cancels later than that is marked late_cancel. A late cancel is charged
--      like an attended session (punch card or session price) unless the coach waives it, or
--      someone from the waitlist takes the place.
--   2. coaching_availability: the coach's weekly free hours (weekday, from-to, slot length,
--      place, price). With self_booking on, a linked family picks a free slot and a one-to-one
--      session is created and booked. Slots that overlap an existing session are not offered.
--   3. coaching_waitlist: a family joins the waitlist of a full session. When a place frees
--      up, the first in line is booked automatically and told.

begin;

-- 1. policy -------------------------------------------------------------------------------------
alter table public.coaching_businesses
  add column if not exists cancel_hours int not null default 24,
  add column if not exists late_cancel_charge boolean not null default true,
  add column if not exists self_booking boolean not null default false;
alter table public.coaching_businesses drop constraint if exists coaching_businesses_cancel_hours_check;
alter table public.coaching_businesses add constraint coaching_businesses_cancel_hours_check check (cancel_hours between 0 and 168);
grant update (cancel_hours, late_cancel_charge, self_booking) on public.coaching_businesses to authenticated;

alter table public.coaching_bookings add column if not exists late_cancel boolean not null default false;

-- Mark a late cancel when a family cancels inside the policy window (the coach cancelling is never late).
create or replace function public.studio_booking_late_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz; v_hours int; v_charge boolean; v_owner uuid;
begin
  if old.status = 'booked' and new.status = 'cancelled' then
    select s.starts_at, b.cancel_hours, b.late_cancel_charge, b.owner_id into v_start, v_hours, v_charge, v_owner
      from public.coaching_sessions s join public.coaching_businesses b on b.id = s.business_id where s.id = new.session_id;
    new.late_cancel := v_charge and v_hours > 0 and v_start > now() and v_start - now() < make_interval(hours => v_hours)
      and auth.uid() is distinct from v_owner;
  elsif new.status = 'booked' and old.status = 'cancelled' then
    new.late_cancel := false;
  end if;
  return new;
end $$;
drop trigger if exists coaching_bookings_late on public.coaching_bookings;
create trigger coaching_bookings_late before update of status on public.coaching_bookings
  for each row execute function public.studio_booking_late_trg();

-- A late cancel counts like an attended session for cards and balances (replaces the
-- versions from 20261202140000_studio_packages.sql).
create or replace function public.studio_package_booking_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.status = 'booked' and new.attendance in ('present', 'late')) or (new.status = 'cancelled' and new.late_cancel) then
    perform public.studio_punch_session(new.business_id, new.player_id, new.session_id);
  else
    delete from public.coaching_package_uses where session_id = new.session_id and player_id = new.player_id;
  end if;
  return new;
end $$;
drop trigger if exists coaching_bookings_punch on public.coaching_bookings;
create trigger coaching_bookings_punch after insert or update of attendance, status, late_cancel on public.coaching_bookings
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
     where x.business_id = p_business and x.player_id = p_player
       and ((x.status = 'booked' and x.attendance in ('present', 'late')) or (x.status = 'cancelled' and x.late_cancel))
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
    where x.business_id = p_business and s.status <> 'cancelled'
      and ((x.status = 'booked' and x.attendance in ('present', 'late')) or (x.status = 'cancelled' and x.late_cancel))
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

-- The coach waives a late cancel (no charge, punch given back).
create or replace function public.studio_waive_late_cancel(p_session uuid, p_player uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.coaching_bookings x set late_cancel = false
   where x.session_id = p_session and x.player_id = p_player and x.late_cancel
     and exists (select 1 from public.coaching_businesses b where b.id = x.business_id and b.owner_id = auth.uid());
  if not found then raise exception 'not authorized' using errcode = '42501'; end if;
end $$;

-- The policy of each coach of my children (shown next to "cancel").
create or replace function public.studio_family_policies()
returns table (business_id uuid, business_name text, cancel_hours int, late_cancel_charge boolean, self_booking boolean)
language sql stable security definer set search_path = '' as $$
  select distinct b.id, b.name, b.cancel_hours, b.late_cancel_charge, b.self_booking
  from public.coaching_player_links l join public.coaching_businesses b on b.id = l.business_id
  where l.status = 'active' and auth.uid() is not null and public.is_player_parent_or_self(l.player_id)
$$;

-- 2. free hours and self booking -----------------------------------------------------------------
create table if not exists public.coaching_availability (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  weekday int not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  slot_minutes int not null default 60 check (slot_minutes between 15 and 240),
  venue text not null default '' check (char_length(venue) <= 250),
  price numeric(8, 2) check (price is null or price between 0 and 10000),
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
alter table public.coaching_availability enable row level security;
revoke all on public.coaching_availability from anon, authenticated;
grant select, insert, update (weekday, start_time, end_time, slot_minutes, venue, price), delete on public.coaching_availability to authenticated;
drop policy if exists availability_owner on public.coaching_availability;
create policy availability_owner on public.coaching_availability for all to authenticated
  using (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- Free slots of a business for the coming days. Internal.
create or replace function public.studio_slots(p_business uuid, p_days int)
returns table (starts_at timestamptz, ends_at timestamptz, venue text, price numeric)
language sql stable security definer set search_path = '' as $$
  with d as (
    select (now() at time zone 'Asia/Jerusalem')::date + i as day from generate_series(0, least(greatest(p_days, 1), 60) - 1) i
  ), c as (
    select distinct on (t) t, slot_minutes, venue, price from (
      select ((d.day + a.start_time) + make_interval(mins => a.slot_minutes * k)) at time zone 'Asia/Jerusalem' as t,
        a.slot_minutes, a.venue, a.price
      from public.coaching_availability a
      join d on extract(dow from d.day)::int = a.weekday
      cross join lateral generate_series(0, floor(extract(epoch from (a.end_time - a.start_time)) / 60 / a.slot_minutes)::int - 1) k
      where a.business_id = p_business
    ) x order by t, price nulls last
  )
  select c.t, c.t + make_interval(mins => c.slot_minutes), c.venue, c.price from c
  where c.t > now() + interval '2 hours'
    and not exists (select 1 from public.coaching_sessions s where s.business_id = p_business and s.status = 'scheduled'
                    and s.starts_at < c.t + make_interval(mins => c.slot_minutes) and s.ends_at > c.t)
  order by 1
$$;

-- What a family may book, for one child, across the child's coaches that allow self booking.
create or replace function public.studio_family_slots(p_player uuid, p_days int default 14)
returns table (business_id uuid, business_name text, starts_at timestamptz, ends_at timestamptz, venue text, price numeric)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, x.starts_at, x.ends_at, coalesce(nullif(x.venue, ''), nullif(b.default_venue, ''), ''), x.price
  from public.coaching_player_links l
  join public.coaching_businesses b on b.id = l.business_id
  cross join lateral public.studio_slots(b.id, p_days) x
  where l.player_id = p_player and l.status = 'active' and b.self_booking
    and auth.uid() is not null and public.is_player_parent_or_self(p_player)
  order by x.starts_at
$$;

create or replace function public.studio_book_slot(p_player uuid, p_business uuid, p_starts timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.coaching_businesses%rowtype; v_slot record; v_s uuid; v_first text;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized' using errcode = '42501'; end if;
  -- one booking at a time per coach, so two families cannot take the same slot
  select * into b from public.coaching_businesses where id = p_business for update;
  if not found or not b.self_booking or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not linked' using errcode = '42501';
  end if;
  select * into v_slot from public.studio_slots(p_business, 60) x where x.starts_at = p_starts;
  if not found then raise exception 'slot unavailable' using errcode = '22023'; end if;
  if (select count(*) from public.coaching_bookings x join public.coaching_sessions s on s.id = x.session_id
      where x.business_id = p_business and x.player_id = p_player and x.status = 'booked' and s.starts_at > now()) >= 8 then
    raise exception 'too many bookings' using errcode = '22023';
  end if;
  select first_name into v_first from public.players where id = p_player;
  insert into public.coaching_sessions (business_id, title, starts_at, ends_at, venue, capacity, price)
  values (p_business, 'אימון אישי · ' || v_first, v_slot.starts_at, v_slot.ends_at,
          coalesce(nullif(v_slot.venue, ''), nullif(b.default_venue, ''), 'יתואם עם המאמן'), 1, v_slot.price)
  returning id into v_s;
  insert into public.coaching_bookings (session_id, business_id, player_id) values (v_s, p_business, p_player);
  perform public.notify_users(array[b.owner_id], null, 'coaching_session_changed', 'נקבע אימון חדש',
    v_first || ' · ' || to_char(v_slot.starts_at at time zone 'Asia/Jerusalem', 'DD/MM HH24:MI'), '#studio/coach/calendar', v_s, null);
  return v_s;
end $$;

-- 3. waitlist -------------------------------------------------------------------------------------
create table if not exists public.coaching_waitlist (
  session_id uuid not null,
  business_id uuid not null,
  player_id uuid not null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (session_id, player_id),
  foreign key (session_id, business_id) references public.coaching_sessions (id, business_id) on delete restrict,
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
alter table public.coaching_waitlist enable row level security;
revoke all on public.coaching_waitlist from anon, authenticated;

create or replace function public.studio_set_waitlist(p_session uuid, p_player uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized' using errcode = '42501'; end if;
  if not p_on then
    delete from public.coaching_waitlist where session_id = p_session and player_id = p_player;
    return;
  end if;
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or s.starts_at <= now() or s.status <> 'scheduled' then raise exception 'session unavailable' using errcode = '22023'; end if;
  if not public.coaching_link_active(s.business_id, p_player) then raise exception 'not linked' using errcode = '42501'; end if;
  if s.group_id is not null and not exists (select 1 from public.coaching_group_members
     where group_id = s.group_id and player_id = p_player and left_at is null) then raise exception 'not in group'; end if;
  if exists (select 1 from public.coaching_bookings where session_id = p_session and player_id = p_player and status = 'booked') then
    raise exception 'already booked' using errcode = '23505';
  end if;
  if (select count(*) from public.coaching_bookings where session_id = p_session and status = 'booked') < s.capacity then
    raise exception 'not full' using errcode = '22023';
  end if;
  insert into public.coaching_waitlist (session_id, business_id, player_id) values (p_session, s.business_id, p_player)
  on conflict do nothing;
end $$;

create or replace function public.studio_my_waitlist()
returns table (session_id uuid, player_id uuid, place int)
language sql stable security definer set search_path = '' as $$
  select w.session_id, w.player_id,
    (select count(*) from public.coaching_waitlist o where o.session_id = w.session_id and o.created_at <= w.created_at)::int
  from public.coaching_waitlist w join public.coaching_sessions s on s.id = w.session_id
  where auth.uid() is not null and public.is_player_parent_or_self(w.player_id) and s.starts_at > now()
$$;

-- When a booking is cancelled, the first in line takes the place and is told.
create or replace function public.studio_waitlist_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; w record; v_first text;
begin
  if not (old.status = 'booked' and new.status = 'cancelled') then return new; end if;
  select * into s from public.coaching_sessions where id = new.session_id for update;
  if not found or s.status <> 'scheduled' or s.starts_at <= now() then return new; end if;
  loop
    select * into w from public.coaching_waitlist where session_id = new.session_id order by created_at limit 1;
    exit when not found;
    exit when (select count(*) from public.coaching_bookings where session_id = new.session_id and status = 'booked') >= s.capacity;
    delete from public.coaching_waitlist where session_id = w.session_id and player_id = w.player_id;
    continue when not public.coaching_link_active(s.business_id, w.player_id);
    if exists (select 1 from public.coaching_bookings where session_id = w.session_id and player_id = w.player_id) then
      update public.coaching_bookings set status = 'booked', cancelled_at = null, cancelled_by = null, booked_at = now(),
             booked_by = w.created_by, attendance = 'pending'
       where session_id = w.session_id and player_id = w.player_id and status = 'cancelled';
    else
      insert into public.coaching_bookings (session_id, business_id, player_id, booked_by) values (w.session_id, s.business_id, w.player_id, w.created_by);
    end if;
    -- the place was filled: no charge for the late cancel
    update public.coaching_bookings set late_cancel = false where session_id = new.session_id and player_id = new.player_id and late_cancel;
    select first_name into v_first from public.players where id = w.player_id;
    perform public.notify_users(public.studio_ride_family_users(w.player_id), null, 'coaching_session_changed', 'התפנה מקום',
      v_first || ' נרשם ל' || s.title || ' · ' || to_char(s.starts_at at time zone 'Asia/Jerusalem', 'DD/MM HH24:MI'),
      '#studio/family/calendar', s.id, null);
    exit;
  end loop;
  return new;
end $$;
drop trigger if exists coaching_bookings_waitlist on public.coaching_bookings;
create trigger coaching_bookings_waitlist after update of status on public.coaching_bookings
  for each row execute function public.studio_waitlist_trg();

-- The coach: waitlist and late cancels of a session.
create or replace function public.studio_session_extras(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'waitlist', coalesce((select jsonb_agg(jsonb_build_object('player_id', w.player_id, 'first_name', p.first_name, 'last_name', p.last_name) order by w.created_at)
      from public.coaching_waitlist w join public.players p on p.id = w.player_id where w.session_id = p_session), '[]'::jsonb),
    'late', coalesce((select jsonb_agg(jsonb_build_object('player_id', x.player_id, 'first_name', p.first_name, 'last_name', p.last_name, 'cancelled_at', x.cancelled_at))
      from public.coaching_bookings x join public.players p on p.id = x.player_id where x.session_id = p_session and x.late_cancel), '[]'::jsonb))
  where exists (select 1 from public.coaching_sessions s join public.coaching_businesses b on b.id = s.business_id
                where s.id = p_session and b.owner_id = auth.uid())
$$;

revoke all on function public.studio_booking_late_trg(), public.studio_waive_late_cancel(uuid, uuid), public.studio_family_policies(),
  public.studio_slots(uuid, int), public.studio_family_slots(uuid, int), public.studio_book_slot(uuid, uuid, timestamptz),
  public.studio_set_waitlist(uuid, uuid, boolean), public.studio_my_waitlist(), public.studio_waitlist_trg(), public.studio_session_extras(uuid)
  from public, anon, authenticated;
grant execute on function public.studio_waive_late_cancel(uuid, uuid), public.studio_family_policies(),
  public.studio_family_slots(uuid, int), public.studio_book_slot(uuid, uuid, timestamptz),
  public.studio_set_waitlist(uuid, uuid, boolean), public.studio_my_waitlist(), public.studio_session_extras(uuid) to authenticated;
-- the replaced card functions keep their grants (create or replace keeps privileges)

notify pgrst, 'reload schema';
commit;
