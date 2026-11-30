import { useEffect, useState } from 'react';
import { clearPendingCoachInvite } from '../../lib/coachInvite';
import { rememberWorkspace } from '../access';
import { Flow, Loading, ErrorLine, Empty } from '../ui';
import { acceptInvite, addChild, book, familySessions, fmtDay, fmtTime, friendly, inviteName, myChildren, type Child, type OpenSession } from '../data';
import { initials } from '../StudioApp';

/** A parent opens the coach's link: pick the child, join, book a first session. Three taps. */
export function FamilyJoin({ token }: { token: string }) {
  const [biz, setBiz] = useState<string | null | undefined>(undefined);
  const [kids, setKids] = useState<Child[] | null>(null);
  const [kid, setKid] = useState('');
  const [adding, setAdding] = useState(false);
  const [joined, setJoined] = useState(false);
  const [sessions, setSessions] = useState<OpenSession[] | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    inviteName(token)
      .then((n) => {
        setBiz(n);
        if (!n) clearPendingCoachInvite();
      })
      .catch(() => setBiz(null));
    myChildren()
      .then((k) => {
        setKids(k);
        if (k.length === 1) setKid(k[0].player_id);
        if (!k.length) setAdding(true);
      })
      .catch(() => setKids([]));
  }, [token]);

  const home = () => {
    rememberWorkspace('family');
    window.location.hash = 'studio/family/home';
  };
  const child = kids?.find((k) => k.player_id === kid);
  const name = child ? (child.is_self ? 'אותי' : `את ${child.first_name}`) : '';

  const join = async () => {
    if (!kid || busy) return;
    setBusy(true);
    setError('');
    try {
      await acceptInvite(token, kid);
      clearPendingCoachInvite();
      setJoined(true);
      const all = await familySessions();
      const mine = all.filter((s) => s.player_id === kid && s.business_name === biz && !s.is_booked);
      setSessions(mine);
      setPick(mine.find((s) => s.booked < s.capacity)?.session_id ?? '');
    } catch (e) {
      setError(friendly(e) === 'משהו השתבש. נסו שוב.' ? 'לא ניתן לאשר. יש לוודא שאתם הורי הילד ושההזמנה בתוקף.' : friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (!pick || busy) return;
    setBusy(true);
    setError('');
    try {
      await book(pick, kid, true);
      home();
    } catch (e) {
      setError(friendly(e));
      setBusy(false);
    }
  };

  if (biz === undefined || !kids) return <Flow><Loading /></Flow>;
  if (biz === null)
    return (
      <Flow label="הזמנה">
        <h1>ההזמנה לא זמינה</h1>
        <p className="st-mut" style={{ fontSize: 16 }}>ייתכן שפג תוקפה. בקשו מהמאמן קישור חדש.</p>
        <span className="fill" />
        <button type="button" className="st-btn big" onClick={home}>לדף הבית</button>
      </Flow>
    );

  return (
    <div className="st" dir="rtl">
      <div className="st-hero st-stripes" style={{ borderRadius: 0, padding: 'calc(env(safe-area-inset-top, 0px) + 22px) 20px 24px' }}>
        <div style={{ maxWidth: 520, margin: '0 auto', display: 'grid', gap: 8 }}>
          <small>הוזמנת על ידי</small>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="st-jersey lg" style={{ borderRadius: 16, background: 'var(--st-vio)', width: 56, height: 56 }}>{initials(biz)}</span>
            <b style={{ fontSize: 20 }}>{biz}</b>
          </div>
        </div>
      </div>
      <div className="st-flow" style={{ minHeight: 0, paddingTop: 18 }}>
        {!joined ? (
          <>
            <b style={{ fontSize: 18 }}>1 · מי מתאמן?</b>
            {kids.length > 0 && (
              <div className="st-chips" style={{ flexWrap: 'wrap' }}>
                {kids.map((k) => (
                  <button key={k.player_id} type="button" className={kid === k.player_id ? 'st-chip on' : 'st-chip'} aria-pressed={kid === k.player_id} onClick={() => { setKid(k.player_id); setAdding(false); }}>
                    {k.is_self ? 'אני' : `${k.first_name}${k.birth_year ? ` · ${k.birth_year}` : ''}`}
                  </button>
                ))}
                <button type="button" className="st-chip add" onClick={() => { setAdding(true); setKid(''); }}>+ ילד נוסף</button>
              </div>
            )}
            {adding && (
              <QuickChild onAdded={(c) => { setKids((o) => [...(o ?? []), c]); setKid(c.player_id); setAdding(false); }} />
            )}
            <p className="st-mut" style={{ margin: 0 }}>המאמן יראה את שם השחקן ברשימה שלו, ואת ההרשמות והנוכחות אצלו בלבד.</p>
            <ErrorLine text={error} />
            <span className="fill" />
            <button type="button" className="st-btn big" disabled={!kid || busy} onClick={() => void join()}>{busy ? 'מצטרף…' : kid ? `הצטרפות עם ${child?.is_self ? 'הפרופיל שלי' : child?.first_name}` : 'בחרו מי מתאמן'}</button>
          </>
        ) : (
          <>
            <b style={{ fontSize: 18 }}>2 · באיזה אימון?</b>
            {!sessions ? <Loading /> : sessions.length === 0 ? <Empty>המאמן עוד לא פתח אימונים. נעדכן כשייפתחו.</Empty> : sessions.map((s) => {
              const left = s.capacity - s.booked;
              const full = left <= 0;
              const on = pick === s.session_id;
              return (
                <button key={s.session_id} type="button" disabled={full} aria-pressed={on} onClick={() => setPick(s.session_id)}
                  className="st-card" style={{ display: 'flex', alignItems: 'center', gap: 12, border: on ? '2px solid var(--st-vio)' : '2px solid #fff', cursor: full ? 'default' : 'pointer', textAlign: 'right', boxShadow: on ? '0 6px 18px rgba(109,59,255,.18)' : 'none', color: 'inherit' }}>
                  <span style={{ display: 'grid', flex: 1 }}>
                    <b style={{ fontSize: 17 }}>{fmtDay(s.starts_at)} · {fmtTime(s.starts_at)}</b>
                    <span className="st-mut">{s.title} · {s.venue}</span>
                  </span>
                  <span className={full ? 'st-tag muted' : left <= 2 ? 'st-tag amber' : 'st-tag'}>{full ? 'מלא' : `נשארו ${left}`}</span>
                </button>
              );
            })}
            <ErrorLine text={error} />
            <span className="fill" />
            {sessions && sessions.length > 0 && (
              <button type="button" className="st-btn big" disabled={!pick || busy} onClick={() => void confirm()}>{busy ? 'רושם…' : `3 · רשום ${name}`}</button>
            )}
            <button type="button" className="st-btn plain" onClick={home}>{sessions?.length ? 'אחר כך' : 'לדף הבית'}</button>
          </>
        )}
      </div>
    </div>
  );
}

export function QuickChild({ onAdded }: { onAdded: (c: Child) => void }) {
  const [f, setF] = useState({ first: '', last: '', year: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form className="st-card st-form" onSubmit={async (e) => {
      e.preventDefault();
      const y = f.year ? Number(f.year) : null;
      if (!f.first.trim() || (y !== null && (!Number.isInteger(y) || y < 2000 || y > new Date().getFullYear()))) {
        setError('צריך שם פרטי ושנת לידה תקינה');
        return;
      }
      setBusy(true);
      setError('');
      try {
        const id = await addChild(f.first.trim(), f.last.trim(), y);
        onAdded({ player_id: id, first_name: f.first.trim(), last_name: f.last.trim(), birth_year: y, team_names: [], is_self: false, shirt_number: null, position: '' });
      } catch {
        setError('השמירה נכשלה');
        setBusy(false);
      }
    }}>
      <div className="st-grid2">
        <label>שם פרטי<input maxLength={40} value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /></label>
        <label>שנת לידה<input inputMode="numeric" maxLength={4} placeholder="2014" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} /></label>
      </div>
      <label>שם משפחה<input maxLength={40} value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} /></label>
      <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'הוספה'}</button>
      <ErrorLine text={error} />
    </form>
  );
}
