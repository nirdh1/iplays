import { venueText } from '../lib/venueLink';
import { useEffect, useRef, useState } from 'react';
import { friendlyError, type MyTeam } from '../lib/api';
import { addDays, sessionDate, todayYmd, type TrainingSession } from '../lib/coachApi';
import { AttendanceCard } from './CalendarScreen';
import { dayLabel, sessionsBetween, timeLabel } from './data';
import { AnimatedPitch } from './pitch/AnimatedPitch';
import { parseDiagram } from './pitch/model';
import { getAssignment, getReport, submitReport, type Assignment, type BlockStatus, type TrainingReport } from './plans/api';
import { clock, stationFor, stationPhase } from './plans/timer';
import { ErrorNote, Loading, NoData, SourceTag } from './StateView';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

type SnapBlock = Assignment['snapshot']['blocks'][number] & { minutes?: number };

/** #os/day (today's training, or the next one) and #os/day/<sessionId> */
export function TrainingDayScreen({ team, sessionId }: { team: MyTeam; sessionId?: string }) {
  const [sessions, setSessions] = useState<TrainingSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    sessionsBetween(team.id, addDays(todayYmd(), -7), addDays(todayYmd(), 7))
      .then((l) => setSessions(l.filter((s) => !s.canceled)))
      .catch((e) => setError(friendlyError(e)));
  }, [team.id]);
  if (error) return <ErrorNote message={error} />;
  if (!sessions) return <Loading />;
  const today = sessions.filter((s) => sessionDate(s) === todayYmd());
  const chosen =
    sessions.find((s) => s.id === sessionId) ?? today[0] ?? sessions.find((s) => new Date(s.starts_at).getTime() > Date.now());
  const recent = sessions.filter((s) => new Date(s.starts_at).getTime() <= Date.now() + 3600_000).slice(-4).reverse();
  if (!chosen) return <NoData>{tx('os.TrainingDayScreen.0')}</NoData>;
  return (
    <div className="os-stack">
      {recent.length > 1 && (
        <nav className="os-row os-row--start os-small" aria-label={tx('os.TrainingDayScreen.1')}>
          <span className="os-muted">{tx('os.TrainingDayScreen.2')}</span>
          {recent.map((s) => (
            <a key={s.id} className={`os-chip${s.id === chosen.id ? ' os-chip--done' : ''}`} href={`#os/day/${s.id}`}>
              {dayLabel(s.starts_at)} {timeLabel(s.starts_at)}
            </a>
          ))}
        </nav>
      )}
      <DayBody key={chosen.id} s={chosen} />
    </div>
  );
}

function DayBody({ s }: { s: TrainingSession }) {
  const [a, setA] = useState<Assignment | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getAssignment(s.id).then(setA).catch((e) => setError(friendlyError(e)));
  }, [s.id]);
  const started = new Date(s.starts_at).getTime() <= Date.now() + 3600_000;
  const blocks = ((a?.snapshot.blocks ?? []) as SnapBlock[]);
  return (
    <>
      <section className="os-card">
        <div className="os-card__head">
          <h2>
            {s.title} · {dayLabel(s.starts_at)} · {timeLabel(s.starts_at)}
          </h2>
          <a className="os-back" href={`#os/calendar/${s.id}`}>
            {tx('os.TrainingDayScreen.3')}
          </a>
        </div>
        <p className="os-muted">
          {s.duration_min}{' '}{tx('os.TrainingDayScreen.4')}{s.location ? ` · ${venueText(s.location)}` : ''}
          {a ? tx('os.TrainingDayScreen.5', { v0: a.snapshot.title, v1: a.snapshot.total_min }) : ''}
        </p>
        {a?.snapshot.goal && <p>{tx('os.TrainingDayScreen.6')}{' '}{a.snapshot.goal}</p>}
      </section>
      {error && <ErrorNote message={error} />}
      {a === undefined && !error ? (
        <Loading />
      ) : a ? (
        <Runner sessionId={s.id} blocks={blocks} />
      ) : (
        <section className="os-card">
          <p className="os-muted">{tx('os.TrainingDayScreen.7')}</p>
          <a className="os-btn os-btn--ghost" href="#os/plans">
            {tx('os.TrainingDayScreen.8')}
          </a>
        </section>
      )}
      {started ? <AttendanceCard session={s} /> : <NoData>{tx('os.TrainingDayScreen.9')}</NoData>}
      {!started ? <NoData>{tx('os.TrainingDayScreen.10')}</NoData> : a !== undefined && <ReportCard sessionId={s.id} blocks={blocks} />}
    </>
  );
}

