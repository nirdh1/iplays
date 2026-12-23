import { tx } from '../i18n';
/**
 * Errors that come back in the address bar from Google sign-in (or an old-style email link).
 * No Supabase import here: lib/supabase.ts reads the error before the client starts.
 */
export function googleError(e: unknown): string {
  const msg = ((e as { message?: string })?.message ?? String(e)).toLowerCase();
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'provider_disabled' || msg.includes('provider is not enabled') || msg.includes('unsupported provider'))
    return tx('auth.oauthReturn.0');
  if (code === 'manual_linking_disabled' || msg.includes('manual linking'))
    return tx('auth.oauthReturn.1');
  if (code === 'identity_already_exists' || msg.includes('already linked') || msg.includes('identity is already'))
    return tx('auth.oauthReturn.2');
  if (code === 'otp_expired' || msg.includes('otp_expired'))
    return tx('auth.oauthReturn.3');
  if (msg.includes('access_denied') || msg.includes('cancel')) return tx('auth.oauthReturn.4');
  if (msg.includes('failed to fetch')) return tx('auth.oauthReturn.5');
  return tx('auth.oauthReturn.6');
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
