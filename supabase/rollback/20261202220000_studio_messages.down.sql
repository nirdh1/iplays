-- Rollback for 20261202220000_studio_messages.sql.
-- WARNING: drops the coach's messages to trainees. Notifications already in the bell stay;
-- the remind_hours column and the two notification kinds stay too (harmless).
begin;
drop function if exists public.studio_family_messages(int);
drop function if exists public.studio_messages(uuid, int);
drop function if exists public.studio_delete_message(uuid);
drop function if exists public.studio_send_message(uuid, text, uuid, text, text);
drop function if exists public.studio_queue_all_reminders();
drop function if exists public.studio_my_reminders();
drop function if exists public.studio_queue_reminders(uuid);
drop table if exists public.coaching_message_recipients;
drop table if exists public.coaching_messages;
drop index if exists public.notification_outbox_reminder_once;
notify pgrst, 'reload schema';
commit;