interface RunState {
  index: number;
  elapsed: number; // seconds in the current block, while paused
  runningSince: number | null; // epoch ms
}
const key = (id: string) => `iplays.os.day.${id}`;
function loadRun(id: string): RunState {
  try {
    const r = JSON.parse(localStorage.getItem(key(id)) ?? '');
    if (typeof r.index === 'number') return r;
  } catch {
    /* no saved timer */
  }
  return { index: 0, elapsed: 0, runningSince: null };
}
function saveRun(id: string, r: RunState) {
  try {
    localStorage.setItem(key(id), JSON.stringify(r));
  } catch {
    /* storage unavailable: the timer lasts for this visit */
  }
}

function Runner({ sessionId, blocks }: { sessionId: string; blocks: SnapBlock[] }) {
  const [run, setRun] = useState<RunState>(() => loadRun(sessionId));
  const [, tick] = useState(0);
  const beeped = useRef<string>('');
  useEffect(() => saveRun(sessionId, run), [sessionId, run]);
  useEffect(() => {
    if (!run.runningSince) return;
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, [run.runningSince]);

  if (!blocks.length) return <NoData>{tx('os.TrainingDayScreen.11')}</NoData>;
  const idx = Math.min(run.index, blocks.length - 1);
  const b = blocks[idx];
  const elapsed = run.elapsed + (run.runningSince ? (Date.now() - run.runningSince) / 1000 : 0);
  const minutes = b.minutes ?? (b.kind === 'stations' ? (b.rounds ?? 1) * (b.station_min ?? 0) + Math.max((b.rounds ?? 1) - 1, 0) * (b.transition_min ?? 0) : b.duration_min ?? 0);
  const phase = b.kind === 'stations' ? stationPhase(elapsed, b.rounds ?? 1, b.station_min ?? 1, b.transition_min ?? 0) : null;
  const remaining = phase ? phase.remainingSec : minutes * 60 - elapsed;
  const over = !phase && remaining < 0;
  const phaseKey = phase ? `${idx}-${phase.round}-${phase.transition}` : `${idx}-${over}`;
  if (run.runningSince && phaseKey !== beeped.current) {
    if (beeped.current && 'vibrate' in navigator) navigator.vibrate?.(300);
    beeped.current = phaseKey;
  }

  const toggle = () =>
    setRun((r) => (r.runningSince ? { ...r, elapsed: r.elapsed + (Date.now() - r.runningSince) / 1000, runningSince: null } : { ...r, runningSince: Date.now() }));
  const go = (to: number) => setRun((r) => ({ index: Math.max(0, Math.min(blocks.length - 1, to)), elapsed: 0, runningSince: r.runningSince ? Date.now() : null }));
  const ex = b.kind === 'exercise' ? b.exercise : null;
  const n = b.stations?.length ?? 0;

  return (
    <section className="os-card os-run" aria-live="polite">
      <div className="os-card__head">
        <h2>
          {tx('os.TrainingDayScreen.12')}{' '}{idx + 1}{' '}{tx('os.TrainingDayScreen.13')}{' '}{blocks.length}: {b.kind === 'stations' ? tx('os.TrainingDayScreen.14', { v0: b.title ? ` · ${b.title}` : '' }) : b.kind === 'break' ? b.title || tx('os.TrainingDayScreen.15') : ex?.title ?? b.title}
        </h2>
        <span className="os-chip">{minutes}{' '}{tx('os.TrainingDayScreen.4')}</span>
      </div>
      <div className={`os-run__clock${over ? ' is-over' : ''}${phase?.transition ? ' is-transition' : ''}`}>
        <strong>{over ? `+${clock(-remaining)}` : clock(remaining)}</strong>
        <span>
          {phase
            ? phase.done
              ? tx('os.TrainingDayScreen.16')
              : phase.transition
                ? tx('os.TrainingDayScreen.17', { v0: phase.round })
                : tx('os.TrainingDayScreen.18', { v0: phase.round, v1: b.rounds })
            : over
              ? tx('os.TrainingDayScreen.19')
              : tx('os.TrainingDayScreen.20')}
        </span>
      </div>
      <div className="os-row os-row--start">
        <button type="button" className="os-btn" onClick={toggle}>
          {run.runningSince ? tx('os.TrainingDayScreen.21') : elapsed > 0 ? tx('os.TrainingDayScreen.22') : tx('os.TrainingDayScreen.23')}
        </button>
        <button type="button" className="os-btn os-btn--ghost" onClick={() => go(idx - 1)} disabled={idx === 0}>
          {tx('os.TrainingDayScreen.24')}
        </button>
        <button type="button" className="os-btn os-btn--ghost" onClick={() => go(idx + 1)} disabled={idx === blocks.length - 1}>
          {tx('os.TrainingDayScreen.25')}
        </button>
        <button type="button" className="os-btn os-btn--ghost" onClick={() => setRun((r) => ({ ...r, elapsed: 0, runningSince: r.runningSince ? Date.now() : null }))}>
          {tx('os.TrainingDayScreen.26')}
        </button>
      </div>

      {b.goal && <p>{tx('os.TrainingDayScreen.27')}{' '}{b.goal}</p>}
      {ex && (
        <div className="os-block__ex">
          <AnimatedPitch preset={ex.pitch_preset} areaW={ex.area_w_m} areaL={ex.area_l_m} diagram={parseDiagram(ex.diagram)} className="os-pitch--day" />
          <div>
            {ex.coaching_points && <p className="os-pre">{ex.coaching_points}</p>}
            {ex.equipment && ex.equipment.length > 0 && <p className="os-muted os-small">{tx('os.TrainingDayScreen.28')}{' '}{ex.equipment.join(' · ')}</p>}
          </div>
        </div>
      )}
      {b.kind === 'stations' && phase && (
        <table className="os-table">
          <thead>
            <tr>
              <th>{tx('os.TrainingDayScreen.29')}</th>
              <th>{tx('os.TrainingDayScreen.30')}</th>
              <th>{tx('os.TrainingDayScreen.31')}</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.min(b.groups ?? n, n) }, (_, g) => {
              const st = b.stations[stationFor(g, phase.round, n)];
              return (
                <tr key={g}>
                  <td>{tx('os.TrainingDayScreen.29')}{' '}{g + 1}</td>
                  <td>
                    <strong>{stationFor(g, phase.round, n) + 1}.</strong> {st.exercise?.title ?? st.title}
                  </td>
                  <td>{st.responsible || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {b.kind === 'stations' && (b.groups ?? n) > n && <p className="os-muted os-small">{tx('os.TrainingDayScreen.32')}</p>}

      <ol className="os-run__steps">
        {blocks.map((x, i) => (
          <li key={i} className={i === idx ? 'is-now' : i < idx ? 'is-past' : ''}>
            <button type="button" onClick={() => go(i)}>
              {x.kind === 'stations' ? tx('os.TrainingDayScreen.14', { v0: x.title ? `: ${x.title}` : '' }) : x.kind === 'break' ? x.title || tx('os.TrainingDayScreen.15') : x.exercise?.title ?? x.title}
              <span className="os-muted os-small"> · {x.minutes ?? '—'}{' '}{tx('os.TrainingDayScreen.4')}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

const statusLabel: Record<BlockStatus, string> = { done: tx('os.TrainingDayScreen.33'), changed: tx('os.TrainingDayScreen.34'), skipped: tx('os.TrainingDayScreen.35') };

function ReportCard({ sessionId, blocks }: { sessionId: string; blocks: SnapBlock[] }) {
  const [report, setReport] = useState<TrainingReport | null | undefined>(undefined);
  const [statuses, setStatuses] = useState<BlockStatus[]>(() => blocks.map(() => 'done'));
  const [rating, setRating] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    getReport(sessionId)
      .then((r) => {
        setReport(r);
        if (r) {
          setStatuses(blocks.map((_, i) => r.blocks.find((x) => x.ord === i)?.status ?? 'done'));
          setRating(r.rating);
          setNote(r.note);
        }
      })
      .catch((e) => setError(friendlyError(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await submitReport(sessionId, { blocks: blocks.map((_, ord) => ({ ord, status: statuses[ord] ?? 'done' })), rating, note });
      setReport(await getReport(sessionId));
      setEditing(false);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (report === undefined && !error) return <Loading />;
  const showForm = !report || editing;
  return (
    <section className="os-card">
      <div className="os-card__head">
        <h2>{tx('os.TrainingDayScreen.36')}</h2>
        {report && <span className="os-chip os-chip--done">{tx('os.TrainingDayScreen.37')}{' '}{new Date(report.updated_at).toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' })}</span>}
      </div>
      {error && <ErrorNote message={error} />}
      {!showForm && report ? (
        <>
          <ul className="os-list os-list--plain">
            {blocks.map((b, i) => (
              <li key={i}>
                {b.kind === 'stations' ? tx('os.TrainingDayScreen.38') : b.kind === 'break' ? b.title || tx('os.TrainingDayScreen.15') : b.exercise?.title ?? b.title}: <strong>{statusLabel[statuses[i] ?? 'done']}</strong>
              </li>
            ))}
          </ul>
          <p>
            {report.rating ? tx('os.TrainingDayScreen.39', { v0: report.rating }) : tx('os.TrainingDayScreen.40')}
            {report.note ? ` · ${report.note}` : ''}
          </p>
          <SourceTag source="coach" />
          <button type="button" className="os-btn os-btn--ghost" onClick={() => setEditing(true)}>
            {tx('os.TrainingDayScreen.41')}
          </button>
        </>
      ) : (
        <>
          {blocks.length > 0 && (
            <ul className="os-attn">
              {blocks.map((b, i) => (
                <li key={i}>
                  <span className="os-block__num">{i + 1}</span>
                  <span className="os-attn__name">{b.kind === 'stations' ? tx('os.TrainingDayScreen.14', { v0: b.title ? `: ${b.title}` : '' }) : b.kind === 'break' ? b.title || tx('os.TrainingDayScreen.15') : b.exercise?.title ?? b.title}</span>
                  <span className="os-seg" role="group" aria-label={tx('os.TrainingDayScreen.42', { v0: i + 1 })}>
                    {(['done', 'changed', 'skipped'] as BlockStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={(statuses[i] ?? 'done') === st}
                        className={(statuses[i] ?? 'done') === st ? `is-on ${st === 'done' ? 'is-present' : st === 'changed' ? 'is-late' : 'is-absent'}` : ''}
                        onClick={() => setStatuses((s) => blocks.map((_, j) => (j === i ? st : s[j] ?? 'done')))}
                      >
                        {statusLabel[st]}
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="os-form os-form--inline">
            <div className="os-form__wide">
              <span className="os-muted os-small">{tx('os.TrainingDayScreen.43')}</span>
              <div className="os-seg" role="group" aria-label={tx('os.TrainingDayScreen.44')}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" aria-pressed={rating === n} className={rating === n ? 'is-on is-present' : ''} onClick={() => setRating(rating === n ? null : n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <label className="os-form__full">
              {tx('os.TrainingDayScreen.45')}
              <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tx('os.TrainingDayScreen.46')} />
            </label>
          </div>
          <button type="button" className="os-btn" onClick={send} disabled={busy}>
            {busy ? tx('os.TrainingDayScreen.47') : report ? tx('os.TrainingDayScreen.48') : tx('os.TrainingDayScreen.49')}
          </button>
        </>
      )}
    </section>
  );
}
