-- Tests for 20261207160000_studio_price_list.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u::text, true);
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
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000000c0', 'pl-owner@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000a1', 'pl-parent@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000a2', 'pl-other@test.invalid');
insert into coaching_businesses (id, owner_id, name, default_price) values ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000c0', 'דני', 150);
insert into coaching_public_pages (business_id, slug, published, show_price) values ('fe000000-0000-4000-8000-0000000000b1', 'dani-price-test', true, true);
set local role authenticated;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c0');
select set_config('t.p1', studio_add_trainee('fe000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
reset role;
insert into player_guardians (player_id, user_id, relation) values (current_setting('t.p1')::uuid, 'fe000000-0000-4000-8000-0000000000a1', 'parent');
set local role authenticated;

-- owner builds the list
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c0');
select set_config('t.c1', studio_save_price_card('fe000000-0000-4000-8000-0000000000b1', null, 10, 1300, 120, 'כרטיסיית 10')::text, true);
select studio_save_price_card('fe000000-0000-4000-8000-0000000000b1', null, 5, 700, null, '');
select pg_temp.expect_error($$select studio_save_price_card('fe000000-0000-4000-8000-0000000000b1', null, 1, 100, null, '')$$, 'bad sessions');
select pg_temp.expect_error($$select studio_save_price_card('fe000000-0000-4000-8000-0000000000b1', null, 4, -1, null, '')$$, 'bad price');
select pg_temp.expect_error($$select studio_save_price_card('fe000000-0000-4000-8000-0000000000b1', null, 4, 500, 3, '')$$, 'bad validity');
select studio_save_price_card('fe000000-0000-4000-8000-0000000000b1', current_setting('t.c1')::uuid, 10, 1250, 90, 'כרטיסיית 10');
select pg_temp.check((studio_price_list('fe000000-0000-4000-8000-0000000000b1') ->> 'single')::numeric = 150, 'single price');
select pg_temp.check(jsonb_array_length(studio_price_list('fe000000-0000-4000-8000-0000000000b1') -> 'cards') = 2, 'two cards');
select pg_temp.check((studio_price_list('fe000000-0000-4000-8000-0000000000b1') -> 'cards' -> 1 ->> 'price')::numeric = 1250, 'edited, sorted by sessions');

-- others cannot read or write it
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select studio_price_list('fe000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
select pg_temp.expect_error($$select studio_save_price_card('fe000000-0000-4000-8000-0000000000b1', null, 4, 500, null, '')$$, 'not authorized');
select pg_temp.expect_error($$select studio_delete_price_card(current_setting('t.c1')::uuid)$$, 'not authorized');
select pg_temp.check(studio_family_prices(current_setting('t.p1')::uuid) = '[]'::jsonb, 'stranger sees no family prices');
select pg_temp.expect_error($$select * from coaching_price_cards$$, 'permission denied');

-- the family sees them
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000a1');
select pg_temp.check(jsonb_array_length(studio_family_prices(current_setting('t.p1')::uuid) -> 0 -> 'cards') = 2, 'family sees cards');
select pg_temp.check((studio_family_prices(current_setting('t.p1')::uuid) -> 0 ->> 'single')::numeric = 150, 'family sees single price');
select pg_temp.expect_error($$select studio_delete_price_card(current_setting('t.c1')::uuid)$$, 'not authorized');

-- the public page shows them only with show_price
reset role;
set local role anon;
select pg_temp.check(jsonb_array_length(studio_public_coach('dani-price-test') -> 'cards') = 2, 'public page shows cards');
reset role;
update coaching_public_pages set show_price = false where business_id = 'fe000000-0000-4000-8000-0000000000b1';
set local role anon;
select pg_temp.check(studio_public_coach('dani-price-test') -> 'cards' = '[]'::jsonb and studio_public_coach('dani-price-test') -> 'price' = 'null'::jsonb, 'hidden without show_price');
select pg_temp.expect_error($$select studio_family_prices(gen_random_uuid())$$, 'permission denied');
reset role;

-- delete
set local role authenticated;
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c0');
select studio_delete_price_card(current_setting('t.c1')::uuid);
select pg_temp.check(jsonb_array_length(studio_price_list('fe000000-0000-4000-8000-0000000000b1') -> 'cards') = 1, 'deleted');

rollback;
