/**
 * Live match on a real team game (spec 16-17).
 *
 * - One primary reporter runs the game: starts it, ends / opens halves, reports,
 *   approves other parents' reports, ends the game and confirms the result.
 *   Others join a queue; "הפסק לדווח" offers the role to the next in line, who
 *   has 60 seconds to accept before it moves on.
 * - Any team member may report (goal, number / name, yellow / red card), even
 *   partially. It waits for the primary; only approved reports change the score.
 *   Similar reports are merged on the server. While no one holds the role, a
 *   report counts at once.
 * - The clock is computed on the server, so every phone shows the same time.
 * - Updates arrive through Supabase Realtime, with a slow poll as a fallback.
 * - If the session migration is not installed yet, this falls back to the
 *   simple one-tap reporting of PR #21.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { BottomSheet } from '../components/shell';
import { Button, Card, LiveBadge, SectionHeader, Scoreline, Tag } from '../components/ui';
import { friendlyError, type Player } from '../lib/api';
import {
  answerReporterOffer,
  claimReporter,
  clockLabel,
  finalizeResult,
  getLiveState,
  getMatchEvents,
  getPendingReports,
  joinReporterQueue,
  leaveReporterQueue,
  liveError,
  liveScore,
  matchClock,
  matchIsLive,
  matchReportable,
  releaseReporter,
  removeMatchEvent,
  reportGoal,
  reviewReport,
  setGoalScorer,
  setGoalType,
  goalTypeLabel,
  submitReport,
  subscribeMatchEvents,
  updateReport,
  type EventKind2,
  type GoalType,
  type LiveState,
  type Match,
  type MatchEvent,
  type PendingReport,
  type Side,
} from '../lib/matchApi';
import type { SportProfile } from '../lib/sports';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const errText = (e: unknown) => liveError(e) ?? friendlyError(e);
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' });
const kindWord = (k: EventKind2 | undefined, basket: boolean, points = 1) =>
  k === 'yellow' ? tx('screens.LiveMatch.0') : k === 'red' ? tx('screens.LiveMatch.1') : basket ? (points === 3 ? tx('screens.LiveMatch.2') : points === 2 ? tx('screens.LiveMatch.3') : tx('screens.LiveMatch.4')) : tx('screens.LiveMatch.5');

/** What the details sheet edits: a counted event, or a report waiting for the primary. */
type DetailsTarget = { type: 'event'; event: MatchEvent } | { type: 'report'; id: string; side: Side | null; kind: EventKind2 };

