import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Flow, Loading, ErrorLine, Empty } from '../ui';
import {
  addDays, addDev, addTask, attendance, devFor, fmtDay, fmtTime, focusTags, friendly, lowerIsBetter, markAttendance, measures,
  REPORT_PREFIX, roster, sessionById, type Business, type DevEntry, type Session, type Trainee,
} from '../data';

type Row = { player_id: string; player_name: string; attendance: string };
const KEY = 'iplays.studio.reported';
export function wasReported(session: string) {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).includes(session);
  } catch {
    return false;
  }
}
function markReported(session: string) {
  try {
    const list = (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).filter((x) => x !== session);
    localStorage.setItem(KEY, JSON.stringify([session, ...list].slice(0, 200)));
  } catch {
    /* storage unavailable */
  }
}

function useSessionPlayers(business: Business, sessionId: string) {
  const [s, setS] = useState<Session | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [team, setTeam] = useState<Trainee[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([sessionById(sessionId), attendance(sessionId), roster(business.id)])
      .then(([a, b, c]) => {
        setS(a);
        setRows(b);
        setTeam(c);
      })
      .catch(() => setError('טעינת האימון נכשלה'));
  }, [business.id, sessionId]);
  const numberOf = (id: string) => team.find((t) => t.player_id === id)?.shirt_number ?? null;
  return { s, rows, setRows, numberOf, error };
}

const cycle: Record<string, string> = { pending: 'present', present: 'late', late: 'absent', absent: 'pending' };
const labels: Record<string, string> = { pending: 'לחץ לסימון', present: 'הגיע', late: 'איחר', absent: 'לא הגיע' };

/* ------------------------------------------------------------ live check-in */
export function LiveCheckin({ business, sessionId }: { business: Business; sessionId: string }) {
  const { s, rows, setRows, numberOf, error } = useSessionPlayers(business, sessionId);
  const [fail, setFail] = useState('');
  const here = (rows ?? []).filter((r) => r.attendance === 'present' || r.attendance === 'late').length;
  const tap = async (r: Row) => {
    const next = cycle[r.attendance] ?? 'present';
    setRows((o) => o!.map((x) => (x.player_id === r.player_id ? { ...x, attendance: next } : x)));
    setFail('');
    try {
      await markAttendance(sessionId, r.player_id, next);
    } catch (e) {
      setRows((o) => o!.map((x) => (x.player_id === r.player_id ? { ...x, attendance: r.attendance } : x)));
      setFail(friendly(e));
    }
  };
  return (
    <Flow dark back="#studio/coach/today" label={s ? `${s.title} · ${fmtTime(s.starts_at)}` : ''}>
      <ErrorLine text={error || fail} />
      {!rows ? <Loading /> : (
        <>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'grid' }}>
              <b style={{ fontSize: 28, fontWeight: 900 }}>מי הגיע?</b>
              <span className="st-mut">לחיצה: הגיע · שוב: איחר · שוב: לא הגיע</span>
            </div>
            <span className="st-count st-num" aria-live="polite" aria-label={`${here} מתוך ${rows.length} הגיעו`}>{here}/{rows.length}</span>
          </div>
          {rows.length === 0 ? <Empty>אף אחד לא נרשם לאימון הזה</Empty> : (
            <div className="grid">
              {rows.map((r) => (
                <button key={r.player_id} type="button" className={`st-tile ${r.attendance}`} onClick={() => void tap(r)} aria-label={`${r.player_name}: ${labels[r.attendance]}`}>
                  <span className="st-num">{numberOf(r.player_id) ?? r.player_name.trim()[0]}</span>
                  <b>{r.player_name.split(' ')[0]}</b>
                  <span className="pill">{labels[r.attendance] ?? r.attendance}</span>
                </button>
              ))}
            </div>
          )}
          <span className="fill" />
          {here > 0 && s && new Date(s.starts_at) <= new Date() && (
            <a className="st-btn big" href={`#studio/coach/report/${sessionId}`}>סיימנו, לדוח האימון</a>
          )}
          <a className="st-btn line-dark" href="#studio/coach/today">שמור וחזור</a>
        </>
      )}
    </Flow>
  );
}

