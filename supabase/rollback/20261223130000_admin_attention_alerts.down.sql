-- Rollback of 20261223130000_admin_attention_alerts.sql: no more admin alerts for new users / new coaching
-- businesses, no admin_attention(). Bell rows already sent stay (they are the admin's own notifications),
-- so the 'admin_alert' kind stays allowed. No user data is removed.
begin;
drop trigger if exists admin_alert_new_user on public.profiles;
drop trigger if exists admin_alert_new_business on public.coaching_businesses;
drop function if exists public.admin_alert_new_user_trg();
drop function if exists public.admin_alert_new_business_trg();
drop function if exists public.admin_attention();
commit;
notify pgrst, 'reload schema';
