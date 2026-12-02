-- iplays studio — every update the coach records reaches the families in the bell, and a note on
-- a session ("להגיע עם נעלי ספורט").
--
-- Run after 20261203120000_studio_trainee_games.sql.
-- Rollback: supabase/rollback/20261203130000_studio_coach_updates.down.sql
-- Additive only: one column with a default, triggers and functions. No existing row is changed.
--
-- Notices are written only when the business owner makes the change (the same request), so a
-- family booking a free hour or a waitlist promotion never sends these. Series (fixed sessions)
-- keep their own notice (studio_series_notify) and are skipped here.
--   1. coaching_sessions.note: a short note to the participants (<= 300).
--   2. New session (not a series): families of the group, or of all active trainees when the
--      session is open to everyone (capacity > 1). A one-to-one session notifies nobody here;
--      the booking notice below tells that family.
--   3. The coach books a trainee: that family.
--   4. Development record the family may see (visibility 'family'): training report, measurement,
--      goal, feedback: that family.
--   5. Home task: that family. 6. New punch card: that family.
--   7. studio_set_session_note(p_session, p_note): the coach changes the note; booked families
--      are told when it is not empty.
--      studio_family_session_notes(): notes of the caller's coming sessions.

begin;

-- 1. the note ---------------------------------------------------------------------------------
alter table public.coaching_sessions add column if not exists note text not null default '';
alter table public.coaching_sessions drop constraint if exists coaching_sessions_note_check;
alter table public.coaching_sessions add constraint coaching_sessions_note_check check (char_length(note) <= 300);

-- helpers --------------------------------------------------------------------------------------
create or replace function public.studio_family_of(p_players uuid[])
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array(select distinct g.user_id from public.player_guardians g
                        where g.player_id = any(p_players) and g.relation in ('parent', 'self')), '{}')
$$;
revoke all on function public.studio_family_of(uuid[]) from public, anon, authenticated;

create or replace function public.studio_is_owner(p_business uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.coaching_businesses b where b.id = p_business and b.owner_id = auth.uid())
$$;
revoke all on function public.studio_is_owner(uuid) from public, anon, authenticated;

create or replace function public.studio_when(p_at timestamptz)
returns text language sql immutable set search_path = '' as $$
  select 'יום ' || (array['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'])[extract(dow from p_at at time zone 'Asia/Jerusalem')::int + 1]
    || ' ' || to_char(p_at at time zone 'Asia/Jerusalem', 'FMDD.FMMM') || ' ב-' || to_char(p_at at time zone 'Asia/Jerusalem', 'HH24:MI')
$$;

-- 2. new session -------------------------------------------------------------------------------
create or replace function public.studio_session_created_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_players uuid[]; v_coach text;
begin
  if new.series_id is not null or new.starts_at <= now() or not public.studio_is_owner(new.business_id) then return new; end if;
  if new.group_id is not null then
    v_players := array(select m.player_id from public.coaching_group_members m
                       where m.group_id = new.group_id and m.left_at is null
                         and public.coaching_link_active(new.business_id, m.player_id));
  elsif new.capacity > 1 then
    v_players := array(select l.player_id from public.coaching_player_links l where l.business_id = new.business_id and l.status = 'active');
  else
    return new;
  end if;
  select name into v_coach from public.coaching_businesses where id = new.business_id;
  perform public.notify_users(public.studio_family_of(v_players), null, 'coaching_session_changed', 'אימון חדש: ' || new.title,
    public.studio_when(new.starts_at) || ' · ' || new.venue || ' · ' || v_coach || '. אפשר להירשם באפליקציה.'
      || case when new.note <> '' then ' ' || new.note else '' end,
    '#studio/family/home', new.id, null);
  return new;
end $$;
drop trigger if exists studio_session_created on public.coaching_sessions;
create trigger studio_session_created after insert on public.coaching_sessions
  for each row execute function public.studio_session_created_trg();

-- 3. the coach books a trainee -----------------------------------------------------------------
create or replace function public.studio_booking_by_coach_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_first text;
begin
  if new.status <> 'booked' or not public.studio_is_owner(new.business_id) then return new; end if;
  select * into s from public.coaching_sessions where id = new.session_id;
  if s.series_id is not null or s.starts_at <= now() then return new; end if;
  select first_name into v_first from public.players where id = new.player_id;
  perform public.notify_users(public.studio_family_of(array[new.player_id]), null, 'coaching_session_changed',
    'נקבע אימון ל' || v_first, s.title || ' · ' || public.studio_when(s.starts_at) || ' · ' || s.venue
      || case when s.note <> '' then '. ' || s.note else '' end,
    '#studio/family/calendar', s.id, null);
  return new;
end $$;
drop trigger if exists studio_booking_by_coach on public.coaching_bookings;
create trigger studio_booking_by_coach after insert on public.coaching_bookings
  for each row execute function public.studio_booking_by_coach_trg();

