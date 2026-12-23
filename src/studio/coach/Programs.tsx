import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Empty, ErrorLine, Fill, Loading } from '../ui';
import {
  friendly, groups, program, programProgress, programs, programWeeks, roster, saveProgram, studioPlans,
  type Business, type Group, type Program, type ProgramStatus, type StudioPlanRow, type Trainee,
} from '../data';
import { useHomeExercises } from './Homework';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

const BASE = 'studio/coach/programs';
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (d: string) => new Date(d).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });
const statusLabel: Record<ProgramStatus, string> = { active: tx('studio.coach.Programs.0'), done: tx('studio.coach.Programs.1'), archived: tx('studio.coach.Programs.2') };

/** Week n of the program today (0 before it starts). */
function weekNow(p: Pick<Program, 'start_on' | 'end_on'>) {
  const d = Math.floor((Date.now() - Date.parse(p.start_on)) / 86400000);
  if (d < 0) return 0;
  return Math.min(programWeeks(p), Math.floor(d / 7) + 1);
}

function ProgramCard({ p, who }: { p: Program; who: string }) {
  const weeks = programWeeks(p);
  const now = weekNow(p);
  return (
    <a className="st-card" href={`#${BASE}/${p.id}`} style={{ display: 'grid', gap: 6, textDecoration: 'none', color: 'inherit' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <b className="grow" style={{ fontSize: 16 }}>{p.title}</b>
        <span className={p.status === 'active' ? 'st-tag sky' : 'st-tag muted'}>{statusLabel[p.status]}</span>
      </div>
      <span className="st-mut">{who}{p.goal ? ` · ${p.goal}` : ''}</span>
      <small className="st-mut">{day(p.start_on)} – {day(p.end_on)} · {weeks}{' '}{tx('studio.coach.Programs.3')}{' '}{p.sessions_per_week}{' '}{tx('studio.coach.Programs.4')}</small>
      {p.status === 'active' && <><Fill value={now} max={weeks} /><small className="st-mut">{now ? tx('studio.coach.Programs.5', { v0: now, v1: weeks }) : tx('studio.coach.Programs.6')}</small></>}
    </a>
  );
}

function useNames(business: Business) {
  const [people, setPeople] = useState<Trainee[]>([]);
  const [gs, setGs] = useState<Group[]>([]);
  useEffect(() => {
    roster(business.id).then(setPeople).catch(() => undefined);
    groups(business.id).then(setGs).catch(() => undefined);
  }, [business.id]);
  const who = (p: Pick<Program, 'player_id' | 'group_id'>) => {
    if (p.player_id) { const t = people.find((x) => x.player_id === p.player_id); return t ? `${t.first_name} ${t.last_name}`.trim() : tx('studio.coach.Programs.7'); }
    if (p.group_id) return tx('studio.coach.Programs.8', { v0: gs.find((g) => g.id === p.group_id)?.name ?? '' });
    return tx('studio.coach.Programs.9');
  };
  return { people, gs, who };
}

/** Training Center > programs. */
export function CoachPrograms({ business, param, sub }: { business: Business; param: string; sub: string }) {
  if (param) return <ProgramEditor key={`${param}/${sub}`} business={business} id={param === 'new' ? null : param} forPlayer={param === 'new' ? sub : ''} />;
  return <ProgramList business={business} />;
}

function ProgramList({ business }: { business: Business }) {
  const [rows, setRows] = useState<Program[] | null | undefined>(undefined);
  const { who } = useNames(business);
  useEffect(() => { programs(business.id).then(setRows); }, [business.id]);
  if (rows === undefined) return <Loading />;
  if (rows === null) return <Empty>{tx('studio.coach.Programs.10')}</Empty>;
  const active = rows.filter((r) => r.status === 'active');
  const done = rows.filter((r) => r.status === 'done');
  return (
    <>
      <a className="st-btn" href={`#${BASE}/new`} style={{ justifySelf: 'start' }}><Icon name="plus" size={16} />{' '}{tx('studio.coach.Programs.11')}</a>
      {rows.length === 0 && (
        <section className="st-card" style={{ display: 'grid', gap: 6 }}>
          <b style={{ fontSize: 16 }}>{tx('studio.coach.Programs.12')}</b>
          <span className="st-mut">{tx('studio.coach.Programs.13')}</span>
        </section>
      )}
      {active.map((p) => <ProgramCard key={p.id} p={p} who={who(p)} />)}
      {done.length > 0 && <h2 style={{ margin: '8px 0 0' }}>{tx('studio.coach.Programs.14')}</h2>}
      {done.map((p) => <ProgramCard key={p.id} p={p} who={who(p)} />)}
    </>
  );
}

type Draft = Omit<Program, 'id' | 'business_id' | 'progress' | 'updated_at'>;

function ProgramEditor({ business, id, forPlayer }: { business: Business; id: string | null; forPlayer: string }) {
  const today = new Date();
  const [p, setP] = useState<(Draft & { progress?: Program['progress'] }) | null>(id ? null : {
    player_id: forPlayer || null, group_id: null, title: '', goal: '', start_on: iso(today), end_on: iso(new Date(today.getTime() + 27 * 86400000)),
    sessions_per_week: 1, plan_ids: [], home_exercise_ids: [], goals: '', baseline: '', final_evaluation: '', status: 'active',
  });
  const [plans, setPlans] = useState<StudioPlanRow[]>([]);
  const home = useHomeExercises(business);
  const { people, gs } = useNames(business);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => { studioPlans(business.id).then(setPlans).catch(() => undefined); }, [business.id]);
  useEffect(() => {
    if (id) program(id).then((r) => (r ? setP(r) : setError(tx('studio.coach.Programs.15')))).catch((e) => setError(friendly(e)));
  }, [id]);
  if (!p) return <>{error ? <ErrorLine text={error} /> : <Loading />}</>;
  const set = (x: Partial<Draft>) => { setP({ ...p, ...x }); setSaved(''); };
  const toggle = (k: 'plan_ids' | 'home_exercise_ids', v: string) =>
    set({ [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v].slice(0, 30) } as Partial<Draft>);
  const weeks = p.end_on >= p.start_on ? programWeeks(p) : 0;
  const forValue = p.player_id ? `p:${p.player_id}` : p.group_id ? `g:${p.group_id}` : '';

  const save = async () => {
    setError('');
    if (p.title.trim().length < 2) return setError(tx('studio.coach.Programs.16'));
    if (p.end_on < p.start_on) return setError(tx('studio.coach.Programs.17'));
    setBusy(true);
    try {
      const { progress: _progress, ...draft } = p as Draft & { progress?: unknown; id?: string; business_id?: string; updated_at?: string };
      delete (draft as { id?: string }).id; delete (draft as { business_id?: string }).business_id; delete (draft as { updated_at?: string }).updated_at;
      const nid = await saveProgram(id, business.id, { ...draft, title: draft.title.trim() });
      if (!id) window.location.hash = `${BASE}/${nid}`;
      else setSaved(tx('studio.coach.Programs.18'));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <a href={`#${BASE}`} className="st-mut" style={{ justifySelf: 'start' }}>{tx('studio.coach.Programs.19')}</a>
      <section className="st-card st-form" style={{ display: 'grid', gap: 10 }}>
        <label>{tx('studio.coach.Programs.20')}<input maxLength={80} value={p.title} placeholder={tx('studio.coach.Programs.21')} onChange={(e) => set({ title: e.target.value })} /></label>
        <label>{tx('studio.coach.Programs.22')}<input maxLength={300} value={p.goal} placeholder={tx('studio.coach.Programs.23')} onChange={(e) => set({ goal: e.target.value })} /></label>
        <label>{tx('studio.coach.Programs.24')}
          <select value={forValue} onChange={(e) => {
            const v = e.target.value;
            set({ player_id: v.startsWith('p:') ? v.slice(2) : null, group_id: v.startsWith('g:') ? v.slice(2) : null });
          }}>
            <option value="">{tx('studio.coach.Programs.25')}</option>
            {people.length > 0 && <optgroup label={tx('studio.coach.Programs.26')}>{people.map((t) => <option key={t.player_id} value={`p:${t.player_id}`}>{`${t.first_name} ${t.last_name}`.trim()}</option>)}</optgroup>}
            {gs.length > 0 && <optgroup label={tx('studio.coach.Programs.27')}>{gs.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.name}</option>)}</optgroup>}
          </select>
        </label>
        <div className="st-grid2">
          <label>{tx('studio.coach.Programs.28')}<input type="date" value={p.start_on} onChange={(e) => set({ start_on: e.target.value })} /></label>
          <label>{tx('studio.coach.Programs.29')}<input type="date" value={p.end_on} min={p.start_on} onChange={(e) => set({ end_on: e.target.value })} /></label>
          <label>{tx('studio.coach.Programs.4')}<input inputMode="numeric" value={p.sessions_per_week}
            onChange={(e) => set({ sessions_per_week: Math.min(14, Math.max(1, Math.round(Number(e.target.value) || 1))) })} /></label>
          <label>{tx('studio.coach.Programs.30')}
            <select value={p.status} onChange={(e) => set({ status: e.target.value as ProgramStatus })}>
              <option value="active">{tx('studio.coach.Programs.0')}</option><option value="done">{tx('studio.coach.Programs.1')}</option><option value="archived">{tx('studio.coach.Programs.31')}</option>
            </select>
          </label>
        </div>
        <small className="st-mut">{weeks ? tx('studio.coach.Programs.32', { v0: weeks, v1: weeks * p.sessions_per_week }) : tx('studio.coach.Programs.33')}</small>
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }}>
        <h2 style={{ margin: 0 }}>{tx('studio.coach.Programs.34')}</h2>
        {plans.length === 0 ? <span className="st-mut">{tx('studio.coach.Programs.35')}{' '}<a href="#studio/coach/plans/new">{tx('studio.coach.Programs.36')}</a></span> : (
          <div className="st-chips" role="group" aria-label={tx('studio.coach.Programs.37')}>
            {plans.map((x) => { const on = p.plan_ids.includes(x.id); return (
              <button key={x.id} type="button" aria-pressed={on} className={on ? 'st-chip on' : 'st-chip'} onClick={() => toggle('plan_ids', x.id)}>{x.title} · {x.total_min}{' '}{tx('studio.coach.Programs.38')}</button>
            ); })}
          </div>
        )}
        <h2 style={{ margin: '6px 0 0' }}>{tx('studio.coach.Programs.39')}</h2>
        {!home ? <Loading /> : home.length === 0 ? <span className="st-mut">{tx('studio.coach.Programs.40')}</span> : (
          <div className="st-chips" role="group" aria-label={tx('studio.coach.Programs.41')}>
            {home.map((x) => { const on = p.home_exercise_ids.includes(x.id); return (
              <button key={x.id} type="button" aria-pressed={on} className={on ? 'st-chip on' : 'st-chip'} onClick={() => toggle('home_exercise_ids', x.id)}>{x.title}</button>
            ); })}
          </div>
        )}
        {p.player_id && p.home_exercise_ids.length > 0 && id && (
          <a className="st-link" href={`#studio/coach/trainees/${p.player_id}`}>{tx('studio.coach.Programs.42')}</a>
        )}
      </section>

      <section className="st-card st-form" style={{ display: 'grid', gap: 10 }}>
        <label>{tx('studio.coach.Programs.43')}<textarea rows={3} maxLength={1000} value={p.goals} placeholder={tx('studio.coach.Programs.44')} onChange={(e) => set({ goals: e.target.value })} /></label>
        <label>{tx('studio.coach.Programs.45')}<textarea rows={3} maxLength={1000} value={p.baseline} placeholder={tx('studio.coach.Programs.46')} onChange={(e) => set({ baseline: e.target.value })} /></label>
        {id && <label>{tx('studio.coach.Programs.47')}<textarea rows={3} maxLength={2000} value={p.final_evaluation} onChange={(e) => set({ final_evaluation: e.target.value })} /></label>}
        <small className="st-mut">{tx('studio.coach.Programs.48')}</small>
      </section>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button type="button" className="st-btn" disabled={busy} onClick={save}>{busy ? tx('studio.coach.Programs.49') : id ? tx('studio.coach.Programs.50') : tx('studio.coach.Programs.51')}</button>
        {saved && <span className="st-mut" role="status">{saved}</span>}
      </div>

      {id && (
        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0 }}>{tx('studio.coach.Programs.52')}</h2>
          {(p.progress ?? []).length === 0 ? <span className="st-mut">{tx('studio.coach.Programs.53')}</span>
            : [...(p.progress ?? [])].reverse().map((x, i) => <div key={i} className="st-row"><span className="st-mut" style={{ width: 70 }}>{day(x.on)}</span><span className="grow">{x.text}</span></div>)}
          <div className="st-form" style={{ display: 'flex', gap: 8 }}>
            <input className="grow" aria-label={tx('studio.coach.Programs.54')} maxLength={500} placeholder={tx('studio.coach.Programs.55')} value={note} onChange={(e) => setNote(e.target.value)} />
            <button type="button" className="st-btn line" disabled={!note.trim()} onClick={async () => {
              try {
                await programProgress(id, note.trim());
                setP({ ...p, progress: [...(p.progress ?? []), { on: iso(new Date()), text: note.trim() }] });
                setNote('');
              } catch (e) { setError(friendly(e)); }
            }}>{tx('studio.coach.Programs.56')}</button>
          </div>
        </section>
      )}
    </>
  );
}

