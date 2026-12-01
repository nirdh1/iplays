-- iplays — repair the list of allowed notification kinds.
--
-- Run before 20261201100000_studio_profile.sql. No rollback needed: it only
-- widens a check constraint; no row is changed or deleted.
--
-- Why: 20261103600000_app_feedback.sql read the current list with a regex
-- that expects quoted words ('a', 'b'). The list written by the migration
-- before it is in the form '{a,b}'::text[] (no quotes per word), so the regex
-- found nothing and the new constraint allowed only the feedback kinds. On a
-- database where the migrations ran in that order, every team notification
-- (training changes, match changes, join requests, gallery, rides...) fails
-- the check, and the action that queues it fails with it.
-- This puts back every kind any migration ever added, keeps any extra kind
-- already allowed, and reads both forms of the definition.

begin;

do $$
declare
  v_def text;
  v_kinds text[];
begin
  if to_regclass('public.notification_outbox') is null then return; end if;
  select pg_get_constraintdef(oid) into v_def from pg_constraint
  where conname = 'notification_outbox_kind_check' and conrelid = 'public.notification_outbox'::regclass;
  -- every lower-case word in the definition except the column name and the type
  select coalesce(array_agg(distinct m[1]), '{}') into v_kinds
  from regexp_matches(coalesce(v_def, ''), '([a-z_]+)', 'g') m
  where m[1] not in ('kind', 'text', 'any', 'array', 'check', 'not', 'valid');
  v_kinds := v_kinds || array[
    'absence', 'activity', 'announcement', 'coaching_session_cancelled', 'coaching_session_changed',
    'feedback', 'feedback_reply', 'gallery_album', 'gallery_removed', 'gallery_report',
    'join_decision', 'join_request', 'live_goal', 'match_change', 'match_result',
    'payment', 'payment_reminder', 'player_left', 'player_removed', 'roster_review',
    'self_claim', 'self_claim_decision', 'team_claim', 'team_claim_decision', 'training'];
  select array_agg(distinct k order by k) into v_kinds from unnest(v_kinds) k;
  alter table public.notification_outbox drop constraint if exists notification_outbox_kind_check;
  execute format('alter table public.notification_outbox add constraint notification_outbox_kind_check check (kind = any (%L::text[])) not valid', v_kinds);
end $$;

commit;