export function LiveMatch({
  match,
  teamName,
  profile,
  roster,
  me,
}: {
  match: Match;
  teamName: string;
  profile: SportProfile;
  roster: Player[];
  me: string;
}) {
  const basket = profile.scoreLabel === tx('lib.sports.6');
  const [events, setEvents] = useState<MatchEvent[] | null>(null);
  const [pending, setPending] = useState<PendingReport[]>([]);
  const [state, setState] = useState<LiveState | null | undefined>(undefined); // undefined = loading, null = not installed
  const [readAt, setReadAt] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [points, setPoints] = useState(2);
  const [details, setDetails] = useState<DetailsTarget | null>(null);
  const [fullReport, setFullReport] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const reportable = matchReportable(match, now);
  const live = matchIsLive(match, now) || state?.status === 'running' || state?.status === 'break';
  const homeName = match.home ? teamName : match.opponent;
  const awayName = match.home ? match.opponent : teamName;
  const ourSide: Side = match.home ? 'home' : 'away';
  const sideName = (s: Side | null) => (s === 'home' ? homeName : s === 'away' ? awayName : tx('screens.LiveMatch.6'));

  const load = useCallback(async () => {
    try {
      const [ev, st, pr] = await Promise.all([getMatchEvents(match.id), getLiveState(match.id), getPendingReports(match.id)]);
      setEvents(ev);
      setState(st);
      setReadAt(Date.now());
      setPending(pr);
    } catch (e) {
      setEvents((cur) => cur ?? []);
      setState((cur) => (cur === undefined ? null : cur));
      setError(errText(e));
    }
  }, [match.id]);

  const offerOpen = !!state?.offer_to;
  useEffect(() => {
    void load();
    const off = subscribeMatchEvents(match.id, () => void load());
    return off;
  }, [load, match.id]);

  // Fallback poll (and, while an offer is open, the server moves it on after 60 s).
  useEffect(() => {
    const t = window.setInterval(() => {
      if (matchReportable(match, Date.now())) void load();
    }, offerOpen ? 5_000 : 15_000);
    return () => window.clearInterval(t);
  }, [load, match, offerOpen]);

  // Ticking clock and countdowns.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(t);
  }, []);

  const score = useMemo(() => liveScore(events ?? [], match.home), [events, match.home]);
  const byNumber = useMemo(() => new Map(roster.filter((p) => p.shirt_number != null).map((p) => [p.shirt_number!, p])), [roster]);
  const mine = useMemo(() => new Set(roster.filter((p) => p.guardians.includes(me)).map((p) => p.id)), [roster, me]);
  const reminded = useRef(new Set<string>());

  const session = state ?? null;
  const isReporter = !!session && session.reporter_id === me;
  const isStaff = !!session?.staff;
  const finalized = !!session?.finalized_at;
  const inQueue = !!session?.queue.some((q) => q.user_id === me);
  const queuePos = session ? session.queue.findIndex((q) => q.user_id === me) + 1 : 0;
  const offerToMe = !!session && session.offer_to === me;
  const offerLeft = session?.offer_seconds_left != null ? Math.max(0, session.offer_seconds_left - Math.floor((now - readAt) / 1000)) : 0;
  const clock = session ? session.clock_seconds + (session.running ? Math.floor((now - readAt) / 1000) : 0) : 0;
  const canReview = isReporter || (isStaff && !session?.reporter_id);
  const canEditEvents = !session
    ? true
    : finalized
      ? isStaff
      : session.reporter_id
        ? isReporter || isStaff
        : true;
  const direct = !session || isReporter || (!session.reporter_id && !session.offer_to);

  // Remind the primary about a report waiting more than a minute.
  const late = canReview ? pending.filter((r) => now - new Date(r.created_at).getTime() > 60_000) : [];
  useEffect(() => {
    const fresh = late.filter((r) => !reminded.current.has(r.id));
    if (!fresh.length) return;
    fresh.forEach((r) => reminded.current.add(r.id));
    try {
      navigator.vibrate?.([120, 80, 120]);
    } catch {
      /* not supported */
    }
  }, [late]);

  // Nothing to show for a game far from now with no reports.
  if (state === undefined) return null;
  if (!reportable && (events ?? []).length === 0) return null;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (ok) setToast(ok);
      await load();
    } catch (e) {
      setError(errText(e));
      await load();
    } finally {
      setBusy(false);
    }
  };

  async function tap(side: Side) {
    // with no primary, warn before a likely double report (PR #21 behaviour)
    if (direct && !isReporter) {
      const recent = (events ?? []).filter((e) => (e.kind ?? 'goal') === 'goal' && e.side === side && e.created_by !== me && now - new Date(e.created_at).getTime() < 60_000);
      if (recent.length) {
        const who = recent[recent.length - 1].reporter_name ?? tx('screens.LiveMatch.7');
        if (!confirm(tx('screens.LiveMatch.8', { v0: who, v1: sideName(side) }))) return;
      }
    }
    await send({ kind: 'goal', side, points: basket ? points : 1 });
  }

  async function send(r: { kind: EventKind2; side: Side | null; points?: number; shirt?: number | null; name?: string | null }) {
    setBusy(true);
    setError(null);
    try {
      if (!session) {
        // session migration not installed: PR #21 one-tap goal
        const id = await reportGoal(match.id, r.side ?? ourSide, r.shirt ?? null, r.points ?? 1);
        setDetails({ type: 'event', event: blankEvent(id, r.side ?? ourSide, r.points ?? 1, me) });
        setToast(tx('screens.LiveMatch.9', { v0: kindWord('goal', basket, r.points), v1: sideName(r.side) }));
      } else {
        const res = await submitReport(match.id, { kind: r.kind, side: r.side, points: r.points, shirt: r.shirt, name: r.name });
        if (res.applied) {
          setToast(tx('screens.LiveMatch.9', { v0: kindWord(r.kind, basket, r.points), v1: sideName(r.side) }));
          if (r.shirt == null && r.kind === 'goal' && r.side) setDetails({ type: 'event', event: blankEvent(res.id, r.side, r.points ?? 1, me) });
        } else if (res.merged) {
          setToast(tx('screens.LiveMatch.10'));
        } else {
          setToast(tx('screens.LiveMatch.11'));
          if (r.shirt == null) setDetails({ type: 'report', id: res.id, side: r.side, kind: r.kind });
        }
      }
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const list = [...(events ?? [])].reverse();
  const status = session?.status ?? 'not_started';
  const showReportButtons = reportable && !finalized && status !== 'finished';

  return (
    <section>
      <SectionHeader title={reportable ? tx('screens.LiveMatch.12') : tx('screens.LiveMatch.13')} icon="live" />
      <Card tone={live && status !== 'finished' ? 'live' : 'default'} className="ip-scoreboard">
        <div className="ip-score-status">
          {status === 'running' ? (
            <LiveBadge label={tx('screens.LiveMatch.14', { v0: session!.period })} />
          ) : status === 'break' ? (
            <Tag tone="warning">{tx('screens.LiveMatch.15')}{' '}{session!.period}</Tag>
          ) : status === 'finished' ? (
            <Tag tone={finalized ? 'lime' : 'neutral'}>{finalized ? tx('screens.LiveMatch.16') : tx('screens.LiveMatch.17')}</Tag>
          ) : live ? (
            <LiveBadge label="LIVE" />
          ) : (
            <Tag>{reportable ? tx('screens.LiveMatch.18') : tx('screens.LiveMatch.19')}</Tag>
          )}
        </div>
        {session && status !== 'not_started' && (
          <p className={`ip-live-clock ${session.running ? 'is-running' : ''}`} aria-live="off" dir="ltr">
            {clockLabel(clock)}
          </p>
        )}
        <Scoreline
          home={homeName}
          away={awayName}
          homeScore={finalized && session?.final_home != null ? session.final_home : score.home}
          awayScore={finalized && session?.final_away != null ? session.final_away : score.away}
          size="lg"
        />
        {match.score_for != null && match.score_against != null && match.source === 'ifa' && (
          <p className="ip-muted ip-center">
            {tx('screens.LiveMatch.20')}{' '}
            <bdi dir="ltr">
              {match.home ? match.score_for : match.score_against} : {match.home ? match.score_against : match.score_for}
            </bdi>
          </p>
        )}

        {showReportButtons && (
          <div className="ip-live-report">
            {basket && (
              <div className="ip-choice-row ip-choice-row--3" role="group" aria-label={tx('screens.LiveMatch.21')}>
                {[1, 2, 3].map((p) => (
                  <button key={p} type="button" className={points === p ? 'is-on' : ''} aria-pressed={points === p} onClick={() => setPoints(p)}>
                    <strong>{p}</strong>
                    <span>{p === 1 ? tx('screens.LiveMatch.4') : p === 2 ? tx('screens.LiveMatch.3') : tx('screens.LiveMatch.2')}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="ip-live-goal-row">
              {(['home', 'away'] as Side[]).map((side) => (
                <button key={side} type="button" className={`ip-live-goal ${side === ourSide ? 'is-ours' : ''}`} disabled={busy} onClick={() => void tap(side)}>
                  <Icon name="goal" size={22} />
                  <strong>{basket ? `+${points}` : tx('screens.LiveMatch.22')}</strong>
                  <span>{sideName(side)}</span>
                  <small>{side === 'home' ? tx('screens.LiveMatch.23') : tx('screens.LiveMatch.24')}</small>
                </button>
              ))}
            </div>
            {session && (
              <Button variant="ghost" size="sm" icon="plus" onClick={() => setFullReport(true)}>
                {basket ? tx('screens.LiveMatch.25') : tx('screens.LiveMatch.26')}
              </Button>
            )}
            <p className="ip-footnote ip-center">
              {direct
                ? tx('screens.LiveMatch.27', { v0: basket ? tx('screens.LiveMatch.3') : tx('screens.LiveMatch.5') })
                : tx('screens.LiveMatch.28')}
            </p>
          </div>
        )}
      </Card>
      {error && <p className="ip-error" role="alert">{error}</p>}

      {session && reportable && (
        <ReporterPanel
          session={session}
          status={status}
          isReporter={isReporter}
          isStaff={isStaff}
          inQueue={inQueue}
          queuePos={queuePos}
          offerToMe={offerToMe}
          offerLeft={offerLeft}
          finalized={finalized}
          busy={busy}
          score={score}
          homeName={homeName}
          awayName={awayName}
          run={run}
          matchId={match.id}
        />
      )}

      {session && pending.length > 0 && (
        <Card className="ip-live-pending">
          <strong>{canReview ? tx('screens.LiveMatch.29') : tx('screens.LiveMatch.30')}</strong>
          {late.length > 0 && (
            <p className="ip-live-remind" role="alert">
              <Icon name="bell" size={16} />{' '}{tx('screens.LiveMatch.31')}
            </p>
          )}
          <ul className="ip-live-pending-list">
            {pending.map((r) => {
              const who = r.scorer_name ? `${r.scorer_name}${r.shirt_number != null ? ` (#${r.shirt_number})` : ''}` : r.shirt_number != null ? tx('screens.LiveMatch.32', { v0: r.shirt_number }) : null;
              const waited = Math.floor((now - new Date(r.created_at).getTime()) / 1000);
              return (
                <li key={r.id} className={waited > 60 ? 'is-late' : ''}>
                  <span className="ip-live-pending-text">
                    <strong>
                      {kindWord(r.kind, basket, r.points)}{' '}{tx('screens.LiveMatch.33')}{sideName(r.side)}
                      {who && ` · ${who}`}
                    </strong>
                    <span className="ip-list-row-sub">
                      {r.created_by === me ? tx('screens.LiveMatch.34') : r.reporter_name ?? tx('screens.LiveMatch.35')}
                      {r.confirmations > 1 && tx('screens.LiveMatch.36', { v0: r.confirmations })}
                      {r.minute != null && tx('screens.LiveMatch.37', { v0: r.minute })}{' '}{tx('screens.LiveMatch.38')}{' '}{waited < 60 ? tx('screens.LiveMatch.39', { v0: waited }) : tx('screens.LiveMatch.40', { v0: Math.floor(waited / 60) })}
                    </span>
                  </span>
                  <span className="ip-btn-row">
                    {canReview ? (
                      <>
                        {r.side ? (
                          <Button size="sm" variant="primary" icon="check" disabled={busy} onClick={() => void run(() => reviewReport(r.id, true), tx('screens.LiveMatch.41'))}>
                            {tx('screens.LiveMatch.42')}
                          </Button>
                        ) : (
                          (['home', 'away'] as Side[]).map((s) => (
                            <Button key={s} size="sm" variant="primary" disabled={busy} onClick={() => void run(() => reviewReport(r.id, true, s), tx('screens.LiveMatch.41'))}>
                              {tx('screens.LiveMatch.43')}{' '}{sideName(s)}
                            </Button>
                          ))
                        )}
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => reviewReport(r.id, false), tx('screens.LiveMatch.44'))}>
                          {tx('screens.LiveMatch.45')}
                        </Button>
                      </>
                    ) : r.created_by === me ? (
                      <button type="button" className="ip-link-btn" onClick={() => setDetails({ type: 'report', id: r.id, side: r.side, kind: r.kind })}>
                        {tx('screens.LiveMatch.46')}
                      </button>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {list.length > 0 && (
        <Card padded={false}>
          <ol className="ip-timeline-live">
            {list.map((e) => {
              const kind = e.kind ?? 'goal';
              const ours = e.side === ourSide;
              const isMine = e.player_id != null && mine.has(e.player_id);
              const who = e.scorer_name
                ? `${e.scorer_name}${e.shirt_number != null ? ` (#${e.shirt_number})` : ''}`
                : e.shirt_number != null
                  ? tx('screens.LiveMatch.32', { v0: e.shirt_number })
                  : null;
              const canFill = canEditEvents || (e.created_by === me && e.shirt_number == null);
              return (
                <li key={e.id} className={`ip-tl ip-tl--${kind === 'goal' ? 'goal' : 'card'} ${isMine ? 'is-mine' : ''} ${ours ? '' : 'is-away'}`}>
                  <span className="ip-tl-min">{e.minute != null ? `${e.minute}'` : timeOf(e.created_at)}</span>
                  <span className={`ip-tl-dot ip-tl-dot--${kind === 'goal' ? 'goal' : 'card'} ${kind === 'red' ? 'is-red' : kind === 'yellow' ? 'is-yellow' : ''}`}>
                    <Icon name={kind === 'goal' ? 'goal' : 'card'} size={16} strokeWidth={2.2} />
                  </span>
                  <span className="ip-tl-body">
                    <span className="ip-tl-text">
                      {kindWord(kind, basket, e.points)}{' '}{tx('screens.LiveMatch.33')}{sideName(e.side)}
                      {who && ` · ${who}`}
                      {e.goal_type && e.goal_type !== 'other' && ` · ${goalTypeLabel[e.goal_type]}`}
                      {basket && kind === 'goal' && <span className="ip-tl-pts">+{e.points}</span>}
                    </span>
                    <span className="ip-tl-meta">
                      {e.period ? tx('screens.LiveMatch.47', { v0: e.period }) : ''}{tx('screens.LiveMatch.48')}{' '}{e.created_by === me ? tx('screens.LiveMatch.34') : e.reporter_name ?? tx('screens.LiveMatch.35')} · {timeOf(e.created_at)}
                    </span>
                    {(canFill || canEditEvents) && (
                      <span className="ip-live-actions">
                        {canFill && (
                          <button type="button" className="ip-link-btn" onClick={() => setDetails({ type: 'event', event: e })}>
                            {!basket && kind === 'goal' ? tx('screens.LiveMatch.49') : e.shirt_number == null ? tx('screens.LiveMatch.50') : tx('screens.LiveMatch.51')}
                          </button>
                        )}
                        {canEditEvents && (
                          <button
                            type="button"
                            className="ip-link-btn"
                            onClick={() => confirm(tx('screens.LiveMatch.52', { v0: kindWord(kind, basket, e.points), v1: sideName(e.side) })) && void run(() => removeMatchEvent(e.id), tx('screens.LiveMatch.53'))}
                          >
                            {tx('screens.LiveMatch.54')}
                          </button>
                        )}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      <DetailsSheet
        target={details}
        ourSide={ourSide}
        sideName={sideName}
        roster={roster}
        byNumber={byNumber}
        mine={mine}
        onClose={() => setDetails(null)}
        goalTypes={!basket}
        onSave={async (side, shirt, name, goalType) => {
          if (!details) return;
          if (details.type === 'event') {
            if (shirt !== details.event.shirt_number) await setGoalScorer(details.event.id, shirt);
            if (goalType !== undefined && goalType !== (details.event.goal_type ?? null)) await setGoalType(details.event.id, goalType);
          } else await updateReport(details.id, side, shirt, name);
          setDetails(null);
          await load();
        }}
      />

      <FullReportSheet
        open={fullReport}
        basket={basket}
        ourSide={ourSide}
        sideName={sideName}
        roster={roster}
        byNumber={byNumber}
        mine={mine}
        onClose={() => setFullReport(false)}
        onSend={async (r) => {
          setFullReport(false);
          await send(r);
        }}
      />

      {toast && (
        <div className="ip-toast" role="status" onAnimationEnd={() => setToast(null)}>
          <Icon name="check" size={18} /> {toast}
        </div>
      )}
    </section>
  );
}

function blankEvent(id: string, side: Side, points: number, me: string): MatchEvent {
  return { id, side, points, kind: 'goal', shirt_number: null, player_id: null, scorer_name: null, minute: null, created_at: new Date().toISOString(), created_by: me, reporter_name: null };
}

/* ------------------------------------------------------------ reporter panel */

function ReporterPanel({
  session,
  status,
  isReporter,
  isStaff,
  inQueue,
  queuePos,
  offerToMe,
  offerLeft,
  finalized,
  busy,
  score,
  homeName,
  awayName,
  run,
  matchId,
}: {
  session: LiveState;
  status: LiveState['status'];
  isReporter: boolean;
  isStaff: boolean;
  inQueue: boolean;
  queuePos: number;
  offerToMe: boolean;
  offerLeft: number;
  finalized: boolean;
  busy: boolean;
  score: { home: number; away: number };
  homeName: string;
  awayName: string;
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  matchId: string;
}) {
  const [final, setFinal] = useState({ h: '', a: '' });
  useEffect(() => {
    if (status === 'finished') setFinal({ h: String(session.final_home ?? score.home), a: String(session.final_away ?? score.away) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, session.final_home, session.final_away]);

  const queueRow: ReactNode = inQueue ? (
    <div className="ip-btn-row">
      <span className="ip-muted">{tx('screens.LiveMatch.55')}{' '}{queuePos}{' '}{tx('screens.LiveMatch.56')}</span>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => leaveReporterQueue(matchId))}>
        {tx('screens.LiveMatch.57')}
      </Button>
    </div>
  ) : (
    <div className="ip-btn-row">
      <Button size="sm" variant="secondary" icon="plus" disabled={busy} onClick={() => void run(() => joinReporterQueue(matchId), tx('screens.LiveMatch.58'))}>
        {tx('screens.LiveMatch.59')}
      </Button>
    </div>
  );

  if (offerToMe) {
    return (
      <Card tone="live" className="ip-live-offer">
        <strong>{tx('screens.LiveMatch.60')}</strong>
        <p>{tx('screens.LiveMatch.61')}{' '}{offerLeft}{' '}{tx('screens.LiveMatch.62')}</p>
        <div className="ip-btn-row">
          <Button variant="primary" icon="check" disabled={busy} onClick={() => void run(() => answerReporterOffer(matchId, true), tx('screens.LiveMatch.63'))}>
            {tx('screens.LiveMatch.64')}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => void run(() => answerReporterOffer(matchId, false))}>
            {tx('screens.LiveMatch.65')}
          </Button>
        </div>
      </Card>
    );
  }

  if (isReporter) {
    return (
      <Card className="ip-live-panel">
        <div className="ip-carpool-head">
          <strong>{tx('screens.LiveMatch.63')}</strong>
          {session.queue.length > 0 && <Tag>{session.queue.length}{' '}{tx('screens.LiveMatch.66')}</Tag>}
        </div>
        {status === 'not_started' && (
          <Button variant="primary" block icon="whistle" disabled={busy} onClick={() => void run(() => matchClock(matchId, 'start'), tx('screens.LiveMatch.67'))}>
            {tx('screens.LiveMatch.68')}
          </Button>
        )}
        {status === 'running' && (
          <div className="ip-btn-row">
            <Button variant="secondary" icon="whistle" disabled={busy} onClick={() => void run(() => matchClock(matchId, 'end_period'), tx('screens.LiveMatch.69', { v0: session.period }))}>
              {tx('screens.LiveMatch.70')}{' '}{session.period}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => confirm(tx('screens.LiveMatch.71')) && void run(() => matchClock(matchId, 'finish'))}>
              {tx('screens.LiveMatch.72')}
            </Button>
          </div>
        )}
        {status === 'break' && (
          <div className="ip-btn-row">
            <Button variant="primary" icon="whistle" disabled={busy} onClick={() => void run(() => matchClock(matchId, 'start_period'), tx('screens.LiveMatch.73', { v0: session.period + 1 }))}>
              {tx('screens.LiveMatch.74')}{' '}{session.period + 1}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => confirm(tx('screens.LiveMatch.71')) && void run(() => matchClock(matchId, 'finish'))}>
              {tx('screens.LiveMatch.72')}
            </Button>
          </div>
        )}
        {status === 'finished' && !finalized && (
          <FinalForm final={final} setFinal={setFinal} homeName={homeName} awayName={awayName} busy={busy}
            onConfirm={() => void run(() => finalizeResult(matchId, Number(final.h), Number(final.a)), tx('screens.LiveMatch.75'))}
            onReopen={() => void run(() => matchClock(matchId, 'reopen'))} />
        )}
        {status !== 'finished' && <p className="ip-footnote">{tx('screens.LiveMatch.76')}</p>}
        {status !== 'finished' && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => confirm(tx('screens.LiveMatch.77')) && void run(() => releaseReporter(matchId), tx('screens.LiveMatch.78'))}>
            {tx('screens.LiveMatch.79')}
          </Button>
        )}
      </Card>
    );
  }

  if (finalized) return null;

  // Staff may finish / confirm when the game ended without a primary.
  if (status === 'finished' && isStaff && !session.reporter_id) {
    return (
      <Card className="ip-live-panel">
        <FinalForm final={final} setFinal={setFinal} homeName={homeName} awayName={awayName} busy={busy}
          onConfirm={() => void run(() => finalizeResult(matchId, Number(final.h), Number(final.a)), tx('screens.LiveMatch.75'))} />
      </Card>
    );
  }

  if (session.reporter_id) {
    return (
      <Card className="ip-live-panel">
        <p>
          <strong>{session.reporter_label ?? tx('screens.LiveMatch.80')}</strong>{' '}{tx('screens.LiveMatch.81')}
        </p>
        {queueRow}
        {isStaff && (
          <button type="button" className="ip-link-btn" onClick={() => confirm(tx('screens.LiveMatch.82')) && void run(() => claimReporter(matchId, true))}>
            {tx('screens.LiveMatch.83')}
          </button>
        )}
      </Card>
    );
  }

  if (session.offer_to) {
    return (
      <Card className="ip-live-panel">
        <p>
          {tx('screens.LiveMatch.84')}<strong>{session.offer_label ?? tx('screens.LiveMatch.85')}</strong> ({offerLeft}{' '}{tx('screens.LiveMatch.86')}
        </p>
        {queueRow}
      </Card>
    );
  }

  return (
    <Card className="ip-live-panel">
      <p>
        <strong>{tx('screens.LiveMatch.87')}</strong>{' '}{tx('screens.LiveMatch.88')}
      </p>
      <Button variant="primary" block icon="live" disabled={busy} onClick={() => void run(() => claimReporter(matchId), tx('screens.LiveMatch.63'))}>
        {tx('screens.LiveMatch.89')}
      </Button>
    </Card>
  );
}

function FinalForm({
  final,
  setFinal,
  homeName,
  awayName,
  busy,
  onConfirm,
  onReopen,
}: {
  final: { h: string; a: string };
  setFinal: (f: { h: string; a: string }) => void;
  homeName: string;
  awayName: string;
  busy: boolean;
  onConfirm: () => void;
  onReopen?: () => void;
}) {
  const clean = (v: string) => v.replace(/\D/g, '').slice(0, 3);
  return (
    <div className="ip-live-final">
      <strong>{tx('screens.LiveMatch.90')}</strong>
      <div className="ip-live-final-row">
        <label>
          <span>{homeName}</span>
          <input id="final-home" className="ip-input" inputMode="numeric" dir="ltr" value={final.h} onChange={(e) => setFinal({ ...final, h: clean(e.target.value) })} />
        </label>
        <label>
          <span>{awayName}</span>
          <input id="final-away" className="ip-input" inputMode="numeric" dir="ltr" value={final.a} onChange={(e) => setFinal({ ...final, a: clean(e.target.value) })} />
        </label>
      </div>
      <div className="ip-btn-row">
        <Button variant="primary" icon="check" disabled={busy || final.h === '' || final.a === ''} onClick={onConfirm}>
          {tx('screens.LiveMatch.91')}
        </Button>
        {onReopen && (
          <Button variant="ghost" disabled={busy} onClick={onReopen}>
            {tx('screens.LiveMatch.92')}
          </Button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- sheets */

function PlayerPicker({
  num,
  setNum,
  ours,
  roster,
  byNumber,
  mine,
}: {
  num: string;
  setNum: (v: string) => void;
  ours: boolean;
  roster: Player[];
  byNumber: Map<number, Player>;
  mine: Set<string>;
}) {
  const n = num === '' ? null : Number(num);
  const found = ours && n != null ? byNumber.get(n) : undefined;
  const numbered = roster.filter((p) => p.shirt_number != null).sort((a, b) => a.shirt_number! - b.shirt_number!);
  return (
    <>
      <fieldset>
        <legend>{tx('screens.LiveMatch.93')}</legend>
        <input
          id="live-shirt"
          className="ip-input ip-live-shirt"
          inputMode="numeric"
          dir="ltr"
          placeholder={tx('screens.LiveMatch.94')}
          value={num}
          onChange={(e) => setNum(e.target.value.replace(/\D/g, '').slice(0, 2))}
        />
        {ours && n != null && (
          <p className={found ? 'ip-live-found' : 'ip-muted'}>{found ? `${found.first_name} ${found.last_name}` : tx('screens.LiveMatch.95')}</p>
        )}
      </fieldset>
      {ours && numbered.length > 0 && (
        <fieldset>
          <legend>{tx('screens.LiveMatch.96')}</legend>
          <div className="ip-player-chips">
            {numbered.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`${n === p.shirt_number ? 'is-on' : ''} ${mine.has(p.id) ? 'is-mine' : ''}`}
                aria-pressed={n === p.shirt_number}
                onClick={() => setNum(String(p.shirt_number))}
              >
                <span className="ip-chip-no">{p.shirt_number}</span>
                {p.first_name}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}

function SidePicker({ side, setSide, sideName, allowUnknown }: { side: Side | null; setSide: (s: Side | null) => void; sideName: (s: Side | null) => string; allowUnknown: boolean }) {
  const opts: (Side | null)[] = allowUnknown ? ['home', 'away', null] : ['home', 'away'];
  return (
    <fieldset>
      <legend>{tx('screens.LiveMatch.97')}</legend>
      <div className={`ip-choice-row ${allowUnknown ? 'ip-choice-row--3' : ''}`}>
        {opts.map((s) => (
          <button key={s ?? 'x'} type="button" className={side === s ? 'is-on' : ''} aria-pressed={side === s} onClick={() => setSide(s)}>
            {s ? sideName(s) : tx('screens.LiveMatch.98')}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function DetailsSheet({
  target,
  ourSide,
  sideName,
  roster,
  byNumber,
  mine,
  goalTypes,
  onClose,
  onSave,
}: {
  target: DetailsTarget | null;
  ourSide: Side;
  sideName: (s: Side | null) => string;
  roster: Player[];
  byNumber: Map<number, Player>;
  mine: Set<string>;
  goalTypes: boolean;
  onClose: () => void;
  onSave: (side: Side | null, shirt: number | null, name: string | null, goalType?: GoalType | null) => Promise<void>;
}) {
  const [num, setNum] = useState('');
  const [gType, setGType] = useState<GoalType | null>(null);
  const [side, setSide] = useState<Side | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setNum(target.type === 'event' && target.event.shirt_number != null ? String(target.event.shirt_number) : '');
    setSide(target.type === 'event' ? target.event.side : target.side);
    setName('');
    setGType(target.type === 'event' ? target.event.goal_type ?? null : null);
    setError(null);
  }, [target]);
  const showTypes = goalTypes && target?.type === 'event' && (target.event.kind ?? 'goal') === 'goal';
  const typeChanged = showTypes && target?.type === 'event' && gType !== (target.event.goal_type ?? null);

  const isReport = target?.type === 'report';
  const ours = side === ourSide || (side === null && num !== '' && byNumber.has(Number(num)));

  async function save(clear = false) {
    setBusy(true);
    setError(null);
    try {
      await onSave(side, clear || num === '' ? null : Number(num), name.trim() || null, showTypes ? gType : undefined);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const title = target?.type === 'event' ? tx('screens.LiveMatch.99', { v0: target.event.kind && target.event.kind !== 'goal' ? tx('screens.LiveMatch.113') : tx('screens.LiveMatch.114'), v1: sideName(target.event.side) }) : tx('screens.LiveMatch.100');
  return (
    <BottomSheet open={target !== null} onClose={onClose} title={title}>
      <div className="ip-report">
        {isReport && <SidePicker side={side} setSide={setSide} sideName={sideName} allowUnknown />}
        <PlayerPicker num={num} setNum={setNum} ours={ours} roster={roster} byNumber={byNumber} mine={mine} />
        {showTypes && (
          <fieldset>
            <legend>{tx('screens.LiveMatch.101')}</legend>
            <div className="ip-player-chips">
              {(['free_kick', 'penalty', 'header', 'own_goal'] as GoalType[]).map((t) => (
                <button key={t} type="button" className={gType === t ? 'is-on' : ''} aria-pressed={gType === t} onClick={() => setGType(gType === t ? null : t)}>
                  {goalTypeLabel[t]}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {isReport && (
          <fieldset>
            <legend>{tx('screens.LiveMatch.102')}</legend>
            <input id="live-name" className="ip-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={tx('screens.LiveMatch.103')} />
          </fieldset>
        )}
        {error && <p className="ip-error" role="alert">{error}</p>}
        <Button variant="primary" block icon="check" disabled={busy || (!isReport && num === '' && !typeChanged)} onClick={() => void save()}>
          {busy ? tx('screens.LiveMatch.104') : tx('screens.LiveMatch.105')}
        </Button>
        {target?.type === 'event' && target.event.shirt_number != null ? (
          <Button variant="ghost" block disabled={busy} onClick={() => void save(true)}>
            {tx('screens.LiveMatch.106')}
          </Button>
        ) : (
          <Button variant="ghost" block disabled={busy} onClick={onClose}>
            {tx('screens.LiveMatch.107')}
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}

function FullReportSheet({
  open,
  basket,
  ourSide,
  sideName,
  roster,
  byNumber,
  mine,
  onClose,
  onSend,
}: {
  open: boolean;
  basket: boolean;
  ourSide: Side;
  sideName: (s: Side | null) => string;
  roster: Player[];
  byNumber: Map<number, Player>;
  mine: Set<string>;
  onClose: () => void;
  onSend: (r: { kind: EventKind2; side: Side | null; points: number; shirt: number | null; name: string | null }) => Promise<void>;
}) {
  const [kind, setKind] = useState<EventKind2>('goal');
  const [side, setSide] = useState<Side | null>(null);
  const [num, setNum] = useState('');
  const [name, setName] = useState('');
  const [points, setPoints] = useState(2);

  useEffect(() => {
    if (open) {
      setKind('goal');
      setSide(null);
      setNum('');
      setName('');
    }
  }, [open]);

  const ours = side === ourSide || (side === null && num !== '' && byNumber.has(Number(num)));
  const enough = side !== null || num !== '' || name.trim() !== '';

  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.LiveMatch.108')}>
      <div className="ip-report">
        {!basket && (
          <fieldset>
            <legend>{tx('screens.LiveMatch.109')}</legend>
            <div className="ip-choice-row ip-choice-row--3">
              {(['goal', 'yellow', 'red'] as EventKind2[]).map((k) => (
                <button key={k} type="button" className={kind === k ? 'is-on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>
                  {kindWord(k, false)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {basket && (
          <fieldset>
            <legend>{tx('screens.LiveMatch.110')}</legend>
            <div className="ip-choice-row ip-choice-row--3">
              {[1, 2, 3].map((p) => (
                <button key={p} type="button" className={points === p ? 'is-on' : ''} aria-pressed={points === p} onClick={() => setPoints(p)}>
                  <strong>{p}</strong>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <SidePicker side={side} setSide={setSide} sideName={sideName} allowUnknown />
        <PlayerPicker num={num} setNum={setNum} ours={ours} roster={roster} byNumber={byNumber} mine={mine} />
        <fieldset>
          <legend>{tx('screens.LiveMatch.102')}</legend>
          <input id="live-full-name" className="ip-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={tx('screens.LiveMatch.103')} />
        </fieldset>
        <Button
          variant="primary"
          block
          icon="check"
          disabled={!enough}
          onClick={() => void onSend({ kind: basket ? 'goal' : kind, side, points: basket ? points : 1, shirt: num === '' ? null : Number(num), name: name.trim() || null })}
        >
          {tx('screens.LiveMatch.111')}
        </Button>
        <p className="ip-footnote ip-center">{tx('screens.LiveMatch.112')}</p>
      </div>
    </BottomSheet>
  );
}
