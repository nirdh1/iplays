/**
 * Sign-in and sign-up with email + password (Supabase Auth).
 *
 * - Sign in: email + password. The session is kept by Supabase (localStorage, refreshed
 *   automatically), so the app opens signed in next time, also as a home-screen app.
 * - Sign up: name, email, password (twice), phone, role, the coach's sport (football or
 *   basketball), terms + privacy. The email is confirmed once, with the code or the link
 *   from the confirmation email; afterwards only email + password.
 * - Forgot password: a reset email (link + code). It never says whether the address exists.
 * - Accounts from before passwords (email code / link only) set a first password through the
 *   same reset email: the same account, the same id and data. The one-time email code stays
 *   available as a secondary way in until every older account has a password.
 * Passwords are never stored by the app (not in localStorage, not in logs).
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { Logo } from '../components/Logo';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui';
import { startStudioDemo, supabase } from '../lib/supabase';
import { isNativeApp } from '../lib/native';
import { readPendingInvite, readFamilyInvite, useAuth } from '../auth/AuthContext';
import { pendingCoachInvite } from '../lib/coachInvite';
import { emailRedirectUrl, forgetEmail, isStandaloneApp, passwordError, passwordOk, passwordRules, preferPassword, rememberEmail, rememberedEmail } from '../auth/remember';
import type { SignupMeta, SignupRole } from '../auth/signup';
import { googleLoginAvailable, signInWithGoogle } from '../auth/google';
import { SportCards } from '../components/SportCards';
import type { CoachSport } from '../lib/coachSports';
import { tx } from '../i18n';

/** The one-time email code as a way in (older accounts, before they set a password). Turn off once all have one. */
export const EMAIL_CODE_LOGIN = true;

type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'forgot-sent' | 'code' | 'code-sent';
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
export const phoneOk = (v: string) => { const d = v.replace(/\D/g, '').replace(/^972/, '0'); return /^05\d{8}$/.test(d) || /^0[2-9]\d{7}$/.test(d); };

