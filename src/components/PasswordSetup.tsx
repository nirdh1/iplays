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

function usePasswordForm(onDone: () => void) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!passwordOk(pw)) return setError('לפחות 8 תווים, עם אות באנגלית וספרה.');
    if (pw !== pw2) return setError('הסיסמאות לא זהות.');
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
        <span>סיסמה חדשה</span>
        <input className="ip-input" type="password" autoComplete="new-password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <label className="ip-field">
        <span>שוב, לאימות</span>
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
      <SectionHeader title="כניסה עם סיסמה" icon="shield" />
      <Card>
        <p className="ip-muted">
          {has || saved
            ? 'יש לכם סיסמה. ממחשב או טלפון אחר נכנסים עם המייל והסיסמה, בלי לחכות למייל.'
            : 'רוצים להיכנס גם ממחשב או טלפון אחר בלי לחכות למייל? הגדירו סיסמה למייל שלכם.'}
        </p>
        {saved && <p className="ip-pw-saved">הסיסמה נשמרה.</p>}
        {open ? (
          <form className="ip-form" onSubmit={form.submit} noValidate>
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            {form.fields}
            <Button type="submit" variant="primary" block disabled={form.busy || !form.ready}>
              {form.busy ? 'שומרים…' : 'שמירת סיסמה'}
            </Button>
            <button type="button" className="ip-link" onClick={() => setOpen(false)}>
              ביטול
            </button>
          </form>
        ) : (
          <Button variant={has || saved ? 'ghost' : 'primary'} size="sm" onClick={() => setOpen(true)}>
            {has || saved ? 'שינוי סיסמה' : 'הגדרת סיסמה'}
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
      <SectionHeader title="כניסה עם Google" icon="shield" />
      <Card>
        {linked ? (
          <p className="ip-muted">חשבון Google מחובר. אפשר להיכנס בלחיצה על "המשך עם Google".</p>
        ) : (
          <>
            <p className="ip-muted">
              אם המייל שלכם ב-Google זהה למייל כאן, אין צורך לעשות כלום: פשוט לוחצים "המשך עם Google" במסך הכניסה. אם הוא שונה, חברו אותו כאן כדי
              שלא ייפתח חשבון חדש וריק.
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
              {busy ? 'עוברים ל-Google…' : 'חיבור חשבון Google'}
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
        <button type="button" className="ip-a2hs-close" aria-label="סגירה" onClick={close}>
          <Icon name="close" size={16} />
        </button>
        <div className="ip-a2hs-head">
          <div>
            <strong id="ip-pw-title">הגדירו סיסמה לחשבון</strong>
            <span>iPlays עוברת לכניסה עם מייל וסיסמה. החשבון שלכם וכל המידע נשארים כמו שהם; מעכשיו נכנסים עם המייל והסיסמה, בלי לחכות למייל.</span>
          </div>
        </div>
        <input type="email" autoComplete="username" value={session.user.email} readOnly hidden />
        {form.fields}
        <Button type="submit" variant="primary" block disabled={form.busy || !form.ready}>
          {form.busy ? 'שומרים…' : 'שמירת סיסמה'}
        </Button>
        <button type="button" className="ip-a2hs-later" onClick={close}>
          לא עכשיו (נזכיר מחר)
        </button>
      </form>
    </div>
  );
}
