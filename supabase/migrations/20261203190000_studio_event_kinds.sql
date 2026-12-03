-- Studio calendar: the family's own items get the kinds the app shows in colour.
--   team    = אימון קבוצה (sky, shield)
--   private = אימון אישי  (violet, whistle)
--   game    = משחק        (gold, ball)
--   other   = אחר         (grey, star)
-- 'training' and 'fitness' stay allowed for rows saved before; the app shows them as
-- אימון אישי and אחר. No row is changed. New items default to 'private'.
begin;
alter table public.studio_player_events drop constraint if exists studio_player_events_kind_check;
alter table public.studio_player_events add constraint studio_player_events_kind_check
  check (kind in ('team', 'private', 'game', 'other', 'training', 'fitness'));
alter table public.studio_player_events alter column kind set default 'private';
notify pgrst, 'reload schema';
commit;
