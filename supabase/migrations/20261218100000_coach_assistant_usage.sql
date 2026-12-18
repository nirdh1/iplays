-- iplays studio — the coach's assistant (free-text commands, 2026-12-18).
-- Rollback: supabase/rollback/20261218100000_coach_assistant_usage.down.sql
--
-- The assistant (Edge Function coach-assistant) reads a coach's free-text command and PROPOSES actions;
-- nothing is written until the coach confirms in the app, and then the app runs the same calls as the
-- regular screens (same permissions). This migration only counts commands per coach per day, so a
-- runaway loop or a leaked session cannot run up the AI bill. The command text itself is not stored.
-- Additive: one new table and one function. No existing row is changed.

create table if not exists public.coach_assistant_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  commands int not null default 0,
  primary key (user_id, day)
);
alter table public.coach_assistant_usage enable row level security;
-- no policies: only the function below touches the table
revoke all on public.coach_assistant_usage from anon, authenticated;

-- Counts one command for the signed-in user (Israel day). Raises 'assistant daily limit' past p_limit.
-- Returns how many commands are left today.
create or replace function public.coach_assistant_tick(p_limit int default 40)
returns int language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'Asia/Jerusalem')::date; v_n int;
begin
  if auth.uid() is null then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then p_limit := 40; end if;
  insert into public.coach_assistant_usage as u (user_id, day, commands) values (auth.uid(), v_day, 1)
  on conflict (user_id, day) do update set commands = u.commands + 1
  returning commands into v_n;
  if v_n > p_limit then raise exception 'assistant daily limit' using errcode = '22023'; end if;
  return p_limit - v_n;
end $$;
revoke all on function public.coach_assistant_tick(int) from public, anon;
grant execute on function public.coach_assistant_tick(int) to authenticated;
