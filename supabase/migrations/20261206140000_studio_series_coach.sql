-- iplays studio — a fixed coach for a fixed (weekly) session.
--
-- Run after 20261203170000_studio_club_staff.sql (and 20261202160000_studio_series.sql).
-- Rollback: supabase/rollback/20261206140000_studio_series_coach.down.sql
-- Additive: one nullable column, one trigger, one function. No existing row is changed by the migration.
--
--   * coaching_series.coach_user_id: the staff coach who runs every session of the series.
--   * studio_assign_coach_series(session, user): the owner puts a staff coach (or himself: null) on
--     this session and every later scheduled session of its series, and on sessions the series adds later.
--     The coach gets one notice, not one per session.
--   * New series sessions take the series coach while he is still active staff (trigger).

begin;

alter table public.coaching_series add column if not exists coach_user_id uuid references auth.users (id) on delete set null;

create or replace function public.studio_series_session_coach()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if new.series_id is not null and new.coach_user_id is null then
    -- dynamic, so the trigger never breaks inserts if the series or staff migration is rolled back on its own
    begin
      execute 'select s.coach_user_id from public.coaching_series s where s.id = $1
                and exists (select 1 from public.coaching_staff t where t.business_id = $2 and t.user_id = s.coach_user_id and t.status = ''active'')'
        into v using new.series_id, new.business_id;
    exception when undefined_column or undefined_table then v := null;
    end;
    if v is not null then new.coach_user_id := v; end if;
  end if;
  return new;
end $$;
drop trigger if exists coaching_sessions_series_coach on public.coaching_sessions;
create trigger coaching_sessions_series_coach before insert on public.coaching_sessions
  for each row execute function public.studio_series_session_coach();

create or replace function public.studio_assign_coach_series(p_session uuid, p_user uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; r public.coaching_series%rowtype; v_n int;
begin
  select * into s from public.coaching_sessions where id = p_session;
  if not found or not public.studio_is_owner(s.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if s.series_id is null then raise exception 'not a fixed session' using errcode = '22023'; end if;
  if p_user is not null and not exists (select 1 from public.coaching_staff where business_id = s.business_id and user_id = p_user and status = 'active') then
    raise exception 'not on staff' using errcode = '22023';
  end if;
  select * into r from public.coaching_series where id = s.series_id for update;
  update public.coaching_series set coach_user_id = p_user where id = r.id;
  update public.coaching_sessions set coach_user_id = p_user
   where series_id = r.id and status = 'scheduled' and starts_at >= s.starts_at
     and coach_user_id is distinct from p_user;
  get diagnostics v_n = row_count;
  if p_user is not null and r.ended_at is null then
    perform public.notify_users(array[p_user], null, 'coaching_message', 'שובצת לאימון קבוע: ' || r.title,
      'כל המפגשים הבאים · ' || public.studio_when(s.starts_at) || ' · ' || r.venue, '#studio/club/' || s.business_id || '/calendar', s.id, null);
  end if;
  return v_n;
end $$;
revoke all on function public.studio_assign_coach_series(uuid, uuid) from public, anon;
grant execute on function public.studio_assign_coach_series(uuid, uuid) to authenticated;
revoke all on function public.studio_series_session_coach() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
