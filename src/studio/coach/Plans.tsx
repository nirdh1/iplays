import { useEffect, useMemo, useRef, useState } from 'react';
import { ModalFrame } from '../../components/ModalFrame';
import { Icon } from '../../components/Icon';
import { Empty, ErrorLine, Flow, Loading } from '../ui';
import {
  archiveStudioPlan, assignStudioPlan, duplicateStudioPlan, fmtDay, fmtTime, friendly, runMark, runNotes, runState, saveStudioPlan,
  sessionPlanLinks, studioPlan, studioPlans, unassignStudioPlan, type Business, type Session, type SessionPlanLink, type StudioPlanRow,
} from '../data';
import { ageGroups, getExercise, levelLabel, listCategories, listExercises, type Category, type Exercise } from '../../os/exercisesApi';
import {
  blockMinutes, fromJson, newBlock, PHASES, phaseLabel, planMinutes, validate,
  type BlockKind, type Phase, type Plan, type PlanBlock, type PlanExercise, type PlanMeta,
} from '../../os/plans/model';
import { useAuth } from '../../auth/AuthContext';
import { isCoachSport } from '../../lib/coachSports';
import { CoachHomework } from './Homework';
import { CoachPrograms } from './Programs';
import { inLibrary } from './Library';
import { clock, stationFor, stationPhase } from '../../os/plans/timer';
import { Pitch } from '../../os/pitch/Pitch';
import { AnimatedPitch } from '../../os/pitch/AnimatedPitch';
import { CoachLibrary } from './Library';
import { useTopics, TopicChips } from '../../os/TopicChips';
import { byTopics } from '../../os/topics';
import '../../os/obsidian.css';
import { isClubBase, useCoachBase } from './base';

const kindLabel: Record<BlockKind, string> = { exercise: 'תרגיל', stations: 'תחנות', break: 'הפסקה' };

/** The coach's training tab: plans | exercises (the shared library, with the coach's own). */
export type TrainingView = 'plans' | 'library' | 'hub' | 'programs' | 'homework';
const trainingTabs: [TrainingView, string, string][] = [
  ['hub', 'מרכז', 'training'], ['library', 'ספריית תרגילים', 'library'], ['plans', 'מערכי אימון', 'plans'],
  ['programs', 'תוכניות', 'programs'], ['homework', 'תרגול בבית', 'homework'],
];
export function CoachTraining({ business, view, param, sub }: { business: Business; view: TrainingView; param: string; sub: string }) {
  const tabs = (
    <div className="st-seg st-seg--scroll" role="tablist" aria-label="מרכז האימונים">
      {trainingTabs.map(([v, l, h]) => (
        <a key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} href={`#studio/coach/${h}`}>{l}</a>
      ))}
    </div>
  );
  if (view === 'programs') return <>{!param && tabs}<CoachPrograms business={business} param={param} sub={sub} /></>;
  if (view === 'homework') return <>{tabs}<CoachHomework key={`${param}/${sub}`} business={business} param={param} sub={sub} /></>;
  if (view === 'hub') return <>{tabs}<TrainingHub /></>;
  if (view === 'library')
    return (
      <>
        {!param && tabs}
        <CoachLibrary key={`${param}/${sub}`} business={business} param={param} sub={sub} />
      </>
    );
  if (param) return <PlanEditor key={`${param}/${sub}`} business={business} id={param === 'new' ? null : param} withExercise={param === 'new' ? sub : ''} />;
  return <>{tabs}<PlanList business={business} /></>;
}

