-- Rollback of 20261203190000_studio_event_kinds.sql. Items saved as 'team' or 'private' are
-- moved to 'training' first (the old constraint does not know them). Run only with approval.
begin;
update public.studio_player_events set kind = 'training' where kind in ('team', 'private');
alter table public.studio_player_events drop constraint if exists studio_player_events_kind_check;
alter table public.studio_player_events add constraint studio_player_events_kind_check
  check (kind in ('training', 'game', 'fitness', 'other'));
alter table public.studio_player_events alter column kind set default 'training';
notify pgrst, 'reload schema';
commit;
