import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import {
  addDev, addTask, devFor, endRelationship, fmtDay, roster, tasksFor, traineeHistory,
  type Business, type DevEntry, type DevKind, type HomeTask, type Trainee,
  setGoalAchieved,
} from '../data';
import { DevList, MeasurementCharts } from '../Progress';
import { FamilyLinkCard, TraineeDetailsCard } from './TraineeDetails';
import { AccountCard } from './Account';
import { Empty, ErrorLine, Jersey, Loading } from '../ui';
import { CoachBodyCard } from '../family/Body';
import { CoachHealthCard } from '../family/Health';

type Tab = 'overview' | 'dev' | 'tasks';
const attLabel: Record<string, string> = { pending: 'לא סומן', present: 'הגיע', late: 'איחר', absent: 'לא הגיע' };

export function TraineeCard({ business, playerId }: { business: Business; playerId: string }) {
  const [t, setT] = useState<Trainee | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('overview');
  const [dev, setDev] = useState<DevEntry[] | null>(null);
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [hist, setHist] = useState<Awaited<ReturnType<typeof traineeHistory>> | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    devFor(playerId, business.id).then(setDev).catch(() => setError('טעינת ההתפתחות נכשלה'));
    tasksFor(playerId, business.id).then(setTasks).catch(() => setError('טעינת המשימות נכשלה'));
  }, [playerId, business.id]);
  useEffect(() => {
    roster(business.id).then((r) => setT(r.find((x) => x.player_id === playerId) ?? null)).catch(() => setError('טעינה נכשלה'));
    traineeHistory(business.id, playerId).then(setHist).catch(() => undefined);
    load();
  }, [business.id, playerId, load]);

  if (t === undefined) return <Loading />;
  if (t === null) return <Empty>המתאמן לא נמצא ברשימה הפעילה. <a href="#studio/coach/trainees">חזרה</a></Empty>;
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
        <a className="st-btn line" style={{ minHeight: 40, padding: '0 12px', whiteSpace: 'nowrap' }} href={`#studio/coach/messages/${playerId}`} aria-label={`הודעה ל${name}`}><Icon name="chat" size={16} /> הודעה</a>
        <a href="#studio/coach/trainees" style={{ color: '#b8bee3' }}>חזרה</a>
      </section>
      <div className="st-seg" role="tablist">
        {([['overview', 'סקירה'], ['dev', 'התפתחות'], ['tasks', 'תרגול בבית']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <ErrorLine text={error} />
      {tab === 'overview' && (
        <>
          <div className="st-kpis">
            <div className="st-kpi"><small>התמדה</small><b>{marked ? `${Math.round((came / marked) * 100)}%` : '—'}</b><small>{came}/{marked} אימונים מסומנים</small></div>
            <div className="st-kpi"><small>אימונים קרובים</small><b>{(hist ?? []).filter((h) => h.booking.status === 'booked' && new Date(h.session.starts_at) >= new Date()).length}</b></div>
            <div className="st-kpi"><small>יעדים</small><b>{dev?.filter((d) => d.kind === 'goal').length ?? '—'}</b></div>
          </div>
          <AccountCard business={business} playerId={playerId} firstName={t.first_name} />
          <CoachHealthCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <TraineeDetailsCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <FamilyLinkCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <section className="st-card">
            <h2>אימונים אחרונים</h2>
            {!hist ? <Loading /> : hist.length === 0 ? <Empty>עוד לא נרשם לאימונים</Empty> : hist.slice(0, 8).map((h) => (
              <div key={h.session.id} className="st-row">
                <span className="grow">{h.session.title}<br /><span className="st-mut">{fmtDay(h.session.starts_at)}</span></span>
                <span className={h.booking.status === 'cancelled' ? 'st-tag amber' : h.booking.attendance === 'absent' ? 'st-tag red' : 'st-tag'}>
                  {h.booking.status === 'cancelled' ? 'ביטל' : attLabel[h.booking.attendance]}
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
          <section className="st-card"><h2>מדידות</h2>{dev ? <MeasurementCharts entries={dev} /> : <Loading />}</section>
          <CoachBodyCard business={business.id} playerId={playerId} firstName={t.first_name} />
          <section className="st-card"><h2>יעדים, חוזקות ומשובים</h2>{dev ? <DevList entries={dev} kinds={['goal', 'strength', 'improvement', 'feedback']} onAchieve={async (e) => {
            const on = !e.achieved_at;
            setDev((o) => o && o.map((x) => (x.id === e.id ? { ...x, achieved_at: on ? new Date().toISOString() : null } : x)));
            try { await setGoalAchieved(e.id, on); } catch { setError('השמירה נכשלה'); load(); }
          }} /> : <Loading />}</section>
        </>
      )}
      {tab === 'tasks' && (
        <>
          <AddTask business={business} playerId={playerId} onAdded={load} />
          <section className="st-card">
            <h2>משימות</h2>
            {!tasks ? <Loading /> : tasks.length === 0 ? <Empty>אין משימות</Empty> : tasks.map((k) => (
              <div key={k.id} className="st-row">
                <span className="grow"><b>{k.title}</b>{k.repetitions && <span className="st-mut"> · {k.repetitions}</span>}<br /><span className="st-mut">עד {new Date(k.due_date).toLocaleDateString('he-IL')}</span></span>
                <span className={k.done ? 'st-tag green' : 'st-tag'}>{k.done ? 'בוצע' : 'פתוח'}</span>
              </div>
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
  const presets = ['ספרינט 10 מ׳', 'ספרינט 20 מ׳', 'ספרינט 30 מ׳', 'קפיצה לרוחק', 'זריזות 5-10-5', 'ג׳אגלינג'];
  return (
    <section className="st-card">
      <h2>רשומה חדשה</h2>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const v = Number(value);
        if (!title.trim() || (kind === 'measurement' && (!value.trim() || !Number.isFinite(v) || !unit.trim()))) {
          setError(kind === 'measurement' ? 'למדידה צריך שם, ערך ויחידה' : 'צריך כותרת');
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
          setError('השמירה נכשלה');
        } finally {
          setBusy(false);
        }
      }}>
        <div className="st-seg">
          {(['measurement', 'goal', 'feedback', 'strength', 'improvement'] as DevKind[]).map((k) => (
            <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {{ measurement: 'מדידה', goal: 'יעד', feedback: 'משוב', strength: 'חוזקה', improvement: 'לשיפור' }[k]}
            </button>
          ))}
        </div>
        <label>{kind === 'measurement' ? 'מה נמדד' : 'כותרת'}
          <input list={kind === 'measurement' ? 'st-measures' : undefined} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <datalist id="st-measures">{presets.map((p) => <option key={p} value={p} />)}</datalist>
        {kind === 'measurement' && (
          <div className="st-grid2">
            <label>ערך<input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></label>
            <label>יחידה<input list="st-units" maxLength={20} placeholder="שנ׳" value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
            <datalist id="st-units"><option value="שנ׳" /><option value="ס״מ" /><option value="מ׳" /><option value="חזרות" /></datalist>
          </div>
        )}
        <label>פירוט (לא חובה)<textarea rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--st-ink)' }}>
          <input type="checkbox" checked={staff} onChange={(e) => setStaff(e.target.checked)} style={{ width: 20, height: 20 }} />
          הערה פנימית (ההורים לא יראו)
        </label>
        <p className="st-mut" style={{ margin: 0 }}>בלי ציונים. מודדים ביצוע, והילד מושווה רק לעצמו. לא רושמים כאן משקל או BMI.</p>
        <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        <ErrorLine text={error} />
      </form>
    </section>
  );
}

function AddTask({ business, playerId, onAdded }: { business: Business; playerId: string; onAdded: () => void }) {
  const [title, setTitle] = useState('');
  const [reps, setReps] = useState('');
  const [instructions, setInstructions] = useState('');
  const [due, setDue] = useState(new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="st-card">
      <h2>משימת תרגול לבית</h2>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        setBusy(true);
        setError('');
        try {
          await addTask({ business_id: business.id, player_id: playerId, title: title.trim(), repetitions: reps.trim(), instructions: instructions.trim(), due_date: due });
          setTitle('');
          setReps('');
          setInstructions('');
          onAdded();
        } catch {
          setError('השמירה נכשלה');
        } finally {
          setBusy(false);
        }
      }}>
        <label>תרגיל<input maxLength={120} placeholder="נגיעות ברגל חלשה" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="st-grid2">
          <label>חזרות<input maxLength={60} placeholder="3×20" value={reps} onChange={(e) => setReps(e.target.value)} /></label>
          <label>עד תאריך<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        <label>הסבר<textarea rows={2} maxLength={3000} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></label>
        <button className="st-btn" disabled={busy || !title.trim()}>הוספה</button>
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
  if (!open) return <button type="button" className="st-btn plain" onClick={() => setOpen(true)}>סיום עבודה עם {name}</button>;
  return (
    <section className="st-card">
      <h2>סיום עבודה עם {name}</h2>
      <p className="st-mut">ההיסטוריה נשמרת בתיק של {name} אצל המשפחה. הרשמות עתידיות יבוטלו, ולא תוכל/י לראות יותר את התיק.</p>
      <div className="st-form">
        <label>סיבה (לא חובה)<input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <div className="st-actions">
          <button type="button" className="st-btn" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await endRelationship(business.id, playerId, reason.trim());
              window.location.hash = 'studio/coach/trainees';
            } catch {
              setError('הפעולה נכשלה');
              setBusy(false);
            }
          }}>אישור</button>
          <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>ביטול</button>
        </div>
        <ErrorLine text={error} />
      </div>
    </section>
  );
}