/* ------------------------------------------------------------ hub */
function TrainingHub() {
  const items: { href: string; icon: Parameters<typeof Icon>[0]['name']; title: string; text: string }[] = [
    { href: '#studio/coach/library', icon: 'whistle', title: 'ספריית תרגילים', text: 'תרגילי iPlays בענף שלך, עם שרטוט, דגשים, טעויות נפוצות והתאמות.' },
    { href: '#studio/coach/plans', icon: 'clipboard', title: 'מערכי אימון', text: 'בונים אימון משלבים ותרגילים, מצמידים ליומן ומריצים עם שעון.' },
    { href: '#studio/coach/programs', icon: 'calendar', title: 'תוכניות', text: 'כמה שבועות לקראת מטרה: מערכים, תרגול בבית, נקודת פתיחה, התקדמות והערכת סיום.' },
    { href: '#studio/coach/homework', icon: 'home', title: 'תרגול בבית', text: 'שולחים תרגיל בטוח לבית, רואים מי ביצע, נותנים משוב ומשימת המשך.' },
    { href: '#studio/coach/plans/new', icon: 'plus', title: 'מערך חדש', text: 'מתחילים מערך ריק, או משכפלים תבנית או מערך קיים.' },
    { href: '#studio/coach/library/new', icon: 'edit', title: 'תרגיל משלי', text: 'תרגיל פרטי עם שרטוט משלך. רק אתה רואה אותו.' },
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
  const [all, setRows] = useState<StudioPlanRow[] | null>(null);
  const [error, setError] = useState('');
  const [only, setOnly] = useState<'all' | 'templates' | 'fav'>('all');
  useEffect(() => { studioPlans(business.id).then(setRows).catch((e) => setError(friendly(e))); }, [business.id]);
  const rows = all && all.filter((r) => only === 'all' || (only === 'templates' ? r.is_template : r.favorite));
  return (
    <>
      <ErrorLine text={error} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <a className="st-btn" href="#studio/coach/plans/new"><Icon name="plus" size={16} /> מערך חדש</a>
        {all && all.length > 0 && (
          <div className="st-chips" role="group" aria-label="סינון מערכים">
            {([['all', 'הכל'], ['templates', 'תבניות'], ['fav', 'מועדפים']] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={only === k} className={only === k ? 'st-chip on' : 'st-chip'} onClick={() => setOnly(k)}>{l}</button>
            ))}
          </div>
        )}
      </div>
      {!rows ? <Loading /> : rows.length === 0 && only !== 'all' ? <Empty>אין מערכים בסינון הזה.</Empty> : rows.length === 0 ? (
        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <b style={{ fontSize: 16 }}>עוד אין מערכי אימון</b>
          <span className="st-mut">בונים מערך מתרגילים (מהספרייה של iPlays או משלכם), תחנות והפסקות, ומצמידים אותו לאימון ביומן. ביום האימון רואים אותו עם שעון.</span>
        </section>
      ) : rows.map((r) => (
        <a key={r.id} className="st-card" href={`#studio/coach/plans/${r.id}`} style={{ display: 'grid', gap: 4, textDecoration: 'none', color: 'inherit' }}>
          <div className="st-row" style={{ alignItems: 'center', padding: 0, border: 0 }}>
            <b className="grow" style={{ fontSize: 16 }}>{r.favorite ? '♥ ' : ''}{r.title}</b>
            {r.is_template && <span className="st-tag gold">תבנית</span>}
            <span className="st-tag sky"><bdi>{r.total_min}</bdi> דק׳</span>
          </div>
          {r.goal && <span className="st-mut">{r.goal}</span>}
          <small className="st-mut">{[`${r.blocks} שלבים`, r.age_group && `גיל ${r.age_group}`, r.level ? `רמה ${levelLabel(r.level)}` : '', r.assigned ? `משויך ל-${r.assigned} אימונים` : ''].filter(Boolean).join(' · ')}</small>
        </a>
      ))}
    </>
  );
}

