-- Tests for 20261203180000_studio_public_page_health.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
$$;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
create or replace function pg_temp.expect_error(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if position(p_msg in sqlerrm) = 0 then raise exception 'expected "%" got "%"', p_msg, sqlerrm; end if;
    return;
  end;
  raise exception 'expected error "%" for: %', p_msg, p_sql;
end $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text), pg_temp.expect_error(text, text) to authenticated, anon;
-- c1 = coach (owner of b1), c2 = another coach (owner of b2), a1 = parent of p1, a2 = parent of p2
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000000c1', 'pp-coach@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000c2', 'pp-coach2@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000a1', 'pp-parent@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000a2', 'pp-parent2@test.invalid');
insert into players (id, first_name, last_name, birth_year) values
  ('fe000000-0000-4000-8000-000000000001', 'רון', 'א', 2014),
  ('fe000000-0000-4000-8000-000000000002', 'גל', 'ב', 2014);
insert into player_guardians (player_id, user_id, relation) values
  ('fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000a1', 'parent'),
  ('fe000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-0000000000a2', 'parent');
insert into coaching_businesses (id, owner_id, name, phone, bio, default_price) values
  ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000c1', 'אבי כדורגל', '050-1111111', 'מאמן מוסמך', 150),
  ('fe000000-0000-4000-8000-0000000000b2', 'fe000000-0000-4000-8000-0000000000c2', 'מאמן אחר', '', '', null);
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000c1'),
  ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-0000000000c1');
insert into coaching_availability (business_id, weekday, start_time, end_time, slot_minutes, venue)
select 'fe000000-0000-4000-8000-0000000000b1', d, '16:00', '18:00', 60, '' from generate_series(0, 6) d;

set local role authenticated;
-- 1. the page: only the owner saves; slugs are checked and unique
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_save_public_page('fe000000-0000-4000-8000-0000000000b1', 'avi', true, '', false, true, true, null)$$, 'not authorized');
select pg_temp.expect_error($$select studio_public_page('fe000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
select studio_save_public_page('fe000000-0000-4000-8000-0000000000b2', 'other-coach', true, '', false, true, false, null);
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_public_page('fe000000-0000-4000-8000-0000000000b1') is null, 'no page yet');
select pg_temp.expect_error($$select studio_save_public_page('fe000000-0000-4000-8000-0000000000b1', 'אבי', true, '', false, true, true, null)$$, 'bad slug');
select pg_temp.expect_error($$select studio_save_public_page('fe000000-0000-4000-8000-0000000000b1', 'other-coach', true, '', false, true, true, null)$$, 'slug taken');
select pg_temp.check(studio_save_public_page('fe000000-0000-4000-8000-0000000000b1', ' Avi-Football ', false, 'רמת גן', false, true, true, 0) = 'avi-football', 'slug saved lower case');
select pg_temp.check(studio_public_page('fe000000-0000-4000-8000-0000000000b1') ->> 'area' = 'רמת גן', 'owner reads the page');
select pg_temp.expect_error($$update coaching_public_pages set published = true$$, 'permission denied');

-- 2. off: nobody sees it and nobody can ask for a trial
set local role anon;
select pg_temp.as_user(null);
select pg_temp.check(studio_public_coach('avi-football') is null, 'off page hidden');
select pg_temp.expect_error($$select studio_trial_request('avi-football', 'מיכל', '050-2222222', 'נועם', 2014, null, '', true)$$, 'page off');
set local role authenticated;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c1');
select studio_save_public_page('fe000000-0000-4000-8000-0000000000b1', 'avi-football', true, 'רמת גן', false, true, true, 0);

-- 3. on: anyone with the link sees the page, without the phone unless shown, and free times only
set local role anon;
select pg_temp.as_user(null);
select pg_temp.check(studio_public_coach('AVI-football') ->> 'name' = 'אבי כדורגל', 'public name');
select pg_temp.check(studio_public_coach('avi-football') -> 'phone' = 'null'::jsonb, 'phone hidden');
select pg_temp.check((studio_public_coach('avi-football') ->> 'price')::numeric = 150, 'price shown');
select pg_temp.check(jsonb_array_length(studio_public_coach('avi-football') -> 'slots') between 1 and 12, 'free times');
select pg_temp.check(not (studio_public_coach('avi-football') -> 'slots' -> 0 ? 'venue'), 'slots are times only');
select pg_temp.expect_error($$select * from coaching_public_pages$$, 'permission denied');
select pg_temp.expect_error($$select studio_trial_requests('fe000000-0000-4000-8000-0000000000b1')$$, 'permission denied');

-- 4. trial requests: adult box, phone, limit per phone
select pg_temp.expect_error($$select studio_trial_request('avi-football', 'מיכל', '050-2222222', 'נועם', 2014, null, '', false)$$, 'not adult');
select pg_temp.expect_error($$select studio_trial_request('avi-football', 'מיכל', 'abc', 'נועם', 2014, null, '', true)$$, 'bad phone');
select studio_trial_request('avi-football', 'מיכל', '050-2222222', 'נועם', 2014, now() + interval '3 days', 'שוער', true);
select studio_trial_request('avi-football', 'מיכל', '050-2222222', 'נועם', 2014, now() - interval '3 days', '', true);
select pg_temp.expect_error($$select studio_trial_request('avi-football', 'מיכל', '050-2222222', 'נועם', 2014, null, '', true)$$, 'too many requests');
set local role authenticated;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_trial_requests('fe000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
select pg_temp.expect_error($$select * from coaching_trial_requests$$, 'permission denied');
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from studio_trial_requests('fe000000-0000-4000-8000-0000000000b1')) = 2, 'owner sees requests');
select pg_temp.check((select count(*) from studio_trial_requests('fe000000-0000-4000-8000-0000000000b1') where preferred_at is null) = 1, 'past preferred time dropped');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000000c1' and title = 'בקשה לאימון ניסיון') = 2, 'coach notified');
select studio_set_trial_status((select id from studio_trial_requests('fe000000-0000-4000-8000-0000000000b1') limit 1), 'contacted');
select pg_temp.check((select count(*) from studio_trial_requests('fe000000-0000-4000-8000-0000000000b1') where status = 'contacted') = 1, 'status set');
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_set_trial_status((select id from coaching_trial_requests limit 1), 'closed')$$, 'permission denied');