/** Trainee card: the trainee's programs. */
export function TraineePrograms({ business, playerId }: { business: Business; playerId: string }) {
  const [rows, setRows] = useState<Program[] | null | undefined>(undefined);
  useEffect(() => { programs(business.id, playerId).then(setRows); }, [business.id, playerId]);
  if (rows === null) return null;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 className="grow" style={{ margin: 0 }}>{tx('studio.coach.Programs.57')}</h2>
        <a className="st-btn line" style={{ minHeight: 36 }} href={`#${BASE}/new/${playerId}`}><Icon name="plus" size={14} />{' '}{tx('studio.coach.Programs.58')}</a>
      </div>
      {rows === undefined ? <Loading /> : rows.length === 0 ? <span className="st-mut">{tx('studio.coach.Programs.59')}</span> : rows.map((p) => (
        <a key={p.id} className="st-row" href={`#${BASE}/${p.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="grow"><b>{p.title}</b><br /><span className="st-mut">{statusLabel[p.status]}{' '}{tx('studio.coach.Programs.60')}{' '}{weekNow(p) || '—'}{' '}{tx('studio.coach.Programs.61')}{' '}{programWeeks(p)}</span></span>
          <Icon name="chevron" size={16} />
        </a>
      ))}
    </section>
  );
}
