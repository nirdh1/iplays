/**
 * Errors that come back in the address bar from Google sign-in (or an old-style email link).
 * No Supabase import here: lib/supabase.ts reads the error before the client starts.
 */
export function googleError(e: unknown): string {
  const msg = ((e as { message?: string })?.message ?? String(e)).toLowerCase();
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'provider_disabled' || msg.includes('provider is not enabled') || msg.includes('unsupported provider'))
    return 'הכניסה עם Google עוד לא פעילה. היכנסו עם המייל והסיסמה.';
  if (code === 'manual_linking_disabled' || msg.includes('manual linking'))
    return 'חיבור Google לחשבון קיים עוד לא פעיל. אם המייל ב-Google זהה למייל ב-iPlays, פשוט היכנסו עם Google.';
  if (code === 'identity_already_exists' || msg.includes('already linked') || msg.includes('identity is already'))
    return 'חשבון ה-Google הזה כבר מחובר למשתמש אחר ב-iPlays. פנו לתמיכה ונאחד את החשבונות.';
  if (code === 'otp_expired' || msg.includes('otp_expired'))
    return 'הקישור כבר נוצל או שפג תוקפו. היכנסו עם המייל והסיסמה, או בקשו קישור חדש.';
  if (msg.includes('access_denied') || msg.includes('cancel')) return 'הכניסה עם Google בוטלה.';
  if (msg.includes('failed to fetch')) return 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.';
  return 'הכניסה עם Google לא הצליחה. נסו שוב, או היכנסו עם המייל והסיסמה.';
}

/**
 * Google came back with an error (#error=…&error_description=… or ?error=…). Read it once,
 * before the Supabase client starts, and take it out of the address bar.
 */
export function takeOAuthReturnError(): string | null {
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const src = hash.get('error_description') || hash.get('error') ? hash : query.get('error_description') || query.get('error') ? query : null;
    if (!src) return null;
    const desc = `${src.get('error') ?? ''} ${src.get('error_code') ?? ''} ${src.get('error_description') ?? ''}`;
    if (src === hash) history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    else {
      ['error', 'error_code', 'error_description', 'state'].forEach((k) => query.delete(k));
      const q = query.toString();
      history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
    }
    return googleError({ message: desc, code: src.get('error_code') ?? '' });
  } catch {
    return null;
  }
}
