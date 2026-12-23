import { supabase } from '../lib/supabase';
import { sportLabels } from './data';

/**
 * What a coach's invite link shows before sign-in (studio_invite_preview). Nothing
 * about a child: that needs a signed-in parent (studio_invite_trainee).
 */
export type InvitePreview = {
  coach: string;
  sport: string;
  personal: boolean;
  relation: 'parent' | 'self' | null;
  state: 'ok' | 'expired' | 'used' | 'revoked';
};

/** The sport's label, or '' for an unknown value or 'other'. */
export const inviteSportLabel = (s: string) => (s && s !== 'other' ? sportLabels.find(([k]) => k === s)?.[1] ?? '' : '');

const missing = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(e.message ?? '');

/** null: no such invite. Works before the preview SQL ran (falls back to the coach's name only). */
export async function invitePreview(token: string): Promise<InvitePreview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('studio_invite_preview', { p_token: token });
  if (!error) return (data as InvitePreview | null) ?? null;
  if (!missing(error)) throw error;
  const old = await supabase.rpc('coaching_invite_name', { p_token: token });
  if (old.error) throw old.error;
  return old.data ? { coach: old.data as string, sport: '', personal: false, relation: null, state: 'ok' } : null;
}