/* ------------------------------------------------------------ editor */
const emptyMeta: PlanMeta = { age_group: '', level: null, participants: null, equipment: [], is_template: false, favorite: false };
const toPlanExercise = (r: Exercise): PlanExercise & { duration_min: number } => ({
  id: r.id, title: r.title, category: r.category, pitch_preset: r.pitch_preset, area_w_m: r.area_w_m, area_l_m: r.area_l_m,
  diagram: r.diagram, coaching_points: r.coaching_points, equipment: r.equipment, duration_min: r.duration_min,
  sport: r.sport, objective: r.objective, steps: r.steps, safety_notes: r.safety_notes,
});
/** A first guess of the phase from the exercise's category (the coach can change it). */
function guessPhase(category: string): Phase {
  if (/warm|speed|agility/.test(category)) return 'warmup';
  if (/attack|defen|tactic/.test(category)) return 'tactical';
  if (/game|small/.test(category)) return 'game';
  if (/finish|shoot|goalkeep/.test(category)) return 'skill';
  return 'technical';
}
function fromExercise(r: Exercise): PlanBlock {
  const b = newBlock('exercise', toPlanExercise(r), r.duration_min || 15);
  return { ...b, phase: guessPhase(r.category), reps: r.repetitions ?? null, sets: r.sets ?? null, rest_min: r.rest_seconds ? Math.min(20, Math.round(r.rest_seconds / 60)) : 0 };
}

