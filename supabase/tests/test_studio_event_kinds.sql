-- Tests for 20261203190000_studio_event_kinds.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u::text, true);
$$;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text) to authenticated;
insert into auth.users (id, email) values ('fb000000-0000-4000-8000-0000000000a1', 'ek-parent@test.invalid');
insert into players (id, first_name, last_name, birth_year) values ('fb000000-0000-4000-8000-000000000001', 'תום', 'ק', 2013);
insert into player_guardians (player_id, user_id, relation) values ('fb000000-0000-4000-8000-000000000001', 'fb000000-0000-4000-8000-0000000000a1', 'parent');
-- an item saved before the change keeps its kind
insert into studio_player_events (player_id, kind, title, starts_at, ends_at, created_by)
values ('fb000000-0000-4000-8000-000000000001', 'fitness', 'חדר כושר', now() + interval '1 day', now() + interval '1 day 1 hour', 'fb000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000a1');
select studio_save_event(null, 'fb000000-0000-4000-8000-000000000001', 'team', 'אימון קבוצה', now() + interval '2 days', 90, '', '');
select studio_save_event(null, 'fb000000-0000-4000-8000-000000000001', 'private', 'אימון אישי', now() + interval '3 days', 60, '', '');
select pg_temp.check((select string_agg(kind, ',' order by starts_at) from studio_family_events(now(), now() + interval '7 days')
                      where player_id = 'fb000000-0000-4000-8000-000000000001') = 'fitness,team,private', 'kinds saved');
do $$ begin
  perform studio_save_event(null, 'fb000000-0000-4000-8000-000000000001', 'party', 'מסיבה', now() + interval '4 days', 60, '', '');
  raise exception 'unknown kind accepted';
exception when check_violation then null; end $$;
rollback;
