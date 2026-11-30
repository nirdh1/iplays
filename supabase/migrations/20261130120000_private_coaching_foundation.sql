begin;

create table public.coaching_businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.coaching_player_links (
  business_id uuid not null references public.coaching_businesses(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  approved_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (business_id, player_id)
);

alter table public.coaching_businesses enable row level security;
alter table public.coaching_player_links enable row level security;

revoke all on public.coaching_businesses, public.coaching_player_links from anon, authenticated;
grant select, insert on public.coaching_businesses to authenticated;
grant update(name) on public.coaching_businesses to authenticated;
grant select, insert, delete on public.coaching_player_links to authenticated;

create policy coaching_business_owner_read on public.coaching_businesses
for select to authenticated using (owner_id = auth.uid());
create policy coaching_business_owner_create on public.coaching_businesses
for insert to authenticated with check (owner_id = auth.uid());
create policy coaching_business_owner_update on public.coaching_businesses
for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy coaching_link_read on public.coaching_player_links
for select to authenticated using (
  public.is_player_parent(player_id) or exists (
    select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()
  )
);
create policy coaching_link_parent_create on public.coaching_player_links
for insert to authenticated with check (
  approved_by = auth.uid() and public.is_player_parent(player_id)
);
create policy coaching_link_revoke on public.coaching_player_links
for delete to authenticated using (
  public.is_player_parent(player_id) or exists (
    select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()
  )
);

commit;
