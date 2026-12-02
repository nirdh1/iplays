-- iplays studio — the calendar as a board: tap an hour to add, tap an item to edit or delete.
--
-- Run after 20261203150000_studio_training_plans.sql.
-- Rollback: supabase/rollback/20261203160000_studio_calendar_events.down.sql
-- Additive: one new table (the player's own calendar items) and new functions. No existing
-- row is changed. The only hard delete is studio_delete_session(), and only for a session that
-- nobody ever booked, waited for, asked a ride to, or linked an album / package use to
-- (otherwise the coach cancels it as before, which notifies the families).
--
-- Who sees what:
--   * the player's own items (an extra training, gym, a neighbourhood game...) belong to the
--     player: the player (relation 'self') and the child's parent read, add, edit and remove
--     them. Nobody else: no coach, no team staff, no club, no platform admin.
--   * removing an item is a soft remove (deleted_at), so a mistake can be restored.

begin;

-- 1. the player's own calendar items ---------------------------------------------------------
create table if not exists public.studio_player_events (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete restrict,
  kind text not null default 'training' check (kind in ('training', 'game', 'fitness', 'other')),
  title text not null check (char_length(trim(title)) between 2 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  venue text not null default '' check (char_length(venue) <= 120),
  note text not null default '' check (char_length(note) <= 300),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null,
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);
create index if not exists studio_player_events_player_idx on public.studio_player_events (player_id, starts_at) where deleted_at is null;
alter table public.studio_player_events enable row level security;
revoke all on public.studio_player_events from anon, authenticated;

-- The caller's players' items between two times (at most 62 days), oldest first.
create or replace function public.studio_family_events(p_from timestamptz, p_to timestamptz)
returns table (id uuid, player_id uuid, first_name text, kind text, title text, starts_at timestamptz,
               ends_at timestamptz, venue text, note text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.player_id, p.first_name, e.kind, e.title, e.starts_at, e.ends_at, e.venue, e.note
  from public.studio_player_events e
  join public.players p on p.id = e.player_id
  where auth.uid() is not null and e.deleted_at is null
    and p_to > p_from and p_to - p_from <= interval '62 days'
    and e.starts_at < p_to and e.ends_at > p_from
    and exists (select 1 from public.player_guardians g where g.player_id = e.player_id
                and g.user_id = auth.uid() and g.relation in ('parent', 'self'))
  order by e.starts_at, e.created_at
$$;

-- Add (p_id null) or edit an item. Returns its id.
create or replace function public.studio_save_event(
  p_id uuid, p_player uuid, p_kind text, p_title text, p_starts timestamptz, p_minutes int,
  p_venue text default '', p_note text default ''
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_player uuid := p_player;
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_id is not null then
    select player_id into v_player from public.studio_player_events where id = p_id and deleted_at is null;
    if v_player is null then raise exception 'not found' using errcode = 'P0002'; end if;
    -- an item cannot move to another child
    if p_player is not null and p_player <> v_player then raise exception 'not allowed' using errcode = '42501'; end if;
  end if;
  if v_player is null or not public.is_player_owner(v_player) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_starts is null or p_minutes is null or p_minutes < 5 or p_minutes > 600 then
    raise exception 'bad time' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.studio_player_events (player_id, kind, title, starts_at, ends_at, venue, note)
    values (v_player, coalesce(p_kind, 'training'), trim(coalesce(p_title, '')), p_starts,
            p_starts + make_interval(mins => p_minutes), left(trim(coalesce(p_venue, '')), 120), left(trim(coalesce(p_note, '')), 300))
    returning id into v_id;
  else
    update public.studio_player_events set kind = coalesce(p_kind, kind), title = trim(coalesce(p_title, '')),
      starts_at = p_starts, ends_at = p_starts + make_interval(mins => p_minutes),
      venue = left(trim(coalesce(p_venue, '')), 120), note = left(trim(coalesce(p_note, '')), 300), updated_at = now()
    where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- Soft-remove an item (the player or the child's parent).
create or replace function public.studio_remove_event(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_player uuid;
begin
  select player_id into v_player from public.studio_player_events where id = p_id and deleted_at is null;
  if v_player is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if auth.uid() is null or not public.is_player_owner(v_player) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.studio_player_events set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
end $$;

-- 2. the coach deletes a session nobody used ---------------------------------------------------
-- Allowed only for the business owner and only while the session has no booking (of any
-- status, so attendance and payment history are never lost), no waitlist, no ride, no album
-- and no package use. The plan snapshot assigned to it goes with it. Otherwise: 'session in use'
-- (the screen then offers to cancel, which keeps everything and notifies the families).
create or replace function public.studio_delete_session(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype;
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  if auth.uid() is null or not exists (select 1 from public.coaching_businesses b where b.id = s.business_id and b.owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if exists (select 1 from public.coaching_bookings where session_id = p_session)
     or exists (select 1 from public.coaching_waitlist where session_id = p_session)
     or exists (select 1 from public.coaching_ride_needs where session_id = p_session)
     or exists (select 1 from public.coaching_session_albums where session_id = p_session)
     or exists (select 1 from public.coaching_package_uses where session_id = p_session) then
    raise exception 'session in use' using errcode = 'P0001';
  end if;
  delete from public.coaching_plan_assignments where session_id = p_session;
  delete from public.coaching_sessions where id = p_session;
end $$;

revoke all on function public.studio_family_events(timestamptz, timestamptz),
  public.studio_save_event(uuid, uuid, text, text, timestamptz, int, text, text),
  public.studio_remove_event(uuid), public.studio_delete_session(uuid) from public, anon, authenticated;
grant execute on function public.studio_family_events(timestamptz, timestamptz),
  public.studio_save_event(uuid, uuid, text, text, timestamptz, int, text, text),
  public.studio_remove_event(uuid), public.studio_delete_session(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
