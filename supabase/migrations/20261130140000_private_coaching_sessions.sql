begin;
create table public.coaching_groups (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.coaching_businesses(id) on delete cascade,
 name text not null check (length(trim(name)) between 1 and 120),
 unique(id,business_id)
);
create table public.coaching_group_members (
 group_id uuid not null,
 business_id uuid not null,
 player_id uuid not null,
 primary key(group_id,player_id),
 foreign key(group_id,business_id) references public.coaching_groups(id,business_id) on delete cascade,
 foreign key(business_id,player_id) references public.coaching_player_links(business_id,player_id) on delete cascade
);
create table public.coaching_sessions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.coaching_businesses(id) on delete cascade,
 group_id uuid,
 title text not null check(length(trim(title)) between 1 and 120),
 starts_at timestamptz not null,
 ends_at timestamptz not null check(ends_at>starts_at),
 venue text not null check(length(trim(venue)) between 1 and 250),
 capacity integer not null check(capacity between 1 and 200),
 unique(id,business_id),
 foreign key(group_id,business_id) references public.coaching_groups(id,business_id) on delete cascade
);
create table public.coaching_bookings (
 session_id uuid not null,
 business_id uuid not null,
 player_id uuid not null,
 attendance text not null default 'pending' check(attendance in ('pending','present','absent')),
 primary key(session_id,player_id),
 foreign key(session_id,business_id) references public.coaching_sessions(id,business_id) on delete cascade,
 foreign key(business_id,player_id) references public.coaching_player_links(business_id,player_id) on delete cascade
);
alter table public.coaching_groups enable row level security;
alter table public.coaching_group_members enable row level security;
alter table public.coaching_sessions enable row level security;
alter table public.coaching_bookings enable row level security;
do $$
declare t text;
begin
 foreach t in array array['coaching_groups','coaching_group_members','coaching_sessions','coaching_bookings'] loop
 execute format('revoke all on public.%I from anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy owner_read on public.%I for select to authenticated using (exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()))',t);
 end loop;
 foreach t in array array['coaching_groups','coaching_group_members','coaching_sessions'] loop
 execute format('grant insert on public.%I to authenticated',t);
 execute format('create policy owner_insert on public.%I for insert to authenticated with check (exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()))',t);
 end loop;
end $$;
-- Booking writes deliberately remain disabled until capacity and consent RPCs are implemented.
commit;
