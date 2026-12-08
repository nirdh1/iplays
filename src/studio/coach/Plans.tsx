import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Empty, ErrorLine, Flow, Loading } from '../ui';
import {
  archiveStudioPlan, assignStudioPlan, fmtDay, fmtTime, friendly, saveStudioPlan, sessionPlanLinks, studioPlan, studioPlans,
  unassignStudioPlan, type Business, type Session, type SessionPlanLink, type StudioPlanRow,
} from '../data';
import { listCategories, listExercises, type Category, type Exercise } from '../../os/exercisesApi';
import { blockMinutes, fromJson, newBlock, planMinutes, validate, type BlockKind, type Plan, type PlanBlock, type PlanExercise } from '../../os/plans/model';
import { clock, stationFor, stationPhase } from '../../os/plans/timer';
import { Pitch } from '../../os/pitch/Pitch';
import { AnimatedPitch } from '../../os/pitch/AnimatedPitch';
import { LibraryScreen } from '../../os/LibraryScreen';
import { LibraryBase } from '../../os/libraryBase';
import { useTopics, TopicChips } from '../../os/TopicChips';
import { byTopics } from '../../os/topics';
import '../../os/obsidian.css';
import { isClubBase, useCoachBase } from './base';

const kindLabel: Record<BlockKind, string> = { exercise: 'תרגיל', stations: 'תחנות', break: 'הפסקה' };

/** The coach's training tab: plans | exercises (the shared library, with the coach's own). */
export function CoachTraining({ business, view, param, sub }: { business: Business; view: 'plans' | 'library' | 'hub'; param: string; sub: string }) {
  const tabs = (
    <div className="st-seg" role="tablist" aria-label="מרכז האימונים">
      <a role="tab" aria-selected={view === 'hub'} className={view === 'hub' ? 'on' : ''} href="#studio/coach/training">מרכז</a>
      <a role="tab" aria-selected={view === 'library'} className={view === 'library' ? 'on' : ''} href="#studio/coach/library">ספריית תרגילים</a>
      <a role="tab" aria-selected={view === 'plans'} className={view === 'plans' ? 'on' : ''} href="#studio/coach/plans">מערכי אימון</a>
    </div>
  );
  if (view === 'hub') return <>{tabs}<TrainingHub /></>;
  if (view === 'library')
    return (
      <>
        {!param && tabs}
        <div className="os os-embed">
          <LibraryBase.Provider value="studio/coach/library">
            <LibraryScreen key={`${param}/${sub}`} param={param || undefined} sub={sub || undefined} />
          </LibraryBase.Provider>
        </div>
      </>
    );
  if (param) return <PlanEditor key={param} business={business} id={param === 'new' ? null : param} />;
  return <>{tabs}<PlanList business={business} /></>;
}