/** coachInvite: sign-in started from a coach's invite ("continue"); the app returns to that invite afterwards. */
export function AuthScreen({ startMode = 'login', coachInvite }: { startMode?: 'login' | 'signup'; coachInvite?: { coach: string; onBack: () => void } } = {}) {
  const { linkError } = useAuth();
  const invited = !!readPendingInvite() || !!pendingCoachInvite() || !!readFamilyInvite();
  const [mode, setMode] = useState<Mode>(linkError && linkError === tx('auth.remember.0') ? 'forgot' : startMode);
  const [email, setEmail] = useState(rememberedEmail() ?? '');
  const [error, setError] = useState<string | null>(linkError);
  const [info, setInfo] = useState<string | null>(null);
  const go = (m: Mode) => { setMode(m); setError(null); setInfo(null); };
  // opened from the marketing home page: a way back there
  const showHomeLink = !invited && !isNativeApp() && (window.location.hash === '#login' || window.location.hash === '#signup');

  let body: ReactNode;
  if (mode === 'signup') body = <SignupForm email={email} setEmail={setEmail} invited={invited} onSent={() => go('verify')} onLogin={() => go('login')} />;
  else if (mode === 'verify') body = <VerifyForm email={email} type="signup" onBack={() => go('login')} />;
  else if (mode === 'forgot' || mode === 'forgot-sent') body = <ForgotForm email={email} setEmail={setEmail} sent={mode === 'forgot-sent'} onSent={() => go('forgot-sent')} onBack={() => go('login')} firstError={error} />;
  else if (mode === 'code' || mode === 'code-sent') body = <CodeLogin email={email} setEmail={setEmail} sent={mode === 'code-sent'} onSent={() => go('code-sent')} onBack={() => go('login')} />;
  else body = (
    <LoginForm email={email} setEmail={setEmail} error={error} info={info}
      onForgot={() => go('forgot')} onSignup={() => go('signup')} onCode={() => go('code')}
      onUnconfirmed={() => go('verify')} />
  );

  return (
    <div className="ip-auth" role="main">
      <div className="ip-auth-hero">
        {showHomeLink && <a className="ip-auth-home" href="#"><span aria-hidden="true">→</span>{' '}{tx('screens.AuthScreen.97')}</a>}
        <Logo height={44} tone="white" />
        <p className="ip-auth-tagline">{tx('screens.AuthScreen.0')}</p>
        {coachInvite ? (
          <p className="ip-auth-invite">
            <Icon name="whistle" size={18} />{' '}{tx('invite.authBanner', { coach: coachInvite.coach })}
          </p>
        ) : invited && (
          <p className="ip-auth-invite">
            <Icon name="team" size={18} />{' '}{tx('screens.AuthScreen.1')}
          </p>
        )}
      </div>
      <div className="ip-auth-card">{body}</div>
      {coachInvite ? (
        <div className="ip-auth-demo-row">
          <button type="button" onClick={coachInvite.onBack}>{tx('invite.backToInvite')}</button>
        </div>
      ) : (mode === 'login' || mode === 'signup') && (
        <div className="ip-auth-demo-row">
          <span>{tx('screens.AuthScreen.2')}</span>
          <div>
            <button type="button" onClick={() => startStudioDemo('coach')}>{tx('screens.AuthScreen.3')}</button>
            <button type="button" onClick={() => startStudioDemo('parent')}>{tx('screens.AuthScreen.98')}</button>
            <button type="button" onClick={() => startStudioDemo('player')}>{tx('screens.AuthScreen.4')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ fields */
export function PasswordField({ label, value, onChange, autoComplete, id }: {
  label: string; value: string; onChange: (v: string) => void; autoComplete: 'current-password' | 'new-password'; id: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <label className="ip-field" htmlFor={id}>
      <span>{label}</span>
      <span className="ip-pw">
        <input id={id} className="ip-input" type={show ? 'text' : 'password'} autoComplete={autoComplete} dir="ltr"
          value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="ip-pw-eye" onClick={() => setShow(!show)} aria-label={show ? tx('screens.AuthScreen.5') : tx('screens.AuthScreen.6')} aria-pressed={show}>
          <Icon name={show ? 'lock' : 'eye'} size={18} />
        </button>
      </span>
    </label>
  );
}

export function PasswordRules({ pw, pw2 }: { pw: string; pw2?: string }) {
  const rows = [...passwordRules.map((r) => ({ label: r.label, ok: r.ok(pw) })), ...(pw2 !== undefined ? [{ label: tx('screens.AuthScreen.7'), ok: !!pw && pw === pw2 }] : [])];
  return (
    <ul className="ip-pw-rules" aria-label={tx('screens.AuthScreen.8')}>
      {rows.map((r) => (
        <li key={r.label} className={r.ok ? 'ok' : ''}><Icon name={r.ok ? 'check' : 'close'} size={14} /> {r.label}</li>
      ))}
    </ul>
  );
}

function EmailField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="ip-field" htmlFor="auth-email">
      <span>{tx('screens.AuthScreen.9')}</span>
      <input id="auth-email" className="ip-input" type="email" inputMode="email" autoComplete="username" dir="ltr" autoFocus={autoFocus}
        placeholder="name@example.com" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const Err = ({ text }: { text: string | null }) => (text ? <p className="ip-error" role="alert">{text}</p> : null);
const Note = ({ text }: { text: string | null }) => (text ? <p className="ip-auth-note" role="status">{text}</p> : null);


/* ------------------------------------------------------------ Google */
/** Google's own "G" mark, as their brand guidelines ask for on the button. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** "Continue with Google" plus an "or" divider. Renders nothing until Google sign-in is turned on. */
function GoogleSignIn({ label }: { label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!googleLoginAvailable()) return null;
  return (
    <>
      <button type="button" className="ip-google-btn" disabled={busy} aria-busy={busy}
        onClick={async () => {
          setError(null);
          setBusy(true);
          const err = await signInWithGoogle();
          // on success the page moves to Google; we only get here on an error
          if (err) { setBusy(false); setError(err); }
        }}>
        <GoogleMark />
        <span>{busy ? tx('screens.AuthScreen.93') : label}</span>
      </button>
      <Err text={error} />
      <div className="ip-auth-or" role="separator"><span>{tx('screens.AuthScreen.94')}</span></div>
    </>
  );
}

/* ------------------------------------------------------------ sign in */
function LoginForm({ email, setEmail, error: first, info, onForgot, onSignup, onCode, onUnconfirmed }: {
  email: string; setEmail: (v: string) => void; error: string | null; info: string | null;
  onForgot: () => void; onSignup: () => void; onCode: () => void; onUnconfirmed: () => void;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(first);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const known = rememberedEmail();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setUnconfirmed(false);
    const em = email.trim().toLowerCase();
    if (!emailOk(em)) return setError(tx('screens.AuthScreen.10'));
    if (!password) return setError(tx('screens.AuthScreen.11'));
    setBusy(true);
    const { error: err } = await supabase!.auth.signInWithPassword({ email: em, password });
    setBusy(false);
    if (err) {
      const code = (err as { code?: string }).code ?? '';
      if (code === 'email_not_confirmed' || /not confirmed/i.test(err.message)) setUnconfirmed(true);
      return setError(passwordError(err));
    }
    rememberEmail(em);
    preferPassword(true);
    // AuthContext picks up the session.
  }

  return (
    <form onSubmit={submit} className="ip-form" noValidate>
      <h1>{known ? tx('screens.AuthScreen.12') : tx('screens.AuthScreen.13')}</h1>
      <p className="ip-muted">{tx('screens.AuthScreen.14')}</p>
      <GoogleSignIn label={tx('screens.AuthScreen.95')} />
      <EmailField value={email} onChange={setEmail} />
      <PasswordField id="auth-password" label={tx('screens.AuthScreen.15')} value={password} onChange={setPassword} autoComplete="current-password" />
      <Err text={error} />
      <Note text={info} />
      {unconfirmed && (
        <button type="button" className="ip-link" onClick={async () => {
          await supabase!.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: emailRedirectUrl() } }).catch(() => undefined);
          onUnconfirmed();
        }}>{tx('screens.AuthScreen.16')}</button>
      )}
      <Button type="submit" variant="primary" block disabled={busy || !email.trim() || !password}>{busy ? tx('screens.AuthScreen.17') : tx('screens.AuthScreen.18')}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onForgot}>{tx('screens.AuthScreen.19')}</button>
        <button type="button" className="ip-link" onClick={onSignup}>{tx('screens.AuthScreen.20')}</button>
      </div>
      <div className="ip-auth-legacy">
        <b>{tx('screens.AuthScreen.21')}</b>
        <span>{tx('screens.AuthScreen.22')}</span>
        <div className="ip-form-links">
          <button type="button" className="ip-link" onClick={onForgot}>{tx('screens.AuthScreen.23')}</button>
          {EMAIL_CODE_LOGIN && <button type="button" className="ip-link" onClick={onCode}>{tx('screens.AuthScreen.24')}</button>}
        </div>
      </div>
      {known && (
        <div className="ip-form-links">
          <button type="button" className="ip-link" onClick={() => { forgetEmail(); setEmail(''); }}>{tx('screens.AuthScreen.25')}</button>
        </div>
      )}
    </form>
  );
}

/* ------------------------------------------------------------ sign up */
export const signupRoles: { id: SignupRole; label: string; sub: string; icon: 'whistle' | 'family' | 'shield' }[] = [
  { id: 'coach', label: tx('screens.AuthScreen.26'), sub: tx('screens.AuthScreen.27'), icon: 'whistle' },
  { id: 'family', label: tx('screens.AuthScreen.28'), sub: tx('screens.AuthScreen.29'), icon: 'family' },
  { id: 'club', label: tx('screens.AuthScreen.30'), sub: tx('screens.AuthScreen.31'), icon: 'shield' },
];

function SignupForm({ email, setEmail, invited, onSent, onLogin }: {
  email: string; setEmail: (v: string) => void; invited: boolean; onSent: () => void; onLogin: () => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [role, setRole] = useState<SignupRole | null>(invited ? 'family' : null);
  const [sport, setSport] = useState<CoachSport | null>(null);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const em = email.trim().toLowerCase();
    if (name.trim().length < 2) return setError(tx('screens.AuthScreen.32'));
    if (!emailOk(em)) return setError(tx('screens.AuthScreen.10'));
    if (!passwordOk(pw)) return setError(tx('screens.AuthScreen.33'));
    if (pw !== pw2) return setError(tx('screens.AuthScreen.34'));
    if (!phoneOk(phone)) return setError(tx('screens.AuthScreen.35'));
    if (!role) return setError(tx('screens.AuthScreen.36'));
    if (role === 'coach' && !sport) return setError(tx('screens.AuthScreen.37'));
    if (!terms || !privacy) return setError(tx('screens.AuthScreen.38'));
    setBusy(true);
    const now = new Date().toISOString();
    const data: SignupMeta = {
      full_name: name.trim(), phone: phone.trim(), signup_role: role, has_password: true, ...(role === 'coach' && sport ? { sport } : {}),
      terms_accepted_at: now, privacy_accepted_at: now,
    };
    const { data: res, error: err } = await supabase!.auth.signUp({ email: em, password: pw, options: { data, emailRedirectTo: emailRedirectUrl() } });
    setBusy(false);
    if (err) return setError(passwordError(err));
    rememberEmail(em);
    preferPassword(true);
    // email confirmation off in the project: signed in right away (AuthContext continues)
    if (res.session) return;
    onSent();
  }

  return (
    <form onSubmit={submit} className="ip-form" noValidate>
      <h1>{tx('screens.AuthScreen.39')}</h1>
      <p className="ip-muted">{tx('screens.AuthScreen.40')}</p>
      <GoogleSignIn label={tx('screens.AuthScreen.96')} />
      <label className="ip-field" htmlFor="su-name">
        <span>{tx('screens.AuthScreen.41')}</span>
        <input id="su-name" className="ip-input" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField id="su-pw" label={tx('screens.AuthScreen.15')} value={pw} onChange={setPw} autoComplete="new-password" />
      <PasswordField id="su-pw2" label={tx('screens.AuthScreen.42')} value={pw2} onChange={setPw2} autoComplete="new-password" />
      <PasswordRules pw={pw} pw2={pw2} />
      <label className="ip-field" htmlFor="su-phone">
        <span>{tx('screens.AuthScreen.43')}</span>
        <input id="su-phone" className="ip-input" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="050-1234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <fieldset className="ip-roles">
        <legend>{tx('screens.AuthScreen.44')}</legend>
        {signupRoles.map((r) => (
          <label key={r.id} className={role === r.id ? 'ip-role on' : 'ip-role'}>
            <input type="radio" name="su-role" checked={role === r.id} onChange={() => setRole(r.id)} />
            <Icon name={r.icon} size={22} />
            <span><b>{r.label}</b><small>{r.sub}</small></span>
          </label>
        ))}
      </fieldset>
      {role === 'coach' && (
        <div className="ip-field">
          <span>{tx('screens.AuthScreen.45')}</span>
          <SportCards value={sport} onChange={setSport} />
          <small className="ip-muted">{tx('screens.AuthScreen.46')}</small>
        </div>
      )}
      <label className="ip-check">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
        <span>{tx('screens.AuthScreen.47')}<a href="#terms" target="_blank" rel="noreferrer">{tx('screens.AuthScreen.48')}</a></span>
      </label>
      <label className="ip-check">
        <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
        <span>{tx('screens.AuthScreen.47')}<a href="#privacy" target="_blank" rel="noreferrer">{tx('screens.AuthScreen.49')}</a></span>
      </label>
      <Err text={error} />
      <Button type="submit" variant="primary" block disabled={busy}>{busy ? tx('screens.AuthScreen.50') : tx('screens.AuthScreen.51')}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onLogin}>{tx('screens.AuthScreen.52')}</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ verify the email (sign-up) */
function VerifyForm({ email, type, onBack }: { email: string; type: 'signup'; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const em = email.trim().toLowerCase();
  const standalone = isStandaloneApp();
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: err } = await supabase!.auth.verifyOtp({ email: em, token: code, type });
    setBusy(false);
    if (err) setError(passwordError(err));
    // success: AuthContext picks up the session and applies the sign-up choices
  }
  return (
    <form onSubmit={submit} className="ip-form" noValidate>
      <h1>{tx('screens.AuthScreen.53')}</h1>
      <p className="ip-muted">
        {tx('screens.AuthScreen.54')}<bdi dir="ltr">{em}</bdi>{tx('screens.AuthScreen.55')}{standalone ? '.' : tx('screens.AuthScreen.56')}{' '}{tx('screens.AuthScreen.57')}
      </p>
      <label className="ip-field" htmlFor="auth-code">
        <span>{tx('screens.AuthScreen.58')}</span>
        <input id="auth-code" className="ip-input ip-input--otp" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={8}
          placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} autoFocus />
      </label>
      <Err text={error} />
      <Note text={info} />
      <Button type="submit" variant="primary" block disabled={busy || code.length < 6}>{busy ? tx('screens.AuthScreen.59') : tx('screens.AuthScreen.60')}</Button>
      <p className="ip-muted ip-small">{tx('screens.AuthScreen.61')}</p>
      <div className="ip-form-links">
        <button type="button" className="ip-link" disabled={busy} onClick={async () => {
          setError(null);
          const { error: err } = await supabase!.auth.resend({ type: 'signup', email: em, options: { emailRedirectTo: emailRedirectUrl() } });
          if (err) setError(passwordError(err)); else setInfo(tx('screens.AuthScreen.62'));
        }}>{tx('screens.AuthScreen.63')}</button>
        <button type="button" className="ip-link" onClick={onBack}>{tx('screens.AuthScreen.64')}</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ forgot / first password */
function ForgotForm({ email, setEmail, sent, onSent, onBack, firstError }: {
  email: string; setEmail: (v: string) => void; sent: boolean; onSent: () => void; onBack: () => void; firstError: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(firstError);
  const [code, setCode] = useState('');
  const em = email.trim().toLowerCase();
  async function send(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    if (!emailOk(em)) return setError(tx('screens.AuthScreen.10'));
    setBusy(true);
    const { error: err } = await supabase!.auth.resetPasswordForEmail(em, { redirectTo: emailRedirectUrl() });
    setBusy(false);
    // never say whether the address is registered: only rate limits and network errors are shown
    if (err && /rate|too many|fetch/i.test(err.message)) return setError(passwordError(err));
    rememberEmail(em);
    onSent();
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: err } = await supabase!.auth.verifyOtp({ email: em, token: code, type: 'recovery' });
    setBusy(false);
    if (err) setError(passwordError(err));
    // success: PASSWORD_RECOVERY -> the app shows the new-password screen
  }
  if (sent)
    return (
      <form onSubmit={verify} className="ip-form" noValidate>
        <h1>{tx('screens.AuthScreen.65')}</h1>
        <p className="ip-muted">{tx('screens.AuthScreen.66')}{' '}<bdi dir="ltr">{em}</bdi>{' '}{tx('screens.AuthScreen.67')}</p>
        <label className="ip-field" htmlFor="auth-code">
          <span>{tx('screens.AuthScreen.68')}</span>
          <input id="auth-code" className="ip-input ip-input--otp" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={8}
            placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} />
        </label>
        <Err text={error} />
        <Button type="submit" variant="primary" block disabled={busy || code.length < 6}>{busy ? tx('screens.AuthScreen.59') : tx('screens.AuthScreen.69')}</Button>
        <div className="ip-form-links">
          <button type="button" className="ip-link" disabled={busy} onClick={() => void send()}>{tx('screens.AuthScreen.70')}</button>
          <button type="button" className="ip-link" onClick={onBack}>{tx('screens.AuthScreen.64')}</button>
        </div>
      </form>
    );
  return (
    <form onSubmit={send} className="ip-form" noValidate>
      <h1>{tx('screens.AuthScreen.19')}</h1>
      <p className="ip-muted">{tx('screens.AuthScreen.71')}</p>
      <EmailField value={email} onChange={setEmail} autoFocus />
      <Err text={error} />
      <Button type="submit" variant="primary" block disabled={busy || !email.trim()}>{busy ? tx('screens.AuthScreen.72') : tx('screens.AuthScreen.73')}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onBack}>{tx('screens.AuthScreen.64')}</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ one-time email code (older accounts) */
function CodeLogin({ email, setEmail, sent, onSent, onBack }: { email: string; setEmail: (v: string) => void; sent: boolean; onSent: () => void; onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const em = email.trim().toLowerCase();
  async function send(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    if (!emailOk(em)) return setError(tx('screens.AuthScreen.10'));
    setBusy(true);
    // existing accounts only: new accounts sign up with a password
    const { error: err } = await supabase!.auth.signInWithOtp({ email: em, options: { shouldCreateUser: false, emailRedirectTo: emailRedirectUrl() } });
    setBusy(false);
    if (err && /rate|too many|fetch/i.test(err.message)) return setError(passwordError(err));
    rememberEmail(em);
    onSent();
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: err } = await supabase!.auth.verifyOtp({ email: em, token: code, type: 'email' });
    setBusy(false);
    if (err) setError(passwordError(err));
  }
  if (sent)
    return (
      <form onSubmit={verify} className="ip-form" noValidate>
        <h1>{tx('screens.AuthScreen.74')}</h1>
        <p className="ip-muted">{tx('screens.AuthScreen.75')}<bdi dir="ltr">{em}</bdi>{tx('screens.AuthScreen.76')}</p>
        <label className="ip-field" htmlFor="auth-code">
          <span>{tx('screens.AuthScreen.77')}</span>
          <input id="auth-code" className="ip-input ip-input--otp" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={8}
            placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} autoFocus />
        </label>
        <Err text={error} />
        <Button type="submit" variant="primary" block disabled={busy || code.length < 6}>{busy ? tx('screens.AuthScreen.59') : tx('screens.AuthScreen.18')}</Button>
        <div className="ip-form-links">
          <button type="button" className="ip-link" disabled={busy} onClick={() => void send()}>{tx('screens.AuthScreen.63')}</button>
          <button type="button" className="ip-link" onClick={onBack}>{tx('screens.AuthScreen.78')}</button>
        </div>
      </form>
    );
  return (
    <form onSubmit={send} className="ip-form" noValidate>
      <h1>{tx('screens.AuthScreen.79')}</h1>
      <p className="ip-muted">{tx('screens.AuthScreen.80')}</p>
      <EmailField value={email} onChange={setEmail} autoFocus />
      <Err text={error} />
      <Button type="submit" variant="primary" block disabled={busy || !email.trim()}>{busy ? tx('screens.AuthScreen.72') : tx('screens.AuthScreen.81')}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onBack}>{tx('screens.AuthScreen.78')}</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ new password after a reset link / code */
export function ResetPasswordScreen() {
  const { endRecovery, session, signOut } = useAuth();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!passwordOk(pw)) return setError(tx('screens.AuthScreen.82'));
    if (pw !== pw2) return setError(tx('screens.AuthScreen.34'));
    setBusy(true);
    const { error: err } = await supabase!.auth.updateUser({ password: pw, data: { has_password: true } });
    setBusy(false);
    if (err) return setError(passwordError(err));
    preferPassword(true);
    setDone(true);
  }
  return (
    <div className="ip-auth" role="main">
      <div className="ip-auth-hero"><Logo height={44} tone="white" /></div>
      <div className="ip-auth-card">
        {done ? (
          <div className="ip-form">
            <h1>{tx('screens.AuthScreen.83')}</h1>
            <p className="ip-muted">{tx('screens.AuthScreen.84')}{' '}<bdi dir="ltr">{session?.user.email}</bdi>{' '}{tx('screens.AuthScreen.85')}</p>
            <Button variant="primary" block onClick={endRecovery}>{tx('screens.AuthScreen.86')}</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="ip-form" noValidate>
            <h1>{tx('screens.AuthScreen.87')}</h1>
            <p className="ip-muted">{tx('screens.AuthScreen.88')}{' '}<bdi dir="ltr">{session?.user.email}</bdi>.</p>
            <input type="email" autoComplete="username" value={session?.user.email ?? ''} readOnly hidden />
            <PasswordField id="rp-pw" label={tx('screens.AuthScreen.89')} value={pw} onChange={setPw} autoComplete="new-password" />
            <PasswordField id="rp-pw2" label={tx('screens.AuthScreen.42')} value={pw2} onChange={setPw2} autoComplete="new-password" />
            <PasswordRules pw={pw} pw2={pw2} />
            <Err text={error} />
            <Button type="submit" variant="primary" block disabled={busy}>{busy ? tx('screens.AuthScreen.90') : tx('screens.AuthScreen.91')}</Button>
            <div className="ip-form-links">
              <button type="button" className="ip-link" onClick={() => void signOut()}>{tx('screens.AuthScreen.92')}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
