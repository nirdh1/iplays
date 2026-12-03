import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { fmtDay, fmtTime, friendly, money, publicCoach, sendTrialRequest, sports, waLink, type PublicCoach } from '../data';
import '../studio.css';

/** The iPlays mark, the same one the studio welcome screen uses. */
function Brand({ small }: { small?: boolean }) {
  const s = small ? 26 : 34;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span aria-hidden="true" style={{ width: s, height: s, borderRadius: s / 4, background: 'linear-gradient(135deg, #8a5cff, #3ec5ff)', display: 'grid', placeItems: 'center', fontWeight: 900, fontStyle: 'italic', fontSize: s * 0.6, color: '#fff' }}>i</span>
      <b style={{ fontSize: small ? 15 : 19 }}>iPlays</b>
    </span>
  );
}

/**
 * #c/<slug>: a coach's public page. Open to anyone with the link, no login. The content is the
 * coach's; the frame, colours and mark are iPlays. Nothing here touches the app's own home.
 */
export function CoachPage({ slug }: { slug: string }) {
  const [c, setC] = useState<PublicCoach | null | undefined>(undefined);
  useEffect(() => {
    document.title = 'iPlays';
    publicCoach(slug).then((x) => {
      setC(x);
      if (x) document.title = `${x.name} · iPlays`;
    }).catch(() => setC(null));
  }, [slug]);

  return (
    <div className="st" dir="rtl">
      <div style={{ maxWidth: 560, margin: '0 auto', padding: 'calc(env(safe-area-inset-top, 0px) + 16px) 16px 32px', display: 'grid', gap: 14 }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Brand />
          <span className="st-tag muted">דף מאמן</span>
        </header>
        {c === undefined ? (
          <div className="st-empty" aria-busy="true">טוען…</div>
        ) : c === null ? (
          <section className="st-card" style={{ display: 'grid', gap: 8 }}>
            <h1 style={{ margin: 0, fontSize: 22 }}>הדף לא זמין</h1>
            <span className="st-mut">ייתכן שהמאמן סגר את הדף או שהכתובת השתנתה. אפשר לבקש ממנו קישור חדש.</span>
          </section>
        ) : <Content c={c} />}
        <footer style={{ display: 'grid', justifyItems: 'center', gap: 6, marginTop: 10 }}>
          <a href="#studio" style={{ color: 'inherit', textDecoration: 'none', display: 'grid', justifyItems: 'center', gap: 4 }}>
            <small className="st-mut">מופעל על ידי</small>
            <Brand small />
          </a>
          <small className="st-mut" style={{ textAlign: 'center' }}>הפרטים בדף נכתבו על ידי המאמן. הבקשה נשלחת רק אליו.</small>
        </footer>
      </div>
    </div>
  );
}

function Content({ c }: { c: PublicCoach }) {
  const sport = sports.find(([id]) => id === c.sport)?.[1] ?? '';
  const initials = c.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  return (
    <>
      <section className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span aria-hidden="true" style={{ width: 64, height: 64, borderRadius: 18, background: 'rgba(0,0,0,.3)', border: '1px solid rgba(255,255,255,.18)', display: 'grid', placeItems: 'center', fontSize: 26, fontWeight: 900, flex: 'none' }}>{initials}</span>
          <div style={{ display: 'grid', gap: 2 }}>
            <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.15 }}>{c.name}</h1>
            <small>{[sport && `מאמן ${sport}`, c.area].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        {c.bio && <p style={{ margin: 0, whiteSpace: 'pre-line', lineHeight: 1.55 }}>{c.bio}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {c.price != null && <span className="st-tag sky">אימון אישי · {money(Number(c.price))}</span>}
          <span className="st-tag muted">{c.minutes} דק׳ לאימון</span>
          {c.trial_on && <span className="st-tag gold">{c.trial_price == null || Number(c.trial_price) === 0 ? 'אימון ניסיון חינם' : `אימון ניסיון · ${money(Number(c.trial_price))}`}</span>}
        </div>
        {c.phone && (
          <a className="st-btn line-dark" href={waLink(c.phone, `שלום ${c.name}, הגעתי מהדף שלך ב-iPlays`)} target="_blank" rel="noopener noreferrer">
            <Icon name="whatsapp" size={18} /> שליחת הודעה בוואטסאפ
          </a>
        )}
      </section>
      {c.trial_on ? <TrialForm c={c} /> : (
        <section className="st-card"><span className="st-mut">המאמן לא מקבל כרגע בקשות לאימון ניסיון דרך הדף.</span></section>
      )}
    </>
  );
}

function TrialForm({ c }: { c: PublicCoach }) {
  const year = new Date().getFullYear();
  const [f, setF] = useState({ parent: '', phone: '', child: '', birth: '', slot: '', note: '', adult: false });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  if (done)
    return (
      <section className="st-card" style={{ display: 'grid', gap: 8 }} role="status">
        <h2 style={{ margin: 0 }}><Icon name="check" size={20} /> הבקשה נשלחה</h2>
        <span className="st-mut">{c.name} קיבל את הבקשה ויחזור אליכם בטלפון {f.phone}.</span>
      </section>
    );
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>בקשה לאימון ניסיון</h2>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const birth = f.birth.trim() ? Number(f.birth) : null;
        if (f.parent.trim().length < 2 || !f.child.trim()) return setError('צריך את השם שלכם ואת השם של המתאמן');
        if (!/^[0-9+\- ]{9,20}$/.test(f.phone.trim())) return setError('מספר הטלפון לא תקין. למשל 050-1234567');
        if (birth !== null && (!Number.isInteger(birth) || birth < 1940 || birth > year)) return setError('שנת הלידה לא תקינה');
        if (!f.adult) return setError('צריך לאשר שאתם ההורה או מעל גיל 18');
        setBusy(true);
        try {
          await sendTrialRequest({ slug: c.slug, parent: f.parent.trim(), phone: f.phone.trim(), child: f.child.trim(), birthYear: birth, preferred: f.slot || null, note: f.note.trim(), adult: f.adult });
          setDone(true);
        } catch (x) {
          setError(friendly(x));
        } finally {
          setBusy(false);
        }
      }}>
        <div className="st-grid2">
          <label>השם שלכם<input maxLength={80} autoComplete="name" value={f.parent} onChange={set('parent')} /></label>
          <label>טלפון<input dir="ltr" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="050-0000000" value={f.phone} onChange={set('phone')} /></label>
        </div>
        <div className="st-grid2">
          <label>שם המתאמן<input maxLength={60} placeholder="שם פרטי" value={f.child} onChange={set('child')} /></label>
          <label>שנת לידה (לא חובה)<input inputMode="numeric" maxLength={4} placeholder="2014" value={f.birth} onChange={set('birth')} /></label>
        </div>
        {c.slots.length > 0 && (
          <div style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 14 }}>שעה שנוחה לכם (לא חובה)</b>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {c.slots.map((s) => (
                <button key={s.starts_at} type="button" className={f.slot === s.starts_at ? 'st-toggle on' : 'st-toggle'} aria-pressed={f.slot === s.starts_at}
                  onClick={() => setF((o) => ({ ...o, slot: o.slot === s.starts_at ? '' : s.starts_at }))}>
                  {fmtDay(s.starts_at)} · <bdi dir="ltr">{fmtTime(s.starts_at)}</bdi>
                </button>
              ))}
            </div>
          </div>
        )}
        <label>משהו שחשוב שהמאמן ידע (לא חובה)<input maxLength={300} placeholder="משחק בקבוצה, רוצה לשפר בעיטות" value={f.note} onChange={set('note')} /></label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
          <input type="checkbox" checked={f.adult} onChange={(e) => setF((o) => ({ ...o, adult: e.target.checked }))} style={{ width: 20, height: 20 }} />
          אני ההורה, או שאני מעל גיל 18
        </label>
        <ErrorLine text={error} />
        <button className="st-btn big" disabled={busy}>{busy ? 'שולח…' : 'שליחת בקשה'}</button>
        <small className="st-mut">הפרטים עוברים רק ל{c.name}, כדי שיחזור אליכם. בלי הרשמה ובלי תשלום מראש.</small>
      </form>
    </section>
  );
}
