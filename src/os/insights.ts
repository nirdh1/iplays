import { tx } from '../i18n';
/**
 * Cockpit insights (phase A). Pure functions over the dashboard RPCs, so they
 * can be unit-tested and so every insight has a stable key that matches the
 * server's intervention key (kind + team id, or kind + 'club').
 * See supabase/migrations/20261111100000_club_interventions.sql.
 */

/** club_dashboard(): supabase/migrations/20261106400000_training_reports_dashboard.sql */
export interface TeamRow {
  team_id: string;
  name: string;
  held: number;
  held_marked: number;
  marked_cells: number;
  came: number;
  attendance_pct: number | null;
  missing_reports: number;
  upcoming: number;
  upcoming_no_plan: number;
  held_no_plan: number;
}
export interface Dash {
  days: number;
  generated_at: string;
  teams: TeamRow[];
  totals: { held: number; marked_cells: number; attendance_pct: number | null; missing_reports: number; upcoming: number; upcoming_no_plan: number; new_club_exercises: number };
}

/** club_team_results(): supabase/migrations/20261109200000_club_team_results.sql */
export interface TeamResult {
  team_id: string;
  name: string;
  linked: boolean;
  league_name: string | null;
  has_results: boolean;
  league_teams: number;
  last_result_at: string | null;
  pos: number | null;
  played: number | null;
  won: number | null;
  drawn: number | null;
  lost: number | null;
  goals_for: number | null;
  goals_against: number | null;
  points: number | null;
  form: string;
  ifa_coach: string | null;
  app_coaches: string[];
}

/** club_trends(): supabase/migrations/20261109400000_club_trends_drills.sql */
export interface Week {
  start: string;
  held: number;
  attendance_pct: number | null;
  plan_pct: number | null;
  report_pct?: number | null;
}
export interface Trends {
  weeks: Week[];
  teams: { team_id: string; name: string; weeks: Week[] }[];
}

/** The part of a drill-transfer suggestion an insight needs. */
export interface TransferLike {
  from: { name: string; teamIds: string[] };
  to: { name: string; teamIds: string[] };
  drills: { exercise_id: string; title: string }[];
}

/* ---------- numbers ---------- */

const FORM_PTS: Record<string, number> = { W: 3, D: 1, L: 0 };

export function formPpg(form: string): number | null {
  return form ? [...form].reduce((s, c) => s + (FORM_PTS[c] ?? 0), 0) / form.length : null;
}
/** Last-5 points per game against the season's: up / down / steady. */
export function trend(r: TeamResult): 'up' | 'down' | 'flat' | null {
  const season = r.played ? r.points! / r.played : null;
  const recent = formPpg(r.form);
  if (season === null || recent === null || (r.played ?? 0) < 4) return null;
  if (recent - season >= 0.4) return 'up';
  if (season - recent >= 0.4) return 'down';
  return 'flat';
}
export const pctOf = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);
export const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === 'number');
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};
/** Weeks that had trainings, newest last. */
export function heldWeeks(ws: Week[]) {
  return ws.filter((w) => w.held > 0);
}
/** Change between the average of the last 2 active weeks and the 2 before them. */
export function delta(ws: Week[], key: 'attendance_pct' | 'plan_pct' | 'report_pct'): number | null {
  const h = heldWeeks(ws);
  if (h.length < 3) return null;
  const now = avg(h.slice(-2).map((w) => w[key]));
  const before = avg(h.slice(-4, -2).map((w) => w[key]));
  return now === null || before === null ? null : Math.round(now - before);
}

/* ---------- insights ---------- */

/** Same kinds as club_interventions.kind on the server. */
export type InsightKind = 'missing_marks' | 'attendance_drop' | 'results_down' | 'missing_reports' | 'no_plan' | 'drill_transfer';

export interface Insight {
  /** kind + ':' + team id or 'club'; the server builds the same key */
  key: string;
  kind: InsightKind;
  teamId: string | null;
  level: 'critical' | 'warn' | 'chance';
  /** what happened (headline) */
  title: string;
  /** the fact behind it, with numbers */
  what: string;
  /** why it matters */
  why: string;
  /** what to do */
  todo: string;
  cta: string;
  href: string;
  /** extra facts the server stores (drill transfer: exercise ids, source team) */
  context?: Record<string, unknown>;
}

