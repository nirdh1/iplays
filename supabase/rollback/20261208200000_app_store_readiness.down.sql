-- Undo 20261208200000_app_store_readiness.sql. Drops the store-app push tokens and the deletion
-- request log (accounts already deleted stay deleted).
begin;
drop function if exists public.admin_close_account_deletion(uuid, text);
drop function if exists public.admin_delete_account(uuid);
drop function if exists public.cancel_account_deletion();
drop function if exists public.request_account_deletion(text);
drop table if exists public.account_deletion_requests;
drop function if exists public.forget_native_push_token(text);
drop function if exists public.save_native_push_token(text, text);
drop table if exists public.native_push_tokens;
commit;
