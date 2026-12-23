import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/Icon';
import { Empty, ErrorLine, Loading } from '../ui';
import {
  addDays, addTask, friendly, homeFeedback, okVideoLink, programs, reportHomeTask, roster, setTaskDone, tasksFor,
  type Business, type HomeTask, type Program, type Trainee,
} from '../data';
import { listExercises, type Exercise } from '../../os/exercisesApi';
import { Pitch } from '../../os/pitch/Pitch';
import { AnimatedPitch } from '../../os/pitch/AnimatedPitch';
import type { Diagram, PitchPreset } from '../../os/pitch/model';
import { isCoachSport } from '../../lib/coachSports';
import { inLibrary } from './Library';
import '../../os/obsidian.css';
import { intlLocale } from '../../i18n/format';

const day = (d: string) => new Date(d).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric' });
const inWeek = () => addDays(new Date(), 6).toISOString().slice(0, 10);

/** The coach's sport exercises marked safe to do alone at home. */
export function useHomeExercises(business: Business) {
  const me = useAuth().session?.user.id;
  const [rows, setRows] = useState<Exercise[] | null>(null);
  useEffect(() => {
    const sport = isCoachSport(business.sport) ? business.sport : 'football';
    listExercises().then((r) => setRows(r.filter((e) => e.home_practice && inLibrary(e, sport, me)))).catch(() => setRows([]));
  }, [business.sport, me]);
  return rows;
}

