-- Rollback of 20261130190000_studio_shells.sql.
-- Children created with add_family_child stay (they are real profiles).
-- Fails if a profile already uses account type 'coach'; remove it from those rows first.
begin;
drop function if exists public.add_family_child(text, text, int);
alter table public.profiles drop constraint if exists profiles_account_types_check;
alter table public.profiles add constraint profiles_account_types_check
  check (account_types <@ array['parent', 'club', 'player']::text[] and cardinality(account_types) between 1 and 3);
drop function if exists public.studio_pilot_enabled();
drop table if exists public.studio_pilot_users;
commit;
