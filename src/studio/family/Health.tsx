import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import { useAuth } from '../../auth/AuthContext';
import {
  HEALTH_QUESTIONS, friendly, healthFor, healthState, healthStatus, signHealth,
  type Child, type HealthDeclaration, type HealthStatus,
} from '../data';
import { intlLocale } from '../../i18n/format';

const fmtDate = (d: string) => new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: 'numeric' });

/**
 * The family's health declaration for one child: yes/no questions, a short note, and a
 * signature. Kept as history; signing again replaces it for the coming year.
 */
export function HealthCard({ child }: { child: Child }) {
  const [h, setH] = useState<HealthDeclaration | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    healthFor(child.player_id).then((x) => { setH(x); setFailed(false); }).catch(() => { setH(null); setFailed(true); });
  }, [child.player_id]);
  useEffect(load, [load]);
  if (h === undefined) return <section className="st-card"><Loading /></section>;
  if (failed) return null; // before the SQL runs
  const state = healthState(h);
  const who = child.is_self ? 'שלי' : `של ${child.first_name}`;
  const coaches = child.is_self ? 'המאמנים שלך' : `המאמנים של ${child.first_name}`;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label="הצהרת בריאות">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="shield" size={20} />
        <h2 style={{ margin: 0, flex: 1 }}>הצהרת בריאות {who}</h2>
        {state === 'none' ? <span className="st-tag amber">חסרה</span>
          : state === 'expired' ? <span className="st-tag amber">פג תוקף</span>
          : <span className="st-tag sky">חתומה</span>}
      </div>
      {editing ? (
        <HealthForm child={child} before={h} onDone={(saved) => { setEditing(false); if (saved) load(); }} />
      ) : (
        <>
          {h ? (
            <span className="st-mut">
              נחתמה ב-{fmtDate(h.signed_at)} על ידי {h.signer_name}. בתוקף עד {fmtDate(h.valid_until)}.
              {h.any_yes ? ` סומנה תשובת "כן", ו${coaches} רואים אותה.` : ''}
            </span>
          ) : (
            <span className="st-mut">לפני אימונים אישיים, המאמן צריך לדעת שאין מניעה בריאותית. ממלאים פעם בשנה, זה לוקח דקה.</span>
          )}
          <button type="button" className={h && state !== 'expired' ? 'st-btn line' : 'st-btn'} style={{ justifySelf: 'start' }} onClick={() => setEditing(true)}>
            {h ? 'מילוי מחדש' : 'מילוי הצהרה'}
          </button>
        </>
      )}
    </section>
  );
}

function HealthForm({ child, before, onDone }: { child: Child; before: HealthDeclaration | null; onDone: (saved: boolean) => void }) {
  const { profile } = useAuth();
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [details, setDetails] = useState('');
  const [signer, setSigner] = useState(profile?.full_name ?? before?.signer_name ?? '');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const anyYes = HEALTH_QUESTIONS.some((q) => answers[q.id] === true);
  const subject = child.is_self ? 'אצלך' : `אצל ${child.first_name}`;
  return (
    <form className="st-form" onSubmit={async (e) => {
      e.preventDefault();
      setError('');
      if (HEALTH_QUESTIONS.some((q) => answers[q.id] === undefined)) return setError('צריך לענות כן או לא על כל השאלות');
      if (signer.trim().length < 2) return setError('צריך שם מלא לחתימה');
      if (!agree) return setError('צריך לאשר את ההצהרה');
      setBusy(true);
      try {
        await signHealth(child.player_id, Object.fromEntries(HEALTH_QUESTIONS.map((q) => [q.id, !!answers[q.id]])), details.trim(), signer.trim());
        onDone(true);
      } catch (x) {
        setError(friendly(x));
        setBusy(false);
      }
    }}>
      <span className="st-mut">השאלות הן {subject}.</span>
      {HEALTH_QUESTIONS.map((q, i) => (
        <div key={q.id} role="group" aria-label={q.text} style={{ display: 'grid', gap: 6, paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,.06)' }}>
          <span>{i + 1}. {q.text}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {([[false, 'לא'], [true, 'כן']] as const).map(([v, l]) => (
              <button key={l} type="button" className={answers[q.id] === v ? 'st-toggle on' : 'st-toggle'} aria-pressed={answers[q.id] === v}
                onClick={() => setAnswers((a) => ({ ...a, [q.id]: v }))}>{l}</button>
            ))}
          </div>
        </div>
      ))}
      {anyYes && (
        <>
          <span className="st-tag amber" style={{ justifySelf: 'start', whiteSpace: 'normal' }}>סימנתם "כן". מומלץ לקבל אישור רופא לפני שמתחילים להתאמן.</span>
          <label>מה המאמן צריך לדעת באימון (לא חובה)<textarea rows={2} maxLength={500} placeholder="למשל: משאף לפני ריצה, להימנע מקפיצות עד סוף החודש" value={details} onChange={(e) => setDetails(e.target.value)} /></label>
          <small className="st-mut">כתבו רק מה שנחוץ לאימון. לא צריך אבחנות או מסמכים רפואיים.</small>
        </>
      )}
      <label>שם מלא לחתימה<input maxLength={80} autoComplete="name" value={signer} onChange={(e) => setSigner(e.target.value)} /></label>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexDirection: 'row' }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 20, height: 20, flex: 'none', marginTop: 2 }} />
        <span>{child.is_self ? 'אני מצהיר/ה' : 'אני ההורה ומצהיר/ה'} שהתשובות נכונות, ושאעדכן את המאמן אם יחול שינוי במצב הבריאות.</span>
      </label>
      <small className="st-mut">ההצהרה נשמרת לשנה. {child.is_self ? 'המאמנים שלך' : `המאמנים של ${child.first_name}`} רואים שהיא חתומה, ואת התשובות רק אם סומן "כן".</small>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'חתימה ושמירה'}</button>
        <button type="button" className="st-btn plain" onClick={() => onDone(false)}>ביטול</button>
      </div>
    </form>
  );
}

