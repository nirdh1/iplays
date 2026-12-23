/**
 * Supabase client. When the two env vars are missing the app runs in demo
 * mode (fictional data, no login) — that's how the static preview works.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEMO_STORAGE_KEY, DEMO_URL, demoBackend, type DemoMode } from '../studio/demo/backend';
import { takeOAuthReturnError } from '../auth/oauthReturn';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * Sign in once, stay signed in: the session lives in localStorage and the
 * refresh token is renewed automatically, so a returning parent goes straight
 * into the app. (These are the library defaults; spelled out so nobody turns
 * them off by accident. Don't change the storage key: that signs everyone out.)
 */
/**
 * Studio demo ("הדגמה" on the login screen): this tab only, invented data from
 * memory, a host that does not exist. The real session and data are untouched.
 */
const DEMO_FLAG = 'iplays.studioDemo';
function readDemo(): DemoMode | null {
  try {
    const v = sessionStorage.getItem(DEMO_FLAG);
    return v === 'coach' || v === 'player' || v === 'parent' ? v : null;
  } catch {
    return null;
  }
}
export const studioDemo: DemoMode | null = readDemo();

export function startStudioDemo(mode: DemoMode) {
  try {
    sessionStorage.setItem(DEMO_FLAG, mode);
  } catch {
    return;
  }
  window.location.hash = mode === 'coach' ? '#studio/coach' : '#studio/family';
  window.location.reload();
}
export function endStudioDemo() {
  try {
    sessionStorage.removeItem(DEMO_FLAG);
  } catch {
    /* ignore */
  }
  window.location.hash = '';
  window.location.reload();
}

function demoClient(mode: DemoMode): SupabaseClient {
  const b = demoBackend(mode);
  // The demo session lives in memory only, never in the browser's storage.
  const mem = new Map<string, string>([[DEMO_STORAGE_KEY, JSON.stringify(b.session)]]);
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
  return createClient(DEMO_URL, 'demo', {
    auth: { storageKey: DEMO_STORAGE_KEY, storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: b.fetch },
  });
}

/** Google sign-in came back with an error (read before the client starts, then cleared from the address). */
export const oauthReturnError: string | null = !studioDemo && url && anonKey ? takeOAuthReturnError() : null;

export const supabase: SupabaseClient | null = studioDemo
  ? demoClient(studioDemo)
  : url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // Older emails with Supabase's default link land as #access_token=…
          detectSessionInUrl: true,
        },
      })
    : null;
export const backendEnabled = supabase !== null;

/** Israeli mobile numbers: "050-123-4567" / "0501234567" / "+972501234567" → "+972501234567". */
export function normalizeIlPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, '');
  let local: string;
  if (digits.startsWith('+972')) local = digits.slice(4);
  else if (digits.startsWith('972')) local = digits.slice(3);
  else if (digits.startsWith('0')) local = digits.slice(1);
  else return null;
  return /^5\d{8}$/.test(local) ? `+972${local}` : null;
}