/* ------------------------------------------------------------ training report */
type Draft = { measure: number; value: string; tags: string[]; note: string; task: string };
const emptyDraft = (): Draft => ({ measure: 1, value: '', tags: [], note: '', task: '' });

export function TrainingReport({ business, sessionId }: { business: Business; sessionId: string }) {
  const { s, rows, numberOf, error } = useSessionPlayers(business, sessionId);
  const players = useMemo(() => (rows ?? []).filter((r) => r.attendance === 'present' || r.attendance === 'late'), [rows]);
  const [i, setI] = useState(0);
  const [done, setDone] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [history, setHistory] = useState<DevEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const cur = players[i];
  useEffect(() => {
    if (!cur) return;
    setHistory(null);
    devFor(cur.player_id, business.id).then(setHistory).catch(() => setHistory([]));
  }, [cur, business.id]);

  if (error) return <Flow back="#studio/coach/today"><ErrorLine text={error} /></Flow>;
  if (!rows || !s) return <Flow back="#studio/coach/today"><Loading /></Flow>;
  if (!players.length)
    return (
      <Flow back="#studio/coach/today" label="דוח אימון">
        <h1>קודם מסמנים נוכחות</h1>
        <p className="st-mut">הדוח נכתב לשחקנים שהגיעו.</p>
        <a className="st-btn big" href={`#studio/coach/live/${sessionId}`}>לנוכחות</a>
      </Flow>
    );
  if (done.length >= players.length || !cur)
    return (
      <Flow back="#studio/coach/today" label="דוח אימון">
        <span style={{ width: 56, height: 56, borderRadius: 18, background: 'var(--st-vio-soft)', color: 'var(--st-vio)', display: 'grid', placeItems: 'center' }}><Icon name="check" size={28} /></span>
        <h1>הדוח נשלח</h1>
        <p className="st-mut" style={{ fontSize: 16 }}>{done.length} שחקנים וההורים שלהם רואים עכשיו את הנתונים והמשימה לשבוע.</p>
        <span className="fill" />
        <a className="st-btn big" href="#studio/coach/today">לדף הבית</a>
      </Flow>
    );

  const m = measures[draft.measure];
  const prev = (history ?? []).filter((d) => d.kind === 'measurement' && d.title === m.title && d.measured_value != null);
  const lb = lowerIsBetter(m.unit);
  const best = prev.length ? (lb ? Math.min(...prev.map((d) => d.measured_value!)) : Math.max(...prev.map((d) => d.measured_value!))) : null;
  const v = Number(draft.value.replace(',', '.'));
  const valid = draft.value.trim() !== '' && Number.isFinite(v) && v > 0;
  const isPb = valid && best != null && (lb ? v < best : v > best);
  const diff = isPb && best != null ? Math.abs(v - best).toFixed(2) : '';

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setFail('');
    try {
      if (valid) {
        await addDev({ business_id: business.id, player_id: cur.player_id, kind: 'measurement', title: m.title, notes: '', measured_value: v, unit: m.unit, visibility: 'family' });
      }
      if (draft.tags.length || draft.note.trim()) {
        await addDev({
          business_id: business.id, player_id: cur.player_id, kind: 'feedback', title: `${REPORT_PREFIX} · ${s.title}`.slice(0, 120),
          notes: [draft.tags.join(' · '), draft.note.trim()].filter(Boolean).join('\n'), measured_value: null, unit: null, visibility: 'family',
        });
      }
      if (draft.task.trim()) {
        await addTask({ business_id: business.id, player_id: cur.player_id, title: draft.task.trim().slice(0, 120), instructions: '', repetitions: '', due_date: addDays(new Date(), 7).toISOString().slice(0, 10) });
      }
      const nextDone = [...done.filter((x) => x !== cur.player_id), cur.player_id];
      setDone(nextDone);
      if (nextDone.length >= players.length) markReported(sessionId);
      const nextIdx = players.findIndex((p, k) => k > i && !nextDone.includes(p.player_id));
      const wrap = players.findIndex((p) => !nextDone.includes(p.player_id));
      setI(nextIdx >= 0 ? nextIdx : wrap >= 0 ? wrap : i);
      setDraft((d) => ({ ...emptyDraft(), measure: d.measure }));
    } catch (e) {
      setFail(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="st" dir="rtl">
      <div className="st-live" style={{ padding: 'calc(env(safe-area-inset-top, 0px) + 12px) 18px 16px' }}>
        <div style={{ maxWidth: 520, margin: '0 auto', display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <a href="#studio/coach/today" aria-label="חזרה" style={{ color: '#fff', width: 44, height: 44, display: 'grid', placeItems: 'center' }}><Icon name="back" size={22} /></a>
            <span style={{ color: 'var(--st-on-dark)', fontSize: 14 }}>דוח אימון · {s.title} · {fmtDay(s.starts_at)}</span>
            <b style={{ color: 'var(--st-gold)' }}>{done.length}/{players.length}</b>
          </div>
          <div className="st-rail" role="tablist" aria-label="שחקנים">
            {players.map((p, k) => (
              <button key={p.player_id} type="button" role="tab" aria-selected={k === i} className={k === i ? 'on' : done.includes(p.player_id) ? 'done' : ''}
                onClick={() => { setI(k); setDraft((d) => ({ ...emptyDraft(), measure: d.measure })); }}>
                <b>{numberOf(p.player_id) ?? p.player_name.trim()[0]}</b>
                <span>{p.player_name.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="st-flow" style={{ minHeight: 0, paddingTop: 16 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          {numberOf(cur.player_id) != null && <b className="st-num" style={{ fontSize: 28, color: 'var(--st-vio)' }}>{numberOf(cur.player_id)}</b>}
          <b style={{ fontSize: 22, fontWeight: 800 }}>{cur.player_name}</b>
          <span className="st-mut">{cur.attendance === 'late' ? 'איחר' : 'הגיע'}</span>
        </div>

        <section className="st-card st-form">
          <b>מדידה היום (לא חובה)</b>
          <div className="st-grid2">
            <label>מה מדדנו<select value={draft.measure} onChange={(e) => setDraft({ ...draft, measure: Number(e.target.value), value: '' })}>
              {measures.map((x, k) => <option key={x.title} value={k}>{x.title}</option>)}
            </select></label>
            <label>תוצאה ({m.unit})<input inputMode="decimal" dir="ltr" style={{ textAlign: 'center', fontWeight: 900, fontStyle: 'italic', fontSize: 20 }} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} /></label>
          </div>
          {best != null && <span className="st-mut">שיא קודם: {best} {m.unit}</span>}
          {isPb && <span className="st-pb"><Icon name="trophy" size={18} /> שיא אישי חדש · {lb ? '-' : '+'}{diff} {m.unit}</span>}
        </section>

        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <b>על מה עבדנו</b>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {focusTags.map((t) => {
              const on = draft.tags.includes(t);
              return (
                <button key={t} type="button" className={on ? 'st-toggle on' : 'st-toggle'} aria-pressed={on}
                  onClick={() => setDraft({ ...draft, tags: on ? draft.tags.filter((x) => x !== t) : [...draft.tags, t] })}>{t}</button>
              );
            })}
          </div>
          <div className="st-form">
            <label>מילה אישית (לא חובה)<input maxLength={300} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></label>
            <label>משימה לשבוע הבא (לא חובה)<input maxLength={120} placeholder="50 נגיעות ברגל שמאל ביום" value={draft.task} onChange={(e) => setDraft({ ...draft, task: e.target.value })} /></label>
          </div>
        </section>
        <ErrorLine text={fail} />
        <div className="st-actions">
          <button type="button" className="st-btn big" disabled={busy || (!valid && !draft.tags.length && !draft.note.trim() && !draft.task.trim())} onClick={() => void save()}>
            {busy ? 'שומר…' : done.length + 1 >= players.length && !done.includes(cur.player_id) ? 'שמור וסיים' : 'שמור והבא'}
          </button>
        </div>
        {done.length > 0 && (
          <button type="button" className="st-btn plain" onClick={() => { markReported(sessionId); window.location.hash = 'studio/coach/today'; }}>
            סיימתי את הדוח
          </button>
        )}
        <span className="st-mut" style={{ textAlign: 'center' }}>השחקן וההורים רואים את הדוח מיד. אין ציונים, רק נתונים ומה עבדנו.</span>
      </div>
    </div>
  );
}
