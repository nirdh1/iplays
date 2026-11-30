/**
 * Private-coach invite links (#private-coach/join/<uuid>) must survive sign-in.
 * The email login link opens the site without the hash (and often in another
 * tab or browser), so the token is kept on the device until it is accepted or
 * found invalid, and the app returns to it after login.
 */
const KEY = 'iplays.coachInvite';
const RE = /^#private-coach\/join\/([0-9a-f-]{36})$/i;

export function coachInviteFromHash(hash: string): string | null {
  return hash.match(RE)?.[1] ?? null;
}

export function savePendingCoachInvite(token: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
  } catch {
    /* storage unavailable: the hash still works in this tab */
  }
}

/** A saved invite, if one was opened on this device in the last 7 days (the invite's own lifetime). */
export function pendingCoachInvite(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { token?: string; at?: number };
    if (!v.token || !v.at || Date.now() - v.at > 7 * 24 * 3600 * 1000) {
      localStorage.removeItem(KEY);
      return null;
    }
    return v.token;
  } catch {
    return null;
  }
}

export function clearPendingCoachInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
