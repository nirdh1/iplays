import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { friendlyError, type MyTeam } from '../lib/api';
import { addDays, todayYmd, type TrainingSession } from '../lib/coachApi';
import { sessionsBetween, dayLabel, timeLabel } from './data';
import { byTopics, listCategories, listExercises, type Category, type Exercise } from './exercisesApi';
import { TopicChips, TopicTags, useTopics } from './TopicChips';
import { catLabel } from './LibraryScreen';
import { Pitch } from './pitch/Pitch';
import { assignPlan, assignedSessions, deletePlan, getPlan, listPlans, savePlan, type PlanRow } from './plans/api';
import { blockMinutes, newBlock, planMinutes, validate, type BlockKind, type Plan, type PlanBlock, type PlanExercise } from './plans/model';
import { ErrorNote, Loading, NoData, SourceTag } from './StateView';
import { tx } from '../i18n';

/** #os/plans (list), #os/plans/new, #os/plans/<id> (builder + assign) */
export function PlansScreen({ team, param }: { team: MyTeam; param?: string }) {
  if (param === 'new') return <PlanLoader team={team} id={null} />;
  if (param) return <PlanLoader team={team} id={param} />;
  return <PlanList team={team} />;
}

const minutesLabel = (n: number) => tx('os.PlansScreen.0', { v0: n });

