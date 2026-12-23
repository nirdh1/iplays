/**
 * Optional password, so a parent can sign in from another computer or the
 * iPhone home-screen app with email + password instead of an email link.
 * - <PasswordCard/>: in the account screen (set or change).
 * - <PasswordNudge/>: a one-time popup after sign-in for parents without a password.
 * Whether a password is set is kept in user_metadata.has_password.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { passwordError, passwordOk, preferPassword } from '../auth/remember';
import { Button, Card, SectionHeader } from './ui';
import { Icon } from './Icon';
import { googleLoginAvailable, hasGoogle, linkGoogle } from '../auth/google';
import { tx } from '../i18n';

function usePasswordForm(onDone: () => void) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!passwordOk(pw)) return setError(tx('components.PasswordSetup.22'));
    if (pw !== pw2) return setError(tx('components.PasswordSetup.1'));
    setBusy(true);
    const { error: err } = await supabase!.auth.updateUser({ password: pw, data: { has_password: true } });
    setBusy(false);
    if (err) return setError(passwordError(err));
    preferPassword(true);
    setPw('');
    setPw2('');
    onDone();
  }

  const fields = (
    <>
      <label className="ip-field">
        <span>{tx('components.PasswordSetup.2')}</span>
        <input className="ip-input" type="password" autoComplete="new-password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <label className="ip-field">
        <span>{tx('components.PasswordSetup.3')}</span>
        <input className="ip-input" type="password" autoComplete="new-password" dir="ltr" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      </label>
      {error && (
        <p className="ip-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
  return { submit, fields, busy, ready: pw.length > 0 && pw2.length > 0 };
}

export function hasPassword(meta: Record<string, unknown> | undefined) {
  return meta?.has_password === true;
}

export function PasswordCard() {
  const { session } = useAuth();
  const has = hasPassword(session?.user.user_metadata);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const form = usePasswordForm(() => {
    setOpen(false);
    setSaved(true);
  });
  const email = session?.user.email;
  if (!email) return null; // phone accounts have no email to pair a password with

  return (
    <section>
      <SectionHeader title={tx('components.PasswordSetup.4')} icon="shield" />
      <Card>
        <p className="ip-muted">
          {has || saved
            ? tx('components.PasswordSetup.5')
            : tx('components.PasswordSetup.6')}
        </p>
        {saved && <p className="ip-pw-saved">{tx('components.PasswordSetup.7')}</p>}
        {open ? (
          <form className="ip-form" onSubmit={form.submit} noValidate>
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            {form.fields}
            <Button type="submit" variant="primary" block disabled={form.busy || !form.ready}>
              {form.busy ? tx('components.PasswordSetup.8') : tx('components.PasswordSetup.9')}
            </Button>
            <button type="button" className="ip-link" onClick={() => setOpen(false)}>
              {tx('components.PasswordSetup.10')}
            </button>
          </form>
        ) : (
          <Button variant={has || saved ? 'ghost' : 'primary'} size="sm" onClick={() => setOpen(true)}>
            {has || saved ? tx('components.PasswordSetup.11') : tx('components.PasswordSetup.12')}
          </Button>
        )}
      </Card>
    </section>
  );
}

/**
 * "Sign in with Google" in the account screen: shows whether Google is connected, and lets an
 * account whose Google address differs from its iPlays email connect it (so it doesn't end up
 * with a second, empty account). Hidden until Google sign-in is turned on.
 */
export function GoogleLinkCard() {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!googleLoginAvailable() || !session) return null;
  const linked = hasGoogle(session.user);
  return (
    <section>
      <SectionHeader title={tx('components.PasswordSetup.17')} icon="shield" />
      <Card>
        {linked ? (
          <p className="ip-muted">{tx('components.PasswordSetup.18')}</p>
        ) : (
          <>
            <p className="ip-muted">
              {tx('components.PasswordSetup.19')}
            </p>
            {error && (
              <p className="ip-error" role="alert">
                {error}
              </p>
            )}
            <Button variant="ghost" size="sm" disabled={busy} onClick={async () => {
              setError(null);
              setBusy(true);
              const err = await linkGoogle();
              if (err) {
                setBusy(false);
                setError(err);
              }
            }}>
              {busy ? tx('components.PasswordSetup.20') : tx('components.PasswordSetup.21')}
            </Button>
          </>
        )}
      </Card>
    </section>
  );
}

const NUDGE_KEY = 'iplays.passwordNudge';

/** One-time popup after sign-up is complete (has a team). Waits until the home-screen popup is gone. */
export function PasswordNudge() {
  const { session, profile, recovery } = useAuth();
  const [open, setOpen] = useState(false);
  const userId = session?.user.id;
  // every account that signs in without a password (the older email code / link accounts): once per day until set
  // Google accounts are not nagged: Google is their way in (they can still set a password in the account screen)
  const eligible = !!session?.user.email && !!profile?.full_name && !recovery && !hasPassword(session?.user.user_metadata) && !hasGoogle(session?.user);
  const dismissedKey = `${NUDGE_KEY}.${userId}`;

  useEffect(() => {
    if (!eligible || !userId) return;
    try {
      const at = Number(localStorage.getItem(dismissedKey) || 0);
      if (Date.now() - at < 24 * 3600 * 1000) return;
    } catch {
      return;
    }
    const t = window.setInterval(() => {
      // not over another popup or the Club OS preview (#os/...)
      if (!document.querySelector('.ip-a2hs') && !window.location.hash.startsWith('#os')) {
        setOpen(true);
        window.clearInterval(t);
      }
    }, 3000);
    return () => window.clearInterval(t);
  }, [eligible, userId, dismissedKey]);

  const close = () => {
    try {
      localStorage.setItem(dismissedKey, String(Date.now()));
    } catch {
      /* ignore */
    }
    setOpen(false);
  };
  const form = usePasswordForm(close);

  if (!open || !eligible || !session?.user.email || window.location.hash.startsWith('#os')) return null;
  return (
    <div className="ip-a2hs ip-a2hs--none" role="dialog" aria-labelledby="ip-pw-title">
      <form className="ip-a2hs-card ip-form" onSubmit={form.submit} noValidate>
        <button type="button" className="ip-a2hs-close" aria-label={tx('components.PasswordSetup.13')} onClick={close}>
          <Icon name="close" size={16} />
        </button>
        <div className="ip-a2hs-head">
          <div>
            <strong id="ip-pw-title">{tx('components.PasswordSetup.14')}</strong>
            <span>{tx('components.PasswordSetup.15')}</span>
          </div>
        </div>
        <input type="email" autoComplete="username" value={session.user.email} readOnly hidden />
        {form.fields}
        <Button type="submit" variant="primary" block disabled={form.busy || !form.ready}>
          {form.busy ? tx('components.PasswordSetup.8') : tx('components.PasswordSetup.9')}
        </Button>
        <button type="button" className="ip-a2hs-later" onClick={close}>
          {tx('components.PasswordSetup.16')}
        </button>
      </form>
    </div>
  );
}
