-- iplays studio — the coach's price list: a single session and punch cards (כרטיסיות).
--
-- Run after 20261207100000_studio_coach_trial.sql.
-- Rollback: supabase/rollback/20261207160000_studio_price_list.down.sql
-- Additive only: one new table and new functions; studio_public_coach gains a "cards" list.
--
--   * The single-session price stays coaching_businesses.default_price (as today).
--   * coaching_price_cards: up to 10 card offers per coach (N sessions, price, optional validity in days, short name).
--     Only a list of offers: selling a card to a trainee is still coaching_packages (the coach opens it, nothing is charged).
--   * studio_price_list(business): the owner; studio_family_prices(player): the families of a linked trainee.
--   * The public page shows the cards when the coach shows his price there.

begin;

create table if not exists public.coaching_price_cards (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  sessions int not null check (sessions between 2 and 200),
  price numeric(10, 2) not null check (price between 0 and 100000),
  valid_days int check (valid_days is null or valid_days between 7 and 730),
  title text not null default '' check (char_length(title) <= 60),
  created_at timestamptz not null default now()
);
create index if not exists coaching_price_cards_business on public.coaching_price_cards (business_id, sessions);
alter table public.coaching_price_cards enable row level security;
revoke all on public.coaching_price_cards from public, anon, authenticated;
-- reads and writes go through the functions below only

create or replace function public.studio_cards_json(p_business uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'sessions', c.sessions, 'price', c.price, 'valid_days', c.valid_days, 'title', c.title)
           order by c.sessions, c.price), '[]'::jsonb)
  from public.coaching_price_cards c where c.business_id = p_business
$$;

-- The owner's price list.
create or replace function public.studio_price_list(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.studio_is_owner(p_business) then raise exception 'not authorized' using errcode = '42501'; end if;
  return jsonb_build_object('single', (select default_price from public.coaching_businesses where id = p_business),
                            'cards', public.studio_cards_json(p_business));
end $$;

-- Add (p_id null) or change a card offer.
create or replace function public.studio_save_price_card(p_business uuid, p_id uuid, p_sessions int, p_price numeric, p_valid_days int, p_title text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.studio_is_owner(p_business) then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_sessions is null or p_sessions not between 2 and 200 then raise exception 'bad sessions' using errcode = '22023'; end if;
  if p_price is null or p_price not between 0 and 100000 then raise exception 'bad price' using errcode = '22023'; end if;
  if p_valid_days is not null and p_valid_days not between 7 and 730 then raise exception 'bad validity' using errcode = '22023'; end if;
  if p_id is null then
    if (select count(*) from public.coaching_price_cards where business_id = p_business) >= 10 then
      raise exception 'too many cards' using errcode = '22023';
    end if;
    insert into public.coaching_price_cards (business_id, sessions, price, valid_days, title)
    values (p_business, p_sessions, round(p_price, 2), p_valid_days, left(trim(coalesce(p_title, '')), 60))
    returning id into v_id;
  else
    update public.coaching_price_cards
       set sessions = p_sessions, price = round(p_price, 2), valid_days = p_valid_days, title = left(trim(coalesce(p_title, '')), 60)
     where id = p_id and business_id = p_business
    returning id into v_id;
    if v_id is null then raise exception 'not authorized' using errcode = '42501'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.studio_delete_price_card(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_biz uuid;
begin
  select business_id into v_biz from public.coaching_price_cards where id = p_id;
  if v_biz is null or not public.studio_is_owner(v_biz) then raise exception 'not authorized' using errcode = '42501'; end if;
  delete from public.coaching_price_cards where id = p_id;
end $$;

-- What the family of a linked trainee sees: each coach's single price and cards.
create or replace function public.studio_family_prices(p_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'business_id', b.id, 'business_name', b.name, 'single', b.default_price, 'cards', public.studio_cards_json(b.id)
    ) order by b.name), '[]'::jsonb)
  from public.coaching_player_links l join public.coaching_businesses b on b.id = l.business_id
  where l.player_id = p_player and l.status = 'active'
    and auth.uid() is not null and public.is_player_parent_or_self(p_player)
$$;

-- The public page: as before, plus the cards when the coach shows his price.
create or replace function public.studio_public_coach(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', p.slug, 'name', b.name, 'sport', b.sport, 'bio', b.bio, 'area', p.area,
    'phone', case when p.show_phone and b.phone <> '' then b.phone end,
    'price', case when p.show_price then b.default_price end,
    'cards', case when p.show_price then public.studio_cards_json(b.id) else '[]'::jsonb end,
    'minutes', b.default_minutes,
    'trial_on', p.trial_on, 'trial_price', p.trial_price,
    'slots', coalesce((select jsonb_agg(jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.starts_at)
                         from (select x.starts_at, x.ends_at from public.studio_slots(b.id, 14) x order by x.starts_at limit 12) s), '[]'::jsonb))
  from public.coaching_public_pages p
  join public.coaching_businesses b on b.id = p.business_id
  where p.slug = lower(trim(coalesce(p_slug, ''))) and p.published
$$;

-- Supabase grants new functions to anon and authenticated directly: revoke from them by name.
revoke all on function public.studio_cards_json(uuid), public.studio_price_list(uuid),
  public.studio_save_price_card(uuid, uuid, int, numeric, int, text), public.studio_delete_price_card(uuid),
  public.studio_family_prices(uuid) from public, anon, authenticated;
grant execute on function public.studio_price_list(uuid), public.studio_save_price_card(uuid, uuid, int, numeric, int, text),
  public.studio_delete_price_card(uuid), public.studio_family_prices(uuid) to authenticated;
grant execute on function public.studio_public_coach(text) to anon, authenticated;

commit;
notify pgrst, 'reload schema';
