/**
 * Sign in with Google (Supabase Auth, provider "google"), next to the existing
 * email + password and one-time email code. Nothing here replaces them.
 *
 * - Off until VITE_GOOGLE_LOGIN=1, so the button never shows before the provider is
 *   set up in Supabase (Google Cloud OAuth client + keys entered in the dashboard only).
 * - An existing account with the same, confirmed email is linked automatically by
 *   Supabase: same user id, same roles, teams, join codes and data.
 * - A Google address that differs from the iPlays email: sign in the usual way once,
 *   then "Connect Google" in the account screen (linkIdentity, needs manual linking on).
 * - Not offered inside the store app shell: Google blocks sign-in from embedded web views.
 * - Pending invites / join codes live in localStorage, so they survive the round trip.
 * - Staying signed in: the same Supabase session as every other method (localStorage,
 *   refreshed automatically).
 */
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { isNativeApp, siteBase } from '../lib/native';
import { googleError } from './oauthReturn';
import { tx } from '../i18n';

const FLAG = (import.meta.env.VITE_GOOGLE_LOGIN as string | undefined)?.trim() === '1';

/** Show "Continue with Google" here? */
export function googleLoginAvailable(): boolean {
  return FLAG && !!supabase && !isNativeApp();
}

export async function signInWithGoogle(): Promise<string | null> {
  if (!supabase) return tx('auth.google.0');
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: siteBase(),
      // let a parent pick which Google account (family computers often have several)
      queryParams: { prompt: 'select_account' },
    },
  });
  return error ? googleError(error) : null; // on success the browser leaves for Google
}

/** Connect Google to the signed-in account (for a Google address that differs from the iPlays email). */
export async function linkGoogle(): Promise<string | null> {
  if (!supabase) return tx('auth.google.0');
  const { error } = await supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: siteBase() } });
  return error ? googleError(error) : null;
}

export function hasGoogle(user: User | null | undefined): boolean {
  return !!user?.identities?.some((i) => i.provider === 'google');
}

/**
 * A brand-new account made by Google sign-in, before it answered the sign-up questions
 * (role, phone, terms). An existing account that signs in with Google also has its email
 * identity, so it never sees that step and nothing about its roles is touched.
 */
export function needsGoogleSignupFinish(user: User | null | undefined): boolean {
  if (!user) return false;
  const ids = user.identities ?? [];
  const meta = user.user_metadata ?? {};
  return ids.length > 0 && ids.every((i) => i.provider === 'google') && !meta.signup_role && !meta.terms_accepted_at;
}

export { googleError } from './oauthReturn';
