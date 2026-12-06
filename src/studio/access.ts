import { useEffect, useState } from 'react';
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
const WS_KEY = 'iplays.studio.workspace';
export function lastWorkspace(): Workspace | null {
  try {
    const v = localStorage.getItem(WS_KEY);
    return v === 'coach' || v === 'family' ? v : null;
  } catch {
    return null;
  }
}
export function rememberWorkspace(w: Workspace) {
  if (studioDemo) return; // the demo must not change where the real account lands
  try {
    localStorage.setItem(WS_KEY, w);
  } catch {
    /* storage unavailable */
  }
}

export const isStudioHash = (h: string) => /^#studio(\/|$)/.test(h);
export function readStudioHash() {
  const [, ws, tab, param, sub] = window.location.hash.replace('#', '').split('/');
  const known = ['coach', 'family', 'admin', 'club', 'staff', 'me', 'feedback'] as const;
  type Ws = (typeof known)[number];
  return { ws: (known as readonly string[]).includes(ws) ? (ws as Ws) : null, tab: tab || '', param: param || '', sub: sub || '' };
}
