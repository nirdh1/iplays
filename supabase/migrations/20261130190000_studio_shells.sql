-- New product shells (Coach Studio + Family), pilot only.
-- Rollback: supabase/rollback/20261130190000_studio_shells.down.sql
--
-- Additive only.
--   1. studio_pilot_users: accounts that see the new shells. Rows are added by
--      the operator in the SQL editor only. Everyone else keeps today's app.
--   2. profiles.account_types accepts 'coach' (display preference, not a permission).
--   3. add_family_child(): a parent creates a child profile without a team
--      (private-coaching families often have none yet). Same player row the
--      team app uses, so the child keeps one lifelong profile.

begin;

create table if not exists public.studio_pilot_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 200),
  added_at timestamptz not null default now()
);
alter table public.studio_pilot_users enable row level security;
revoke all on public.studio_pilot_users from anon, authenticated;

create or replace function public.studio_pilot_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from studio_pilot_users where user_id = auth.uid());
$$;
revoke all on function public.studio_pilot_enabled() from public, anon;
grant execute on function public.studio_pilot_enabled() to authenticated;

alter table public.profiles drop constraint if exists profiles_account_types_check;
alter table public.profiles add constraint profiles_account_types_check
  check (account_types <@ array['parent', 'club', 'player', 'coach']::text[] and cardinality(account_types) between 1 and 4);

create or replace function public.add_family_child(p_first text, p_last text, p_birth_year int)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_player uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_first, ''))) not between 1 and 40 then raise exception 'first name required'; end if;
  if p_birth_year is not null and p_birth_year not between 2000 and extract(year from now())::int then
    raise exception 'invalid birth year';
  end if;
  if (select count(*) from player_guardians where user_id = auth.uid() and relation = 'parent') >= 10 then
    raise exception 'too many children';
  end if;
  insert into players (team_id, first_name, last_name, birth_year, created_by)
  values (null, trim(p_first), left(trim(coalesce(p_last, '')), 40), p_birth_year, auth.uid())
  returning id into v_player;
  insert into player_guardians (player_id, user_id, relation) values (v_player, auth.uid(), 'parent');
  return v_player;
end $$;
revoke all on function public.add_family_child(text, text, int) from public, anon;
grant execute on function public.add_family_child(text, text, int) to authenticated;

commit;