function HomePicker({ rows, onPick, onClose }: { rows: Exercise[] | null; onPick: (e: Exercise) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const shown = (rows ?? []).filter((r) => !q.trim() || r.title.includes(q.trim()));
  return (
    <div className="st-menu" role="dialog" aria-modal="true" aria-label="תרגיל לבית" onClick={onClose}>
      <div className="sheet st-pick-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b className="grow" style={{ fontSize: 17 }}>תרגיל לבית מהספרייה</b>
          <button type="button" className="st-btn plain" aria-label="סגירה" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <small className="st-mut">מוצגים רק תרגילים שסומנו כבטוחים לתרגול לבד בבית.</small>
        <input className="st-pick-q" placeholder="חיפוש" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש תרגיל לבית" />
        {!rows ? <Loading /> : shown.length === 0 ? <Empty>אין תרגילים מתאימים</Empty> : shown.map((r) => (
          <button key={r.id} type="button" className="st-row st-pick" onClick={() => onPick(r)}>
            <span className="os os-embed os-thumb" style={{ width: 72, flex: 'none' }}>
              <Pitch sport={r.sport} preset={r.pitch_preset} areaW={r.area_w_m} areaL={r.area_l_m} diagram={r.diagram} />
            </span>
            <span className="grow" style={{ display: 'grid', gap: 2, textAlign: 'start' }}>
              <b>{r.title}</b>
              <small className="st-mut">{r.duration_min} דק׳ · {r.scope === 'personal' ? 'שלי' : 'iPlays'}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A home-practice task: from a library exercise (its card is copied for the family) or free text. */
export function HomeTaskForm({ business, playerId, exerciseId, followUp, onDone, onCancel }: {
  business: Business; playerId?: string; exerciseId?: string; followUp?: HomeTask; onDone: () => void; onCancel?: () => void;
}) {
  const home = useHomeExercises(business);
  const [ex, setEx] = useState<Exercise | null>(null);
  const [picking, setPicking] = useState(false);
  const [title, setTitle] = useState(followUp ? `המשך: ${followUp.title}`.slice(0, 120) : '');
  const [reps, setReps] = useState('');
  const [instructions, setInstructions] = useState('');
  const [notes, setNotes] = useState('');
  const [due, setDue] = useState(inWeek());
  const [who, setWho] = useState<Set<string>>(new Set(playerId ? [playerId] : followUp ? [followUp.player_id] : []));
  const [list, setList] = useState<Trainee[] | null>(null);
  const [progs, setProgs] = useState<Program[]>([]);
  const [prog, setProg] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fixed = !!playerId || !!followUp;
  useEffect(() => {
    if (!fixed) roster(business.id).then(setList).catch(() => setList([]));
    programs(business.id, playerId ?? followUp?.player_id).then((r) => setProgs((r ?? []).filter((p) => p.status === 'active')));
  }, [business.id, fixed, playerId, followUp]);
  useEffect(() => {
    const want = exerciseId ?? followUp?.exercise_id;
    if (want && home && !ex) setEx(home.find((e) => e.id === want) ?? null);
  }, [exerciseId, followUp, home, ex]);

  const submit = async () => {
    setError('');
    if (!ex && title.trim().length < 2) return setError('בוחרים תרגיל מהספרייה או כותבים שם לתרגיל');
    if (who.size === 0) return setError('בוחרים לפחות מתאמן אחד');
    setBusy(true);
    try {
      for (const p of who) {
        await addTask({
          business_id: business.id, player_id: p, title: title.trim() || (ex?.title ?? ''), repetitions: reps.trim(),
          instructions: ex ? '' : instructions.trim(), due_date: due, exercise_id: ex?.id ?? null, coach_notes: notes.trim(),
          follow_up_of: followUp?.id ?? null, program_id: prog || null,
        });
      }
      onDone();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="st-card st-form" style={{ display: 'grid', gap: 10 }} aria-label="משימת תרגול לבית">
      <h2 style={{ margin: 0 }}>{followUp ? 'משימת המשך' : 'משימת תרגול לבית'}</h2>
      {ex ? (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="os os-embed os-thumb" style={{ width: 88, flex: 'none' }}>
            <Pitch sport={ex.sport} preset={ex.pitch_preset} areaW={ex.area_w_m} areaL={ex.area_l_m} diagram={ex.diagram} />
          </span>
          <span className="grow" style={{ display: 'grid' }}>
            <b>{ex.title}</b>
            <small className="st-mut">השרטוט, שלבי הביצוע והבטיחות יישלחו למשפחה עם המשימה.</small>
          </span>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => setEx(null)}>הסרה</button>
        </div>
      ) : (
        <button type="button" className="st-btn line" onClick={() => setPicking(true)}><Icon name="whistle" size={16} /> בחירה מהספרייה (בטוח לבית)</button>
      )}
      <label>{ex ? 'שם למשימה (לא חובה)' : 'או שם לתרגיל חופשי'}<input maxLength={120} placeholder={ex ? ex.title : 'נגיעות ברגל חלשה'} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="st-grid2">
        <label>חזרות (לא חובה)<input maxLength={60} placeholder={ex?.repetitions ? `${ex.repetitions}` : '3×20'} value={reps} onChange={(e) => setReps(e.target.value)} /></label>
        <label>עד תאריך<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      </div>
      {!ex && <label>הסבר<textarea rows={2} maxLength={3000} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></label>}
      <label>הערה מהמאמן (המשפחה רואה)<textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      {progs.length > 0 && (
        <label>חלק מתוכנית (לא חובה)
          <select value={prog} onChange={(e) => setProg(e.target.value)}>
            <option value="">ללא</option>
            {progs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
      )}
      {!fixed && (
        <div style={{ display: 'grid', gap: 6 }}>
          <b>למי</b>
          {!list ? <Loading /> : list.length === 0 ? <Empty>אין מתאמנים פעילים</Empty> : (
            <div className="st-chips" role="group" aria-label="מתאמנים">
              {list.map((t) => {
                const on = who.has(t.player_id);
                return (
                  <button key={t.player_id} type="button" aria-pressed={on} className={on ? 'st-chip on' : 'st-chip'} onClick={() => {
                    const n = new Set(who); if (on) n.delete(t.player_id); else n.add(t.player_id); setWho(n);
                  }}>{`${t.first_name} ${t.last_name}`.trim()}</button>
                );
              })}
            </div>
          )}
        </div>
      )}
      <ErrorLine text={error} />
      <div className="st-actions">
        <button type="button" className="st-btn" disabled={busy} onClick={submit}>{busy ? 'שולח…' : who.size > 1 ? `שליחה ל-${who.size} מתאמנים` : 'שליחה'}</button>
        {onCancel && <button type="button" className="st-btn plain" onClick={onCancel}>ביטול</button>}
      </div>
      {picking && <HomePicker rows={home} onClose={() => setPicking(false)} onPick={(e) => { setEx(e); setPicking(false); }} />}
    </section>
  );
}

/** The card of a task, as the family and the coach see it. */
function TaskBody({ t, animate }: { t: HomeTask; animate?: boolean }) {
  const dia = t.diagram as Diagram | null | undefined;
  const preset = (t.pitch_preset ?? 'custom') as PitchPreset;
  const sport = t.sport === 'basketball' ? 'basketball' : 'football';
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="st-excard__tags">
        {t.duration_min ? <span className="st-tag muted">{t.duration_min} דק׳</span> : null}
        {t.repetitions && <span className="st-tag muted">{t.repetitions}</span>}
        <span className="st-tag muted">עד {day(t.due_date)}</span>
      </div>
      {dia && (
        <div className="os os-embed">
          {animate
            ? <AnimatedPitch sport={sport} preset={preset} areaW={t.area_w_m ?? null} areaL={t.area_l_m ?? null} diagram={dia} />
            : <Pitch sport={sport} preset={preset} areaW={t.area_w_m ?? null} areaL={t.area_l_m ?? null} diagram={dia} />}
        </div>
      )}
      {t.instructions && <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{t.instructions}</p>}
      {(t.steps ?? []).length > 0 && (
        <div className="st-exrow"><b>איך עושים</b><ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 4 }}>{t.steps!.map((s, i) => <li key={i}>{s}</li>)}</ol></div>
      )}
      {t.equipment && <span><b>ציוד: </b>{t.equipment}</span>}
      {t.safety_notes && <div className="st-exrow st-safety"><b>בטיחות</b><p>{t.safety_notes}</p></div>}
      {t.coach_notes && <div className="st-exrow"><b>מהמאמן</b><p>{t.coach_notes}</p></div>}
    </div>
  );
}

function VideoLink({ url }: { url: string }) {
  if (!okVideoLink(url)) return null;
  return <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="st-link"><Icon name="external" size={14} /> סרטון שהמשפחה צירפה</a>;
}

/** Coach: one task with the family's report, feedback and a follow-up. */
export function CoachTaskRow({ business, t, name, onChanged }: { business: Business; t: HomeTask; name?: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [fb, setFb] = useState(t.coach_feedback ?? '');
  const [follow, setFollow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const late = !t.done && t.due_date < new Date().toISOString().slice(0, 10);
  return (
    <div className="st-row" style={{ display: 'grid', gap: 8 }}>
      <button type="button" className="st-plainrow" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="grow" style={{ textAlign: 'start' }}>
          <b>{t.title}</b>{name && <span className="st-mut"> · {name}</span>}<br />
          <span className="st-mut">עד {day(t.due_date)}{t.follow_up_of ? ' · המשך' : ''}</span>
        </span>
        <span className={t.done ? (t.coach_feedback ? 'st-tag' : 'st-tag gold') : late ? 'st-tag red' : 'st-tag muted'}>
          {t.done ? (t.coach_feedback ? 'בוצע · נשלח משוב' : 'בוצע · מחכה למשוב') : late ? 'באיחור' : 'פתוח'}
        </span>
      </button>
      {open && (
        <div style={{ display: 'grid', gap: 10 }}>
          <TaskBody t={t} />
          {t.done && (
            <section className="st-card" style={{ display: 'grid', gap: 8, margin: 0 }}>
              <b>מה המשפחה דיווחה</b>
              {t.comment ? <p style={{ margin: 0 }}>{t.comment}</p> : <span className="st-mut">סומן כבוצע בלי הערה.</span>}
              {t.video_url && <VideoLink url={t.video_url} />}
              <label className="st-form" style={{ display: 'grid', gap: 4 }}>משוב למשפחה
                <textarea rows={2} maxLength={500} value={fb} onChange={(e) => setFb(e.target.value)} />
              </label>
              <div className="st-actions">
                <button type="button" className="st-btn" disabled={busy || !fb.trim() || fb.trim() === (t.coach_feedback ?? '')} onClick={async () => {
                  setBusy(true); setError('');
                  try { await homeFeedback(t.id, fb.trim()); onChanged(); } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
                }}>{t.coach_feedback ? 'עדכון המשוב' : 'שליחת משוב'}</button>
                <button type="button" className="st-btn line" onClick={() => setFollow(true)}>משימת המשך</button>
              </div>
            </section>
          )}
          <ErrorLine text={error} />
          {follow && <HomeTaskForm business={business} followUp={t} onCancel={() => setFollow(false)} onDone={() => { setFollow(false); onChanged(); }} />}
        </div>
      )}
    </div>
  );
}

/** Training Center > home practice: every task, what waits for feedback first. */
export function CoachHomework({ business, param, sub }: { business: Business; param: string; sub: string }) {
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [who, setWho] = useState('');
  const [adding, setAdding] = useState(param === 'new');
  const [error, setError] = useState('');
  const load = () => tasksFor(null, business.id).then(setTasks).catch((e) => setError(friendly(e)));
  useEffect(() => {
    load();
    roster(business.id).then((r) => setNames(Object.fromEntries(r.map((t) => [t.player_id, `${t.first_name} ${t.last_name}`.trim()])))).catch(() => undefined);
  }, [business.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => (tasks ?? []).filter((t) => (!who || t.player_id === who) && names[t.player_id] !== undefined), [tasks, who, names]);
  const waiting = shown.filter((t) => t.done && !t.coach_feedback);
  const open = shown.filter((t) => !t.done);
  const closed = shown.filter((t) => t.done && t.coach_feedback);
  const group = (title: string, list: HomeTask[]) => list.length > 0 && (
    <section className="st-card"><h2>{title} <span className="st-mut">({list.length})</span></h2>
      {list.map((t) => <CoachTaskRow key={t.id} business={business} t={t} name={names[t.player_id]} onChanged={load} />)}
    </section>
  );
  return (
    <>
      <ErrorLine text={error} />
      {adding
        ? <HomeTaskForm business={business} exerciseId={sub || undefined}
            onCancel={() => { setAdding(false); window.history.replaceState(null, '', '#studio/coach/homework'); }}
            onDone={() => { setAdding(false); window.history.replaceState(null, '', '#studio/coach/homework'); load(); }} />
        : <button type="button" className="st-btn" style={{ justifySelf: 'start' }} onClick={() => setAdding(true)}><Icon name="plus" size={16} /> משימה חדשה</button>}
      {Object.keys(names).length > 1 && (
        <label className="st-form" style={{ maxWidth: 320 }}>מתאמן
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">כולם</option>
            {Object.entries(names).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </label>
      )}
      {!tasks ? <Loading /> : shown.length === 0 ? (
        <Empty>עוד אין משימות תרגול לבית. בוחרים תרגיל שמסומן "מתאים לתרגול בבית" ושולחים למתאמן אחד או לכמה.</Empty>
      ) : (
        <>
          {group('מחכים למשוב שלך', waiting)}
          {group('פתוחות', open)}
          {group('הושלמו', closed)}
        </>
      )}
    </>
  );
}

/** Family: one task, its card and the report (done, a comment, a link to their own video). */
export function FamilyTask({ t, onDone, dark }: { t: HomeTask; onDone: () => void; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState(t.comment ?? '');
  const [video, setVideo] = useState(t.video_url ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async () => {
    setError('');
    if (video.trim() && !okVideoLink(video)) return setError('קישור לסרטון: רק מיוטיוב, Vimeo, גוגל דרייב או גוגל תמונות, שמתחיל ב-https');
    setBusy(true);
    try {
      await reportHomeTask(t.id, comment.trim(), video.trim());
      onDone();
    } catch (e) {
      // before the coach-builder SQL: the plain "done" still works
      if (!comment.trim() && !video.trim() && !t.done) {
        try { await setTaskDone(t.id, true); onDone(); return; } catch { /* fall through */ }
      }
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="st-row" style={{ display: 'grid', gap: 8 }}>
      <button type="button" className="st-plainrow" aria-expanded={open} onClick={() => setOpen(!open)} style={dark ? { color: 'inherit' } : undefined}>
        <span className="grow" style={{ textAlign: 'start' }}>
          <b>{t.title}</b><br />
          <span className="st-mut">{[t.repetitions, `עד ${day(t.due_date)}`].filter(Boolean).join(' · ')}</span>
        </span>
        <span className={t.done ? 'st-tag' : 'st-tag muted'}>{t.done ? 'בוצע' : 'לביצוע'}</span>
      </button>
      {open && (
        <div style={{ display: 'grid', gap: 10 }}>
          <TaskBody t={t} animate />
          {t.coach_feedback && <div className="st-exrow"><b>משוב מהמאמן</b><p>{t.coach_feedback}</p></div>}
          <div className="st-form" style={{ display: 'grid', gap: 8 }}>
            <label>איך היה? (לא חובה)<textarea rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
            <label>קישור לסרטון שלכם (לא חובה)
              <input dir="ltr" inputMode="url" placeholder="https://youtu.be/…" maxLength={300} value={video} onChange={(e) => setVideo(e.target.value)} />
            </label>
            <small className="st-mut">אפשר לצרף קישור לסרטון שהעליתם בעצמכם (למשל כ"לא רשום" ביוטיוב או בגוגל דרייב). רק המאמן רואה אותו.</small>
            <ErrorLine text={error} />
            <button type="button" className="st-btn" disabled={busy} onClick={send}>{busy ? 'שולח…' : t.done ? 'עדכון הדיווח' : 'עשיתי'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Done tasks the coach answered in the last 14 days (the family sees the feedback next to open tasks). */
export const answered = (tasks: HomeTask[] | null) =>
  (tasks ?? []).filter((t) => t.done && t.coach_feedback && t.feedback_at && Date.now() - Date.parse(t.feedback_at) < 14 * 86400000);