/** For the coach (owner): the trainee's declaration status, and what to read when a "yes" was marked. */
export function CoachHealthCard({ business, playerId, firstName }: { business: string; playerId: string; firstName: string }) {
  const [h, setH] = useState<HealthStatus | null | undefined>(undefined);
  useEffect(() => { healthStatus(business).then((rows) => setH(rows.find((r) => r.player_id === playerId) ?? null)); }, [business, playerId]);
  if (h === undefined || h === null) return null;
  const state = healthState(h);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label="הצהרת בריאות">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="shield" size={20} />
        <h2 style={{ margin: 0, flex: 1 }}>הצהרת בריאות</h2>
        {state === 'none' ? <span className="st-tag amber">לא מולאה</span>
          : state === 'expired' ? <span className="st-tag amber">פג תוקף</span>
          : state === 'yes' ? <span className="st-tag red">יש מה לקרוא</span>
          : <span className="st-tag sky">תקינה</span>}
      </div>
      {state === 'none' && <span className="st-mut">ההורים של {firstName} עוד לא מילאו. הם ממלאים בפרופיל של הילד באפליקציה.</span>}
      {state === 'expired' && <span className="st-mut">פג התוקף ב-{fmtDate(h.valid_until!)}. כדאי לבקש מההורים למלא מחדש.</span>}
      {state === 'ok' && <span className="st-mut">נחתמה ב-{fmtDate(h.signed_at!)}, כל התשובות "לא". בתוקף עד {fmtDate(h.valid_until!)}.</span>}
      {state === 'yes' && (
        <>
          <span className="st-mut">נחתמה ב-{fmtDate(h.signed_at!)}. סומן "כן" על:</span>
          <ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 4 }}>
            {HEALTH_QUESTIONS.filter((q) => h.answers?.[q.id]).map((q) => <li key={q.id}>{q.text}</li>)}
          </ul>
          {h.details && <span><b>מה לדעת באימון:</b> {h.details}</span>}
          <small className="st-mut">כדאי לדבר עם ההורים ולבקש אישור רופא לפני אימון.</small>
        </>
      )}
    </section>
  );
}

/** Family home: a one-line nudge when the declaration is missing or expired. Hidden otherwise. */
export function HealthNudge({ child }: { child: Child }) {
  const [state, setState] = useState<ReturnType<typeof healthState> | null>(null);
  useEffect(() => {
    setState(null);
    healthFor(child.player_id).then((h) => setState(healthState(h)), () => setState(null));
  }, [child.player_id]);
  if (state !== 'none' && state !== 'expired') return null;
  return (
    <a className="st-todo" href="#studio/family/profile">
      <span className="ic"><Icon name="shield" size={22} /></span>
      <span className="grow"><b>{state === 'none' ? 'הצהרת בריאות למאמן' : 'הצהרת הבריאות פגה'}</b><span className="sub">דקה של כן ולא, פעם בשנה</span></span>
      <Icon name="chevron" size={18} />
    </a>
  );
}
