import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import {
  addDev, devFor, endRelationship, fmtDay, roster, tasksFor, traineeHistory,
  type Business, type DevEntry, type DevKind, type HomeTask, type Trainee,
  setGoalAchieved,
} from '../data';
import { DevList, MeasurementCharts } from '../Progress';
import { FamilyLinkCard, TraineeDetailsCard } from './TraineeDetails';
import { AccountCard } from './Account';
import { Empty, ErrorLine, Jersey, Loading } from '../ui';
import { CoachBodyCard } from '../family/Body';
import { CoachHealthCard } from '../family/Health';
import { CoachTaskRow, HomeTaskForm } from './Homework';
import { TraineePrograms } from './Programs';
import { sportMeasures, sportFocus } from '../../lib/coachSports';
import { tx } from '../../i18n';

type Tab = 'overview' | 'dev' | 'tasks';
const attLabel: Record<string, string> = { pending: tx('studio.coach.TraineeCard.0'), present: tx('studio.coach.TraineeCard.1'), late: tx('studio.coach.TraineeCard.2'), absent: tx('studio.coach.TraineeCard.3') };

export function TraineeCard({ business, playerId }: { business: Business; playerId: string }) {
  const [t, setT] = useState<Trainee | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('overview');
  const [dev, setDev] = useState<DevEntry[] | null>(null);
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [hist, setHist] = useState<Awaited<ReturnType<typeof traineeHistory>> | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    devFor(playerId, business.id).then(setDev).catch(() => setError(tx('studio.coach.TraineeCard.4')));
    tasksFor(playerId, business.id).then(setTasks).catch(() => setError(tx('studio.coach.TraineeCard.5')));
  }, [playerId, business.id]);
  useEffect(() => {
    roster(business.id).then((r) => setT(r.find((x) => x.player_id === playerId) ?? null)).catch(() => setError(tx('studio.coach.TraineeCard.6')));
    traineeHistory(business.id, playerId).then(setHist).catch(() => undefined);
    load();
  }, [business.id, playerId, load]);

  if (t === undefined) return <Loading />;
  if (t === null) return <Empty>{tx('studio.coach.TraineeCard.7')}{' '}<a href="#studio/coach/trainees">{tx('studio.coach.TraineeCard.8')}</a></Empty>;
  const past = (hist ?? []).filter((h) => h.booking.status === 'booked' && new Date(h.session.starts_at) < new Date());
  const came = past.filter((h) => h.booking.attendance === 'present' || h.booking.attendance === 'late').length;
  const marked = past.filter((h) => h.booking.attendance !== 'pending').length;
  const name = `${t.first_name} ${t.last_name}`.trim();

  return (
    <>
      <section className="st-card hero" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Jersey lg number={t?.shirt_number} name={name} />
        <div className="grow">
          <div className="st-big">{name}</div>
          <small>{business.name}</small>
        </div>
        <a className="st-btn line" style={{ minHeight: 40, padding: '0 12px', whiteSpace: 'nowrap' }} href={`#studio/coach/messages/${playerId}`} aria-label={tx('studio.coach.TraineeCard.9', { v0: name })}><Icon name="chat" size={16} />{' '}{tx('studio.coach.TraineeCard.10')}</a>
        <a href="#studio/coach/trainees" style={{ color: '#b8bee3' }}>{tx('studio.coach.TraineeCard.8')}</a>
      </section>
      <div className="st-seg" role="tablist">
        {([['overview', tx('studio.coach.TraineeCard.11')], ['dev', tx('studio.coach.TraineeCard.12')], ['tasks', tx('studio.coach.TraineeCard.13')]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <ErrorLine text={error} />
      {tab === 'overview' && (
        <>
          <div className="st-kpis">
            <div className="st-kpi"><small>{tx('studio.coach.TraineeCard.14')}</small><b>{marked ? `${Math.round((came / marked) * 100)}%` : '—'}</b><small>{came}/{marked}{' '}{tx('studio.coach.TraineeCard.15')}</small></div>
            <div className="st-kpi"><small>{tx('studio.coach.TraineeCard.16')}</small><b>{(hist ?? []).filter((h) => h.booking.status === 'booked' && new Date(h.session.starts_at) >= new Date()).length}</b></div>
            <div className="st-kpi"><small>{tx('studio.coach.TraineeCard.17')}</small><b>{dev?.filter((d) => d.kind === 'goal').length ?? '—'}</b></div>
          </div>
          <TraineePrograms business={business} playerId={playerId} />
          <AccountCard business={business} playerId={playerId} firstName={t.first_name} />
          <CoachHealthCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <TraineeDetailsCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <FamilyLinkCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <section className="st-card">
            <h2>{tx('studio.coach.TraineeCard.18')}</h2>
            {!hist ? <Loading /> : hist.length === 0 ? <Empty>{tx('studio.coach.TraineeCard.19')}</Empty> : hist.slice(0, 8).map((h) => (
              <div key={h.session.id} className="st-row">
                <span className="grow">{h.session.title}<br /><span className="st-mut">{fmtDay(h.session.starts_at)}</span></span>
                <span className={h.booking.status === 'cancelled' ? 'st-tag amber' : h.booking.attendance === 'absent' ? 'st-tag red' : 'st-tag'}>
                  {h.booking.status === 'cancelled' ? tx('studio.coach.TraineeCard.20') : attLabel[h.booking.attendance]}
                </span>
              </div>
            ))}
          </section>
          <EndRelationship business={business} name={t.first_name} playerId={playerId} />
        </>
      )}
      {tab === 'dev' && (
        <>
          <AddDev business={business} playerId={playerId} onAdded={(e) => setDev((o) => [e, ...(o ?? [])])} />
          <section className="st-card"><h2>{tx('studio.coach.TraineeCard.21')}</h2>{dev ? <MeasurementCharts entries={dev} /> : <Loading />}</section>
          <CoachBodyCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <section className="st-card"><h2>{tx('studio.coach.TraineeCard.22')}</h2>{dev ? <DevList entries={dev} kinds={['goal', 'strength', 'improvement', 'feedback']} onAchieve={async (e) => {
            const on = !e.achieved_at;
            setDev((o) => o && o.map((x) => (x.id === e.id ? { ...x, achieved_at: on ? new Date().toISOString() : null } : x)));
            try { await setGoalAchieved(e.id, on); } catch { setError(tx('studio.coach.TraineeCard.23')); load(); }
          }} /> : <Loading />}</section>
        </>
      )}
      {tab === 'tasks' && (
        <>
          <HomeTaskForm key={tasks?.length ?? 0} business={business} playerId={playerId} onDone={load} />
          <section className="st-card">
            <h2>{tx('studio.coach.TraineeCard.24')}</h2>
            {!tasks ? <Loading /> : tasks.length === 0 ? <Empty>{tx('studio.coach.TraineeCard.25')}</Empty> : tasks.map((k) => (
              <CoachTaskRow key={k.id} business={business} t={k} onChanged={load} />
            ))}
          </section>
        </>
      )}
    </>
  );
}

function AddDev({ business, playerId, onAdded }: { business: Business; playerId: string; onAdded: (e: DevEntry) => void }) {
  const [kind, setKind] = useState<DevKind>('measurement');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [staff, setStaff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const presets = sportMeasures(business.sport);
  const focus = sportFocus(business.sport);
  return (
    <section className="st-card">
      <h2>{tx('studio.coach.TraineeCard.26')}</h2>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const v = Number(value);
        if (!title.trim() || (kind === 'measurement' && (!value.trim() || !Number.isFinite(v) || !unit.trim()))) {
          setError(kind === 'measurement' ? tx('studio.coach.TraineeCard.27') : tx('studio.coach.TraineeCard.28'));
          return;
        }
        setBusy(true);
        try {
          onAdded(await addDev({ business_id: business.id, player_id: playerId, kind, title: title.trim(), notes: notes.trim(),
            measured_value: kind === 'measurement' ? v : null, unit: kind === 'measurement' ? unit.trim() : null, visibility: staff ? 'staff' : 'family' }));
          setTitle('');
          setValue('');
          setNotes('');
        } catch {
          setError(tx('studio.coach.TraineeCard.23'));
        } finally {
          setBusy(false);
        }
      }}>
        <div className="st-seg">
          {(['measurement', 'goal', 'feedback', 'strength', 'improvement'] as DevKind[]).map((k) => (
            <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {{ measurement: tx('studio.coach.TraineeCard.29'), goal: tx('studio.coach.TraineeCard.30'), feedback: tx('studio.coach.TraineeCard.31'), strength: tx('studio.coach.TraineeCard.32'), improvement: tx('studio.coach.TraineeCard.33') }[k]}
            </button>
          ))}
        </div>
        <label>{kind === 'measurement' ? tx('studio.coach.TraineeCard.34') : tx('studio.coach.TraineeCard.35')}
          <input list={kind === 'measurement' ? 'st-measures' : 'st-focus'} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <datalist id="st-measures">{presets.map((p) => <option key={p.title} value={p.title} />)}</datalist>
        <datalist id="st-focus">{focus.map((p) => <option key={p} value={p} />)}</datalist>
        {kind === 'measurement' && (
          <div className="st-chips" role="group" aria-label={tx('studio.coach.TraineeCard.36')}>
            {presets.map((p) => (
              <button key={p.title} type="button" className={title === p.title ? 'st-chip on' : 'st-chip'} onClick={() => { setTitle(p.title); setUnit(p.unit); }}>{p.title}</button>
            ))}
          </div>
        )}
        {kind !== 'measurement' && kind !== 'feedback' && (
          <div className="st-chips" role="group" aria-label={tx('studio.coach.TraineeCard.37')}>
            {focus.map((p) => <button key={p} type="button" className={title === p ? 'st-chip on' : 'st-chip'} onClick={() => setTitle(p)}>{p}</button>)}
          </div>
        )}
        {kind === 'measurement' && (
          <div className="st-grid2">
            <label>{tx('studio.coach.TraineeCard.38')}<input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></label>
            <label>{tx('studio.coach.TraineeCard.39')}<input list="st-units" maxLength={20} placeholder={tx('studio.coach.TraineeCard.40')} value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
            <datalist id="st-units"><option value={tx('studio.coach.TraineeCard.40')} /><option value={tx('studio.coach.TraineeCard.41')} /><option value={tx('studio.coach.TraineeCard.42')} /><option value={tx('studio.coach.TraineeCard.43')} /></datalist>
          </div>
        )}
        <label>{tx('studio.coach.TraineeCard.44')}<textarea rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--st-ink)' }}>
          <input type="checkbox" checked={staff} onChange={(e) => setStaff(e.target.checked)} style={{ width: 20, height: 20 }} />
          {tx('studio.coach.TraineeCard.45')}
        </label>
        <p className="st-mut" style={{ margin: 0 }}>{tx('studio.coach.TraineeCard.46')}</p>
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.TraineeCard.47') : tx('studio.coach.TraineeCard.48')}</button>
        <ErrorLine text={error} />
      </form>
    </section>
  );
}

function EndRelationship({ business, playerId, name }: { business: Business; playerId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!open) return <button type="button" className="st-btn plain" onClick={() => setOpen(true)}>{tx('studio.coach.TraineeCard.49')}{' '}{name}</button>;
  return (
    <section className="st-card">
      <h2>{tx('studio.coach.TraineeCard.49')}{' '}{name}</h2>
      <p className="st-mut">{tx('studio.coach.TraineeCard.50')}{' '}{name}{' '}{tx('studio.coach.TraineeCard.51')}</p>
      <div className="st-form">
        <label>{tx('studio.coach.TraineeCard.52')}<input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <div className="st-actions">
          <button type="button" className="st-btn" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await endRelationship(business.id, playerId, reason.trim());
              window.location.hash = 'studio/coach/trainees';
            } catch {
              setError(tx('studio.coach.TraineeCard.53'));
              setBusy(false);
            }
          }}>{tx('studio.coach.TraineeCard.54')}</button>
          <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>{tx('studio.coach.TraineeCard.55')}</button>
        </div>
        <ErrorLine text={error} />
      </div>
    </section>
  );
}