-- 4. development records the family may see ----------------------------------------------------
create or replace function public.studio_development_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_first text; v_title text; v_body text;
begin
  if new.visibility <> 'family' or not public.studio_is_owner(new.business_id) then return new; end if;
  select first_name into v_first from public.players where id = new.player_id;
  if new.kind = 'measurement' then
    v_title := 'מדידה חדשה ל' || v_first;
    v_body := new.title || ': ' || rtrim(to_char(new.measured_value, 'FM999999990.999'), '.') || ' ' || new.unit;
  elsif new.title like 'דוח אימון%' then
    v_title := 'דוח אימון ל' || v_first;
    v_body := left(nullif(new.notes, ''), 200);
  else
    v_title := case new.kind when 'goal' then 'יעד חדש ל' when 'strength' then 'נקודת חוזק ל' when 'improvement' then 'משהו לשפר ל' else 'משוב מהמאמן ל' end || v_first;
    v_body := new.title;
  end if;
  perform public.notify_users(public.studio_family_of(array[new.player_id]), null, 'coaching_message', v_title,
    coalesce(v_body, new.title), '#studio/family/card', new.id, null);
  return new;
end $$;
drop trigger if exists studio_development_notify on public.coaching_development;
create trigger studio_development_notify after insert on public.coaching_development
  for each row execute function public.studio_development_trg();

-- 5. home task ---------------------------------------------------------------------------------
create or replace function public.studio_home_task_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_first text;
begin
  if not public.studio_is_owner(new.business_id) then return new; end if;
  select first_name into v_first from public.players where id = new.player_id;
  perform public.notify_users(public.studio_family_of(array[new.player_id]), null, 'coaching_message', 'משימה חדשה לבית ל' || v_first,
    new.title || case when new.repetitions <> '' then ' · ' || new.repetitions else '' end || ' · עד ' || to_char(new.due_date, 'FMDD.FMMM'),
    '#studio/family/home', new.id, null);
  return new;
end $$;
drop trigger if exists studio_home_task_notify on public.coaching_home_tasks;
create trigger studio_home_task_notify after insert on public.coaching_home_tasks
  for each row execute function public.studio_home_task_trg();

-- 6. new punch card ------------------------------------------------------------------------------
create or replace function public.studio_package_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_first text;
begin
  if not public.studio_is_owner(new.business_id) then return new; end if;
  select first_name into v_first from public.players where id = new.player_id;
  perform public.notify_users(public.studio_family_of(array[new.player_id]), null, 'payment', 'כרטיסייה חדשה ל' || v_first,
    new.sessions_total || ' אימונים · ₪' || rtrim(to_char(new.price, 'FM999999990.99'), '.')
      || case when new.expires_on is not null then ' · בתוקף עד ' || to_char(new.expires_on, 'FMDD.FMMM.YYYY') else '' end,
    '#studio/family/home', new.id, null);
  return new;
end $$;
drop trigger if exists studio_package_notify on public.coaching_packages;
create trigger studio_package_notify after insert on public.coaching_packages
  for each row execute function public.studio_package_trg();

-- 7. the session note ----------------------------------------------------------------------------
create or replace function public.studio_set_session_note(p_session uuid, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_note text := left(trim(coalesce(p_note, '')), 300); v_users uuid[];
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or not public.studio_is_owner(s.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if s.status <> 'scheduled' then raise exception 'session unavailable' using errcode = '22023'; end if;
  if v_note = s.note then return 0; end if;
  update public.coaching_sessions set note = v_note where id = p_session;
  if v_note = '' or s.starts_at <= now() then return 0; end if;
  v_users := public.studio_family_of(array(select b.player_id from public.coaching_bookings b where b.session_id = p_session and b.status = 'booked'));
  perform public.notify_users(v_users, null, 'coaching_message', 'הערה לאימון: ' || s.title,
    public.studio_when(s.starts_at) || ': ' || v_note, '#studio/family/calendar', s.id, null);
  return cardinality(v_users);
end $$;

create or replace function public.studio_family_session_notes()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', s.id, 'note', s.note)), '[]'::jsonb)
  from public.coaching_sessions s
  where s.note <> '' and s.status = 'scheduled' and s.starts_at > now() - interval '3 hours'
    and exists (select 1 from public.coaching_player_links l
                where l.business_id = s.business_id and l.status = 'active' and public.is_player_parent_or_self(l.player_id)
                  and (s.group_id is null or exists (select 1 from public.coaching_group_members m
                         where m.group_id = s.group_id and m.player_id = l.player_id and m.left_at is null)))
$$;

revoke all on function public.studio_set_session_note(uuid, text), public.studio_family_session_notes() from public, anon, authenticated;
grant execute on function public.studio_set_session_note(uuid, text), public.studio_family_session_notes() to authenticated;
revoke all on function public.studio_session_created_trg(), public.studio_booking_by_coach_trg(), public.studio_development_trg(),
  public.studio_home_task_trg(), public.studio_package_trg() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
