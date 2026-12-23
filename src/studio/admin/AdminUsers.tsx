import { useCallback, useEffect, useState } from 'react';
import { Loading, ErrorLine, Empty } from '../ui';
import { supabase } from '../../lib/supabase';
import { emailRedirectUrl } from '../../auth/remember';
import { intlLocale } from '../../i18n/format';

/**
 * Platform admin: find any user and fix common account problems (#studio/admin/users,
 * #studio/admin/user/<id>). Data and actions: supabase/migrations/20261203210000_studio_admin_users.sql.
 * Nothing here deletes an account, a player or a business. Unlinking a family member or ending a
 * staff place asks for a reason, is written to the log and can be undone from the log.
 */

type Found = { id: string; name: string; email: string | null; created_at: string; last_seen: string | null; is_coach: boolean; is_staff: boolean; kids: number; is_player: boolean; is_admin: boolean };
type FamilyLink = { player_id: string; name: string; birth_year: number | null; relation: 'parent' | 'family' | 'self'; kinship: string; since: string; other_parents: number; other_family: number; coaches: string[] };
type LogRow = { id: number; at: string; action: string; by: string; details: Record<string, unknown>; undone: boolean };
type UserCardData = {
  id: string; email: string | null; name: string; phone: string; created_at: string; confirmed: boolean; last_sign_in: string | null; last_seen: string | null; has_password: boolean; is_admin: boolean;
  businesses: { id: string; name: string; created_at: string; trainees: number; staff: number }[];
  staff: { business_id: string; business: string; status: 'active' | 'removed'; joined_at: string; removed_at: string | null }[];
  clubs: { club_id: string; club: string; role: string }[];
  family: FamilyLink[];
  log: LogRow[];
};

const notReady = (e: { code?: string } | null) => e && (e.code === 'PGRST202' || e.code === '42883');
const dateText = (s: string) => new Date(s).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });
const ago = (s: string | null) => {
  if (!s) return 'אף פעם';
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 5) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.round(min / 60);
  if (h < 24) return `לפני ${h} שע׳`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
};
const relationText = (l: FamilyLink) => (l.relation === 'self' ? 'החשבון של השחקן עצמו' : l.relation === 'parent' ? `הורה${l.kinship ? ` (${l.kinship})` : ''}` : `בן משפחה${l.kinship ? ` (${l.kinship})` : ''}`);

function Tags({ u }: { u: Found }) {
  return (
    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {u.is_admin && <span className="st-tag red">מנהל</span>}
      {u.is_coach && <span className="st-tag">מאמן</span>}
      {u.is_staff && <span className="st-tag">צוות</span>}
      {u.kids > 0 && <span className="st-tag sky">הורה · {u.kids}</span>}
      {u.is_player && <span className="st-tag gold">שחקן</span>}
      {!u.is_coach && !u.is_staff && !u.kids && !u.is_player && <span className="st-tag muted">ללא תפקיד</span>}
    </span>
  );
}

/** Search box + results; the empty query lists the newest sign-ups. */
export function UserSearch() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Found[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const t = setTimeout(() => {
      void supabase!.rpc('studio_admin_find_users', { p_query: q.trim() }).then(({ data, error: e }) => {
        if (!live) return;
        if (e) setError(notReady(e) ? 'קובץ ה-SQL של ניהול המשתמשים עוד לא הורץ ב-Supabase.' : 'החיפוש נכשל');
        else { setError(''); setRows(data as Found[]); }
      });
    }, q ? 300 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <>
      <div className="st-form">
        <input type="search" style={{ width: '100%' }} placeholder="חיפוש לפי אימייל, שם או טלפון" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש משתמש" />
      </div>
      <ErrorLine text={error} />
      <section className="st-card" aria-label="משתמשים">
        <h2 style={{ margin: '0 0 4px' }}>{q.trim() ? 'תוצאות' : 'הנרשמים האחרונים'}</h2>
        {!rows ? (!error && <Loading />) : rows.length === 0 ? <span className="st-mut">לא נמצאו משתמשים</span> : rows.map((u) => (
          <a key={u.id} href={`#studio/admin/user/${u.id}`} className="st-row">
            <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
              <b>{u.name || 'ללא שם'}</b>
              <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}><bdi dir="ltr">{u.email ?? ''}</bdi></span>
              <span className="st-k">נרשם {dateText(u.created_at)} · נראה {ago(u.last_seen)}</span>
            </span>
            <Tags u={u} />
          </a>
        ))}
        {rows && rows.length >= 30 && <span className="st-k">מוצגים 30. אפשר לחפש מדויק יותר.</span>}
      </section>
    </>
  );
}

