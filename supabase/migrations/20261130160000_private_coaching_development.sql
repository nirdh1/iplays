begin;
create table public.coaching_development (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 player_id uuid not null,
 kind text not null check(kind in ('strength','improvement','goal','measurement','feedback')),
 title text not null check(length(trim(title)) between 1 and 120),
 notes text not null default '' check(length(notes)<=2000),
 measured_value numeric,
 unit text,
 recorded_at timestamptz not null default now(),
 foreign key(business_id,player_id) references public.coaching_player_links(business_id,player_id) on delete cascade,
 check ((kind='measurement' and measured_value is not null and length(trim(unit))>0 and unit is not null) or (kind<>'measurement' and measured_value is null and unit is null))
);
alter table public.coaching_development enable row level security;
revoke all on public.coaching_development from anon,authenticated;
grant select,insert on public.coaching_development to authenticated;
create policy development_owner_read on public.coaching_development for select to authenticated using (
 exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid())
);
create policy development_owner_write on public.coaching_development for insert to authenticated with check (
 exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid())
);
create policy development_parent_read on public.coaching_development for select to authenticated using(public.is_player_parent(player_id));
commit;
