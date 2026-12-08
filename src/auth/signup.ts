/**
 * Sign-up with email + password: the form's choices travel with the new account
 * (Supabase user_metadata) because the email is often confirmed on another device.
 * On the first sign-in they are saved once into the profile and the workspace is chosen.
 * user_metadata is editable by the user, so nothing here grants anything: it only fills
 * the user's own profile fields and picks the first screen.
 */
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { updateMyAccountTypes } from '../lib/api';
import { myContactCard, saveMyContactCard } from '../lib/contactsApi';
import { markOnboarded } from '../lib/joinApi';
import { pendingCoachInvite } from '../lib/coachInvite';
import { isCoachSport, type CoachSport } from '../lib/coachSports';

export type SignupRole = 'coach' | 'family' | 'club';
export type SignupMeta = {
  full_name: string;
  phone: string;
  signup_role: SignupRole;
  sport?: CoachSport;
  has_password: true;
  terms_accepted_at: string;
  privacy_accepted_at: string;
};

/** The sport the coach picked at sign-up (prefills the business setup), if any. */
export function signupSport(session: Session | null | undefined): CoachSport | null {
  const s = session?.user.user_metadata?.sport;
  return isCoachSport(s) ? s : null;
}

let running = false;
export async function applySignupChoices(s: Session) {
  const meta = s.user.user_metadata ?? {};
  const role = meta.signup_role as SignupRole | undefined;
  if (!supabase || !role || meta.signup_applied || running) return;
  running = true;
  try {
    if (role !== 'coach') await updateMyAccountTypes(s.user.id, role === 'club' ? ['club'] : ['parent']).catch(() => undefined);
    const phone = typeof meta.phone === 'string' ? meta.phone.trim() : '';
    if (phone) {
      const card = await myContactCard().catch(() => null);
      if (card && !card.phone) await saveMyContactCard({ ...card, phone }).catch(() => undefined);
    }
    try {
      if (role === 'club') localStorage.removeItem('iplays.studio.workspace');
      else localStorage.setItem('iplays.studio.workspace', role);
    } catch { /* storage blocked */ }
    markOnboarded();
    await supabase.auth.updateUser({ data: { signup_applied: true } });
    // the first screen: an invite link in progress wins
    const h = window.location.hash;
    if (!pendingCoachInvite() && (h === '' || h === '#' || h === '#home'))
      window.location.replace(role === 'coach' ? '#studio/coach' : role === 'family' ? '#studio/family' : '#club');
  } finally {
    running = false;
  }
}
