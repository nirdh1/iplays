import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Team parts inside the studio (team trainings and games, rides, joining a team,
 * IFA links). Off for now: the studio is focused on the player and the private
 * coach. Turning it back on is this one line; no data was removed.
 */
export const TEAM_IN_STUDIO = false;

export type StudioAccess = 'yes' | 'no' | 'checking';

/** Staging/dev builds can open the shells for everyone with VITE_STUDIO=1. */
const studioForAll = import.meta.env.VITE_STUDIO === '1';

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
  try {
    localStorage.setItem(WS_KEY, w);
  } catch {
    /* storage unavailable */
  }
}

export const isStudioHash = (h: string) => /^#studio(\/|$)/.test(h);
export function readStudioHash() {
  const [, ws, tab, param] = window.location.hash.replace('#', '').split('/');
  return { ws: ws === 'coach' || ws === 'family' ? (ws as 'coach' | 'family') : null, tab: tab || '', param: param || '' };
}
