import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Flow, Loading, ErrorLine, Empty, Ring } from '../ui';
import { useCoachBase } from './base';
import {
  addDays, addDev, addTask, attendance, devFor, fmtDay, fmtTime, focusTags, friendly, lowerIsBetter, markAttendance, measures,
  REPORT_PREFIX, roster, sessionToRun, type Business, type DevEntry, type Session, type Trainee,
} from '../data';
import { tx } from '../../i18n';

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
    // a staff coach: no roster of the club (shirt numbers stay empty), the session without its price
    Promise.all([sessionToRun(sessionId), attendance(sessionId), roster(business.id).catch(() => [] as Trainee[])])
      .then(([a, b, c]) => {
        setS(a);
        setRows(b);
        setTeam(c);
      })
      .catch(() => setError(tx('studio.coach.Live.0')));
  }, [business.id, sessionId]);
  const numberOf = (id: string) => team.find((t) => t.player_id === id)?.shirt_number ?? null;
  return { s, rows, setRows, numberOf, error };
}

const cycle: Record<string, string> = { pending: 'present', present: 'late', late: 'absent', absent: 'pending' };
const labels: Record<string, string> = { pending: tx('studio.coach.Live.1'), present: tx('studio.coach.Live.2'), late: tx('studio.coach.Live.3'), absent: tx('studio.coach.Live.4') };

