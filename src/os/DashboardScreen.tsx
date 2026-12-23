import { useEffect, useState } from 'react';
import { friendlyError } from '../lib/api';
import { supabase } from '../lib/supabase';
import { AREAS, areaOf } from './areas';
import { ErrorNote, Loading, NoData, SourceTag } from './StateView';
import { DecisionHub, QuickLinks, SetupGuide, TodayPitches } from './Cockpit';
import { envLabel } from './env';
import { allInsights, setupSteps, avg, delta, formPpg, heldWeeks, pctOf, topInsights, trend, type Dash, type TeamResult, type TeamRow, type Trends } from './insights';
import { FEDERATION } from '../lib/features';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

interface DrillRow {
  team_id: string;
  exercise_id: string;
  title: string;
  scope: 'iplays' | 'club';
  topics: string[];
  sessions: number;
}
interface Drills {
  days: number;
  rows: DrillRow[];
  personal: { team_id: string; sessions: number }[];
}

function db() {
  if (!supabase) throw new Error('backend not configured');
  return supabase;
}

/** undefined = loading, null = not available (no permission, or that database part is not installed yet) */
function useRpc<T>(fn: string, args: Record<string, unknown> | null, pick?: (d: unknown) => T): T | null | undefined {
  const [v, setV] = useState<T | null | undefined>(undefined);
  const key = JSON.stringify(args);
  useEffect(() => {
    if (!args) return;
    let live = true;
    setV(undefined);
    db()
      .rpc(fn, args)
      .then(({ data, error }) => {
        if (!live) return;
        setV(error || !data ? null : pick ? pick(data) : (data as T));
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fn, key]);
  return v;
}

/**
 * Club director cockpit (user 2026-11-09: purposeful, professional, graphic;
 * phase A 2026-11-11: Stitch's three areas). B: decision hub, three insights
 * each linked to one intervention. A: today's pitches, planned only until
 * phase C. C: trends and results. Real numbers only; alerts can't be hidden.
 */
export function DashboardScreen() {
  const [clubs, setClubs] = useState<{ club_id: string; name: string }[] | null>(null);
  const [club, setClub] = useState<string | null>(null);
  const [days, setDays] = useState(7);
  const [dash, setDash] = useState<Dash | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const results = useRpc<TeamResult[]>('club_team_results', club ? { p_club: club } : null, (d) => (d as { teams: TeamResult[] }).teams ?? []);
  const trends = useRpc<Trends>('club_trends', club ? { p_club: club, p_weeks: 8 } : null);
  const drills = useRpc<Drills>('club_drill_usage', club ? { p_club: club, p_days: 90 } : null);
  const canManage = useRpc<boolean>('can_manage_interventions', club ? { p_club: club } : null);

  useEffect(() => {
    db()
      .rpc('my_dashboard_clubs')
      .then(({ data, error }) => {
        if (error) return setError(friendlyError(error));
        const list = (data ?? []) as { club_id: string; name: string }[];
        setClubs(list);
        setClub(list[0]?.club_id ?? null);
      });
  }, []);
  useEffect(() => {
    if (!club) return;
    setDash(undefined);
    db()
      .rpc('club_dashboard', { p_club: club, p_days: days })
      .then(({ data, error }) => (error ? setError(friendlyError(error)) : setDash(data as Dash | null)));
  }, [club, days]);

  if (error) return <ErrorNote message={error} />;
  if (!clubs) return <Loading />;
  if (!clubs.length)
    return (
      <section className="os-state">
        <h2>{tx('os.DashboardScreen.0')}</h2>
        <p className="os-muted">{tx('os.DashboardScreen.1')}</p>
      </section>
    );
  if (dash === undefined) return <Loading />;
  if (!dash) return <NoData>{tx('os.DashboardScreen.2')}</NoData>;

  const coachOfTeam = new Map((results ?? []).map((r) => [r.team_id, coachOf(r)]));
  const coaches = coachRows(results ?? [], dash.teams);
  const transfer = drillTransfer(coaches, drills ?? null, coachOfTeam);
  const insights = topInsights(allInsights(dash, results ?? [], trends ?? null, transfer));

  return (
    <div className="os-stack os-dash">
      <header className="os-dash__head">
        <div>
          <span className="os-dash__eyebrow">
            {tx('os.DashboardScreen.3')}{' '}{envLabel && <SourceTag source="synthetic" />}
          </span>
          {clubs.length > 1 ? (
            <label className="os-teampick">
              <span className="os-muted">{tx('os.DashboardScreen.4')}</span>
              <select value={club ?? ''} onChange={(e) => setClub(e.target.value)}>
                {clubs.map((c) => (
                  <option key={c.club_id} value={c.club_id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <h2 className="os-dash__title">{clubs[0].name}</h2>
          )}
        </div>
        <div className="os-seg" role="group" aria-label={tx('os.DashboardScreen.5')}>
          {[7, 30].map((d) => (
            <button key={d} type="button" aria-pressed={days === d} className={days === d ? 'is-on is-present' : ''} onClick={() => setDays(d)}>
              {d}{' '}{tx('os.DashboardScreen.6')}
            </button>
          ))}
        </div>
      </header>

      <QuickLinks openCount={null} />
      <SetupGuide steps={setupSteps(dash, results ?? [], areaOf)} />

      <div className="os-cockpit">
        <DecisionHub club={club!} insights={insights} canManage={canManage === true} />
        <TodayPitches club={club!} />
      </div>

      <section className="os-cockpit__trends" id="ck-trends" aria-labelledby="ck-trends-h">
        <h2 id="ck-trends-h" className="os-cockpit__title">{tx('os.DashboardScreen.7')}</h2>
        <Pulse dash={dash} trends={trends} />
      </section>
      <AreaDuel results={results ?? []} work={dash.teams} trends={trends ?? null} days={dash.days} />
      <TeamCards results={results} work={dash.teams} trends={trends} days={dash.days} />
      <CoachBars rows={coaches} loading={results === undefined} />
      <TrendChart trends={trends} />
      <Transfer transfer={transfer} drills={drills} />

      {dash.teams.length === 0 && (
        <p className="os-muted">
          {tx('os.DashboardScreen.8')}{' '}
          <a className="os-back" href="#club/search">
            {tx('os.DashboardScreen.9')}
          </a>
        </p>
      )}
      <p className="os-muted os-small">
        <SourceTag source="db" />{' '}{tx('os.DashboardScreen.10')}{' '}
        {new Date(dash.generated_at).toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' })}
      </p>
    </div>
  );
}

/* ---------- numbers ---------- */

const FORM_HE: Record<string, string> = { W: tx('os.DashboardScreen.11'), D: tx('os.DashboardScreen.12'), L: tx('os.DashboardScreen.13') };
const TREND_LABEL = { up: tx('os.DashboardScreen.14'), down: tx('os.DashboardScreen.15'), flat: tx('os.DashboardScreen.16') };
const TREND_MARK = { up: '↑', down: '↓', flat: '→' };
function coachOf(r: TeamResult): string {
  return r.app_coaches[0] || (FEDERATION && r.ifa_coach) || tx('os.DashboardScreen.17');
}
const planPct = (w: TeamRow | undefined) => (w && w.held > 0 ? pctOf(w.held - w.held_no_plan, w.held) : null);
function level(v: number | null, good = 80, ok = 60): 'good' | 'ok' | 'low' | 'none' {
  if (v === null) return 'none';
  return v >= good ? 'good' : v >= ok ? 'ok' : 'low';
}

interface CoachRow {
  name: string;
  teams: string[];
  teamIds: string[];
  ppg: number | null;
  recent: number | null;
  attendance: number | null;
  plan: number | null;
  report: number | null;
  missing: number;
}
function coachRows(results: TeamResult[], work: TeamRow[]): CoachRow[] {
  const byTeam = new Map(work.map((w) => [w.team_id, w]));
  const groups = new Map<string, TeamResult[]>();
  for (const r of results) groups.set(coachOf(r), [...(groups.get(coachOf(r)) ?? []), r]);
  const rows = [...groups.entries()].map(([name, teams]) => {
    const played = teams.reduce((s, r) => s + (r.played ?? 0), 0);
    const points = teams.reduce((s, r) => s + (r.points ?? 0), 0);
    const ws = teams.map((r) => byTeam.get(r.team_id)).filter((w): w is TeamRow => !!w);
    const cells = ws.reduce((s, w) => s + w.marked_cells, 0);
    const held = ws.reduce((s, w) => s + w.held, 0);
    const missing = ws.reduce((s, w) => s + w.missing_reports, 0);
    return {
      name,
      teams: teams.map((r) => r.name),
      teamIds: teams.map((r) => r.team_id),
      ppg: played ? points / played : null,
      recent: formPpg(teams.map((r) => r.form).join('')),
      attendance: pctOf(ws.reduce((s, w) => s + w.came, 0), cells),
      plan: pctOf(ws.reduce((s, w) => s + w.held - w.held_no_plan, 0), held),
      report: pctOf(held - missing, held),
      missing,
    };
  });
  return rows.sort((a, b) => (b.ppg ?? -1) - (a.ppg ?? -1));
}

/** Professional work score of a coach: the average of attendance, plan % and report %. */
function workScore(c: CoachRow) {
  return avg([c.attendance, c.plan, c.report]);
}

interface TransferPlan {
  from: CoachRow;
  to: CoachRow;
  drills: { exercise_id: string; title: string; topics: string[]; sessions: number }[];
}
/**
 * Who could learn from whom: the strongest coach (results, else work score)
 * and the one who needs the most support, with the shared exercises the strong
 * one uses most that the other has not used.
 */
function drillTransfer(coaches: CoachRow[], drills: Drills | null, coachOfTeam: Map<string, string>): TransferPlan | null {
  const real = coaches.filter((c) => c.name !== tx('os.DashboardScreen.17'));
  if (real.length < 2 || !drills) return null;
  const score = (c: CoachRow) => (c.ppg !== null ? c.ppg * 33 : 0) + (workScore(c) ?? 0);
  const sorted = [...real].sort((a, b) => score(b) - score(a));
  const from = sorted[0];
  const to = sorted[sorted.length - 1];
  if (score(from) - score(to) < 10) return null;
  const used = new Set(drills.rows.filter((r) => coachOfTeam.get(r.team_id) === to.name).map((r) => r.exercise_id));
  const tally = new Map<string, { exercise_id: string; title: string; topics: string[]; sessions: number }>();
  for (const r of drills.rows) {
    if (coachOfTeam.get(r.team_id) !== from.name || used.has(r.exercise_id)) continue;
    const t = tally.get(r.exercise_id) ?? { exercise_id: r.exercise_id, title: r.title, topics: r.topics, sessions: 0 };
    t.sessions += r.sessions;
    tally.set(r.exercise_id, t);
  }
  const list = [...tally.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 3);
  return { from, to, drills: list };
}

/* ---------- graphics ---------- */

function Spark({ values, label }: { values: (number | null)[]; label: string }) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  if (pts.length < 2) return <span className="os-spark os-spark--empty" aria-hidden="true" />;
  const w = 100;
  const h = 28;
  const x = (i: number) => (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v: number) => h - 2 - (Math.max(0, Math.min(100, v)) / 100) * (h - 4);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg className="os-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={x(last.i)} cy={y(last.v)} r="2.5" fill="currentColor" />
    </svg>
  );
}

function Delta({ d, unit = '' }: { d: number | null; unit?: string }) {
  if (d === null) return <span className="os-delta">{tx('os.DashboardScreen.18')}</span>;
  if (d === 0) return <span className="os-delta">{tx('os.DashboardScreen.19')}</span>;
  return (
    <span className={`os-delta ${d > 0 ? 'is-up' : 'is-down'}`}>
      {d > 0 ? '▲' : '▼'} {Math.abs(d)}
      {unit}{' '}{tx('os.DashboardScreen.20')}
    </span>
  );
}

function Bar({ value, max = 100, tone }: { value: number | null; max?: number; tone?: string }) {
  const w = value === null ? 0 : Math.max(3, Math.min(100, (value / max) * 100));
  return (
    <span className={`os-bar is-${tone ?? level(value)}`} aria-hidden="true">
      <span style={{ inlineSize: `${w}%` }} />
    </span>
  );
}

function Ring({ value, label }: { value: number | null; label: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = value ?? 0;
  return (
    <svg className={`os-ring is-${level(value, 80, 60)}`} viewBox="0 0 100 100" role="img" aria-label={`${label}: ${value === null ? tx('os.DashboardScreen.21') : value}`}>
      <circle cx="50" cy="50" r={r} className="os-ring__bg" />
      <circle cx="50" cy="50" r={r} className="os-ring__fg" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
      <text x="50" y="50" dominantBaseline="central" textAnchor="middle">
        {value === null ? '—' : value}
      </text>
    </svg>
  );
}

/** The club in one look: work score ring + 4 KPIs with 8-week sparklines. */
function Pulse({ dash, trends }: { dash: Dash; trends: Trends | null | undefined }) {
  const t = dash.totals;
  const ws = trends?.weeks ?? [];
  const h = heldWeeks(ws);
  const last4 = h.slice(-4);
  const score = avg([avg(last4.map((w) => w.attendance_pct)), avg(last4.map((w) => w.plan_pct)), avg(last4.map((w) => w.report_pct))]);
  const prev4 = h.slice(-8, -4);
  const prevScore = prev4.length ? avg([avg(prev4.map((w) => w.attendance_pct)), avg(prev4.map((w) => w.plan_pct)), avg(prev4.map((w) => w.report_pct))]) : null;
  const scoreDelta = score !== null && prevScore !== null ? Math.round(score - prevScore) : null;
  const tiles = [
    { label: tx('os.DashboardScreen.22'), value: t.attendance_pct === null ? '—' : `${t.attendance_pct}%`, spark: ws.map((w) => w.attendance_pct), d: delta(ws, 'attendance_pct'), warn: (t.attendance_pct ?? 100) < 75 },
    { label: tx('os.DashboardScreen.23'), value: (() => { const p = pctOf(dash.teams.reduce((s, x) => s + x.held - x.held_no_plan, 0), t.held); return p === null ? '—' : `${p}%`; })(), spark: ws.map((w) => w.plan_pct), d: delta(ws, 'plan_pct'), warn: false },
    { label: tx('os.DashboardScreen.24'), value: (() => { const p = pctOf(t.held - t.missing_reports, t.held); return p === null ? '—' : `${p}%`; })(), spark: ws.map((w) => w.report_pct ?? null), d: delta(ws, 'report_pct'), warn: t.missing_reports > 0 },
    { label: tx('os.DashboardScreen.25'), value: `${t.upcoming_no_plan}/${t.upcoming}`, spark: null, d: null, warn: t.upcoming_no_plan > 0 },
  ];
  return (
    <section className="os-card os-pulse">
      <div className="os-pulse__score">
        <Ring value={score === null ? null : Math.round(score)} label={tx('os.DashboardScreen.26')} />
        <div>
          <h2>{tx('os.DashboardScreen.26')}</h2>
          <p className="os-muted os-small">{tx('os.DashboardScreen.27')}</p>
          {trends === undefined ? <span className="os-delta">{tx('os.DashboardScreen.28')}</span> : trends === null ? <span className="os-delta">{tx('os.DashboardScreen.29')}</span> : <Delta d={scoreDelta} />}
        </div>
      </div>
      <div className="os-pulse__tiles">
        {tiles.map((x) => (
          <div key={x.label} className={`os-tile${x.warn ? ' is-warn' : ''}`}>
            <span className="os-tile__label">{x.label}</span>
            <strong className="os-tile__value">{x.value}</strong>
            {x.spark && trends ? <Spark values={x.spark} label={tx('os.DashboardScreen.30', { v0: x.label })} /> : <span className="os-tile__sub">{dash.days}{' '}{tx('os.DashboardScreen.31')}</span>}
            {x.spark && trends ? <Delta d={x.d} /> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function Form({ form }: { form: string }) {
  if (!form) return <span className="os-muted os-small">{tx('os.DashboardScreen.32')}</span>;
  return (
    <span className="os-wdl os-wdl--lg" aria-label={tx('os.DashboardScreen.33')}>
      {[...form].map((c, i) => (
        <span key={i} className={`os-wdl__${c}`}>
          {FORM_HE[c] ?? c}
        </span>
      ))}
    </span>
  );
}

function TeamCards({ results, work, trends, days }: { results: TeamResult[] | null | undefined; work: TeamRow[]; trends: Trends | null | undefined; days: number }) {
  if (results === undefined) return <Loading />;
  const byTeam = new Map(work.map((w) => [w.team_id, w]));
  const trendOf = new Map((trends?.teams ?? []).map((t) => [t.team_id, t.weeks]));
  // results may be unavailable (database part not installed): still show the work numbers
  const list: (TeamResult | { team_id: string; name: string; only: true })[] = results ?? work.map((w) => ({ team_id: w.team_id, name: w.name, only: true as const }));
  const lastResult = (results ?? []).map((r) => r.last_result_at).filter(Boolean).sort().pop();
  return (
    <section className="os-card">
      <div className="os-card__head">
        <h2>{tx('os.DashboardScreen.34')}</h2>
        <SourceTag source="db" />
      </div>
      {list.length === 0 ? (
        <p className="os-muted">{tx('os.DashboardScreen.35')}</p>
      ) : (
        <div className="os-tcards">
          {list.map((r) => {
            const w = byTeam.get(r.team_id);
            const res = 'only' in r ? null : r;
            const tr = res ? trend(res) : null;
            const p = planPct(w);
            const weeks = trendOf.get(r.team_id) ?? [];
            const drop = delta(weeks, 'attendance_pct');
            const alert = tr === 'down' || (drop !== null && drop <= -10) || (w?.attendance_pct ?? 100) < 70;
            return (
              <article key={r.team_id} className={`os-tcard${alert ? ' is-alert' : ''}`}>
                <div className="os-tcard__top">
                  <div>
                    <h3>{r.name}</h3>
                    <span className="os-muted os-small">{res ? [coachOf(res), res.league_name].filter(Boolean).join(' · ') : tx('os.DashboardScreen.36')}</span>
                  </div>
                  {res?.pos ? (
                    <span className="os-tcard__pos" aria-label={tx('os.DashboardScreen.37', { v0: res.pos, v1: res.league_teams })}>
                      <strong>{res.pos}</strong>
                      <span>{tx('os.DashboardScreen.38')}{' '}{res.league_teams}</span>
                    </span>
                  ) : null}
                </div>
                {res && (
                  <>
                    <Form form={res.form} />
                    <div className="os-tcard__nums">
                      <div>
                        <strong>{res.played ? `${res.won}-${res.drawn}-${res.lost}` : '—'}</strong>
                        <span>{tx('os.DashboardScreen.39')}</span>
                      </div>
                      <div>
                        <strong>{res.played ? `${res.goals_for}:${res.goals_against}` : '—'}</strong>
                        <span>{tx('os.DashboardScreen.40')}</span>
                      </div>
                      <div>
                        <strong className={tr ? `is-${tr}` : ''}>{tr ? TREND_MARK[tr] : '—'}</strong>
                        <span>{tr ? TREND_LABEL[tr] : tx('os.DashboardScreen.41')}</span>
                      </div>
                    </div>
                  </>
                )}
                <div className="os-tcard__bars">
                  <div className="os-tcard__bar">
                    <span>{tx('os.DashboardScreen.42')}{days}{' '}{tx('os.DashboardScreen.43')}</span>
                    <b>{w?.attendance_pct == null ? tx('os.DashboardScreen.44') : `${w.attendance_pct}%`}</b>
                    <Bar value={w?.attendance_pct ?? null} />
                  </div>
                  <div className="os-tcard__bar">
                    <span>{tx('os.DashboardScreen.23')}</span>
                    <b>{p === null ? '—' : `${p}%`}</b>
                    <Bar value={p} />
                  </div>
                </div>
                {weeks.some((x) => x.attendance_pct !== null) && (
                  <div className="os-tcard__spark">
                    <span className="os-muted os-small">{tx('os.DashboardScreen.45')}</span>
                    <Spark values={weeks.map((x) => x.attendance_pct)} label={tx('os.DashboardScreen.46', { v0: r.name })} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      <p className="os-muted os-small">
        {tx('os.DashboardScreen.47')}{lastResult ? tx('os.DashboardScreen.48', { v0: new Date(lastResult).toLocaleDateString(intlLocale()) }) : ''}{tx('os.DashboardScreen.49')}
      </p>
    </section>
  );
}

function CoachBars({ rows, loading }: { rows: CoachRow[]; loading: boolean }) {
  if (loading) return null;
  if (!rows.length)
    return (
      <section className="os-card">
        <h2>{tx('os.DashboardScreen.50')}</h2>
        <p className="os-muted">{tx('os.DashboardScreen.51')}</p>
      </section>
    );
  const metrics: { key: keyof CoachRow; label: string; max: number; fmt: (v: number) => string }[] = [
    { key: 'ppg', label: tx('os.DashboardScreen.52'), max: 3, fmt: (v) => v.toFixed(1) },
    { key: 'attendance', label: tx('os.DashboardScreen.22'), max: 100, fmt: (v) => `${v}%` },
    { key: 'plan', label: tx('os.DashboardScreen.53'), max: 100, fmt: (v) => `${v}%` },
    { key: 'report', label: tx('os.DashboardScreen.54'), max: 100, fmt: (v) => `${v}%` },
  ];
  return (
    <section className="os-card">
      <div className="os-card__head">
        <h2>{tx('os.DashboardScreen.50')}</h2>
        <SourceTag source="db" />
      </div>
      <div className="os-scroll">
        <div className="os-cmp" role="table" aria-label={tx('os.DashboardScreen.50')}>
          <div className="os-cmp__row os-cmp__row--head" role="row">
            <span role="columnheader">{tx('os.DashboardScreen.55')}</span>
            {metrics.map((m) => (
              <span key={m.key} role="columnheader">
                {m.label}
              </span>
            ))}
          </div>
          {rows.map((c) => (
            <div key={c.name} className="os-cmp__row" role="row">
              <span role="cell" className="os-cmp__name">
                <strong>{c.name}</strong>
                <span className="os-muted os-small">{c.teams.length > 1 ? tx('os.DashboardScreen.56', { v0: c.teams.length }) : c.teams[0]}</span>
              </span>
              {metrics.map((m) => {
                const v = c[m.key] as number | null;
                const tone = m.key === 'ppg' ? (v === null ? 'none' : v >= 1.8 ? 'good' : v >= 1.2 ? 'ok' : 'low') : undefined;
                return (
                  <span key={m.key} role="cell" className="os-cmp__cell">
                    <Bar value={v} max={m.max} tone={tone} />
                    <b>{v === null ? '—' : m.fmt(v)}</b>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="os-muted os-small">
        {tx('os.DashboardScreen.57')}
      </p>
    </section>
  );
}

function TrendChart({ trends }: { trends: Trends | null | undefined }) {
  if (trends === undefined) return null;
  if (trends === null)
    return (
      <section className="os-card">
        <h2>{tx('os.DashboardScreen.58')}</h2>
        <p className="os-muted">{tx('os.DashboardScreen.59')}</p>
      </section>
    );
  const ws = trends.weeks;
  if (!heldWeeks(ws).length)
    return (
      <section className="os-card">
        <h2>{tx('os.DashboardScreen.60')}</h2>
        <p className="os-muted">{tx('os.DashboardScreen.61')}</p>
      </section>
    );
  const series = [
    { key: 'attendance_pct' as const, label: tx('os.DashboardScreen.22'), cls: 'a' },
    { key: 'plan_pct' as const, label: tx('os.DashboardScreen.23'), cls: 'p' },
    { key: 'report_pct' as const, label: tx('os.DashboardScreen.24'), cls: 'r' },
  ];
  const W = 640;
  const H = 220;
  const pad = { l: 36, r: 12, t: 12, b: 28 };
  const x = (i: number) => pad.l + (i / Math.max(1, ws.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / 100) * (H - pad.t - pad.b);
  const label = (s: string) => {
    const d = new Date(s);
    return `${d.getDate()}.${d.getMonth() + 1}`;
  };
  return (
    <section className="os-card">
      <div className="os-card__head">
        <h2>{tx('os.DashboardScreen.60')}</h2>
        <SourceTag source="db" />
      </div>
      <ul className="os-legend">
        {series.map((s) => (
          <li key={s.key} className={`os-legend__${s.cls}`}>
            {s.label}
          </li>
        ))}
      </ul>
      <svg className="os-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tx('os.DashboardScreen.62')} style={{ direction: 'ltr' }}>
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} className="os-chart__grid" />
            <text x={pad.l - 6} y={y(g)} textAnchor="end" dominantBaseline="central" className="os-chart__axis">
              {g}%
            </text>
          </g>
        ))}
        {ws.map((w, i) => (
          <g key={w.start}>
            <rect x={x(i) - 8} y={H - pad.b - Math.min(40, w.held * 3)} width="16" height={Math.min(40, w.held * 3)} className="os-chart__held" />
            <text x={x(i)} y={H - 8} textAnchor="middle" className="os-chart__axis">
              {label(w.start)}
            </text>
          </g>
        ))}
        {series.map((s) => {
          const pts = ws.map((w, i) => ({ v: w[s.key] ?? null, i })).filter((p): p is { v: number; i: number } => p.v !== null);
          if (!pts.length) return null;
          const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
          return (
            <g key={s.key} className={`os-chart__s os-chart__s--${s.cls}`}>
              <path d={d} fill="none" strokeWidth="2.5" strokeLinejoin="round" />
              {pts.map((p) => (
                <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r="3.5">
                  <title>{tx('os.DashboardScreen.63', { v0: s.label, v1: label(ws[p.i].start), v2: p.v })}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <p className="os-muted os-small">{tx('os.DashboardScreen.64')}</p>
    </section>
  );
}

function Transfer({ transfer, drills }: { transfer: TransferPlan | null; drills: Drills | null | undefined }) {
  if (drills === undefined) return null;
  return (
    <section className="os-card">
      <div className="os-card__head">
        <h2>{tx('os.DashboardScreen.65')}</h2>
        <SourceTag source="db" />
      </div>
      {drills === null ? (
        <p className="os-muted">{tx('os.DashboardScreen.59')}</p>
      ) : !transfer ? (
        <p className="os-muted">
          {tx('os.DashboardScreen.66')}{drills.days}{' '}{tx('os.DashboardScreen.67')}
        </p>
      ) : (
        <div className="os-xfer">
          <div className="os-xfer__side is-from">
            <span className="os-muted os-small">{tx('os.DashboardScreen.68')}</span>
            <strong>{transfer.from.name}</strong>
            <span className="os-small">{transfer.from.teams.join(', ')}</span>
            <CoachLine c={transfer.from} />
          </div>
          <div className="os-xfer__mid">
            {transfer.drills.length === 0 ? (
              <p className="os-muted">{tx('os.DashboardScreen.69')}{transfer.from.name}{' '}{tx('os.DashboardScreen.70')}{' '}{transfer.to.name}{tx('os.DashboardScreen.71')}</p>
            ) : (
              <>
                <span className="os-muted os-small">{tx('os.DashboardScreen.72')}{transfer.from.name}{' '}{tx('os.DashboardScreen.73')}{transfer.to.name}{' '}{tx('os.DashboardScreen.74')}</span>
                {transfer.drills.map((d) => (
                  <a key={d.exercise_id} className="os-xfer__drill" href={`#os/library/${d.exercise_id}`}>
                    <span>
                      <strong>{d.title}</strong>
                      <span className="os-muted os-small">{[d.topics.slice(0, 2).join(' · '), tx('os.DashboardScreen.75', { v0: d.sessions })].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span aria-hidden="true">‹</span>
                  </a>
                ))}
              </>
            )}
          </div>
          <div className="os-xfer__side is-to">
            <span className="os-muted os-small">{tx('os.DashboardScreen.76')}</span>
            <strong>{transfer.to.name}</strong>
            <span className="os-small">{transfer.to.teams.join(', ')}</span>
            <CoachLine c={transfer.to} />
          </div>
        </div>
      )}
      <p className="os-muted os-small">
        {tx('os.DashboardScreen.77')}
      </p>
    </section>
  );
}

function CoachLine({ c }: { c: CoachRow }) {
  const parts = [c.ppg !== null ? tx('os.DashboardScreen.78', { v0: c.ppg.toFixed(1) }) : null, c.attendance !== null ? tx('os.DashboardScreen.79', { v0: c.attendance }) : null, c.plan !== null ? tx('os.DashboardScreen.80', { v0: c.plan }) : null].filter(Boolean);
  return <span className="os-muted os-small">{parts.join(' · ') || tx('os.DashboardScreen.81')}</span>;
}

/* ---------- north vs south (user 2026-11-09: "השוואה בין קבוצות דרום לצפון, לייצר תחרות") ---------- */

interface AreaRow {
  area: string;
  teams: number;
  ppg: number | null;
  /** last-5 points per game minus the season's, averaged over the area's teams */
  formGain: number | null;
  wins: number;
  played: number;
  attendance: number | null;
  plan: number | null;
  report: number | null;
  attDelta: number | null;
}

function areaRows(results: TeamResult[], work: TeamRow[], trends: Trends | null): AreaRow[] {
  const res = new Map(results.map((r) => [r.team_id, r]));
  const tw = new Map((trends?.teams ?? []).map((t) => [t.team_id, t.weeks]));
  const groups = new Map<string, TeamRow[]>();
  for (const w of work) {
    const a = areaOf(w.name);
    if (a) groups.set(a, [...(groups.get(a) ?? []), w]);
  }
  return [...groups.entries()].sort((a, b) => AREAS.indexOf(a[0]) - AREAS.indexOf(b[0])).map(([area, ws]) => {
    const rs = ws.map((w) => res.get(w.team_id)).filter((r): r is TeamResult => !!r);
    const played = rs.reduce((s, r) => s + (r.played ?? 0), 0);
    const held = ws.reduce((s, w) => s + w.held, 0);
    const missing = ws.reduce((s, w) => s + w.missing_reports, 0);
    return {
      area,
      teams: ws.length,
      played,
      wins: rs.reduce((s, r) => s + (r.won ?? 0), 0),
      ppg: played ? rs.reduce((s, r) => s + (r.points ?? 0), 0) / played : null,
      formGain: avg(rs.map((r) => (r.played && r.played >= 4 && r.form ? formPpg(r.form)! - r.points! / r.played : null))),
      attendance: pctOf(ws.reduce((s, w) => s + w.came, 0), ws.reduce((s, w) => s + w.marked_cells, 0)),
      plan: pctOf(ws.reduce((s, w) => s + w.held - w.held_no_plan, 0), held),
      report: pctOf(held - missing, held),
      attDelta: avg(ws.map((w) => delta(tw.get(w.team_id) ?? [], 'attendance_pct'))),
    };
  });
}

/**
 * Head-to-head of the club's areas (team names with צפון / דרום ...).
 * Each metric gives a point to the better area; work metrics count, not only results.
 */
function AreaDuel({ results, work, trends, days }: { results: TeamResult[]; work: TeamRow[]; trends: Trends | null; days: number }) {
  const rows = areaRows(results, work, trends);
  if (rows.length < 2) {
    const other = AREAS.filter((a) => a !== rows[0]?.area).slice(0, 2).join(tx('os.DashboardScreen.82'));
    return (
      <section className="os-card os-duel" id="ck-duel">
        <div className="os-card__head">
          <h2>{tx('os.DashboardScreen.83')}</h2>
          <span className="os-badge os-badge--planned">{tx('os.DashboardScreen.84')}</span>
        </div>
        <p>
          {rows.length === 1
            ? tx('os.DashboardScreen.85', { v0: rows[0].area, v1: other })
            : tx('os.DashboardScreen.86')}
        </p>
        <p className="os-muted os-small">{tx('os.DashboardScreen.87')}</p>
        <a className="os-btn" href="#club/search">
          {tx('os.DashboardScreen.88')}
        </a>
      </section>
    );
  }
  const metrics: { key: keyof AreaRow; label: string; fmt: (v: number) => string; max: number }[] = [
    { key: 'attendance', label: tx('os.DashboardScreen.89', { v0: days }), fmt: (v) => `${v}%`, max: 100 },
    { key: 'plan', label: tx('os.DashboardScreen.23'), fmt: (v) => `${v}%`, max: 100 },
    { key: 'report', label: tx('os.DashboardScreen.24'), fmt: (v) => `${v}%`, max: 100 },
    { key: 'attDelta', label: tx('os.DashboardScreen.90'), fmt: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}`, max: 20 },
    { key: 'formGain', label: tx('os.DashboardScreen.91'), fmt: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`, max: 1.5 },
  ];
  const points = new Map(rows.map((r) => [r.area, 0]));
  const leaders = metrics.map((m) => {
    const vals = rows.map((r) => ({ a: r.area, v: r[m.key] as number | null })).filter((x): x is { a: string; v: number } => x.v !== null);
    if (vals.length < 2) return null;
    const best = Math.max(...vals.map((x) => x.v));
    const winners = vals.filter((x) => x.v === best);
    if (winners.length !== 1) return null;
    points.set(winners[0].a, (points.get(winners[0].a) ?? 0) + 1);
    return winners[0].a;
  });
  const order = [...rows].sort((a, b) => (points.get(b.area) ?? 0) - (points.get(a.area) ?? 0));
  const top = order[0];
  const tie = order.length > 1 && points.get(order[0].area) === points.get(order[1].area);
  return (
    <section className="os-card os-duel" id="ck-duel">
      <div className="os-card__head">
        <h2>{rows.map((r) => r.area).join(tx('os.DashboardScreen.92'))}</h2>
        <SourceTag source="db" />
      </div>
      <div className="os-duel__score" aria-live="polite">
        {order.map((r, i) => (
          <div key={r.area} className={`os-duel__side${!tie && i === 0 ? ' is-lead' : ''}`}>
            <span className="os-duel__area">{r.area}</span>
            <strong>{points.get(r.area) ?? 0}</strong>
            <span className="os-muted os-small">{r.teams}{' '}{tx('os.DashboardScreen.93')}</span>
          </div>
        ))}
      </div>
      <p className="os-duel__verdict">{tie ? tx('os.DashboardScreen.94') : tx('os.DashboardScreen.95', { v0: top.area })}</p>
      <div className="os-duel__metrics">
        {metrics.map((m, mi) => (
          <div key={m.key} className="os-duel__metric">
            <span className="os-duel__label">{m.label}</span>
            {rows.map((r) => {
              const v = r[m.key] as number | null;
              const win = leaders[mi] === r.area;
              return (
                <div key={r.area} className={`os-duel__line${win ? ' is-win' : ''}`}>
                  <span>{r.area}</span>
                  <Bar value={v === null ? null : m.key === 'attDelta' || m.key === 'formGain' ? Math.max(0, v) : v} max={m.max} tone={win ? 'good' : 'ok'} />
                  <b>{v === null ? '—' : m.fmt(v)}</b>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="os-muted os-small">
        {tx('os.DashboardScreen.96')}
      </p>
    </section>
  );
}
