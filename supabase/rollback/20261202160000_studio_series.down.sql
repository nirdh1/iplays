-- Rollback for 20261202160000_studio_series.sql.
-- Sessions created by a series stay (they are ordinary sessions); only the link to the series goes.
begin;
drop function if exists public.studio_family_fixed();
drop function if exists public.studio_end_series(uuid, text);
drop function if exists public.studio_extend_series(uuid, int);
drop function if exists public.studio_create_series(uuid, text, timestamptz, int, text, int, numeric, int, uuid, uuid[]);
drop function if exists public.studio_series_notify(uuid, text, text);
drop function if exists public.studio_series_add_weeks(uuid, timestamptz, int);
drop index if exists public.coaching_sessions_series;
alter table public.coaching_sessions drop column if exists series_id;
drop table if exists public.coaching_series_members;
drop table if exists public.coaching_series;
notify pgrst, 'reload schema';
commit;
