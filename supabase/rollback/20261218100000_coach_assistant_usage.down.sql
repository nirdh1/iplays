-- Rollback of 20261218100000_coach_assistant_usage.sql (drops only what it added).
drop function if exists public.coach_assistant_tick(int);
drop table if exists public.coach_assistant_usage;