function PlanEditor({ business, id, withExercise }: { business: Business; id: string | null; withExercise: string }) {
  const [plan, setPlan] = useState<Plan | null>(id ? null : { id: null, team_id: business.id, title: '', goal: '', notes: '', status: 'ready', blocks: [], meta: emptyMeta });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<{ block: number; station?: number } | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { listCategories().then(setCats).catch(() => setCats([])); }, []);
  useEffect(() => {
    if (id) studioPlan(id).then((p) => (p ? setPlan({ ...p, meta: p.meta ?? emptyMeta }) : setError('המערך לא נמצא'))).catch((e) => setError(friendly(e)));
  }, [id]);
  useEffect(() => {
    if (id || !withExercise) return;
    getExercise(withExercise).then((r) => {
      if (r) setPlan((p) => (p && p.blocks.length === 0 ? { ...p, blocks: [fromExercise(r)] } : p));
    }).catch(() => undefined);
  }, [id, withExercise]);

  if (!plan) return <>{error ? <ErrorLine text={error} /> : <Loading />}</>;
  const meta = plan.meta ?? emptyMeta;
  const set = (p: Partial<Plan>) => { setPlan({ ...plan, ...p }); setDirty(true); };
  const setMeta = (m: Partial<PlanMeta>) => set({ meta: { ...meta, ...m } });
  const setBlock = (i: number, b: Partial<PlanBlock>) => set({ blocks: plan.blocks.map((x, k) => (k === i ? { ...x, ...b } : x)) });
  const moveTo = (i: number, j: number) => {
    if (j < 0 || j >= plan.blocks.length || i === j) return;
    const bs = [...plan.blocks];
    const [b] = bs.splice(i, 1);
    bs.splice(j, 0, b);
    set({ blocks: bs });
  };
  const add = (k: BlockKind) => {
    const b = newBlock(k);
    set({ blocks: [...plan.blocks, { ...b, phase: k === 'break' ? null : null, rest_min: 0 }] });
    if (k === 'exercise') setPick({ block: plan.blocks.length });
  };
  const dup = (i: number) => {
    if (plan.blocks.length >= 30) return setError('עד 30 שלבים במערך');
    const b = plan.blocks[i];
    const copy: PlanBlock = { ...b, key: newBlock(b.kind).key, stations: b.stations.map((s) => ({ ...s })) };
    set({ blocks: [...plan.blocks.slice(0, i + 1), copy, ...plan.blocks.slice(i + 1)] });
  };
  const save = async () => {
    const probs = validate(plan);
    if (probs.length) return setError(probs[0]);
    setBusy(true);
    setError('');
    try {
      const nid = await saveStudioPlan(plan);
      setDirty(false);
      window.location.hash = id ? 'studio/coach/plans' : `studio/coach/plans/${nid}`;
      if (!id) setPlan({ ...plan, id: nid });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const duplicate = async () => {
    if (!id) return;
    if (dirty && !window.confirm('יש שינויים שלא נשמרו. לשכפל את הגרסה השמורה?')) return;
    try { const nid = await duplicateStudioPlan(id); window.location.hash = `studio/coach/plans/${nid}`; }
    catch (e) { setError(friendly(e)); }
  };
  const total = planMinutes(plan.blocks);
  const rests = plan.blocks.reduce((t, b) => t + (b.rest_min ?? 0), 0);

  return (
    <>
      <a href="#studio/coach/plans" className="st-mut" style={{ justifySelf: 'start' }}>→ כל המערכים</a>
      <section className="st-card st-form" style={{ display: 'grid', gap: 10 }}>
        <label>שם המערך<input value={plan.title} maxLength={80} placeholder="למשל: מסירה ראשונה ושליטה" onChange={(e) => set({ title: e.target.value })} /></label>
        <label>מטרה (המשפחות רואות רק את השם והמטרה)<input value={plan.goal} maxLength={200} placeholder="למשל: פתיחת גוף לפני קבלת הכדור" onChange={(e) => set({ goal: e.target.value })} /></label>
        <div className="st-grid2">
          <label>גיל
            <select value={meta.age_group} onChange={(e) => setMeta({ age_group: e.target.value })}>
              <option value="">לא צוין</option>
              {ageGroups.map((a) => <option key={a.id} value={a.label}>{a.label}</option>)}
            </select>
          </label>
          <label>רמה
            <select value={meta.level ?? ''} onChange={(e) => setMeta({ level: e.target.value ? Number(e.target.value) : null })}>
              <option value="">לא צוין</option>
              {[1, 2, 3].map((l) => <option key={l} value={l}>{levelLabel(l)}</option>)}
            </select>
          </label>
          <label>משתתפים<input inputMode="numeric" value={meta.participants ?? ''} placeholder="למשל 8"
            onChange={(e) => setMeta({ participants: e.target.value.trim() ? Math.min(60, Math.max(1, Math.round(Number(e.target.value) || 1))) : null })} /></label>
          <label>ציוד (מופרד בפסיקים)<input maxLength={300} value={meta.equipment.join(', ')} placeholder="קונוסים, 6 כדורים"
            onChange={(e) => setMeta({ equipment: e.target.value.split(',').map((x) => x.trimStart()).slice(0, 20) })} /></label>
        </div>
        <label>הערות לעצמך (לא חובה)<textarea value={plan.notes} maxLength={1000} rows={2} onChange={(e) => set({ notes: e.target.value })} /></label>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <label className="st-check"><input type="checkbox" checked={meta.is_template} onChange={(e) => setMeta({ is_template: e.target.checked })} /> תבנית לשימוש חוזר</label>
          <label className="st-check"><input type="checkbox" checked={meta.favorite} onChange={(e) => setMeta({ favorite: e.target.checked })} /> מועדף</label>
        </div>
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label="ציר זמן">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b className="grow" style={{ fontSize: 16 }}>ציר זמן</b>
          <span className="st-tag sky">סה״כ <bdi>{total}</bdi> דק׳</span>
        </div>
        {plan.blocks.length > 0 ? (
          <>
            <div className="st-timeline" role="img" aria-label={`ציר זמן של ${total} דקות`}>
              {plan.blocks.map((b, i) => {
                const m = blockMinutes(b);
                return <span key={b.key} className={`st-ph-${b.kind === 'break' ? 'none' : b.phase ?? 'none'}`} style={{ flex: m }} title={`${i + 1}. ${b.exercise?.title || b.title || kindLabel[b.kind]} · ${m} דק׳`}>{m >= 6 ? i + 1 : ''}</span>;
              })}
            </div>
            <div className="st-legend">
              {PHASES.filter((ph) => plan.blocks.some((b) => b.phase === ph.id)).map((ph) => {
                const m = plan.blocks.filter((b) => b.phase === ph.id).reduce((t, b) => t + blockMinutes(b), 0);
                return <span key={ph.id}><i className={`st-ph-${ph.id}`} />{ph.label} {m} דק׳</span>;
              })}
            </div>
            <small className="st-mut">כולל {rests} דק׳ מנוחה בין שלבים{plan.blocks.some((b) => b.kind === 'stations') ? ' וזמני מעבר בין תחנות' : ''}.</small>
          </>
        ) : <span className="st-mut">מוסיפים תרגיל, תחנות או הפסקה.</span>}
      </section>

      {plan.blocks.map((b, i) => (
        <BlockCard key={b.key} b={b} i={i} n={plan.blocks.length} cats={cats}
          dragging={drag === i} dropOver={over === i && drag !== i}
          onDragStart={() => setDrag(i)} onDragEnter={() => setOver(i)}
          onDrop={() => { if (drag != null) moveTo(drag, i); setDrag(null); setOver(null); }}
          onDragEnd={() => { setDrag(null); setOver(null); }}
          onChange={(x) => setBlock(i, x)} onMove={(d) => moveTo(i, i + d)} onDuplicate={() => dup(i)}
          onRemove={() => set({ blocks: plan.blocks.filter((_, k) => k !== i) })}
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
        {id && <button type="button" className="st-btn line" onClick={duplicate}><Icon name="copy" size={16} /> {meta.is_template ? 'מערך חדש מהתבנית' : 'שכפול'}</button>}
        {id && <button type="button" className="st-btn plain" onClick={async () => {
          try { await archiveStudioPlan(id); window.location.hash = 'studio/coach/plans'; } catch (e) { setError(friendly(e)); }
        }}>העברה לארכיון</button>}
      </div>
      {id && <small className="st-mut">אימונים שכבר שויך אליהם המערך שומרים את הגרסה שהייתה ביום השיוך. שינוי כאן לא משנה אותם.</small>}
      {pick && <ExercisePicker business={business} cats={cats} onClose={() => setPick(null)} onPick={(r) => {
        const b = plan.blocks[pick.block];
        if (!b) return setPick(null);
        const ex = toPlanExercise(r);
        if (pick.station == null) {
          const fresh = !b.exercise;
          setBlock(pick.block, {
            exercise: ex, duration_min: fresh ? r.duration_min || b.duration_min : b.duration_min,
            ...(fresh ? { phase: b.phase ?? guessPhase(r.category), reps: r.repetitions ?? null, sets: r.sets ?? null } : {}),
          });
        } else setBlock(pick.block, { stations: b.stations.map((s, k) => (k === pick.station ? { ...s, exercise: ex } : s)) });
        setPick(null);
      }} />}
    </>
  );
}

const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v) || min)));
const optNum = (v: string, min: number, max: number) => (v.trim() === '' ? null : num(v, min, max));
const small = { minHeight: 34, padding: '0 8px' } as const;