/* ------------------------------------------------------------ live check-in */
export function LiveCheckin({ business, sessionId }: { business: Business; sessionId: string }) {
  const base = useCoachBase();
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
  const count = (k: string) => (rows ?? []).filter((r) => r.attendance === k).length;
  const started = s ? new Date(s.starts_at) <= new Date() : false;
  return (
    <Flow wide back={`#${base}/today`} label={undefined} right={started ? <Clock from={s!.starts_at} /> : <span style={{ width: 44 }} />}>
      <ErrorLine text={error || fail} />
      {!rows || !s ? <Loading /> : (
        <div className="st-live" style={{ display: 'contents' }}>
          <div style={{ display: 'grid', gap: 4 }}>
            {started ? <span className="st-live-dot">LIVE</span> : <span className="st-tag" style={{ justifySelf: 'start' }}>{fmtDay(s.starts_at)} · {fmtTime(s.starts_at)}</span>}
            <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>{s.title}</h1>
            <span className="st-mut">{tx('studio.coach.Live.5')}</span>
          </div>
          {rows.length === 0 ? <Empty>{tx('studio.coach.Live.6')}</Empty> : (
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
          <div className="st-count3" aria-live="polite">
            <div><b style={{ color: 'var(--st-sky)' }}>{count('present')}</b><small>{tx('studio.coach.Live.7')}</small></div>
            <div><b style={{ color: 'var(--st-gold)' }}>{count('late')}</b><small>{tx('studio.coach.Live.8')}</small></div>
            <div><b style={{ color: 'var(--st-mut)' }}>{count('absent') + count('pending')}</b><small>{tx('studio.coach.Live.9')}</small></div>
          </div>
          <span className="fill" />
          {here > 0 && started ? (
            <a className="st-btn big" href={`#${base}/report/${sessionId}`}>{tx('studio.coach.Live.10')}</a>
          ) : (
            <a className="st-btn big" href={`#${base}/today`}>{started ? tx('studio.coach.Live.11') : tx('studio.coach.Live.12')}</a>
          )}
          {here > 0 && started && <a className="st-btn plain" href={`#${base}/today`}>{tx('studio.coach.Live.13')}</a>}
        </div>
      )}
    </Flow>
  );
}

/** Elapsed time since the session started, ticking every second. */
function Clock({ from }: { from: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const sec = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return <b className="st-num" style={{ fontSize: 22 }} aria-label={tx('studio.coach.Live.14')}>{h > 9 ? '9+' : p(h)}:{p(m)}:{p(x)}</b>;
}

/* ------------------------------------------------------------ training report */
type Draft = { measure: number; value: string; tags: string[]; note: string; task: string };
const emptyDraft = (): Draft => ({ measure: 1, value: '', tags: [], note: '', task: '' });

export function TrainingReport({ business, sessionId }: { business: Business; sessionId: string }) {
  const base = useCoachBase();
  const { s, rows, numberOf, error } = useSessionPlayers(business, sessionId);
  const players = useMemo(() => (rows ?? []).filter((r) => r.attendance === 'present' || r.attendance === 'late'), [rows]);
  const [i, setI] = useState(0);
  const [done, setDone] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [history, setHistory] = useState<DevEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const [stats, setStats] = useState({ pbs: 0, measured: 0, tasks: 0 });
  const [finished, setFinished] = useState(false);
  const cur = players[i];
  useEffect(() => {
    if (!cur) return;
    setHistory(null);
    devFor(cur.player_id, business.id).then(setHistory).catch(() => setHistory([]));
  }, [cur, business.id]);

  if (error) return <Flow back={`#${base}/today`}><ErrorLine text={error} /></Flow>;
  if (!rows || !s) return <Flow back={`#${base}/today`}><Loading /></Flow>;
  if (!players.length)
    return (
      <Flow back={`#${base}/today`} label={tx('studio.coach.Live.15')}>
        <h1>{tx('studio.coach.Live.16')}</h1>
        <p className="st-mut">{tx('studio.coach.Live.17')}</p>
        <a className="st-btn big" href={`#${base}/live/${sessionId}`}>{tx('studio.coach.Live.18')}</a>
      </Flow>
    );
  if (finished || done.length >= players.length || !cur)
    return (
      <Flow label={tx('studio.coach.Live.15')}>
        <div style={{ display: 'grid', justifyItems: 'center', gap: 10, textAlign: 'center', paddingTop: 20 }}>
          <Ring value={1} size={110} stroke={8} color="var(--st-sky)"><span style={{ color: 'var(--st-sky)' }}><Icon name="check" size={36} /></span></Ring>
          <h1>{tx('studio.coach.Live.19')}{done.length}{' '}{tx('studio.coach.Live.20')}</h1>
          <p className="st-mut" style={{ margin: 0, fontSize: 15 }}>{tx('studio.coach.Live.21')}</p>
        </div>
        <div className="st-count3">
          <div><b style={{ color: 'var(--st-gold)' }}>{stats.pbs}</b><small>{tx('studio.coach.Live.22')}</small></div>
          <div><b>{stats.measured}</b><small>{tx('studio.coach.Live.23')}</small></div>
          <div><b>{stats.tasks}</b><small>{tx('studio.coach.Live.24')}</small></div>
        </div>
        <span className="fill" />
        <a className="st-btn big" href={`#${base}/today`}>{tx('studio.coach.Live.12')}</a>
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
      setStats((o) => ({ pbs: o.pbs + (isPb ? 1 : 0), measured: o.measured + (valid ? 1 : 0), tasks: o.tasks + (draft.task.trim() ? 1 : 0) }));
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

  const step = (dir: 1 | -1) => {
    const base = valid ? v : best ?? 0;
    const inc = m.unit === 'שנ׳' || lb ? 0.01 : 1;
    const nv = Math.max(0, Math.round((base + dir * inc) * 100) / 100);
    setDraft({ ...draft, value: String(nv) });
  };
  const nextName = (() => {
    const k = players.findIndex((p, j) => j > i && !done.includes(p.player_id));
    const p = k >= 0 ? players[k] : players.find((x) => x.player_id !== cur.player_id && !done.includes(x.player_id));
    return p ? p.player_name.split(' ')[0] : '';
  })();
  const last = done.length + 1 >= players.length && !done.includes(cur.player_id);

  return (
    <Flow back={`#${base}/today`} label={`${s.title} · ${fmtDay(s.starts_at)}`} right={<span className="st-k">{tx('studio.coach.Live.25')}{' '}<b className="st-num" style={{ color: '#fff', fontSize: 16 }}>{Math.min(done.length + 1, players.length)}/{players.length}</b></span>}>
      <h1 className="st-sr">{tx('a11y.reportHeading', { title: s.title })}</h1>
      <div className="st-rail" role="tablist" aria-label={tx('studio.coach.Live.26')}>
        {players.map((p, k) => (
          <button key={p.player_id} type="button" role="tab" aria-selected={k === i} className={k === i ? 'on' : done.includes(p.player_id) ? 'done' : ''}
            onClick={() => { setI(k); setDraft((d) => ({ ...emptyDraft(), measure: d.measure })); }}>
            <b>{numberOf(p.player_id) ?? p.player_name.trim()[0]}</b>
            <span>{p.player_name.split(' ')[0]}</span>
          </button>
        ))}
      </div>

      <section className="st-card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        {numberOf(cur.player_id) != null && <span className="st-num" style={{ fontSize: 60, fontStyle: 'italic', fontWeight: 800, lineHeight: 0.8, color: 'var(--st-vio-2)' }}>{numberOf(cur.player_id)}</span>}
        <div style={{ display: 'grid' }}>
          <b style={{ fontSize: 20 }}>{cur.player_name}</b>
          <span className="st-mut">{cur.attendance === 'late' ? tx('studio.coach.Live.3') : tx('studio.coach.Live.2')}</span>
        </div>
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 10 }}>
        <div>
          <div className="st-chips">
            {measures.map((x, k) => (
              <button key={x.title} type="button" className={k === draft.measure ? 'st-chip on' : 'st-chip'} aria-pressed={k === draft.measure}
                onClick={() => setDraft({ ...draft, measure: k, value: '' })}>{x.title}</button>
            ))}
          </div>
        </div>
        <div className="st-stepper">
          <button type="button" aria-label={tx('studio.coach.Live.27')} onClick={() => step(-1)}>−</button>
          <input inputMode="decimal" aria-label={tx('studio.coach.Live.28', { v0: m.unit })} placeholder={best != null ? String(best) : '0'} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} />
          <button type="button" aria-label={tx('studio.coach.Live.29')} onClick={() => step(1)}>+</button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, minHeight: 30 }}>
          <span className="st-mut">{m.unit}{best != null ? tx('studio.coach.Live.30', { v0: best }) : tx('studio.coach.Live.31')}</span>
          {isPb && <span className="st-pb"><Icon name="trophy" size={15} />{' '}{tx('studio.coach.Live.32')}{' '}{lb ? '-' : '+'}{diff}</span>}
        </div>
      </section>

      <section style={{ display: 'grid', gap: 8 }}>
        <span className="st-k">{tx('studio.coach.Live.33')}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {focusTags.map((t) => {
            const on = draft.tags.includes(t);
            return (
              <button key={t} type="button" className={on ? 'st-toggle on' : 'st-toggle'} aria-pressed={on}
                onClick={() => setDraft({ ...draft, tags: on ? draft.tags.filter((x) => x !== t) : [...draft.tags, t] })}>{on && <Icon name="check" size={14} />}{t}</button>
            );
          })}
        </div>
      </section>
      <div className="st-form">
        <input aria-label={tx('studio.coach.Live.34')} maxLength={300} placeholder={tx('studio.coach.Live.35')} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        <input aria-label={tx('studio.coach.Live.36')} maxLength={120} placeholder={tx('studio.coach.Live.37')} value={draft.task} onChange={(e) => setDraft({ ...draft, task: e.target.value })} />
      </div>
      <ErrorLine text={fail} />
      <span className="fill" />
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="st-btn big" style={{ flex: 1 }} disabled={busy || (!valid && !draft.tags.length && !draft.note.trim() && !draft.task.trim())} onClick={() => void save()}>
          {busy ? tx('studio.coach.Live.38') : last ? tx('studio.coach.Live.39') : tx('studio.coach.Live.40', { v0: nextName ? ` · ${nextName}` : '' })}
        </button>
        {done.length > 0 && (
          <button type="button" className="st-btn line" style={{ minHeight: 56 }} onClick={() => { markReported(sessionId); setFinished(true); }}>
            {tx('studio.coach.Live.41')}
          </button>
        )}
      </div>
      <span className="st-k" style={{ textAlign: 'center' }}>{tx('studio.coach.Live.42')}</span>
    </Flow>
  );
}
