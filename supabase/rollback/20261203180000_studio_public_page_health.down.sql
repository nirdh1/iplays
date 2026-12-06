-- Rollback of 20261203180000_studio_public_page_health.sql. Drops the public page, trial requests and
-- health declarations (and their rows). Run only with explicit approval in production.
begin;
drop function if exists public.studio_health_status(uuid);
drop function if exists public.studio_sign_health(uuid, jsonb, text, text);
drop function if exists public.studio_health(uuid);
drop function if exists public.studio_health_questions();
drop function if exists public.studio_set_trial_status(uuid, text);
drop function if exists public.studio_trial_requests(uuid);
drop function if exists public.studio_trial_request(text, text, text, text, int, timestamptz, text, boolean);
drop function if exists public.studio_public_coach(text);
drop function if exists public.studio_save_public_page(uuid, text, boolean, text, boolean, boolean, boolean, numeric);
drop function if exists public.studio_public_page(uuid);
drop function if exists public.studio_owns_business(uuid);
drop table if exists public.coaching_health_declarations;
drop table if exists public.coaching_trial_requests;
drop table if exists public.coaching_public_pages;
notify pgrst, 'reload schema';
commit;
