/**
 * First visit after "Sign up with Google": the same questions as the email sign-up form
 * (name, phone, how you use iPlays, the coach's sport, terms + privacy), minus email and password.
 * Shown only to a brand-new Google-only account (needsGoogleSignupFinish). Saving writes the
 * answers to user_metadata exactly like the email form, and the usual first-sign-in step
 * (applySignupChoices) takes it from there: account type, phone, first screen.
 * Existing accounts that sign in with Google never see this and keep their roles.
 */
import { useState, type FormEvent } from 'react';
import { Logo } from '../components/Logo';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui';
import { SportCards } from '../components/SportCards';
import { supabase } from '../lib/supabase';
import { updateMyName } from '../lib/api';
import { useAuth, readPendingInvite, readFamilyInvite } from '../auth/AuthContext';
import { pendingCoachInvite } from '../lib/coachInvite';
import type { SignupMeta, SignupRole } from '../auth/signup';
import type { CoachSport } from '../lib/coachSports';
import { phoneOk, signupRoles } from './AuthScreen';

export function GoogleFinishSignup() {
  const { session, signOut, refresh } = useAuth();
  const user = session?.user;
  const invited = !!readPendingInvite() || !!pendingCoachInvite() || !!readFamilyInvite();
  const googleName = String(user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? '').trim();
  const [name, setName] = useState(googleName);
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<SignupRole | null>(invited ? 'family' : null);
  const [sport, setSport] = useState<CoachSport | null>(null);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!user || !supabase) return;
    if (name.trim().length < 2) return setError('כתבו שם מלא (לפחות 2 אותיות)');
    if (!phoneOk(phone)) return setError('מספר הטלפון לא תקין. לדוגמה: 050-1234567');
    if (!role) return setError('בחרו איך אתם משתמשים ב-iPlays');
    if (role === 'coach' && !sport) return setError('בחרו ענף: כדורגל או כדורסל');
    if (!terms || !privacy) return setError('כדי להמשיך צריך לאשר את תנאי השימוש ואת מדיניות הפרטיות');
    setBusy(true);
    const now = new Date().toISOString();
    const data: SignupMeta = {
      full_name: name.trim(), phone: phone.trim(), signup_role: role, has_password: false, ...(role === 'coach' && sport ? { sport } : {}),
      terms_accepted_at: now, privacy_accepted_at: now,
    };
    if (name.trim() !== googleName) await updateMyName(user.id, name.trim()).catch(() => undefined);
    const { error: err } = await supabase.auth.updateUser({ data });
    if (err) {
      setBusy(false);
      return setError('השמירה לא הצליחה. נסו שוב.');
    }
    // AuthContext hears USER_UPDATED and runs the first-sign-in step; refresh in case it already ran
    await refresh().catch(() => undefined);
    setBusy(false);
  }

  return (
    <div className="ip-auth">
      <div className="ip-auth-hero">
        <Logo height={44} tone="white" />
        <p className="ip-auth-tagline">המשחק שלהם. העולם שלך.</p>
      </div>
      <div className="ip-auth-card">
        <form onSubmit={submit} className="ip-form" noValidate>
          <h1>עוד רגע מסיימים</h1>
          <p className="ip-muted">
            נכנסתם עם Google{user?.email ? <>, בתור <bdi dir="ltr">{user.email}</bdi></> : null}. כמה פרטים, פעם אחת, ואפשר להתחיל.
          </p>
          <label className="ip-field" htmlFor="gf-name">
            <span>שם מלא</span>
            <input id="gf-name" className="ip-input" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="ip-field" htmlFor="gf-phone">
            <span>טלפון נייד</span>
            <input id="gf-phone" className="ip-input" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="050-1234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <fieldset className="ip-roles">
            <legend>איך תשתמשו ב-iPlays?</legend>
            {signupRoles.map((r) => (
              <label key={r.id} className={role === r.id ? 'ip-role on' : 'ip-role'}>
                <input type="radio" name="gf-role" checked={role === r.id} onChange={() => setRole(r.id)} />
                <Icon name={r.icon} size={22} />
                <span><b>{r.label}</b><small>{r.sub}</small></span>
              </label>
            ))}
          </fieldset>
          {role === 'coach' && (
            <div className="ip-field">
              <span>הענף שלכם</span>
              <SportCards value={sport} onChange={setSport} />
            </div>
          )}
          <p className="ip-muted">חשבון של ילד או נער מתחת לגיל 18 פותח הורה, או שהוא נפתח באישור ההורה.</p>
          <label className="ip-check">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
            <span>קראתי ואני מסכים/ה ל<a href="#terms" target="_blank" rel="noreferrer">תנאי השימוש</a></span>
          </label>
          <label className="ip-check">
            <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
            <span>קראתי ואני מסכים/ה ל<a href="#privacy" target="_blank" rel="noreferrer">מדיניות הפרטיות</a></span>
          </label>
          {error && <p className="ip-error" role="alert">{error}</p>}
          <Button type="submit" variant="primary" block disabled={busy}>{busy ? 'שומרים…' : 'המשך'}</Button>
          <div className="ip-form-links">
            <button type="button" className="ip-link" onClick={() => void signOut()}>זה לא החשבון הנכון? יציאה</button>
          </div>
        </form>
      </div>
    </div>
  );
}
