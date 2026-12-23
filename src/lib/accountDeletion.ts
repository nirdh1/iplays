/**
 * "Delete my account" (required by the App Store and Google Play). The user asks in the app;
 * a platform admin completes it (#studio/admin/deletions). Server: 20261208200000_app_store_readiness.sql.
 */
import { supabase } from './supabase';

export type DeletionStatus = 'pending' | 'cancelled' | 'done' | 'blocked';
export interface DeletionRequest {
  id: string; user_id: string | null; email: string; reason: string; status: DeletionStatus; note: string;
  requested_at: string; handled_at: string | null;
}
const COLS = 'id, user_id, email, reason, status, note, requested_at, handled_at';
/** before the SQL ran the table/functions don't exist: the card explains how to ask by mail instead */
export const notReady = (e: { code?: string } | null) => !!e && ['42P01', 'PGRST202', 'PGRST205', '42883'].includes(e.code ?? '');

export async function myDeletionRequest(): Promise<DeletionRequest | null | 'not-ready'> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('account_deletion_requests').select(COLS).eq('status', 'pending').maybeSingle();
  if (notReady(error)) return 'not-ready';
  if (error) throw error;
  return data as DeletionRequest | null;
}

export async function requestDeletion(reason: string): Promise<void> {
  const { error } = await supabase!.rpc('request_account_deletion', { p_reason: reason });
  if (error) throw error;
}

export async function cancelDeletion(): Promise<void> {
  const { error } = await supabase!.rpc('cancel_account_deletion');
  if (error) throw error;
}

export async function allDeletionRequests(): Promise<DeletionRequest[] | 'not-ready'> {
  const { data, error } = await supabase!.from('account_deletion_requests').select(COLS).order('requested_at', { ascending: false }).limit(200);
  if (notReady(error)) return 'not-ready';
  if (error) throw error;
  return (data ?? []) as DeletionRequest[];
}

export async function adminDeleteAccount(id: string): Promise<string> {
  const { data, error } = await supabase!.rpc('admin_delete_account', { p_request: id });
  if (error) throw error;
  return String(data ?? '');
}

export async function adminCloseDeletion(id: string, note: string): Promise<void> {
  const { error } = await supabase!.rpc('admin_close_account_deletion', { p_request: id, p_note: note });
  if (error) throw error;
}

export const SUPPORT_MAIL = 'info@iplays.io';