export const insightKey = (kind: InsightKind, teamId: string | null) => `${kind}:${teamId ?? 'club'}`;

/** Every insight we can back with real data, most urgent first (not yet cut to 3). */
export function allInsights(dash: Dash, results: TeamResult[], trends: Trends | null, transfer: TransferLike | null): Insight[] {
  const out: Insight[] = [];
  const noMarks = dash.teams.filter((x) => x.held > x.held_marked);
  if (noMarks.length) {
    const n = noMarks.reduce((s, x) => s + x.held - x.held_marked, 0);
    out.push({
      key: insightKey('missing_marks', null), kind: 'missing_marks', teamId: null, level: 'critical',
      title: tx('os.insights.0', { v0: n }),
      what: tx('os.insights.1', { v0: dash.days, v1: n, v2: noMarks.map((x) => x.name).join(', ') }),
      why: tx('os.insights.2'),
      todo: tx('os.insights.3'),
      cta: tx('os.insights.4'), href: '#os/calendar',
    });
  }
  // a team whose attendance dropped 10+ points over the last weeks
  const drops = (trends?.teams ?? [])
    .map((t) => ({ t, d: delta(t.weeks, 'attendance_pct') }))
    .filter((x) => x.d !== null && x.d <= -10)
    .sort((a, b) => a.d! - b.d!);
  if (drops.length) {
    const { t, d } = drops[0];
    out.push({
      key: insightKey('attendance_drop', t.team_id), kind: 'attendance_drop', teamId: t.team_id, level: 'critical',
      title: tx('os.insights.5', { v0: t.name }),
      what: tx('os.insights.6', { v0: -d! }),
      why: tx('os.insights.7'),
      todo: tx('os.insights.8'),
      cta: tx('os.insights.9'), href: '#os/calendar',
    });
  }
  const falling = results.filter((r) => trend(r) === 'down');
  if (falling.length) {
    const r = falling[0];
    const recent = formPpg(r.form);
    const season = r.played ? r.points! / r.played : null;
    out.push({
      key: insightKey('results_down', r.team_id), kind: 'results_down', teamId: r.team_id, level: 'warn',
      title: tx('os.insights.10', { v0: r.name }),
      what: tx('os.insights.11', { v0: r.form.length, v1: recent!.toFixed(1), v2: season!.toFixed(1), v3: falling.length > 1 ? tx('os.insights.54', { v0: falling.length - 1 }) : '' }),
      why: tx('os.insights.12'),
      todo: tx('os.insights.13'),
      cta: tx('os.insights.14'), href: '#os/dashboard',
    });
  }
  if (transfer && transfer.drills.length && transfer.to.teamIds[0]) {
    out.push({
      key: insightKey('drill_transfer', transfer.to.teamIds[0]), kind: 'drill_transfer', teamId: transfer.to.teamIds[0], level: 'chance',
      title: tx('os.insights.15', { v0: transfer.from.name, v1: transfer.to.name }),
      what: tx('os.insights.16', { v0: transfer.drills.length, v1: transfer.from.name, v2: transfer.to.name, v3: transfer.drills.map((d) => d.title).join(', ') }),
      why: tx('os.insights.17'),
      todo: tx('os.insights.18', { v0: transfer.to.name, v1: transfer.from.name }),
      cta: tx('os.insights.19'), href: `#os/library/${transfer.drills[0].exercise_id}`,
      context: { exercise_ids: transfer.drills.map((d) => d.exercise_id), from_team_id: transfer.from.teamIds[0] ?? null },
    });
  }
  const byMissing = [...dash.teams].filter((x) => x.missing_reports > 0).sort((a, b) => b.missing_reports - a.missing_reports);
  if (byMissing.length) {
    out.push({
      key: insightKey('missing_reports', null), kind: 'missing_reports', teamId: null, level: 'warn',
      title: tx('os.insights.20', { v0: dash.totals.missing_reports }),
      what: tx('os.insights.21', { v0: byMissing[0].name, v1: byMissing[0].missing_reports }),
      why: tx('os.insights.22'),
      todo: tx('os.insights.23'),
      cta: tx('os.insights.24'), href: '#os/day',
    });
  }
  const noPlan = dash.teams.filter((x) => x.upcoming_no_plan > 0).sort((a, b) => b.upcoming_no_plan - a.upcoming_no_plan);
  if (noPlan.length) {
    out.push({
      key: insightKey('no_plan', null), kind: 'no_plan', teamId: null, level: 'warn',
      title: tx('os.insights.25', { v0: dash.totals.upcoming_no_plan }),
      what: tx('os.insights.26', { v0: noPlan[0].name, v1: noPlan[0].upcoming_no_plan }),
      why: tx('os.insights.27'),
      todo: tx('os.insights.28'),
      cta: tx('os.insights.29'), href: '#os/plans',
    });
  }
  const rank = { critical: 0, warn: 1, chance: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** The three for the decision hub: urgent first, keeping one opportunity when there is one. */
export function topInsights(all: Insight[]): Insight[] {
  const chance = all.find((a) => a.level === 'chance');
  const top = all.filter((a) => a !== chance).slice(0, chance ? 2 : 3);
  return chance ? [...top, chance] : top;
}

/* ---------- setup guide ---------- */

export interface SetupStep {
  id: 'teams' | 'areas' | 'coaches' | 'attendance' | 'plans' | 'reports';
  label: string;
  /** what is there now, in numbers */
  detail: string;
  done: boolean;
  href: string;
  cta: string;
}

/**
 * What the club still needs so the cockpit shows the full picture
 * (user 2026-11-11: "אין דשבורד שמציג מה שדיברנו"). Each step is computed from
 * the same real numbers as the cockpit; nothing is assumed.
 */
export function setupSteps(dash: Dash, results: TeamResult[], areaOfName: (name: string) => string | null): SetupStep[] {
  const teams = dash.teams;
  const steps: SetupStep[] = [];
  steps.push({
    id: 'teams', label: tx('os.insights.30'), cta: tx('os.insights.31'),
    href: '#club/search', done: teams.length >= 2,
    detail: teams.length === 0 ? tx('os.insights.32') : tx('os.insights.33', { v0: teams.length }),
  });
  const areas = [...new Set(teams.map((t) => areaOfName(t.name)).filter((a): a is string => !!a))];
  if (areas.length > 0 || teams.length === 0) {
    steps.push({
      id: 'areas', label: tx('os.insights.34'), cta: tx('os.insights.35'),
      href: '#club/search', done: areas.length >= 2,
      detail: areas.length ? tx('os.insights.36', { v0: areas.join(', ') }) : tx('os.insights.37'),
    });
  }
  const withCoach = results.filter((r) => r.app_coaches.length > 0).length;
  steps.push({
    id: 'coaches', label: tx('os.insights.38'), cta: tx('os.insights.39'),
    href: '#club', done: teams.length > 0 && withCoach >= teams.length,
    detail: teams.length ? tx('os.insights.40', { v0: withCoach, v1: teams.length }) : tx('os.insights.41'),
  });
  const held = teams.reduce((s, t) => s + t.held, 0);
  const marked = teams.reduce((s, t) => s + t.held_marked, 0);
  steps.push({
    id: 'attendance', label: tx('os.insights.42'), cta: tx('os.insights.43'),
    href: '#os/calendar', done: held > 0 && marked === held,
    detail: held === 0 ? tx('os.insights.44', { v0: dash.days }) : tx('os.insights.45', { v0: marked, v1: held }),
  });
  const upcoming = teams.reduce((s, t) => s + t.upcoming, 0);
  const noPlan = teams.reduce((s, t) => s + t.upcoming_no_plan, 0);
  steps.push({
    id: 'plans', label: tx('os.insights.46'), cta: tx('os.insights.47'),
    href: '#os/plans', done: upcoming > 0 && noPlan === 0,
    detail: upcoming === 0 ? tx('os.insights.48') : tx('os.insights.49', { v0: upcoming - noPlan, v1: upcoming }),
  });
  const missing = teams.reduce((s, t) => s + t.missing_reports, 0);
  steps.push({
    id: 'reports', label: tx('os.insights.50'), cta: tx('os.insights.51'),
    href: '#os/day', done: held > 0 && missing === 0,
    detail: held === 0 ? tx('os.insights.52') : tx('os.insights.53', { v0: held - missing, v1: held }),
  });
  return steps;
}
