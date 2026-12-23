-- Test: join approval. First parent of an empty team joins at once; later parents wait for a parent
-- already in the team (no staff) or for the staff; an outsider sees nothing while waiting.
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values
  ('5ec00000-0000-4000-8000-0000000002a1', 'first@sec.invalid'),
  ('5ec00000-0000-4000-8000-0000000002a2', 'second@sec.invalid'),
  ('5ec00000-0000-4000-8000-0000000002c1', 'coach@sec.invalid');
insert into teams (id, name, created_by) values
  ('5ec00000-0000-4000-8000-00000000020a', 'Empty U12', '5ec00000-0000-4000-8000-0000000002c1'),
  ('5ec00000-0000-4000-8000-00000000020b', 'Coached U12', '5ec00000-0000-4000-8000-0000000002c1');
delete from team_members where team_id in ('5ec00000-0000-4000-8000-00000000020a', '5ec00000-0000-4000-8000-00000000020b');
insert into team_members (team_id, user_id, role) values ('5ec00000-0000-4000-8000-00000000020b', '5ec00000-0000-4000-8000-0000000002c1', 'coach');
insert into training_sessions (team_id, starts_at, location) values ('5ec00000-0000-4000-8000-00000000020a', now() + interval '1 day', 'Secret Field');
set local role authenticated;

-- 1. the first parent of an empty team joins at once
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000002a1', true);
select public.request_join('5ec00000-0000-4000-8000-00000000020a', null, 'A', 'One', 2014, '', 'parent', true);
select public.is_team_member('5ec00000-0000-4000-8000-00000000020a') as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);

-- 2. the second parent waits and sees nothing of the team
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000002a2', true);
select set_config('sec.req', public.request_join('5ec00000-0000-4000-8000-00000000020a', null, 'B', 'Two', 2014, '', 'parent', true)::text, true);
select not public.is_team_member('5ec00000-0000-4000-8000-00000000020a')
   and (select count(*) from training_sessions where team_id = '5ec00000-0000-4000-8000-00000000020a') = 0
   and (select status from join_requests where id = current_setting('sec.req')::uuid) = 'pending' as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
do $$ begin
  perform public.review_join_request(current_setting('sec.req')::uuid, true);
  raise exception 'FAIL: requester approved own request';
exception when insufficient_privilege then null; end $$;

-- 3. the parent already in the team sees the request and approves it
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000002a1', true);
select (select count(*) from public.pending_join_requests('5ec00000-0000-4000-8000-00000000020a')) = 1 as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
select public.review_join_request(current_setting('sec.req')::uuid, true);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000002a2', true);
select public.is_team_member('5ec00000-0000-4000-8000-00000000020a') as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);

-- 4. a team with a coach: the parent waits, other parents cannot approve, the coach can
select set_config('sec.req2', public.request_join('5ec00000-0000-4000-8000-00000000020b', null, 'B', 'Two', 2014, '', 'parent', true)::text, true);
select not public.is_team_member('5ec00000-0000-4000-8000-00000000020b') as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000002a1', true);
select public.request_join('5ec00000-0000-4000-8000-00000000020b', null, 'A', 'One', 2014, '', 'parent', true);
do $$ begin
  perform public.review_join_request(current_setting('sec.req2')::uuid, true);
  raise exception 'FAIL: a waiting parent approved on a coached team';
exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000002c1', true);
select public.review_join_request(current_setting('sec.req2')::uuid, true);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000002a2', true);
select public.is_team_member('5ec00000-0000-4000-8000-00000000020b') as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
rollback;
