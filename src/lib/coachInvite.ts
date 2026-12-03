/**
 * Private-coach invite links (#private-coach/join/<uuid>) must survive sign-in.
 * The email login link opens the site without the hash (and often in another
 * tab), so the token is kept on the device until it is accepted or found
 * invalid. The app returns to it after login only when the sign-in was started
 * from the invite ("המשך לאישור ההזמנה"), and only once: an invite that was merely
 * opened must not take over later visits, and never the demo.
 */
const KEY = 'iplays.coachInvite';
const RE = /^#private-coach\/join\/([0-9a-f-]{36})$/i;
const LIFETIME = 7 * 24 * 3600 * 1000; // the invite's own lifetime
const RETURN_WINDOW = 24 * 3600 * 1000; // an email link used within a day returns to the invite

type Saved = { token?: string; at?: number; login?: number };

export function coachInviteFromHash(hash: string): string | null {
  return hash.match(RE)?.[1] ?? null;
}

function read(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Saved;
    if (!v.token || !v.at || Date.now() - v.at > LIFETIME) {
      localStorage.removeItem(KEY);
      return null;
    }
    return v;
  } catch {
    return null;
  }
}
function write(v: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* storage unavailable: the hash still works in this tab */
  }
}

export function savePendingCoachInvite(token: string) {
  const old = read();
  // re-opening the same link keeps a sign-in that is under way
  write(old?.token === token ? { ...old, at: Date.now() } : { token, at: Date.now() });
}

/** The parent pressed "continue" on the invite: after sign-in, come back to it. */
export function markCoachInviteLogin(token: string) {
  write({ token, at: Date.now(), login: Date.now() });
}

/** A saved invite, if one was opened on this device in the last 7 days. */
export function pendingCoachInvite(): string | null {
  return read()?.token ?? null;
}

/**
 * The invite to return to right after sign-in, if the sign-in started from it in
 * the last day and this tab is not already on it. Taking it clears the return mark,
 * so it happens once. A tab that is already on the invite leaves the mark alone: the
 * tab that opened the invite also learns of the sign-in (Supabase syncs tabs), and
 * must not use up the return of the tab the email link opened.
 */
export function takeCoachInviteReturn(currentHash: string): string | null {
  const v = read();
  if (!v?.token || !v.login || Date.now() - v.login > RETURN_WINDOW) return null;
  if (coachInviteFromHash(currentHash) === v.token) return null;
  write({ token: v.token, at: v.at });
  return v.token;
}

export function clearPendingCoachInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
