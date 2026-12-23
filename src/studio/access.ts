import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { studioDemo, supabase } from '../lib/supabase';

export type StudioAccess = 'yes' | 'no' | 'checking';

/**
 * The studio is now the app for every signed-in account (2026-12-02): new coaches and
 * families sign up straight into it. The old pilot list (studio_pilot_enabled) is no
 * longer consulted; setting STUDIO_OPEN to false brings that gate back.
 */
export const STUDIO_OPEN = true;
const studioForAll = STUDIO_OPEN || import.meta.env.VITE_STUDIO === '1';

/**
 * May this account open the new shells? Pilot list on the server
 * (studio_pilot_enabled). Any error: no. RLS protects the data either way.
 */
export function useStudioAccess(userId: string | null | undefined): StudioAccess {
  const [state, setState] = useState<{ user: string | null; access: StudioAccess }>({ user: null, access: 'checking' });
  useEffect(() => {
    if (studioForAll || !userId || !supabase) return;
    let live = true;
    Promise.resolve(supabase.rpc('studio_pilot_enabled'))
      .then(({ data, error }) => live && setState({ user: userId, access: !error && data === true ? 'yes' : 'no' }))
      .catch(() => live && setState({ user: userId, access: 'no' }));
    return () => {
      live = false;
    };
  }, [userId]);
  if (!userId) return 'no';
  if (studioForAll) return 'yes';
  return state.user === userId ? state.access : 'checking';
}

export type Workspace = 'coach' | 'family' | 'team';
/**
 * The last workspace, kept per account: the key carries the user id, so signing in to another
 * account on the same device (a coach checking a new coach's account, a shared family phone)
 * never opens the previous account's workspace. The old shared key is no longer read.
 */
const WS_KEY = 'iplays.studio.workspace';
let wsUser = '';
/** Called once the signed-in user is known; '' when signed out. */
export function setWorkspaceUser(userId: string) {
  wsUser = userId;
}
const wsKey = () => (wsUser ? `${WS_KEY}:${wsUser}` : '');
export function lastWorkspace(): Workspace | null {
  try {
    const k = wsKey();
    const v = k ? localStorage.getItem(k) : null;
    return v === 'coach' || v === 'family' ? v : null;
  } catch {
    return null;
  }
}
/** At sign-up, before the studio has loaded: remember (or with null, forget) the account's first workspace. */
export function rememberWorkspaceFor(userId: string, w: Workspace | null) {
  try {
    if (w) localStorage.setItem(`${WS_KEY}:${userId}`, w);
    else localStorage.removeItem(`${WS_KEY}:${userId}`);
  } catch {
    /* storage unavailable */
  }
}
export function rememberWorkspace(w: Workspace) {
  if (studioDemo) return; // the demo must not change where the real account lands
  try {
    const k = wsKey();
    if (k) localStorage.setItem(k, w);
  } catch {
    /* storage unavailable */
  }
}

/**
 * The workspace the account already chose, for a device that has no choice of its own yet
 * (a new phone or browser, a Google sign-in): the choice kept on the account, else the role
 * picked at sign-up. null: nothing known. (account_types is no help here: every account has
 * 'parent' by default, coaches included.)
 */
export function declaredWorkspace(session: Session | null | undefined): 'coach' | 'family' | null {
  const meta = session?.user.user_metadata ?? {};
  for (const v of [meta.studio_workspace, meta.signup_role]) if (v === 'coach' || v === 'family') return v;
  return null;
}
/** Keep the chosen workspace on the account too, so other devices open it without asking again. */
export function keepWorkspaceOnAccount(session: Session | null | undefined, w: 'coach' | 'family') {
  if (studioDemo || !supabase || !session || session.user.user_metadata?.studio_workspace === w) return;
  void supabase.auth.updateUser({ data: { studio_workspace: w } }).catch(() => undefined);
}

export const isStudioHash = (h: string) => /^#studio(\/|$)/.test(h);
export function readStudioHash() {
  const [, ws, tab, param, sub] = window.location.hash.replace('#', '').split('/');
  const known = ['coach', 'family', 'admin', 'club', 'staff', 'me', 'feedback', 'start'] as const;
  type Ws = (typeof known)[number];
  return { ws: (known as readonly string[]).includes(ws) ? (ws as Ws) : null, tab: tab || '', param: param || '', sub: sub || '' };
}