/* ------------------------------------------------------------ hub */
function TrainingHub() {
  const items: { href: string; icon: Parameters<typeof Icon>[0]['name']; title: string; text: string }[] = [
    { href: '#studio/coach/library', icon: 'whistle', title: 'ספריית תרגילים', text: 'תרגילי iPlays בענף שלך, עם שרטוט, דגשים, טעויות נפוצות והתאמות.' },
    { href: '#studio/coach/plans', icon: 'clipboard', title: 'מערכי אימון', text: 'בונים אימון משלבים ותרגילים, מצמידים ליומן ומריצים עם שעון.' },
    { href: '#studio/coach/plans/new', icon: 'plus', title: 'מערך חדש', text: 'מתחילים מערך ריק או משכפלים מערך קיים.' },
  ];
  return (
    <div className="st-hub">
      {items.map((x) => (
        <a key={x.href} className="st-card st-hub-item" href={x.href}>
          <span className="st-hub-ic"><Icon name={x.icon} size={22} /></span>
          <b>{x.title}</b>
          <span className="st-mut">{x.text}</span>
        </a>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ list */
function PlanList({ business }: { business: Business }) {
  const [rows, setRows] = useState<StudioPlanRow[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { studioPlans(business.id).then(setRows).catch((e) => setError(friendly(e))); }, [business.id]);
  return (
    <>
      <ErrorLine text={error} />
      <a className="st-btn" href="#studio/coach/plans/new" style={{ justifySelf: 'start' }}><Icon name="plus" size={16} /> מערך חדש</a>
      {!rows ? <Loading /> : rows.length === 0 ? (
        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <b style={{ fontSize: 16 }}>עוד אין מערכי אימון</b>
          <span className="st-mut">בונים מערך מתרגילים (מהספרייה של iPlays או משלכם), תחנות והפסקות, ומצמידים אותו לאימון ביומן. ביום האימון רואים אותו עם שעון.</span>
        </section>
      ) : rows.map((r) => (
        <a key={r.id} className="st-card" href={`#studio/coach/plans/${r.id}`} style={{ display: 'grid', gap: 4, textDecoration: 'none', color: 'inherit' }}>
          <div className="st-row" style={{ alignItems: 'center', padding: 0, border: 0 }}>
            <b className="grow" style={{ fontSize: 16 }}>{r.title}</b>
            <span className="st-tag sky"><bdi>{r.total_min}</bdi> דק׳</span>
          </div>
          {r.goal && <span className="st-mut">{r.goal}</span>}
          <small className="st-mut">{r.blocks} שלבים{r.assigned ? ` · משויך ל-${r.assigned} אימונים` : ''}</small>
        </a>
      ))}
    </>
  );
}

/* ------------------------------------------------------------ editor */
function PlanEditor({ business, id }: { business: Business; id: string | null }) {
  const [plan, setPlan] = useState<Plan | null>(id ? null : { id: null, team_id: business.id, title: '', goal: '', notes: '', status: 'ready', blocks: [] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<{ block: number; station?: number } | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  useEffect(() => { listCategories().then(setCats).catch(() => setCats([])); }, []);
  useEffect(() => {
    if (id) studioPlan(id).then((p) => (p ? setPlan(p) : setError('המערך לא נמצא'))).catch((e) => setError(friendly(e)));
  }, [id]);

  if (!plan) return <>{error ? <ErrorLine text={error} /> : <Loading />}</>;
  const set = (p: Partial<Plan>) => setPlan({ ...plan, ...p });
  const setBlock = (i: number, b: Partial<PlanBlock>) => set({ blocks: plan.blocks.map((x, k) => (k === i ? { ...x, ...b } : x)) });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= plan.blocks.length) return;
    const bs = [...plan.blocks];
    [bs[i], bs[j]] = [bs[j], bs[i]];
    set({ blocks: bs });
  };
  const add = (k: BlockKind) => {
    const b = newBlock(k);
    set({ blocks: [...plan.blocks, b] });
    if (k === 'exercise') setPick({ block: plan.blocks.length });
  };
  const save = async () => {
    const probs = validate(plan);
    if (probs.length) return setError(probs[0]);
    setBusy(true);
    setError('');
    try {
      const nid = await saveStudioPlan(plan);
      window.location.hash = id ? 'studio/coach/plans' : `studio/coach/plans/${nid}`;
      if (!id) setPlan({ ...plan, id: nid });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <a href="#studio/coach/plans" className="st-mut" style={{ justifySelf: 'start' }}>→ כל המערכים</a>
      <section className="st-card st-form" style={{ display: 'grid', gap: 10 }}>
        <label>שם המערך<input value={plan.title} maxLength={80} placeholder="למשל: מסירה ראשונה ושליטה" onChange={(e) => set({ title: e.target.value })} /></label>
        <label>מטרה (המשפחות רואות רק את השם והמטרה)<input value={plan.goal} maxLength={200} placeholder="למשל: פתיחת גוף לפני קבלת הכדור" onChange={(e) => set({ goal: e.target.value })} /></label>
        <label>הערות לעצמך (לא חובה)<textarea value={plan.notes} maxLength={1000} rows={2} onChange={(e) => set({ notes: e.target.value })} /></label>
      </section>

      <div className="st-row" style={{ alignItems: 'center', border: 0, padding: 0 }}>
        <b className="grow" style={{ fontSize: 16 }}>שלבים</b>
        <span className="st-tag sky">סה״כ <bdi>{planMinutes(plan.blocks)}</bdi> דק׳</span>
      </div>
      {plan.blocks.length === 0 && <Empty>מוסיפים תרגיל, תחנות או הפסקה.</Empty>}
      {plan.blocks.map((b, i) => (
        <BlockCard key={b.key} b={b} i={i} n={plan.blocks.length} cats={cats}
          onChange={(x) => setBlock(i, x)} onMove={(d) => move(i, d)} onRemove={() => set({ blocks: plan.blocks.filter((_, k) => k !== i) })}
          onPick={(station) => setPick({ block: i, station })} />
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="st-btn line" onClick={() => add('exercise')}><Icon name="plus" size={16} /> תרגיל</button>
        <button type="button" className="st-btn line" onClick={() => add('stations')}><Icon name="plus" size={16} /> תחנות</button>
        <button type="button" className="st-btn line" onClick={() => add('break')}><Icon name="plus" size={16} /> הפסקה</button>
      </div>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button type="button" className="st-btn" disabled={busy} onClick={save}>{busy ? 'שומר…' : 'שמירת המערך'}</button>
        {id && <button type="button" className="st-btn plain" onClick={async () => {
          try { await archiveStudioPlan(id); window.location.hash = 'studio/coach/plans'; } catch (e) { setError(friendly(e)); }
        }}>העברה לארכיון</button>}
      </div>
      {pick && <ExercisePicker cats={cats} onClose={() => setPick(null)} onPick={(ex) => {
        const b = plan.blocks[pick.block];
        if (!b) return setPick(null);
        if (pick.station == null) setBlock(pick.block, { exercise: ex, duration_min: b.exercise ? b.duration_min : ex.duration_min ?? b.duration_min });
        else setBlock(pick.block, { stations: b.stations.map((s, k) => (k === pick.station ? { ...s, exercise: ex } : s)) });
        setPick(null);
      }} />}
    </>
  );
}

const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v) || min)));

function BlockCard({ b, i, n, cats, onChange, onMove, onRemove, onPick }: {
  b: PlanBlock; i: number; n: number; cats: Category[]; onChange: (x: Partial<PlanBlock>) => void; onMove: (d: number) => void; onRemove: () => void; onPick: (station?: number) => void;
}) {
  const cat = (code: string) => cats.find((c) => c.code === code)?.label ?? '';
  return (
    <section className="st-card st-form" style={{ display: 'grid', gap: 10 }} aria-label={`שלב ${i + 1}`}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span className="st-tag">{i + 1} · {kindLabel[b.kind]}</span>
        <span className="grow st-mut" style={{ fontSize: 13 }}>{blockMinutes(b)} דק׳</span>
        <button type="button" className="st-btn plain" style={{ minHeight: 34, padding: '0 8px' }} disabled={i === 0} aria-label="הזזה למעלה" onClick={() => onMove(-1)}>▲</button>
        <button type="button" className="st-btn plain" style={{ minHeight: 34, padding: '0 8px' }} disabled={i === n - 1} aria-label="הזזה למטה" onClick={() => onMove(1)}>▼</button>
        <button type="button" className="st-btn plain" style={{ minHeight: 34, padding: '0 8px' }} aria-label={`הסרת שלב ${i + 1}`} onClick={onRemove}><Icon name="close" size={16} /></button>
      </div>
      {b.kind === 'exercise' && (
        b.exercise ? (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <div className="os os-embed os-thumb" style={{ width: 96, flex: 'none' }}>
              <Pitch preset={b.exercise.pitch_preset} areaW={b.exercise.area_w_m} areaL={b.exercise.area_l_m} diagram={b.exercise.diagram} />
            </div>
            <span className="grow" style={{ display: 'grid', gap: 2 }}>
              <b>{b.exercise.title}</b>
              <small className="st-mut">{cat(b.exercise.category)}</small>
            </span>
            <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => onPick()}>החלפה</button>
          </div>
        ) : (
          <button type="button" className="st-btn line" onClick={() => onPick()}>בחירת תרגיל</button>
        )
      )}
      {b.kind !== 'stations' && (
        <div className="st-grid2">
          {b.kind === 'break' || !b.exercise ? (
            <label>{b.kind === 'break' ? 'מה עושים' : 'או כותרת חופשית'}<input value={b.title} maxLength={80} onChange={(e) => onChange({ title: e.target.value })} /></label>
          ) : <label>דגש לשלב (לא חובה)<input value={b.goal} maxLength={200} onChange={(e) => onChange({ goal: e.target.value })} /></label>}
          <label>דקות<input inputMode="numeric" value={b.duration_min} onChange={(e) => onChange({ duration_min: num(e.target.value, 1, 120) })} /></label>
        </div>
      )}
      {b.kind === 'stations' && (
        <>
          <div className="st-grid2">
            <label>קבוצות<input inputMode="numeric" value={b.groups} onChange={(e) => onChange({ groups: num(e.target.value, 2, 8) })} /></label>
            <label>סבבים<input inputMode="numeric" value={b.rounds} onChange={(e) => onChange({ rounds: num(e.target.value, 1, 8) })} /></label>
            <label>דקות בתחנה<input inputMode="numeric" value={b.station_min} onChange={(e) => onChange({ station_min: num(e.target.value, 1, 60) })} /></label>
            <label>מעבר (דקות)<input inputMode="numeric" value={b.transition_min} onChange={(e) => onChange({ transition_min: num(e.target.value, 0, 10) })} /></label>
          </div>
          {b.stations.map((s, k) => (
            <div key={k} className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <b style={{ width: 24 }}>{k + 1}</b>
              {s.exercise ? <span className="grow">{s.exercise.title}</span>
                : <input className="grow" aria-label={`תחנה ${k + 1}: כותרת`} placeholder="כותרת" value={s.title} maxLength={80}
                    onChange={(e) => onChange({ stations: b.stations.map((x, j) => (j === k ? { ...x, title: e.target.value } : x)) })} />}
              <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => onPick(k)}>{s.exercise ? 'החלפה' : 'תרגיל'}</button>
              {b.stations.length > 2 && <button type="button" className="st-btn plain" style={{ minHeight: 34, padding: '0 8px' }} aria-label={`הסרת תחנה ${k + 1}`}
                onClick={() => onChange({ stations: b.stations.filter((_, j) => j !== k), rounds: Math.min(b.rounds, b.stations.length - 1) })}><Icon name="close" size={14} /></button>}
            </div>
          ))}
          {b.stations.length < 8 && <button type="button" className="st-btn plain" style={{ justifySelf: 'start' }}
            onClick={() => onChange({ stations: [...b.stations, { exercise: null, title: '', responsible: '' }] })}><Icon name="plus" size={14} /> תחנה</button>}
          <small className="st-mut">כל הקבוצות מתחלפות יחד: {b.rounds} סבבים × {b.station_min} דק׳ + {Math.max(b.rounds - 1, 0)} מעברים × {b.transition_min} דק׳.</small>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------ exercise picker */
function ExercisePicker({ cats, onPick, onClose }: { cats: Category[]; onPick: (e: PlanExercise & { duration_min?: number }) => void; onClose: () => void }) {
  const [rows, setRows] = useState<Exercise[] | null>(null);
  const [q, setQ] = useState('');
  const [today, setToday] = useState<string[]>([]);
  const topics = useTopics();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { listExercises().then(setRows).catch(() => setRows([])); ref.current?.focus(); }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = (rows ?? []).filter((r) => !t || r.title.toLowerCase().includes(t) || r.description.toLowerCase().includes(t));
    return today.length ? byTopics(list, today) : list;
  }, [rows, q, today]);
  const cat = (code: string) => cats.find((c) => c.code === code)?.label ?? '';
  return (
    <div className="st-menu" role="dialog" aria-modal="true" aria-label="בחירת תרגיל" onClick={onClose}>
      <div className="sheet st-pick-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b className="grow" style={{ fontSize: 17 }}>בחירת תרגיל</b>
          <button type="button" className="st-btn plain" aria-label="סגירה" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <input ref={ref} className="st-pick-q" placeholder="חיפוש תרגיל" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש תרגיל" />
        {topics.length > 0 && <div className="os os-embed"><TopicChips topics={topics} value={today} onChange={setToday} label="מה מאמנים היום?" /></div>}
        {!rows ? <Loading /> : shown.length === 0 ? <Empty>לא נמצא תרגיל</Empty> : shown.map((r) => (
          <button key={r.id} type="button" className="st-row st-pick" onClick={() => onPick({
            id: r.id, title: r.title, category: r.category, pitch_preset: r.pitch_preset, area_w_m: r.area_w_m, area_l_m: r.area_l_m,
            diagram: r.diagram, coaching_points: r.coaching_points, equipment: r.equipment, duration_min: r.duration_min,
          })}>
            <span className="os os-embed os-thumb" style={{ width: 72, flex: 'none' }}>
              <Pitch preset={r.pitch_preset} areaW={r.area_w_m} areaL={r.area_l_m} diagram={r.diagram} />
            </span>
            <span className="grow" style={{ display: 'grid', gap: 2, textAlign: 'start' }}>
              <b>{r.title}</b>
              <small className="st-mut">{cat(r.category)} · {r.duration_min} דק׳ · {r.scope === 'personal' ? 'שלי' : 'iPlays'}</small>
            </span>
          </button>
        ))}
        <a className="st-btn plain" href="#studio/coach/library/new" style={{ justifySelf: 'start' }}><Icon name="plus" size={14} /> תרגיל חדש משלי</a>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ in the session panel */
/** The plan of one session: assign, change, remove, and open the training mode. */
export function SessionPlan({ businessId, s }: { businessId: string; s: Session }) {
  const base = useCoachBase();
  const [link, setLink] = useState<SessionPlanLink | null | undefined>(undefined);
  const [plans, setPlans] = useState<StudioPlanRow[] | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState('');
  const load = () => {
    const at = new Date(s.starts_at);
    sessionPlanLinks(businessId, at, new Date(at.getTime() + 60000))
      .then((r) => setLink(r.find((x) => x.session_id === s.id) ?? null)).catch(() => setLink(null));
  };
  useEffect(load, [businessId, s.id, s.starts_at]);
  const open = () => { setChoosing(true); if (!plans) studioPlans(businessId).then(setPlans).catch(() => setPlans([])); };
  if (link === undefined) return null;
  return (
    <div style={{ display: 'grid', gap: 8 }} aria-label="מערך אימון">
      {link ? (
        <div className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Icon name="ball" size={18} />
          <span className="grow" style={{ display: 'grid' }}>
            <b>{link.snapshot.title}</b>
            <small className="st-mut">{link.snapshot.total_min} דק׳{link.snapshot.goal ? ` · ${link.snapshot.goal}` : ''}</small>
          </span>
          <a className="st-btn" style={{ minHeight: 38 }} href={`#${base}/run/${s.id}`}>מצב אימון</a>
          <button type="button" className="st-btn plain" style={{ minHeight: 38 }} onClick={open}>החלפה</button>
          <button type="button" className="st-btn plain" style={{ minHeight: 38 }} onClick={async () => {
            try { await unassignStudioPlan(s.id); setLink(null); } catch (e) { setError(friendly(e)); }
          }}>הסרה</button>
        </div>
      ) : !choosing && (
        <button type="button" className="st-btn line" onClick={open}><Icon name="ball" size={16} /> מערך אימון</button>
      )}
      {choosing && (
        <div style={{ display: 'grid', gap: 6 }}>
          {!plans ? <Loading /> : plans.length === 0 ? (
            isClubBase(base) ? <span className="st-mut">במועדון עוד אין מערכים. בעל המועדון בונה אותם.</span>
            : <span className="st-mut">עוד אין מערכים. <a href="#studio/coach/plans/new">בניית מערך</a></span>
          ) : plans.map((p) => (
            <button key={p.id} type="button" className="st-row st-pick" onClick={async () => {
              try { await assignStudioPlan(s.id, p.id); setChoosing(false); load(); } catch (e) { setError(friendly(e)); }
            }}>
              <span className="grow" style={{ textAlign: 'start' }}><b>{p.title}</b><br /><small className="st-mut">{p.total_min} דק׳ · {p.blocks} שלבים</small></span>
              <Icon name="chevron" size={16} />
            </button>
          ))}
          <button type="button" className="st-btn plain" style={{ justifySelf: 'start' }} onClick={() => setChoosing(false)}>ביטול</button>
        </div>
      )}
      <ErrorLine text={error} />
    </div>
  );
}

/* ------------------------------------------------------------ training mode */
/** Full screen during the session: one block at a time, with its drawing and a timer. */
export function CoachRun({ business, sessionId, session }: { business: Business; sessionId: string; session: Session | null }) {
  const coachBase = useCoachBase();
  const [plan, setPlan] = useState<(Plan & { total_min?: number }) | null | undefined>(undefined);
  const [i, setI] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [paused, setPaused] = useState(0); // elapsed seconds kept while paused
  const [, tick] = useState(0);
  useEffect(() => {
    if (!session) return setPlan(null);
    const at = new Date(session.starts_at);
    sessionPlanLinks(business.id, at, new Date(at.getTime() + 60000))
      .then((r) => { const l = r.find((x) => x.session_id === sessionId); setPlan(l ? fromJson(l.snapshot) : null); })
      .catch(() => setPlan(null));
  }, [business.id, sessionId, session]);
  useEffect(() => {
    if (startedAt == null) return;
    const t = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [startedAt]);

  const back = `#${coachBase}/today`;
  if (plan === undefined) return <Flow back={back}><Loading /></Flow>;
  if (!plan || !plan.blocks.length) return <Flow back={back}><Empty>לאימון הזה אין מערך. משייכים מערך מתוך האימון ביומן.</Empty></Flow>;
  const b = plan.blocks[Math.min(i, plan.blocks.length - 1)];
  const elapsed = startedAt == null ? paused : paused + (Date.now() - startedAt) / 1000;
  const total = blockMinutes(b) * 60;
  const st = b.kind === 'stations' ? stationPhase(elapsed, b.rounds, b.station_min, b.transition_min) : null;
  const left = st ? st.remainingSec : Math.max(0, total - elapsed);
  const over = !st && elapsed > total;
  const go = (k: number) => { setI(k); setStartedAt(null); setPaused(0); };
  const ex = b.kind === 'exercise' ? b.exercise : null;

  return (
    <Flow wide dark back={back} label={`${i + 1} / ${plan.blocks.length}`}>
      <div style={{ display: 'grid', gap: 4 }}>
        <span className="st-mut">{plan.title}{session ? ` · ${fmtDay(session.starts_at)} ${fmtTime(session.starts_at)}` : ''}</span>
        <b style={{ fontSize: 24, fontWeight: 800 }}>{ex?.title || b.title || kindLabel[b.kind]}</b>
        {b.goal && <span>{b.goal}</span>}
      </div>
      <section className="st-card" style={{ display: 'grid', gap: 6, justifyItems: 'center', textAlign: 'center' }}>
        <span className="st-mut">{st ? (st.done ? 'סיום התחנות' : st.transition ? `מעבר אחרי סבב ${st.round}` : `סבב ${st.round} מתוך ${b.rounds}`) : over ? 'עבר הזמן' : 'נשאר'}</span>
        <b className="st-num" style={{ fontSize: 56, lineHeight: 1, color: over ? 'var(--st-red)' : undefined }} aria-live="off">{over ? `+${clock(elapsed - total)}` : clock(left)}</b>
        <div style={{ display: 'flex', gap: 8 }}>
          {startedAt == null
            ? <button type="button" className="st-btn" onClick={() => setStartedAt(Date.now())}>{elapsed > 0 ? 'המשך' : 'התחלה'}</button>
            : <button type="button" className="st-btn line" onClick={() => { setPaused(elapsed); setStartedAt(null); }}>עצירה</button>}
        </div>
      </section>
      {st && !st.done && (
        <section className="st-card" style={{ display: 'grid', gap: 6 }}>
          {Array.from({ length: b.groups }, (_, g) => {
            const k = stationFor(g, st.round, b.stations.length);
            const s = b.stations[k];
            return <div key={g} className="st-row"><b style={{ width: 70 }}>קבוצה {g + 1}</b><span className="grow">תחנה {k + 1}: {s?.exercise?.title || s?.title}</span></div>;
          })}
        </section>
      )}
      {ex && (
        <div className="os os-embed">
          <AnimatedPitch preset={ex.pitch_preset} areaW={ex.area_w_m} areaL={ex.area_l_m} diagram={ex.diagram} />
        </div>
      )}
      {ex?.coaching_points && <section className="st-card"><b>דגשים</b><p style={{ margin: '6px 0 0', whiteSpace: 'pre-line' }}>{ex.coaching_points}</p></section>}
      {ex?.equipment && ex.equipment.length > 0 && <span className="st-mut">ציוד: {ex.equipment.join(', ')}</span>}
      <div className="st-actions">
        <button type="button" className="st-btn line" disabled={i === 0} onClick={() => go(i - 1)}>הקודם</button>
        {i < plan.blocks.length - 1
          ? <button type="button" className="st-btn" onClick={() => go(i + 1)}>השלב הבא: {plan.blocks[i + 1].exercise?.title || plan.blocks[i + 1].title || kindLabel[plan.blocks[i + 1].kind]}</button>
          : <a className="st-btn" href={`#${coachBase}/report/${sessionId}`}>סיום ודוח אימון</a>}
      </div>
    </Flow>
  );
}
