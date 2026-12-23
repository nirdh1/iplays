/**
 * Family members of a child (parents, grandparents, ...), their permissions
 * and one-time family invite links.
 * Server side: supabase/migrations/20261101996000_family_members.sql
 */
import { supabase } from './supabase';
import type { Relation } from './joinApi';
import { tx } from '../i18n';

function db() {
  if (!supabase) throw new Error('backend not configured');
  return supabase;
}

export interface FamilyMember {
  player_id: string;
  child_name: string;
  user_id: string;
  member_name: string;
  relation: Relation;
  kinship: string;
  can_report: boolean;
  can_rides: boolean;
  can_pay: boolean;
  is_me: boolean;
  since: string;
}

export interface FamilyPerms {
  report: boolean;
  rides: boolean;
  pay: boolean;
}

export interface FamilyInvite {
  id: string;
  code: string;
  player_ids: string[];
  relation: Relation;
  kinship: string;
  can_report: boolean;
  can_rides: boolean;
  can_pay: boolean;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
}

export interface FamilyInviteInfo {
  inviter: string;
  relation: Relation;
  kinship: string;
  children: string[];
  can_report: boolean;
  can_rides: boolean;
  can_pay: boolean;
  status: 'valid' | 'accepted' | 'used' | 'expired' | 'revoked';
}

/** Suggested labels; any short text is allowed. */
export const KINSHIPS = [tx('lib.familyApi.0'), tx('lib.familyApi.1'), tx('lib.familyApi.2'), tx('lib.familyApi.3'), tx('lib.familyApi.4'), tx('lib.familyApi.5'), tx('lib.familyApi.6'), tx('lib.familyApi.7'), tx('lib.familyApi.8')];
export const PARENT_KINSHIPS = [tx('lib.familyApi.0'), tx('lib.familyApi.1'), tx('lib.familyApi.9')];

export const PERM_LABELS: { key: keyof FamilyPerms; label: string; hint: string }[] = [
  { key: 'report', label: tx('lib.familyApi.10'), hint: tx('lib.familyApi.11') },
  { key: 'rides', label: tx('lib.familyApi.12'), hint: tx('lib.familyApi.13') },
  { key: 'pay', label: tx('lib.familyApi.14'), hint: tx('lib.familyApi.15') },
];

export function permsSummary(m: { relation: Relation; can_report: boolean; can_rides: boolean; can_pay: boolean }): string {
  if (m.relation === 'parent') return tx('lib.familyApi.16');
  if (m.relation === 'self') return tx('lib.familyApi.17');
  const on = [m.can_report && tx('lib.familyApi.18'), m.can_rides && tx('lib.familyApi.12'), m.can_pay && tx('lib.familyApi.14')].filter(Boolean);
  return on.length ? tx('lib.familyApi.19', { v0: on.join(', ') }) : tx('lib.familyApi.20');
}

export async function myFamily(): Promise<FamilyMember[]> {
  const { data, error } = await db().rpc('my_family');
  if (error) throw error;
  return (data ?? []) as FamilyMember[];
}

export async function updateFamilyMember(playerId: string, userId: string, kinship: string | null, perms?: Partial<FamilyPerms>) {
  const { error } = await db().rpc('update_family_member', {
    p_player: playerId,
    p_user: userId,
    p_kinship: kinship,
    p_report: perms?.report ?? null,
    p_rides: perms?.rides ?? null,
    p_pay: perms?.pay ?? null,
  });
  if (error) throw error;
}

export async function removeFamilyMember(playerId: string, userId: string) {
  const { error } = await db().rpc('remove_family_member', { p_player: playerId, p_user: userId });
  if (error) throw error;
}

/** Leave a child's family (any member, parents included). */
export async function leaveChild(playerId: string, userId: string) {
  // leave_child (20261103000000) also takes you out of the child's teams.
  const { error } = await db().rpc('leave_child', { p_player: playerId });
  if (!error) return;
  if (!/leave_child|function|schema cache/i.test(error.message)) throw error;
  // before that migration: just unlink
  const { error: e2 } = await db().from('player_guardians').delete().eq('player_id', playerId).eq('user_id', userId);
  if (e2) throw e2;
}

/* ---------- Super Admin: who is linked to a child ---------- */

export interface AdminGuardianRow {
  player_id: string;
  child_name: string;
  birth_year: number | null;
  team_name: string | null;
  user_id: string;
  member_name: string;
  member_email: string;
  relation: Relation;
  kinship: string;
  since: string;
}

export async function adminChildGuardians(query: string): Promise<AdminGuardianRow[]> {
  const { data, error } = await db().rpc('admin_child_guardians', { p_query: query });
  if (error) throw error;
  return (data ?? []) as AdminGuardianRow[];
}

export async function adminRemoveGuardian(playerId: string, userId: string, reason: string) {
  const { error } = await db().rpc('admin_remove_guardian', { p_player: playerId, p_user: userId, p_reason: reason });
  if (error) throw error;
}

export async function createFamilyInvite(playerIds: string[], relation: Relation, kinship: string, perms: FamilyPerms): Promise<string> {
  const { data, error } = await db().rpc('create_family_invite', {
    p_players: playerIds,
    p_relation: relation,
    p_kinship: kinship,
    p_report: perms.report,
    p_rides: perms.rides,
    p_pay: perms.pay,
  });
  if (error) throw error;
  return data as string;
}

export async function myFamilyInvites(): Promise<FamilyInvite[]> {
  const { data, error } = await db()
    .from('family_invites')
    .select('id, code, player_ids, relation, kinship, can_report, can_rides, can_pay, expires_at, used_at, revoked_at')
    .is('used_at', null)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as FamilyInvite[];
}

export async function revokeFamilyInvite(id: string) {
  const { error } = await db().rpc('revoke_family_invite', { p_id: id });
  if (error) throw error;
}

export async function familyInviteInfo(code: string): Promise<FamilyInviteInfo | null> {
  const { data, error } = await db().rpc('family_invite_info', { p_code: code });
  if (error) throw error;
  return ((data ?? []) as FamilyInviteInfo[])[0] ?? null;
}

export async function acceptFamilyInvite(code: string): Promise<string[]> {
  const { data, error } = await db().rpc('accept_family_invite', { p_code: code });
  if (error) throw error;
  return (data ?? []) as string[];
}

export function familyInviteLink(code: string) {
  return `${window.location.origin}${window.location.pathname}#fam/${code}`;
}

/** Hebrew messages for the errors these functions raise (null = use the generic one). */
export function familyError(e: unknown): string | null {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (msg.includes('only the child')) return tx('lib.familyApi.21');
  if (msg.includes('a parent can')) return tx('lib.familyApi.22');
  if (msg.includes('choose at least one child')) return tx('lib.familyApi.23');
  if (msg.includes('too many invites')) return tx('lib.familyApi.24');
  if (msg.includes('invite already used')) return tx('lib.familyApi.25');
  if (msg.includes('invite not found or expired')) return tx('lib.familyApi.26');
  if (msg.includes('this is your own invite')) return tx('lib.familyApi.27');
  if (msg.includes('platform admins only')) return tx('lib.familyApi.28');
  if (msg.includes('family member not found')) return tx('lib.familyApi.29');
  return null;
}
