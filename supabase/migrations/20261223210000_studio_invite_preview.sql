-- iplays studio — what a coach's invite link shows BEFORE sign-in.
--
-- Rollback: supabase/rollback/20261223210000_studio_invite_preview.down.sql
-- Additive only: one new read-only function. No tables or rows change.
--
-- A parent who opens #private-coach/join/<token> sees the invite at once: the coach's
-- name, the sport, whether it is a personal link, and why it no longer works.
-- Signed-out visitors may call it (anon), like coaching_invite_name: the token is a
-- random uuid and is the secret. Nothing about the child is returned here: the child's
-- name stays behind sign-in (studio_invite_trainee).

begin;

create or replace function public.studio_invite_preview(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'coach', b.name,
    'sport', b.sport,
    'personal', i.player_id is not null,
    'relation', i.relation,
    'state', case
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      when i.max_uses is not null and i.uses >= i.max_uses then 'used'
      when i.player_id is not null and not public.studio_link_open(i.player_id, i.relation) then 'used'
      else 'ok' end)
  from public.coaching_invites i
  join public.coaching_businesses b on b.id = i.business_id
  where i.token = p_token
$$;

-- Supabase grants anon/authenticated directly, so revoke from all three, then grant on purpose.
revoke all on function public.studio_invite_preview(uuid) from public, anon, authenticated;
grant execute on function public.studio_invite_preview(uuid) to anon, authenticated;

commit;
notify pgrst, 'reload schema';