-- 5. health: the parent signs; nobody else reads; the owner sees status, answers only on "yes"
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select studio_health('fe000000-0000-4000-8000-000000000001')$$, 'not authorized');
select pg_temp.expect_error($$select studio_sign_health('fe000000-0000-4000-8000-000000000001', '{}'::jsonb, '', 'דנה')$$, 'not authorized');
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000a1');
select pg_temp.check(studio_health('fe000000-0000-4000-8000-000000000001') is null, 'nothing signed yet');
select pg_temp.expect_error($$select studio_sign_health('fe000000-0000-4000-8000-000000000001', '{"heart": false}'::jsonb, '', 'מיכל לוי')$$, 'bad answers');
select pg_temp.expect_error($$select studio_sign_health('fe000000-0000-4000-8000-000000000001', '{"heart": "no", "chest_pain": false, "dizzy": false, "lungs": false, "family_heart": false, "supervision": false, "chronic": false, "injury": false}'::jsonb, '', 'מיכל לוי')$$, 'bad answers');
select studio_sign_health('fe000000-0000-4000-8000-000000000001',
  '{"heart": false, "chest_pain": false, "dizzy": false, "lungs": false, "family_heart": false, "supervision": false, "chronic": false, "injury": false}'::jsonb, '', 'מיכל לוי');
select pg_temp.check((studio_health('fe000000-0000-4000-8000-000000000001') ->> 'any_yes')::boolean = false, 'all no');
select pg_temp.check((studio_health('fe000000-0000-4000-8000-000000000001') ->> 'valid_until')::date > current_date + 360, 'valid a year');
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000a2');
select studio_sign_health('fe000000-0000-4000-8000-000000000002',
  '{"heart": false, "chest_pain": false, "dizzy": false, "lungs": true, "family_heart": false, "supervision": false, "chronic": false, "injury": false}'::jsonb, 'משאף לפני ריצה', 'דנה כהן');
select pg_temp.expect_error($$select * from coaching_health_declarations$$, 'permission denied');
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select * from studio_health_status('fe000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from studio_health_status('fe000000-0000-4000-8000-0000000000b1')) = 2, 'status per trainee');
select pg_temp.check((select answers is null and details is null and not any_yes from studio_health_status('fe000000-0000-4000-8000-0000000000b1')
                      where player_id = 'fe000000-0000-4000-8000-000000000001'), 'all-no hides answers');
select pg_temp.check((select (answers ->> 'lungs')::boolean and details = 'משאף לפני ריצה' from studio_health_status('fe000000-0000-4000-8000-0000000000b1')
                      where player_id = 'fe000000-0000-4000-8000-000000000002'), 'yes shows answers');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000000c1' and title like 'הצהרת בריאות%') = 1, 'coach notified on yes only');
rollback;