/** An action that needs a reason before it runs. */
export function WithReason({ label, warn, onConfirm }: { label: string; warn?: string; onConfirm: (reason: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <form className="st-form" style={{ width: '100%' }} onSubmit={async (e) => {
      e.preventDefault();
      if (reason.trim().length < 3) return;
      setBusy(true);
      try { await onConfirm(reason.trim()); setOpen(false); setReason(''); } finally { setBusy(false); }
    }}>
      {warn && <span className="st-tag amber" style={{ whiteSpace: 'normal', justifySelf: 'start' }}>{warn}</span>}
      <label>סיבה (נשמרת ביומן)<input value={reason} maxLength={300} autoFocus placeholder="למשל: המשתמש ביקש, חשבון כפול" onChange={(e) => setReason(e.target.value)} /></label>
      <div className="st-actions">
        <button className="st-btn" disabled={busy || reason.trim().length < 3}>{busy ? 'מבצע…' : label}</button>
        <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>ביטול</button>
      </div>
    </form>
  );
}

const actionText: Record<string, string> = {
  'studio.admin_unlink_family': 'ניתוק משחקן',
  'studio.admin_restore_family': 'ביטול ניתוק',
  'studio.admin_end_staff': 'הסרה מצוות',
  'studio.admin_restore_staff': 'החזרה לצוות',
  'studio.admin_edit_business': 'עריכת כרטיס העסק',
  'studio.admin_restore_business_edit': 'ביטול עריכת העסק',
  'studio.admin_close_business': 'סגירת העסק',
  'studio.admin_reopen_business': 'פתיחת העסק מחדש',
  'family.admin_remove': 'הסרה מילד (פאנל ישן)',
};

export function UserCard({ id }: { id: string }) {
  const [u, setU] = useState<UserCardData | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const load = useCallback(() => {
    if (!supabase) return;
    void supabase.rpc('studio_admin_user', { p_user: id }).then(({ data, error: e }) => {
      if (e) { setError(notReady(e) ? 'קובץ ה-SQL של ניהול המשתמשים עוד לא הורץ ב-Supabase.' : 'הטעינה נכשלה'); setU(null); }
      else setU((data as UserCardData) ?? null);
    });
  }, [id]);
  useEffect(load, [load]);
  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setError(''); setNote('');
    const { error: e } = await supabase!.rpc(fn, args);
    if (e) { setError(e.message.includes('already') ? 'כבר בוטל או כבר קיים' : 'הפעולה נכשלה'); return; }
    setNote(done);
    load();
  };

  if (u === undefined) return <Loading />;
  if (!u) return <><ErrorLine text={error} /><Empty>המשתמש לא נמצא.</Empty></>;
  return (
    <>
      <a href="#studio/admin/users" className="st-k">→ חזרה לחיפוש</a>
      <section className="st-hero vio" style={{ display: 'grid', gap: 6 }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>{u.name || 'ללא שם'}</h1>
        <span style={{ overflowWrap: 'anywhere' }}><bdi dir="ltr">{u.email}</bdi>{u.phone && <> · <bdi dir="ltr">{u.phone}</bdi></>}</span>
        <small style={{ color: '#e6deff' }}>נרשם {dateText(u.created_at)} · נכנס לאחרונה {ago(u.last_sign_in)} · נראה באפליקציה {ago(u.last_seen)}</small>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className={u.confirmed ? 'st-tag sky' : 'st-tag amber'}>{u.confirmed ? 'מייל מאומת' : 'מייל לא אומת'}</span>
          <span className={u.has_password ? 'st-tag sky' : 'st-tag muted'}>{u.has_password ? 'יש סיסמה' : 'נכנס רק עם קישור או קוד'}</span>
          {u.is_admin && <span className="st-tag red">מנהל מערכת</span>}
        </span>
      </section>
      <ErrorLine text={error} />
      {note && <span className="st-tag sky" role="status" style={{ justifySelf: 'start' }}>{note}</span>}

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label="כניסה וסיסמה">
        <h2 style={{ margin: 0 }}>כניסה וסיסמה</h2>
        <span className="st-mut">שכח סיסמה או לא מצליח להיכנס? שולחים לו קישור כניסה למייל. אחרי שנכנס הוא קובע סיסמה חדשה ב"הפרטים שלי".</span>
        {u.email && (
          <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={async () => {
            setError(''); setNote('');
            const { error: e } = await supabase!.auth.signInWithOtp({ email: u.email!, options: { shouldCreateUser: false, emailRedirectTo: emailRedirectUrl() } });
            if (e) setError(e.status === 429 ? 'נשלח לפני רגע. אפשר לשלוח שוב בעוד דקה.' : 'השליחה נכשלה');
            else setNote(`קישור כניסה נשלח אל ${u.email}`);
          }}>שליחת קישור כניסה למייל</button>
        )}
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label="שחקנים וילדים">
        <h2 style={{ margin: 0 }}>שחקנים וילדים</h2>
        {u.family.length === 0 ? <span className="st-mut">אין קשר לשחקן.</span> : u.family.map((l) => (
          <div key={l.player_id} className="st-row" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
              <b>{l.name}{l.birth_year ? ` · ${l.birth_year}` : ''}</b>
              <span className="st-mut">{relationText(l)} · מ-{dateText(l.since)}</span>
              {l.coaches.length > 0 && <span className="st-k">מאמנים: {l.coaches.join(', ')}</span>}
            </span>
            <WithReason label="ניתוק מהשחקן"
              warn={l.relation === 'parent' && l.other_parents === 0 ? `זה ההורה היחיד של ${l.name}. אחרי הניתוק אין מי שיאשר בשבילו.` : undefined}
              onConfirm={(reason) => run('studio_admin_unlink_family', { p_player: l.player_id, p_user: u.id, p_reason: reason }, `נותק מ${l.name}. אפשר לבטל ביומן למטה.`)} />
          </div>
        ))}
        <small className="st-mut">ניתוק מסיר רק את הקשר בין החשבון לשחקן. השחקן, ההיסטוריה שלו והמאמנים נשארים.</small>
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label="מאמן וצוות">
        <h2 style={{ margin: 0 }}>מאמן וצוות</h2>
        {u.businesses.map((b) => (
          <a key={b.id} href={`#studio/admin/coach/${b.id}`} className="st-row">
            <span className="grow"><b>{b.name}</b> <span className="st-mut">· העסק שלו · {b.trainees} מתאמנים{b.staff ? ` · ${b.staff} בצוות` : ''}</span></span>
          </a>
        ))}
        {u.staff.map((s) => (
          <div key={s.business_id} className="st-row" style={{ flexWrap: 'wrap' }}>
            <span className="grow"><b>{s.business}</b> <span className="st-mut">· בצוות{s.status === 'removed' ? ` · הוסר ${s.removed_at ? dateText(s.removed_at) : ''}` : ` מ-${dateText(s.joined_at)}`}</span></span>
            {s.status === 'active' && (
              <WithReason label="הסרה מהצוות" onConfirm={(reason) => run('studio_admin_end_staff', { p_business: s.business_id, p_user: u.id, p_reason: reason }, `הוסר מהצוות של ${s.business}. אפשר לבטל ביומן למטה.`)} />
            )}
          </div>
        ))}
        {u.clubs.map((c) => <div key={c.club_id} className="st-row"><span className="grow"><b>{c.club}</b> <span className="st-mut">· מועדון · {c.role}</span></span></div>)}
        {!u.businesses.length && !u.staff.length && !u.clubs.length && <span className="st-mut">אין עסק מאמן ואין מקום בצוות.</span>}
        {u.businesses.length > 0 && (
          <small className="st-mut">מאמן שרוצה להיות שחקן: העסק נשאר כמו שהוא, והוא עובר בתפריט האווטאר ל"אני גם שחקן או הורה" ופותח פרופיל שחקן.</small>
        )}
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label="יומן פעולות">
        <h2 style={{ margin: 0 }}>יומן פעולות של מנהלים</h2>
        {u.log.length === 0 ? <span className="st-mut">עוד לא בוצעו פעולות על המשתמש.</span> : u.log.map((a) => {
          const what = String(a.details.player ?? a.details.business ?? '');
          const canUndo = !a.undone && (a.action === 'studio.admin_unlink_family' || a.action === 'studio.admin_end_staff' || a.action === 'studio.admin_edit_business');
          return (
            <div key={a.id} className="st-row" style={{ flexWrap: 'wrap' }}>
              <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                <b>{actionText[a.action] ?? a.action}{what ? ` · ${what}` : ''}</b>
                <span className="st-k">{new Date(a.at).toLocaleString(intlLocale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · <bdi dir="ltr">{a.by}</bdi>{a.details.reason ? ` · ${String(a.details.reason)}` : ''}{a.undone ? ' · בוטל' : ''}</span>
              </span>
              {canUndo && (
                <button type="button" className="st-btn line" style={{ minHeight: 36 }}
                  onClick={() => run(a.action === 'studio.admin_unlink_family' ? 'studio_admin_restore_family' : a.action === 'studio.admin_edit_business' ? 'studio_admin_restore_business_edit' : 'studio_admin_restore_staff', { p_audit: a.id }, 'בוטל. המצב חזר למה שהיה.')}>ביטול</button>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