function PlanList({ team }: { team: MyTeam }) {
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    listPlans(team.id).then(setRows).catch((e) => setError(friendlyError(e)));
  }, [team.id]);
  if (error) return <ErrorNote message={error} />;
  if (!rows) return <Loading />;
  return (
    <div className="os-stack">
      <section className="os-card">
        <div className="os-row">
          <div>
            <h2>{tx('os.PlansScreen.1')}{' '}{team.name}</h2>
            <p className="os-muted os-small">{tx('os.PlansScreen.2')}</p>
          </div>
          <a className="os-btn" href="#os/plans/new">
            {tx('os.PlansScreen.3')}
          </a>
        </div>
      </section>
      {rows.length === 0 ? (
        <NoData>{tx('os.PlansScreen.4')}</NoData>
      ) : (
        <section className="os-card">
          <div className="os-card__head">
            <h2>{rows.length}{' '}{tx('os.PlansScreen.5')}</h2>
            <SourceTag source="db" />
          </div>
          <ul className="os-list">
            {rows.map((r) => (
              <li key={r.id}>
                <a href={`#os/plans/${r.id}`}>
                  <span>
                    <strong>{r.title}</strong>
                    <span className="os-muted os-small"> · {r.goal || tx('os.PlansScreen.6')}</span>
                  </span>
                  <span className="os-ex-card__tags">
                    <span className="os-chip">{minutesLabel(r.total_min)}</span>
                    <span className="os-chip">{r.blocks}{' '}{tx('os.PlansScreen.7')}</span>
                    {r.assigned > 0 && <span className="os-chip os-chip--done">{tx('os.PlansScreen.8')}{r.assigned}{' '}{tx('os.PlansScreen.9')}</span>}
                    {r.status === 'draft' && <span className="os-chip os-chip--warn">{tx('os.PlansScreen.10')}</span>}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PlanLoader({ team, id }: { team: MyTeam; id: string | null }) {
  const [plan, setPlan] = useState<Plan | null | undefined>(id ? undefined : { id: null, team_id: team.id, title: '', goal: '', notes: '', status: 'draft', blocks: [] });
  const [cats, setCats] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    listCategories().then(setCats).catch(() => setCats([]));
    if (id) getPlan(id).then(setPlan).catch((e) => setError(friendlyError(e)));
  }, [id]);
  if (error) return <ErrorNote message={error} />;
  if (plan === undefined) return <Loading />;
  if (plan === null) return <NoData>{tx('os.PlansScreen.11')}</NoData>;
  if (plan.team_id !== team.id) return <NoData>{tx('os.PlansScreen.12')}</NoData>;
  return <PlanBuilder key={plan.id ?? 'new'} team={team} initial={plan} cats={cats} />;
}

const toPlanExercise = (e: Exercise): PlanExercise => ({
  id: e.id,
  title: e.title,
  category: e.category,
  pitch_preset: e.pitch_preset,
  area_w_m: e.area_w_m,
  area_l_m: e.area_l_m,
  diagram: e.diagram,
  coaching_points: e.coaching_points,
  equipment: e.equipment,
});

type PickTarget = { kind: 'new' } | { kind: 'block'; key: string } | { kind: 'station'; key: string; index: number };

function PlanBuilder({ team, initial, cats }: { team: MyTeam; initial: Plan; cats: Category[] }) {
  const [plan, setPlan] = useState<Plan>(initial);
  const [target, setTarget] = useState(90);
  const [pick, setPick] = useState<PickTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const total = planMinutes(plan.blocks);

  const update = (patch: Partial<Plan>) => {
    setPlan((p) => ({ ...p, ...patch }));
    setDirty(true);
  };
  const setBlocks = (fn: (b: PlanBlock[]) => PlanBlock[]) => {
    setPlan((p) => ({ ...p, blocks: fn(p.blocks) }));
    setDirty(true);
  };
  const patchBlock = (key: string, patch: Partial<PlanBlock>) => setBlocks((bs) => bs.map((b) => (b.key === key ? { ...b, ...patch } : b)));
  const move = (key: string, to: number) =>
    setBlocks((bs) => {
      const from = bs.findIndex((b) => b.key === key);
      if (from < 0 || to < 0 || to >= bs.length) return bs;
      const next = [...bs];
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      return next;
    });
  const add = (kind: BlockKind) => {
    if (kind === 'exercise') return setPick({ kind: 'new' });
    setBlocks((bs) => [...bs, newBlock(kind)]);
  };

  const onPicked = (e: Exercise) => {
    const ex = toPlanExercise(e);
    if (!pick) return;
    if (pick.kind === 'new') setBlocks((bs) => [...bs, newBlock('exercise', ex, e.duration_min)]);
    else if (pick.kind === 'block') patchBlock(pick.key, { exercise: ex });
    else
      setBlocks((bs) =>
        bs.map((b) => (b.key === pick.key ? { ...b, stations: b.stations.map((s, i) => (i === pick.index ? { ...s, exercise: ex } : s)) } : b)),
      );
    setPick(null);
  };

  const save = async () => {
    const problems = validate(plan);
    if (problems.length) return setError(problems.join(' · '));
    setSaving(true);
    setError(null);
    try {
      const id = await savePlan(plan);
      setDirty(false);
      if (!plan.id) window.location.hash = `os/plans/${id}`;
      else setPlan((p) => ({ ...p, id }));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };
  const duplicate = async () => {
    if (!plan.id || dirty) return;
    setSaving(true);
    setError(null);
    try {
      const id = await savePlan({ ...plan, id: null, status: 'draft', title: tx('os.PlansScreen.13', { v0: plan.title.trim() }).slice(0, 80) });
      window.location.hash = `os/plans/${id}`;
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!plan.id || !window.confirm(tx('os.PlansScreen.14'))) return;
    try {
      await deletePlan(plan.id);
      window.location.hash = 'os/plans';
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const onDrop = (e: DragEvent, index: number) => {
    e.preventDefault();
    if (dragKey) move(dragKey, index);
    setDragKey(null);
  };

  return (
    <div className="os-stack">
      <a className="os-back" href="#os/plans">
        {tx('os.PlansScreen.15')}
      </a>
      <section className="os-card">
        <div className="os-form">
          <label className="os-form__wide">
            {tx('os.PlansScreen.16')}
            <input value={plan.title} maxLength={80} onChange={(e) => update({ title: e.target.value })} placeholder={tx('os.PlansScreen.17')} />
          </label>
          <label className="os-form__wide">
            {tx('os.PlansScreen.18')}
            <input value={plan.goal} maxLength={200} onChange={(e) => update({ goal: e.target.value })} />
          </label>
          <label>
            {tx('os.PlansScreen.19')}
            <select value={plan.status} onChange={(e) => update({ status: e.target.value as Plan['status'] })}>
              <option value="draft">{tx('os.PlansScreen.10')}</option>
              <option value="ready">{tx('os.PlansScreen.20')}</option>
            </select>
          </label>
          <label>
            {tx('os.PlansScreen.21')}
            <input type="number" inputMode="numeric" min={15} max={300} value={target} onChange={(e) => setTarget(Math.max(15, Number(e.target.value) || 90))} />
          </label>
        </div>
        <div className={`os-total${total > target ? ' is-over' : total === target ? ' is-exact' : ''}`} aria-live="polite">
          <strong>{minutesLabel(total)}</strong>
          <span>
            {total === target ? tx('os.PlansScreen.22') : total > target ? tx('os.PlansScreen.23', { v0: total - target }) : tx('os.PlansScreen.24', { v0: target - total })}
          </span>
          <span className="os-total__bar" style={{ ['--p' as string]: `${Math.min(100, (total / target) * 100)}%` }} />
        </div>
      </section>

      <ol className="os-blocks">
        {plan.blocks.map((b, i) => (
          <li
            key={b.key}
            className={`os-block os-block--${b.kind}${dragKey === b.key ? ' is-dragging' : ''}`}
            draggable
            onDragStart={() => setDragKey(b.key)}
            onDragEnd={() => setDragKey(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => onDrop(e, i)}
          >
            <BlockCard
              b={b}
              index={i}
              count={plan.blocks.length}
              cats={cats}
              patch={(p) => patchBlock(b.key, p)}
              move={(to) => move(b.key, to)}
              remove={() => setBlocks((bs) => bs.filter((x) => x.key !== b.key))}
              pickExercise={() => setPick({ kind: 'block', key: b.key })}
              pickStation={(index) => setPick({ kind: 'station', key: b.key, index })}
            />
          </li>
        ))}
      </ol>
      {plan.blocks.length === 0 && <NoData>{tx('os.PlansScreen.25')}</NoData>}

      <section className="os-card">
        <div className="os-row os-row--start">
          <button type="button" className="os-btn os-btn--ghost" onClick={() => add('exercise')}>
            {tx('os.PlansScreen.26')}
          </button>
          <button type="button" className="os-btn os-btn--ghost" onClick={() => add('stations')}>
            {tx('os.PlansScreen.27')}
          </button>
          <button type="button" className="os-btn os-btn--ghost" onClick={() => add('break')}>
            {tx('os.PlansScreen.28')}
          </button>
        </div>
        <label className="os-form os-form--one">
          <span>{tx('os.PlansScreen.29')}</span>
          <textarea rows={2} maxLength={1000} value={plan.notes} onChange={(e) => update({ notes: e.target.value })} />
        </label>
        {error && <ErrorNote message={error} />}
        <div className="os-row os-row--start">
          <button type="button" className="os-btn" onClick={save} disabled={saving}>
            {saving ? tx('os.PlansScreen.30') : plan.id ? tx('os.PlansScreen.31') : tx('os.PlansScreen.32')}
          </button>
          {plan.id && !dirty && (
            <button type="button" className="os-btn os-btn--ghost" onClick={duplicate} disabled={saving}>
              {tx('os.PlansScreen.33')}
            </button>
          )}
          {plan.id && (
            <button type="button" className="os-btn os-btn--ghost" onClick={remove}>
              {tx('os.PlansScreen.34')}
            </button>
          )}
          {dirty && <span className="os-muted os-small">{tx('os.PlansScreen.35')}</span>}
        </div>
      </section>

      {plan.id && !dirty && <AssignCard team={team} planId={plan.id} />}
      {plan.id && dirty && <p className="os-muted os-small">{tx('os.PlansScreen.36')}</p>}

      {pick && <ExercisePicker cats={cats} onPick={onPicked} onClose={() => setPick(null)} />}
    </div>
  );
}

const kindLabel: Record<BlockKind, string> = { exercise: tx('os.PlansScreen.37'), stations: tx('os.PlansScreen.38'), break: tx('os.PlansScreen.39') };

function NumField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label>
      {label}
      <input type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))} />
    </label>
  );
}

function BlockCard({
  b,
  index,
  count,
  cats,
  patch,
  move,
  remove,
  pickExercise,
  pickStation,
}: {
  b: PlanBlock;
  index: number;
  count: number;
  cats: Category[];
  patch: (p: Partial<PlanBlock>) => void;
  move: (to: number) => void;
  remove: () => void;
  pickExercise: () => void;
  pickStation: (i: number) => void;
}) {
  const setStations = (n: number) => {
    const stations = b.stations.slice(0, n);
    while (stations.length < n) stations.push({ exercise: null, title: '', responsible: '' });
    const full = b.rounds === b.stations.length; // every group visits every station: keep it that way
    patch({ stations, rounds: full ? n : Math.min(b.rounds, n), groups: b.groups === b.stations.length ? n : b.groups });
  };
  return (
    <div className="os-card">
      <div className="os-card__head">
        <h2>
          <span className="os-block__num">{index + 1}</span> {kindLabel[b.kind]}
          {b.kind === 'exercise' && b.exercise ? `: ${b.exercise.title}` : b.title ? `: ${b.title}` : ''}
        </h2>
        <span className="os-ex-card__tags">
          <span className="os-chip os-chip--done">{minutesLabel(blockMinutes(b))}</span>
          <button type="button" className="os-icon-btn" aria-label={tx('os.PlansScreen.40')} disabled={index === 0} onClick={() => move(index - 1)}>
            ↑
          </button>
          <button type="button" className="os-icon-btn" aria-label={tx('os.PlansScreen.41')} disabled={index === count - 1} onClick={() => move(index + 1)}>
            ↓
          </button>
          <button type="button" className="os-icon-btn" aria-label={tx('os.PlansScreen.42')} onClick={remove}>
            ✕
          </button>
        </span>
      </div>

      {b.kind === 'exercise' && (
        <div className="os-block__ex">
          {b.exercise && (
            <a href={`#os/library/${b.exercise.id}`} className="os-block__thumb" title={tx('os.PlansScreen.43')}>
              <Pitch preset={b.exercise.pitch_preset} areaW={b.exercise.area_w_m} areaL={b.exercise.area_l_m} diagram={b.exercise.diagram} className="os-pitch--thumb" />
            </a>
          )}
          <div className="os-form">
            {b.exercise ? (
              <p className="os-muted os-small os-form__wide">{catLabel(cats, b.exercise.category)}</p>
            ) : (
              <label className="os-form__wide">
                {tx('os.PlansScreen.44')}
                <input value={b.title} maxLength={80} onChange={(e) => patch({ title: e.target.value })} placeholder={tx('os.PlansScreen.45')} />
              </label>
            )}
            <NumField label={tx('os.PlansScreen.46')} value={b.duration_min} min={1} max={120} onChange={(n) => patch({ duration_min: n })} />
            <label className="os-form__wide">
              {tx('os.PlansScreen.47')}
              <input value={b.goal} maxLength={200} onChange={(e) => patch({ goal: e.target.value })} />
            </label>
            <button type="button" className="os-btn os-btn--ghost" onClick={pickExercise}>
              {b.exercise ? tx('os.PlansScreen.48') : tx('os.PlansScreen.49')}
            </button>
          </div>
        </div>
      )}

      {b.kind === 'break' && (
        <div className="os-form">
          <label className="os-form__wide">
            {tx('os.PlansScreen.50')}
            <input value={b.title} maxLength={80} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <NumField label={tx('os.PlansScreen.46')} value={b.duration_min} min={1} max={30} onChange={(n) => patch({ duration_min: n })} />
        </div>
      )}

      {b.kind === 'stations' && (
        <>
          <div className="os-form">
            <label className="os-form__wide">
              {tx('os.PlansScreen.50')}
              <input value={b.title} maxLength={80} onChange={(e) => patch({ title: e.target.value })} placeholder={tx('os.PlansScreen.51')} />
            </label>
            <label>
              {tx('os.PlansScreen.52')}
              <select value={b.stations.length} onChange={(e) => setStations(Number(e.target.value))}>
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <NumField label={tx('os.PlansScreen.53')} value={b.groups} min={2} max={8} onChange={(n) => patch({ groups: n })} />
            <NumField label={tx('os.PlansScreen.54')} value={b.rounds} min={1} max={b.stations.length} onChange={(n) => patch({ rounds: n })} />
            <NumField label={tx('os.PlansScreen.55')} value={b.station_min} min={1} max={60} onChange={(n) => patch({ station_min: n })} />
            <NumField label={tx('os.PlansScreen.56')} value={b.transition_min} min={0} max={10} onChange={(n) => patch({ transition_min: n })} />
          </div>
          <p className="os-formula">
            {b.rounds}{' '}{tx('os.PlansScreen.57')}{' '}{b.station_min}{' '}{tx('os.PlansScreen.58')}{' '}{Math.max(b.rounds - 1, 0)}{' '}{tx('os.PlansScreen.59')}{' '}{b.transition_min}{' '}{tx('os.PlansScreen.60')}{' '}<strong>{minutesLabel(blockMinutes(b))}</strong>
            <span className="os-muted os-small">{' '}{tx('os.PlansScreen.61')}</span>
          </p>
          <ol className="os-stations">
            {b.stations.map((s, i) => (
              <li key={i}>
                <span className="os-block__num">{i + 1}</span>
                <div className="os-stations__main">
                  {s.exercise ? (
                    <a href={`#os/library/${s.exercise.id}`}>{s.exercise.title}</a>
                  ) : (
                    <input
                      aria-label={tx('os.PlansScreen.62', { v0: i + 1 })}
                      value={s.title}
                      maxLength={80}
                      placeholder={tx('os.PlansScreen.63')}
                      onChange={(e) => patch({ stations: b.stations.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })}
                    />
                  )}
                  <button type="button" className="os-link-btn" onClick={() => pickStation(i)}>
                    {s.exercise ? tx('os.PlansScreen.64') : tx('os.PlansScreen.65')}
                  </button>
                  {s.exercise && (
                    <button type="button" className="os-link-btn" onClick={() => patch({ stations: b.stations.map((x, j) => (j === i ? { ...x, exercise: null } : x)) })}>
                      {tx('os.PlansScreen.66')}
                    </button>
                  )}
                </div>
                <input
                  aria-label={tx('os.PlansScreen.67', { v0: i + 1 })}
                  className="os-stations__resp"
                  value={s.responsible}
                  maxLength={40}
                  placeholder={tx('os.PlansScreen.68')}
                  onChange={(e) => patch({ stations: b.stations.map((x, j) => (j === i ? { ...x, responsible: e.target.value } : x)) })}
                />
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function ExercisePicker({ cats, onPick, onClose }: { cats: Category[]; onPick: (e: Exercise) => void; onClose: () => void }) {
  const [rows, setRows] = useState<Exercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [today, setToday] = useState<string[]>([]);
  const topics = useTopics();
  useEffect(() => {
    listExercises().then(setRows).catch((e) => setError(friendlyError(e)));
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const shown = useMemo(
    () => byTopics((rows ?? []).filter((r) => (!cat || r.category === cat) && (!q.trim() || r.title.includes(q.trim()))), today),
    [rows, q, cat, today],
  );
  return (
    <div className="os-sheet" role="dialog" aria-modal="true" aria-label={tx('os.PlansScreen.69')}>
      <div className="os-sheet__panel">
        <div className="os-card__head">
          <h2>{tx('os.PlansScreen.69')}</h2>
          <button type="button" className="os-icon-btn" aria-label={tx('os.PlansScreen.70')} onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="os-form">
          <label>
            {tx('os.PlansScreen.71')}
            <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <label>
            {tx('os.PlansScreen.72')}
            <select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">{tx('os.PlansScreen.73')}</option>
              {cats.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <TopicChips topics={topics} value={today} onChange={setToday} label={tx('os.PlansScreen.74')} />
        {error && <ErrorNote message={error} />}
        {!rows && !error && <Loading />}
        {rows && shown.length === 0 && <NoData>{tx('os.PlansScreen.75')}</NoData>}
        <ul className="os-ex-grid os-ex-grid--pick">
          {shown.map((r) => (
            <li key={r.id}>
              <button type="button" className="os-ex-card" onClick={() => onPick(r)}>
                <Pitch preset={r.pitch_preset} areaW={r.area_w_m} areaL={r.area_l_m} diagram={r.diagram} className="os-pitch--thumb" />
                <span className="os-ex-card__body">
                  <strong>{r.title}</strong>
                  <span className="os-muted os-small">
                    {catLabel(cats, r.category)} · {r.duration_min}{' '}{tx('os.PlansScreen.76')}
                  </span>
                  <TopicTags topics={topics} codes={r.topics} highlight={today} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Assign the saved plan to one of the team's trainings in the next 4 weeks. */
function AssignCard({ team, planId }: { team: MyTeam; planId: string }) {
  const [sessions, setSessions] = useState<TrainingSession[] | null>(null);
  const [withPlan, setWithPlan] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    // last 7 days too: a coach can attach the plan to a training that already happened
    const all = (await sessionsBetween(team.id, addDays(todayYmd(), -7), addDays(todayYmd(), 28))).filter((s) => !s.canceled);
    const now = Date.now();
    // upcoming first (soonest on top), then last week's (latest on top)
    const list = [...all.filter((s) => new Date(s.starts_at).getTime() >= now), ...all.filter((s) => new Date(s.starts_at).getTime() < now).reverse()];
    setSessions(list);
    setWithPlan(await assignedSessions(list.map((s) => s.id)));
  };
  useEffect(() => {
    load().catch((e) => setError(friendlyError(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team.id, planId]);
  const assign = async (s: TrainingSession) => {
    if (withPlan.has(s.id) && !window.confirm(tx('os.PlansScreen.77'))) return;
    setBusy(s.id);
    setError(null);
    try {
      await assignPlan(s.id, planId);
      setDone(s.id);
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="os-card">
      <div className="os-card__head">
        <h2>{tx('os.PlansScreen.78')}</h2>
        <SourceTag source="db" />
      </div>
      <p className="os-muted os-small">{tx('os.PlansScreen.79')}</p>
      {error && <ErrorNote message={error} />}
      {!sessions ? (
        <Loading />
      ) : sessions.length === 0 ? (
        <NoData>{tx('os.PlansScreen.80')}</NoData>
      ) : (
        <ul className="os-list">
          {sessions.map((s) => (
            <li key={s.id}>
              <span>
                <a href={`#os/calendar/${s.id}`}>
                  {dayLabel(s.starts_at)} · {timeLabel(s.starts_at)}
                </a>
                <span className="os-muted os-small"> · {s.title} · {s.duration_min}{' '}{tx('os.PlansScreen.76')}</span>
                {new Date(s.starts_at).getTime() < Date.now() && <span className="os-chip">{' '}{tx('os.PlansScreen.81')}</span>}
                {withPlan.has(s.id) && <span className="os-chip os-chip--done"> {done === s.id ? tx('os.PlansScreen.82') : tx('os.PlansScreen.83')}</span>}
              </span>
              <button type="button" className="os-btn os-btn--ghost os-btn--sm" disabled={busy !== null} onClick={() => assign(s)}>
                {busy === s.id ? tx('os.PlansScreen.84') : withPlan.has(s.id) ? tx('os.PlansScreen.85') : tx('os.PlansScreen.86')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