function BlockCard({ b, i, n, cats, dragging, dropOver, onDragStart, onDragEnter, onDrop, onDragEnd, onChange, onMove, onDuplicate, onRemove, onPick }: {
  b: PlanBlock; i: number; n: number; cats: Category[]; dragging: boolean; dropOver: boolean;
  onDragStart: () => void; onDragEnter: () => void; onDrop: () => void; onDragEnd: () => void;
  onChange: (x: Partial<PlanBlock>) => void; onMove: (d: number) => void; onDuplicate: () => void; onRemove: () => void; onPick: (station?: number) => void;
}) {
  const cat = (code: string) => cats.find((c) => c.code === code)?.label ?? '';
  const [more, setMore] = useState(!!(b.notes || b.reps || b.sets));
  return (
    <section className={`st-card st-form st-block${dragging ? ' dragging' : ''}${dropOver ? ' dropover' : ''}`} style={{ display: 'grid', gap: 10 }} aria-label={`שלב ${i + 1}`}
      onDragOver={(e) => { e.preventDefault(); }} onDragEnter={onDragEnter} onDrop={(e) => { e.preventDefault(); onDrop(); }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span className="st-drag" draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); onDragStart(); }}
          onDragEnd={onDragEnd} aria-hidden="true" title="גרירה לשינוי הסדר">⠿</span>
        <span className="st-tag">{i + 1} · {kindLabel[b.kind]}</span>
        {b.phase && <span className={`st-tag st-ph-${b.phase}`} style={{ color: '#0b1020' }}>{phaseLabel(b.phase)}</span>}
        <span className="grow st-mut" style={{ fontSize: 13 }}>{blockMinutes(b)} דק׳</span>
        <button type="button" className="st-btn plain" style={small} disabled={i === 0} aria-label="הזזה למעלה" onClick={() => onMove(-1)}>▲</button>
        <button type="button" className="st-btn plain" style={small} disabled={i === n - 1} aria-label="הזזה למטה" onClick={() => onMove(1)}>▼</button>
        <button type="button" className="st-btn plain" style={small} aria-label={`שכפול שלב ${i + 1}`} onClick={onDuplicate}><Icon name="copy" size={16} /></button>
        <button type="button" className="st-btn plain" style={small} aria-label={`הסרת שלב ${i + 1}`} onClick={onRemove}><Icon name="close" size={16} /></button>
      </div>
      {b.kind === 'exercise' && (
        b.exercise ? (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <div className="os os-embed os-thumb" style={{ width: 96, flex: 'none' }}>
              <Pitch sport={b.exercise.sport === 'basketball' ? 'basketball' : undefined} preset={b.exercise.pitch_preset} areaW={b.exercise.area_w_m} areaL={b.exercise.area_l_m} diagram={b.exercise.diagram} />
            </div>
            <span className="grow" style={{ display: 'grid', gap: 2 }}>
              <b>{b.exercise.title}</b>
              <small className="st-mut">{cat(b.exercise.category)}</small>
            </span>
            <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => onPick()}>החלפת תרגיל</button>
          </div>
        ) : (
          <button type="button" className="st-btn line" onClick={() => onPick()}>בחירת תרגיל</button>
        )
      )}
      {b.kind !== 'break' && (
        <label>שלב באימון
          <select value={b.phase ?? ''} onChange={(e) => onChange({ phase: (e.target.value || null) as Phase | null })}>
            <option value="">ללא</option>
            {PHASES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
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
              {b.stations.length > 2 && <button type="button" className="st-btn plain" style={small} aria-label={`הסרת תחנה ${k + 1}`}
                onClick={() => onChange({ stations: b.stations.filter((_, j) => j !== k), rounds: Math.min(b.rounds, b.stations.length - 1) })}><Icon name="close" size={14} /></button>}
            </div>
          ))}
          {b.stations.length < 8 && <button type="button" className="st-btn plain" style={{ justifySelf: 'start' }}
            onClick={() => onChange({ stations: [...b.stations, { exercise: null, title: '', responsible: '' }] })}><Icon name="plus" size={14} /> תחנה</button>}
          <small className="st-mut">כל הקבוצות מתחלפות יחד: {b.rounds} סבבים × {b.station_min} דק׳ + {Math.max(b.rounds - 1, 0)} מעברים × {b.transition_min} דק׳.</small>
        </>
      )}
      {b.kind !== 'break' && (
        <div className="st-grid2">
          <label>מנוחה אחרי (דקות)<input inputMode="numeric" value={b.rest_min ?? 0} onChange={(e) => onChange({ rest_min: num(e.target.value, 0, 20) })} /></label>
          {!more && <button type="button" className="st-btn plain" style={{ alignSelf: 'end', minHeight: 40 }} onClick={() => setMore(true)}>חזרות, סטים והערות</button>}
        </div>
      )}
      {more && b.kind !== 'break' && (
        <>
          {b.kind === 'exercise' && (
            <div className="st-grid2">
              <label>חזרות<input inputMode="numeric" value={b.reps ?? ''} onChange={(e) => onChange({ reps: optNum(e.target.value, 1, 500) })} /></label>
              <label>סטים<input inputMode="numeric" value={b.sets ?? ''} onChange={(e) => onChange({ sets: optNum(e.target.value, 1, 30) })} /></label>
            </div>
          )}
          <label>הערות לשלב<input maxLength={300} value={b.notes ?? ''} onChange={(e) => onChange({ notes: e.target.value })} /></label>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------ exercise picker */
/** The coach's own library only: their sport's system exercises and their personal ones. */
function ExercisePicker({ business, cats, onPick, onClose }: { business: Business; cats: Category[]; onPick: (e: Exercise) => void; onClose: () => void }) {
  const me = useAuth().session?.user.id;
  const [rows, setRows] = useState<Exercise[] | null>(null);
  const [q, setQ] = useState('');
  const [today, setToday] = useState<string[]>([]);
  const topics = useTopics();
  const ref = useRef<HTMLInputElement>(null);
  const sport = isCoachSport(business.sport) ? business.sport : 'football';
  useEffect(() => {
    listExercises().then((r) => setRows(r.filter((e) => inLibrary(e, sport, me)))).catch(() => setRows([]));
    ref.current?.focus();
  }, [sport, me]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = (rows ?? []).filter((r) => !t || r.title.toLowerCase().includes(t) || r.description.toLowerCase().includes(t));
    return today.length ? byTopics(list, today) : list;
  }, [rows, q, today]);
  const cat = (code: string) => cats.find((c) => c.code === code)?.label ?? '';
  const sportTopics = topics.filter((t) => !('sport' in t) || !(t as { sport?: string }).sport || (t as { sport?: string }).sport === sport);
  return (
    <ModalFrame label="בחירת תרגיל" onClose={onClose}>
      <div className="sheet st-pick-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b className="grow" style={{ fontSize: 17 }}>בחירת תרגיל</b>
          <button type="button" className="st-btn plain" aria-label="סגירה" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <input ref={ref} className="st-pick-q" placeholder="חיפוש תרגיל" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש תרגיל" />
        {sportTopics.length > 0 && <div className="os os-embed"><TopicChips topics={sportTopics} value={today} onChange={setToday} label="מה מאמנים היום?" /></div>}
        {!rows ? <Loading /> : shown.length === 0 ? <Empty>לא נמצא תרגיל</Empty> : shown.map((r) => (
          <button key={r.id} type="button" className="st-row st-pick" onClick={() => onPick(r)}>
            <span className="os os-embed os-thumb" style={{ width: 72, flex: 'none' }}>
              <Pitch sport={r.sport} preset={r.pitch_preset} areaW={r.area_w_m} areaL={r.area_l_m} diagram={r.diagram} />
            </span>
            <span className="grow" style={{ display: 'grid', gap: 2, textAlign: 'start' }}>
              <b>{r.title}</b>
              <small className="st-mut">{cat(r.category)} · {r.duration_min} דק׳ · {r.scope === 'personal' ? 'שלי' : 'iPlays'}</small>
            </span>
          </button>
        ))}
        <a className="st-btn plain" href="#studio/coach/library/new" style={{ justifySelf: 'start' }}><Icon name="plus" size={14} /> תרגיל חדש משלי</a>
      </div>
    </ModalFrame>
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
  const [done, setDone] = useState<Set<number>>(new Set());
  const [canMark, setCanMark] = useState(false);
  const [notes, setNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState('');
  const [runError, setRunError] = useState('');
  useEffect(() => {
    runState(sessionId).then((r) => {
      if (!r) return;
      setCanMark(true);
      setDone(new Set(r.done_blocks ?? []));
      setNotes(r.run_notes ?? '');
    });
  }, [sessionId]);
  const mark = async (k: number, on: boolean) => {
    const prev = done;
    const n = new Set(done); if (on) n.add(k); else n.delete(k);
    setDone(n); setRunError('');
    try { await runMark(sessionId, k, on); } catch (e) { setDone(prev); setRunError(friendly(e)); }
  };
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
  if (plan === undefined) return <Flow back={back} heading="ניהול אימון"><Loading /></Flow>;
  if (!plan || !plan.blocks.length) return <Flow back={back} heading="ניהול אימון"><Empty>לאימון הזה אין מערך. משייכים מערך מתוך האימון ביומן.</Empty></Flow>;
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
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>{ex?.title || b.title || kindLabel[b.kind]}</h1>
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
          <AnimatedPitch sport={ex.sport === 'basketball' ? 'basketball' : undefined} preset={ex.pitch_preset} areaW={ex.area_w_m} areaL={ex.area_l_m} diagram={ex.diagram} />
        </div>
      )}
      {(b.reps || b.sets || b.rest_min || b.notes) ? (
        <section className="st-card" style={{ display: 'grid', gap: 4 }}>
          {(b.reps || b.sets) ? <span>{[b.reps && `${b.reps} חזרות`, b.sets && `${b.sets} סטים`].filter(Boolean).join(' × ')}</span> : null}
          {b.rest_min ? <span className="st-mut">אחרי השלב: {b.rest_min} דק׳ מנוחה</span> : null}
          {b.notes && <span>{b.notes}</span>}
        </section>
      ) : null}
      {ex?.steps && ex.steps.length > 0 && (
        <section className="st-card"><b>ביצוע</b><ol style={{ margin: '6px 0 0', paddingInlineStart: 20 }}>{ex.steps.map((x, k) => <li key={k}>{x}</li>)}</ol></section>
      )}
      {ex?.coaching_points && <section className="st-card"><b>דגשים</b><p style={{ margin: '6px 0 0', whiteSpace: 'pre-line' }}>{ex.coaching_points}</p></section>}
      {ex?.safety_notes && <section className="st-card st-safety"><b>בטיחות</b><p style={{ margin: '6px 0 0' }}>{ex.safety_notes}</p></section>}
      {ex?.equipment && ex.equipment.length > 0 && <span className="st-mut">ציוד: {ex.equipment.join(', ')}</span>}
      {canMark && (
        <button type="button" className={done.has(i) ? 'st-btn line' : 'st-btn'} aria-pressed={done.has(i)} onClick={() => mark(i, !done.has(i))}>
          <Icon name="check" size={16} /> {done.has(i) ? 'בוצע (ביטול סימון)' : 'סימון השלב כבוצע'}
        </button>
      )}
      {canMark && (
        <section className="st-card" style={{ display: 'grid', gap: 6 }} aria-label="שלבי האימון">
          <b>{done.size} מתוך {plan.blocks.length} שלבים בוצעו</b>
          {plan.blocks.map((x, k) => (
            <button key={x.key} type="button" className={`st-plainrow${done.has(k) ? ' st-done-block' : ''}`} onClick={() => go(k)}>
              <span style={{ width: 22 }}>{done.has(k) ? '✓' : k + 1}</span>
              <span className="grow" style={{ fontWeight: k === i ? 800 : 400 }}>{x.exercise?.title || x.title || kindLabel[x.kind]}</span>
              <span className="st-mut">{blockMinutes(x)} דק׳</span>
            </button>
          ))}
        </section>
      )}
      {canMark && i === plan.blocks.length - 1 && (
        <section className="st-card st-form" style={{ display: 'grid', gap: 6 }}>
          <label>הערות אחרי האימון (רק לך)
            <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => { setNotes(e.target.value); setNotesSaved(''); }} placeholder="מה עבד, מה לשנות בפעם הבאה" />
          </label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="st-btn line" onClick={async () => {
              try { await runNotes(sessionId, notes); setNotesSaved('נשמר'); } catch (e) { setRunError(friendly(e)); }
            }}>שמירת ההערות</button>
            {notesSaved && <span className="st-mut" role="status">{notesSaved}</span>}
          </div>
        </section>
      )}
      <ErrorLine text={runError} />
      <div className="st-actions">
        <button type="button" className="st-btn line" disabled={i === 0} onClick={() => go(i - 1)}>הקודם</button>
        {i < plan.blocks.length - 1
          ? <button type="button" className="st-btn" onClick={() => go(i + 1)}>השלב הבא: {plan.blocks[i + 1].exercise?.title || plan.blocks[i + 1].title || kindLabel[plan.blocks[i + 1].kind]}</button>
          : <a className="st-btn" href={`#${coachBase}/report/${sessionId}`}>סיום ודוח אימון</a>}
      </div>
    </Flow>
  );
}
