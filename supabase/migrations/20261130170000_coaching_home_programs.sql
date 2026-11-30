begin;
create table public.coaching_home_tasks (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 player_id uuid not null,
 title text not null check(length(trim(title)) between 1 and 120),
 instructions text not null default '' check(length(instructions)<=3000),
 repetitions text not null default '',
 due_date date not null,
 created_at timestamptz not null default now(),
 foreign key(business_id,player_id) references public.coaching_player_links(business_id,player_id) on delete cascade
);
create table public.coaching_home_completions (
 task_id uuid primary key references public.coaching_home_tasks(id) on delete cascade,
 completed_at timestamptz not null default now()
);
alter table public.coaching_home_tasks enable row level security;
alter table public.coaching_home_completions enable row level security;
revoke all on public.coaching_home_tasks,public.coaching_home_completions from anon,authenticated;
grant select,insert on public.coaching_home_tasks to authenticated;
grant select,insert,delete on public.coaching_home_completions to authenticated;
create policy task_read on public.coaching_home_tasks for select to authenticated using (
 public.is_player_parent(player_id) or exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()));
create policy task_create on public.coaching_home_tasks for insert to authenticated with check (
 exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()));
create policy completion_read on public.coaching_home_completions for select to authenticated using (
 exists(select 1 from public.coaching_home_tasks t where t.id=task_id));
create policy completion_create on public.coaching_home_completions for insert to authenticated with check (
 exists(select 1 from public.coaching_home_tasks t where t.id=task_id and public.is_player_parent(t.player_id)));
create policy completion_delete on public.coaching_home_completions for delete to authenticated using (
 exists(select 1 from public.coaching_home_tasks t where t.id=task_id and public.is_player_parent(t.player_id)));
commit;
