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

/** The one-time email code as a way in (older accounts, before they set a password). Turn off once all have one. */
export const EMAIL_CODE_LOGIN = true;

type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'forgot-sent' | 'code' | 'code-sent';
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
export const phoneOk = (v: string) => { const d = v.replace(/\D/g, '').replace(/^972/, '0'); return /^05\d{8}$/.test(d) || /^0[2-9]\d{7}$/.test(d); };

export function AuthScreen({ startMode = 'login' }: { startMode?: 'login' | 'signup' } = {}) {
  const { linkError } = useAuth();
  const invited = !!readPendingInvite() || !!pendingCoachInvite() || !!readFamilyInvite();
  const [mode, setMode] = useState<Mode>(linkError && /איפוס/.test(linkError) ? 'forgot' : startMode);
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
        {showHomeLink && <a className="ip-auth-home" href="#"><span aria-hidden="true">→</span> לעמוד הבית של iPlays</a>}
        <Logo height={44} tone="white" />
        <p className="ip-auth-tagline">המשחק שלהם. העולם שלך.</p>
        {invited && (
          <p className="ip-auth-invite">
            <Icon name="team" size={18} /> הוזמנתם ל-iPlays. היכנסו או הירשמו כדי להמשיך.
          </p>
        )}
      </div>
      <div className="ip-auth-card">{body}</div>
      {(mode === 'login' || mode === 'signup') && (
        <div className="ip-auth-demo-row">
          <span>רק רוצים להציץ? הדגמה עם נתונים בדויים:</span>
          <div>
            <button type="button" onClick={() => startStudioDemo('coach')}>איך זה נראה למאמן</button>
            <button type="button" onClick={() => startStudioDemo('parent')}>איך זה נראה להורה</button>
            <button type="button" onClick={() => startStudioDemo('player')}>איך זה נראה לשחקן</button>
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
        <button type="button" className="ip-pw-eye" onClick={() => setShow(!show)} aria-label={show ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'} aria-pressed={show}>
          <Icon name={show ? 'lock' : 'eye'} size={18} />
        </button>
      </span>
    </label>
  );
}

export function PasswordRules({ pw, pw2 }: { pw: string; pw2?: string }) {
  const rows = [...passwordRules.map((r) => ({ label: r.label, ok: r.ok(pw) })), ...(pw2 !== undefined ? [{ label: 'הסיסמאות זהות', ok: !!pw && pw === pw2 }] : [])];
  return (
    <ul className="ip-pw-rules" aria-label="דרישות הסיסמה">
      {rows.map((r) => (
        <li key={r.label} className={r.ok ? 'ok' : ''}><Icon name={r.ok ? 'check' : 'close'} size={14} /> {r.label}</li>
      ))}
    </ul>
  );
}

function EmailField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="ip-field" htmlFor="auth-email">
      <span>כתובת מייל</span>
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
        <span>{busy ? 'עוברים ל-Google…' : label}</span>
      </button>
      <Err text={error} />
      <div className="ip-auth-or" role="separator"><span>או עם מייל</span></div>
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
    if (!emailOk(em)) return setError('כתובת המייל לא תקינה');
    if (!password) return setError('הקלידו סיסמה');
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
      <h1>{known ? 'ברוכים השבים' : 'כניסה ל-iPlays'}</h1>
      <p className="ip-muted">נכנסים עם המייל והסיסמה. המכשיר זוכר אתכם, ולא צריך להתחבר בכל פתיחה.</p>
      <GoogleSignIn label="המשך עם Google" />
      <EmailField value={email} onChange={setEmail} />
      <PasswordField id="auth-password" label="סיסמה" value={password} onChange={setPassword} autoComplete="current-password" />
      <Err text={error} />
      <Note text={info} />
      {unconfirmed && (
        <button type="button" className="ip-link" onClick={async () => {
          await supabase!.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: emailRedirectUrl() } }).catch(() => undefined);
          onUnconfirmed();
        }}>שליחת קוד אימות חדש</button>
      )}
      <Button type="submit" variant="primary" block disabled={busy || !email.trim() || !password}>{busy ? 'נכנסים…' : 'כניסה'}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onForgot}>שכחתי סיסמה</button>
        <button type="button" className="ip-link" onClick={onSignup}>אין לכם חשבון? הרשמה</button>
      </div>
      <div className="ip-auth-legacy">
        <b>נרשמתם בעבר בלי סיסמה (עם קוד או קישור במייל)?</b>
        <span>החשבון שלכם נשמר. הגדירו לו סיסמה פעם אחת, וכל המידע נשאר במקומו.</span>
        <div className="ip-form-links">
          <button type="button" className="ip-link" onClick={onForgot}>הגדרת סיסמה לחשבון קיים</button>
          {EMAIL_CODE_LOGIN && <button type="button" className="ip-link" onClick={onCode}>כניסה עם קוד חד-פעמי למייל</button>}
        </div>
      </div>
      {known && (
        <div className="ip-form-links">
          <button type="button" className="ip-link" onClick={() => { forgetEmail(); setEmail(''); }}>כניסה עם מייל אחר</button>
        </div>
      )}
    </form>
  );
}

