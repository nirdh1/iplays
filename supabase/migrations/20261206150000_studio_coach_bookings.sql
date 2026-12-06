-- iplays studio — the coach books a trainee, and the coach hears about bookings.
--
-- Run after 20261203170000_studio_club_staff.sql.
-- Rollback: supabase/rollback/20261206150000_studio_coach_bookings.down.sql
-- Additive: one function, one trigger. No existing row is changed.
--
--   * studio_coach_book(session, player, book): the business owner books (or cancels) one of his trainees
--     for a scheduled future session. Places are respected; the family is told (new rows by the existing
--     studio_booking_by_coach trigger, rebooking and cancelling here). A coach cancelling is never a late cancel.
--   * When a family (anyone but the owner) books or cancels, the owner and the session's staff coach
--     get a notice. Fixed-series bookings made by the system are not announced.

begin;

create or replace function public.studio_coach_book(p_session uuid, p_player uuid, p_book boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_status text; v_first text;
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or not public.studio_is_owner(s.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if s.status <> 'scheduled' or s.starts_at <= now() then raise exception 'session unavailable' using errcode = '22023'; end if;
  if not public.coaching_link_active(s.business_id, p_player) then raise exception 'not linked' using errcode = '42501'; end if;
  select status into v_status from public.coaching_bookings where session_id = p_session and player_id = p_player;
  if not p_book then
    update public.coaching_bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid()
     where session_id = p_session and player_id = p_player and status = 'booked';
    if found then
      select first_name into v_first from public.players where id = p_player;
      perform public.notify_users(public.studio_family_of(array[p_player]), null, 'coaching_session_changed',
        'המאמן ביטל את הרישום של ' || v_first, s.title || ' · ' || public.studio_when(s.starts_at),
        '#studio/family/calendar', s.id, null);
    end if;
    return 'cancelled';
  end if;
  if v_status = 'booked' then return 'booked'; end if;
  if (select count(*) from public.coaching_bookings where session_id = p_session and status = 'booked') >= s.capacity then
    raise exception 'session full' using errcode = '22023';
  end if;
  if v_status = 'cancelled' then
    update public.coaching_bookings
       set status = 'booked', cancelled_at = null, cancelled_by = null, booked_at = now(), booked_by = auth.uid(), attendance = 'pending'
     where session_id = p_session and player_id = p_player;
    -- the insert trigger (studio_booking_by_coach) tells the family about a new row; a rebooked row needs it here
    select first_name into v_first from public.players where id = p_player;
    perform public.notify_users(public.studio_family_of(array[p_player]), null, 'coaching_session_changed',
      'נקבע אימון ל' || v_first, s.title || ' · ' || public.studio_when(s.starts_at) || ' · ' || s.venue,
      '#studio/family/calendar', s.id, null);
  else
    insert into public.coaching_bookings (session_id, business_id, player_id) values (s.id, s.business_id, p_player);
  end if;
  delete from public.coaching_waitlist where session_id = p_session and player_id = p_player;
  return 'booked';
end $$;
revoke all on function public.studio_coach_book(uuid, uuid, boolean) from public, anon;
grant execute on function public.studio_coach_book(uuid, uuid, boolean) to authenticated;

-- The coach hears when a family books or cancels (not his own actions, not the system's).
create or replace function public.studio_booking_to_coach_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_owner uuid; v_first text; v_title text; v_users uuid[];
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' and new.status = 'booked' then v_title := ' נרשם/ה ל';
  elsif tg_op = 'UPDATE' and old.status = 'cancelled' and new.status = 'booked' then v_title := ' נרשם/ה ל';
  elsif tg_op = 'UPDATE' and old.status = 'booked' and new.status = 'cancelled' then
    v_title := case when new.late_cancel then ' ביטל/ה (ביטול מאוחר) את ' else ' ביטל/ה את ' end;
  else return new;
  end if;
  select * into s from public.coaching_sessions where id = new.session_id;
  if not found or s.starts_at <= now() then return new; end if;
  select owner_id into v_owner from public.coaching_businesses where id = new.business_id;
  if auth.uid() = v_owner or auth.uid() is not distinct from s.coach_user_id then return new; end if;
  select first_name into v_first from public.players where id = new.player_id;
  v_users := array_remove(array[v_owner, s.coach_user_id], null);
  perform public.notify_users(v_users, null, 'coaching_session_changed', v_first || v_title || s.title,
    public.studio_when(s.starts_at) || ' · ' || (select count(*) from public.coaching_bookings where session_id = s.id and status = 'booked')
      || '/' || s.capacity || ' רשומים',
    '#studio/coach/calendar', s.id, null);
  return new;
end $$;
revoke all on function public.studio_booking_to_coach_trg() from public, anon, authenticated;
drop trigger if exists studio_booking_to_coach on public.coaching_bookings;
create trigger studio_booking_to_coach after insert or update of status on public.coaching_bookings
  for each row execute function public.studio_booking_to_coach_trg();

commit;
notify pgrst, 'reload schema';