/* ------------------------------------------------------------ sign up */
export const signupRoles: { id: SignupRole; label: string; sub: string; icon: 'whistle' | 'family' | 'shield' }[] = [
  { id: 'coach', label: 'מאמן/ת פרטי/ת', sub: 'אימונים אישיים או קבוצות, גם עסק עם כמה מאמנים', icon: 'whistle' },
  { id: 'family', label: 'הורה או שחקן/ית', sub: 'נרשמים לאימונים, רואים לוח, תשלומים והתקדמות', icon: 'family' },
  { id: 'club', label: 'מועדון או אקדמיה', sub: 'מועדון ספורט או אקדמיה פרטית (באישור iPlays)', icon: 'shield' },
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
    if (name.trim().length < 2) return setError('כתבו שם מלא (לפחות 2 אותיות)');
    if (!emailOk(em)) return setError('כתובת המייל לא תקינה');
    if (!passwordOk(pw)) return setError('הסיסמה לא עומדת בדרישות שמתחת לשדה');
    if (pw !== pw2) return setError('הסיסמאות לא זהות');
    if (!phoneOk(phone)) return setError('מספר הטלפון לא תקין. לדוגמה: 050-1234567');
    if (!role) return setError('בחרו איך אתם משתמשים ב-iPlays');
    if (role === 'coach' && !sport) return setError('בחרו ענף: כדורגל או כדורסל');
    if (!terms || !privacy) return setError('כדי להירשם צריך לאשר את תנאי השימוש ואת מדיניות הפרטיות');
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
      <h1>הרשמה ל-iPlays</h1>
      <p className="ip-muted">המייל הוא שם המשתמש. מאמתים אותו פעם אחת, ומאז נכנסים עם מייל וסיסמה.</p>
      <GoogleSignIn label="הרשמה עם Google" />
      <label className="ip-field" htmlFor="su-name">
        <span>שם מלא</span>
        <input id="su-name" className="ip-input" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField id="su-pw" label="סיסמה" value={pw} onChange={setPw} autoComplete="new-password" />
      <PasswordField id="su-pw2" label="אימות סיסמה" value={pw2} onChange={setPw2} autoComplete="new-password" />
      <PasswordRules pw={pw} pw2={pw2} />
      <label className="ip-field" htmlFor="su-phone">
        <span>טלפון נייד</span>
        <input id="su-phone" className="ip-input" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="050-1234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <fieldset className="ip-roles">
        <legend>איך תשתמשו ב-iPlays?</legend>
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
          <span>הענף שלכם</span>
          <SportCards value={sport} onChange={setSport} />
          <small className="ip-muted">ספריית התרגילים, המערכים והמדדים מותאמים לענף. אפשר לשנות אחר כך בהגדרות.</small>
        </div>
      )}
      <label className="ip-check">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
        <span>קראתי ואני מסכים/ה ל<a href="#terms" target="_blank" rel="noreferrer">תנאי השימוש</a></span>
      </label>
      <label className="ip-check">
        <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
        <span>קראתי ואני מסכים/ה ל<a href="#privacy" target="_blank" rel="noreferrer">מדיניות הפרטיות</a></span>
      </label>
      <Err text={error} />
      <Button type="submit" variant="primary" block disabled={busy}>{busy ? 'נרשמים…' : 'יצירת חשבון'}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onLogin}>כבר יש לכם חשבון? כניסה</button>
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
      <h1>אימות המייל</h1>
      <p className="ip-muted">
        שלחנו מייל ל-<bdi dir="ltr">{em}</bdi>. הקלידו כאן את הקוד מהמייל{standalone ? '.' : ', או לחצו במייל על "אימות החשבון".'} זה קורה פעם אחת בלבד.
      </p>
      <label className="ip-field" htmlFor="auth-code">
        <span>קוד אימות</span>
        <input id="auth-code" className="ip-input ip-input--otp" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={8}
          placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} autoFocus />
      </label>
      <Err text={error} />
      <Note text={info} />
      <Button type="submit" variant="primary" block disabled={busy || code.length < 6}>{busy ? 'בודקים…' : 'אימות וכניסה'}</Button>
      <p className="ip-muted ip-small">לא הגיע מייל? בדקו בתיבת הספאם. אם כבר נרשמתם בעבר עם המייל הזה, לא יישלח קוד: היכנסו עם הסיסמה או לחצו על "שכחתי סיסמה".</p>
      <div className="ip-form-links">
        <button type="button" className="ip-link" disabled={busy} onClick={async () => {
          setError(null);
          const { error: err } = await supabase!.auth.resend({ type: 'signup', email: em, options: { emailRedirectTo: emailRedirectUrl() } });
          if (err) setError(passwordError(err)); else setInfo('שלחנו קוד חדש.');
        }}>שליחת קוד חדש</button>
        <button type="button" className="ip-link" onClick={onBack}>חזרה לכניסה</button>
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
    if (!emailOk(em)) return setError('כתובת המייל לא תקינה');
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
        <h1>בדקו את המייל</h1>
        <p className="ip-muted">אם <bdi dir="ltr">{em}</bdi> רשום ב-iPlays, שלחנו אליו קישור וקוד להגדרת סיסמה. הקישור פותח מסך הגדרת סיסמה; אפשר גם להקליד כאן את הקוד.</p>
        <label className="ip-field" htmlFor="auth-code">
          <span>קוד מהמייל</span>
          <input id="auth-code" className="ip-input ip-input--otp" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={8}
            placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} />
        </label>
        <Err text={error} />
        <Button type="submit" variant="primary" block disabled={busy || code.length < 6}>{busy ? 'בודקים…' : 'המשך להגדרת סיסמה'}</Button>
        <div className="ip-form-links">
          <button type="button" className="ip-link" disabled={busy} onClick={() => void send()}>שליחה חוזרת</button>
          <button type="button" className="ip-link" onClick={onBack}>חזרה לכניסה</button>
        </div>
      </form>
    );
  return (
    <form onSubmit={send} className="ip-form" noValidate>
      <h1>שכחתי סיסמה</h1>
      <p className="ip-muted">נשלח למייל קישור וקוד להגדרת סיסמה חדשה. כך מגדירים גם סיסמה ראשונה לחשבון שנפתח בעבר בלי סיסמה.</p>
      <EmailField value={email} onChange={setEmail} autoFocus />
      <Err text={error} />
      <Button type="submit" variant="primary" block disabled={busy || !email.trim()}>{busy ? 'שולחים…' : 'שליחת קישור'}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onBack}>חזרה לכניסה</button>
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
    if (!emailOk(em)) return setError('כתובת המייל לא תקינה');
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
        <h1>הקלידו את הקוד מהמייל</h1>
        <p className="ip-muted">אם יש חשבון ל-<bdi dir="ltr">{em}</bdi>, שלחנו אליו קוד כניסה. אחרי הכניסה כדאי להגדיר סיסמה.</p>
        <label className="ip-field" htmlFor="auth-code">
          <span>קוד</span>
          <input id="auth-code" className="ip-input ip-input--otp" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={8}
            placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} autoFocus />
        </label>
        <Err text={error} />
        <Button type="submit" variant="primary" block disabled={busy || code.length < 6}>{busy ? 'בודקים…' : 'כניסה'}</Button>
        <div className="ip-form-links">
          <button type="button" className="ip-link" disabled={busy} onClick={() => void send()}>שליחת קוד חדש</button>
          <button type="button" className="ip-link" onClick={onBack}>חזרה לכניסה עם סיסמה</button>
        </div>
      </form>
    );
  return (
    <form onSubmit={send} className="ip-form" noValidate>
      <h1>כניסה עם קוד חד-פעמי</h1>
      <p className="ip-muted">לחשבונות שנפתחו לפני שהיו סיסמאות. אחרי הכניסה תתבקשו להגדיר סיסמה.</p>
      <EmailField value={email} onChange={setEmail} autoFocus />
      <Err text={error} />
      <Button type="submit" variant="primary" block disabled={busy || !email.trim()}>{busy ? 'שולחים…' : 'שליחת קוד'}</Button>
      <div className="ip-form-links">
        <button type="button" className="ip-link" onClick={onBack}>חזרה לכניסה עם סיסמה</button>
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
    if (!passwordOk(pw)) return setError('הסיסמה לא עומדת בדרישות');
    if (pw !== pw2) return setError('הסיסמאות לא זהות');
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
            <h1>הסיסמה נשמרה</h1>
            <p className="ip-muted">מעכשיו נכנסים עם <bdi dir="ltr">{session?.user.email}</bdi> והסיסמה החדשה. החשבון וכל המידע נשארו כמו שהיו.</p>
            <Button variant="primary" block onClick={endRecovery}>המשך לאפליקציה</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="ip-form" noValidate>
            <h1>הגדרת סיסמה חדשה</h1>
            <p className="ip-muted">לחשבון <bdi dir="ltr">{session?.user.email}</bdi>.</p>
            <input type="email" autoComplete="username" value={session?.user.email ?? ''} readOnly hidden />
            <PasswordField id="rp-pw" label="סיסמה חדשה" value={pw} onChange={setPw} autoComplete="new-password" />
            <PasswordField id="rp-pw2" label="אימות סיסמה" value={pw2} onChange={setPw2} autoComplete="new-password" />
            <PasswordRules pw={pw} pw2={pw2} />
            <Err text={error} />
            <Button type="submit" variant="primary" block disabled={busy}>{busy ? 'שומרים…' : 'שמירת הסיסמה'}</Button>
            <div className="ip-form-links">
              <button type="button" className="ip-link" onClick={() => void signOut()}>ביטול ויציאה</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
