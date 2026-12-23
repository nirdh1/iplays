import { supabase } from '../lib/supabase';
import { fromJson, toSaveJson, type Plan } from '../os/plans/model';
import { fixDiagrams } from '../os/plans/api';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

function db() {
  if (!supabase) throw new Error('no backend');
  return supabase;
}
async function must<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

/* ------------------------------------------------------------ coach */
export type Sport = 'football' | 'basketball' | 'tennis' | 'swimming' | 'athletics' | 'other';
/** Labels for every value the database may hold (older businesses can still have tennis, swimming, ...). */
export const sportLabels: [Sport, string][] = [
  ['football', tx('studio.data.0')], ['basketball', tx('studio.data.1')], ['tennis', tx('studio.data.2')], ['swimming', tx('studio.data.3')], ['athletics', tx('studio.data.4')], ['other', tx('studio.data.5')],
];
/** The sports a coach can choose: football and basketball only. */
export const sports: [Sport, string][] = sportLabels.filter(([k]) => k === 'football' || k === 'basketball');
export type Business = {
  id: string; name: string; sport: Sport;
  /** set when the iPlays admin closed the business (data kept, can be reopened) */
  closed_at?: string | null;
  phone?: string; bio?: string; default_price?: number | null; default_venue?: string; default_minutes?: number;
  cancel_hours?: number; late_cancel_charge?: boolean; self_booking?: boolean; remind_hours?: number;
  pay_bit_phone?: string; pay_paybox_url?: string; pay_cash?: boolean;
};
export type Session = {
  id: string; title: string; starts_at: string; ends_at: string; venue: string; capacity: number;
  status: 'scheduled' | 'cancelled'; group_id: string | null; price?: number | null; series_id?: string | null; note?: string;
  /** the staff coach who runs it (null: the owner); undefined before the SQL runs */
  coach_user_id?: string | null;
};
export type Booking = { session_id: string; player_id: string; status: 'booked' | 'cancelled'; attendance: string; cancelled_at: string | null; booked_at: string | null };
export type Trainee = { player_id: string; first_name: string; last_name: string; shirt_number: number | null; position: string; birth_year: number | null };
export type Group = { id: string; name: string };

const bizColsBase = 'id,name,sport,phone,bio,default_price,default_venue,default_minutes,cancel_hours,late_cancel_charge,self_booking';
// columns that newer migrations add; until a migration runs, the app works without its columns
const bizExtras = ['remind_hours', 'pay_bit_phone,pay_paybox_url,pay_cash', 'closed_at'];
let bizCols = [bizColsBase, ...bizExtras].join(',');
export async function myBusinesses(userId: string): Promise<Business[]> {
  try {
    return await must<Business[]>(db().from('coaching_businesses').select(bizCols as '*').eq('owner_id', userId).order('created_at'));
  } catch (e) {
    const text = String((e as { message?: string })?.message ?? '');
    const missing = bizExtras.find((g) => bizCols.includes(g) && g.split(',').some((c) => text.includes(c)));
    if (!missing) throw e;
    bizCols = bizCols.replace(',' + missing, '');
    return myBusinesses(userId);
  }
}
export type BusinessPatch = Pick<Business, 'name' | 'sport'> & {
  phone: string; bio: string; default_price: number | null; default_venue: string; default_minutes: number;
  cancel_hours: number; late_cancel_charge: boolean; self_booking: boolean; remind_hours?: number;
  pay_bit_phone?: string; pay_paybox_url?: string; pay_cash?: boolean;
};
export const updateBusiness = (id: string, patch: Partial<BusinessPatch>) =>
  must<Business>(db().from('coaching_businesses').update(patch).eq('id', id).select(bizCols as '*').single());
export const createBusiness = (name: string, sport: Sport) =>
  must<Business>(db().from('coaching_businesses').insert({ name: name.trim(), sport }).select('id,name,sport').single());

// note comes with the coach-updates migration; until it runs, sessions load without it
// columns newer migrations add; until a migration runs the calendar works without them
let sessionCols = 'id,title,starts_at,ends_at,venue,capacity,status,group_id,price,series_id,note,coach_user_id';
export async function sessionsBetween(business: string, from: Date, to: Date): Promise<Session[]> {
  try {
    return await must<Session[]>(
      db().from('coaching_sessions').select(sessionCols as '*')
        .eq('business_id', business).gte('starts_at', from.toISOString()).lt('starts_at', to.toISOString()).order('starts_at'),
    );
  } catch (e) {
    const m = String((e as { message?: string })?.message ?? '');
    const col = ['coach_user_id', 'note'].find((c) => sessionCols.endsWith(',' + c) && m.includes(c));
    if (!col) throw e;
    sessionCols = sessionCols.slice(0, -(col.length + 1));
    return sessionsBetween(business, from, to);
  }
}
export const updateSession = (id: string, s: { title: string; starts_at: string; ends_at: string; venue: string; capacity: number; price: number | null }) =>
  must<null>(db().rpc('studio_update_session', {
    p_session: id, p_title: s.title, p_starts: s.starts_at, p_ends: s.ends_at, p_venue: s.venue, p_capacity: s.capacity, p_price: s.price,
  }));
export const bookingsFor = (business: string, sessionIds: string[]) =>
  sessionIds.length
    ? must<Booking[]>(db().from('coaching_bookings').select('session_id,player_id,status,attendance,cancelled_at,booked_at')
        .eq('business_id', business).in('session_id', sessionIds))
    : Promise.resolve([] as Booking[]);
export const sessionById = (id: string) =>
  must<Session>(db().from('coaching_sessions').select('id,title,starts_at,ends_at,venue,capacity,status,group_id').eq('id', id).single());
export const roster = (business: string) => must<Trainee[]>(db().rpc('studio_roster', { p_business: business }));
export const groups = (business: string) =>
  must<Group[]>(db().from('coaching_groups').select('id,name').eq('business_id', business).order('name'));

export type GroupMember = { group_id: string; player_id: string; left_at: string | null };
export const groupMembers = (business: string) =>
  must<GroupMember[]>(db().from('coaching_group_members').select('group_id,player_id,left_at').eq('business_id', business));
export const createGroup = (business: string, name: string) =>
  must<Group>(db().from('coaching_groups').insert({ business_id: business, name: name.trim() }).select('id,name').single());
export const renameGroup = (id: string, name: string) =>
  must<Group[]>(db().from('coaching_groups').update({ name: name.trim() }).eq('id', id).select('id,name'));
/** Adds or (softly) removes a trainee from a training group. Removal keeps the row with left_at, so history stays. */
export async function setGroupMember(business: string, group: string, player: string, on: boolean, existing: boolean) {
  if (on && !existing) {
    await must(db().from('coaching_group_members').insert({ group_id: group, business_id: business, player_id: player }));
    return;
  }
  await must(db().from('coaching_group_members').update({ left_at: on ? null : new Date().toISOString() })
    .eq('group_id', group).eq('player_id', player).select('group_id'));
}

export const createSession = (b: { business_id: string; group_id: string | null; title: string; starts_at: string; ends_at: string; venue: string; capacity: number; price?: number | null; note?: string }) =>
  must<Session>(db().from('coaching_sessions').insert(b).select('id,title,starts_at,ends_at,venue,capacity,status,group_id').single());
export const cancelSession = (id: string, reason: string) => must<number>(db().rpc('cancel_coaching_session', { p_session: id, p_reason: reason }));
export const attendance = (session: string) =>
  must<{ player_id: string; player_name: string; attendance: string }[]>(db().rpc('coaching_attendance', { p_session: session }));
export const markAttendance = (session: string, player: string, status: string) =>
  must<null>(db().rpc('set_coaching_attendance', { p_session: session, p_player: player, p_status: status }));
export const createInvite = (business: string) => must<string>(db().rpc('create_coaching_invite', { p_business: business }));
export const endRelationship = (business: string, player: string, reason: string) =>
  must<null>(db().rpc('end_coaching_relationship', { p_business: business, p_player: player, p_reason: reason }));

/* ------------------------------------------------------------ development (coach and family) */
export type DevKind = 'strength' | 'improvement' | 'goal' | 'measurement' | 'feedback';
export type DevEntry = {
  id: string; business_id: string; player_id: string; kind: DevKind; title: string; notes: string;
  measured_value: number | null; unit: string | null; recorded_at: string; visibility: 'family' | 'staff'; achieved_at: string | null;
};
export const devKinds: Record<DevKind, string> = {
  measurement: tx('studio.data.6'), goal: tx('studio.data.7'), strength: tx('studio.data.8'), improvement: tx('studio.data.9'), feedback: tx('studio.data.10'),
};
const devCols = 'id,business_id,player_id,kind,title,notes,measured_value,unit,recorded_at,visibility,achieved_at';
export const devFor = (player: string, business?: string) => {
  let q = db().from('coaching_development').select(devCols).eq('player_id', player);
  if (business) q = q.eq('business_id', business);
  return must<DevEntry[]>(q.order('recorded_at', { ascending: false }).limit(200));
};
export const addDev = (e: { business_id: string; player_id: string; kind: DevKind; title: string; notes: string; measured_value: number | null; unit: string | null; visibility: 'family' | 'staff' }) =>
  must<DevEntry>(db().from('coaching_development').insert(e).select(devCols).single());

export type HomeTask = {
  id: string; business_id: string; player_id: string; title: string; instructions: string; repetitions: string; due_date: string; done: boolean;
  /** From the library card (after the coach-builder SQL); empty before it. */
  exercise_id?: string | null; program_id?: string | null; follow_up_of?: string | null; duration_min?: number | null;
  equipment?: string; safety_notes?: string; coach_notes?: string; steps?: string[]; sport?: string | null;
  pitch_preset?: string | null; area_w_m?: number | null; area_l_m?: number | null; diagram?: unknown;
  comment?: string; video_url?: string | null; coach_feedback?: string; feedback_at?: string | null; completed_at?: string | null;
};
const taskBase = 'id,business_id,player_id,title,instructions,repetitions,due_date';
const taskCard = ',exercise_id,program_id,follow_up_of,duration_min,equipment,safety_notes,coach_notes,steps,sport,pitch_preset,area_w_m,area_l_m,diagram';
type TaskRow = Omit<HomeTask, 'done'> & { coaching_home_completions: { completed_at?: string; comment?: string; video_url?: string | null; coach_feedback?: string; feedback_at?: string | null }[] | { completed_at?: string }[] | null };
/** A player's tasks; player null = every task of the business (the coach's home-practice board). */
export async function tasksFor(player: string | null, business?: string): Promise<HomeTask[]> {
  const run = (cols: string) => {
    let q = db().from('coaching_home_tasks').select(cols);
    if (player) q = q.eq('player_id', player);
    if (business) q = q.eq('business_id', business);
    return must<TaskRow[]>(q.order('due_date', { ascending: false }).limit(player ? 100 : 300) as never);
  };
  const rows = await run(`${taskBase}${taskCard},coaching_home_completions(completed_at,comment,video_url,coach_feedback,feedback_at)`)
    .catch(() => run(`${taskBase},coaching_home_completions(task_id)`));
  return rows.map(({ coaching_home_completions, ...t }) => {
    const c = (coaching_home_completions ?? [])[0] as Record<string, string | null> | undefined;
    return {
      ...t, done: !!c, completed_at: c?.completed_at ?? null, comment: c?.comment ?? '', video_url: c?.video_url ?? null,
      coach_feedback: c?.coach_feedback ?? '', feedback_at: c?.feedback_at ?? null,
    };
  });
}
export const addTask = (t: {
  business_id: string; player_id: string; title: string; instructions: string; repetitions: string; due_date: string;
  exercise_id?: string | null; program_id?: string | null; follow_up_of?: string | null; coach_notes?: string; duration_min?: number | null;
}) => {
  // only send the new columns when used, so the old form keeps working before the SQL runs
  const row = Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return must<null>(db().from('coaching_home_tasks').insert({ ...row, title: t.title, instructions: t.instructions, repetitions: t.repetitions }));
};
export const setTaskDone = (task: string, done: boolean) =>
  done ? must<null>(db().from('coaching_home_completions').insert({ task_id: task })) : must<null>(db().from('coaching_home_completions').delete().eq('task_id', task));
/** Family: done, with a comment and an optional link to their own video (no upload). */
export const reportHomeTask = (task: string, comment: string, video: string) =>
  must<null>(db().rpc('studio_home_report', { p_task: task, p_comment: comment, p_video: video }));
/** Coach: feedback on a done task. */
export const homeFeedback = (task: string, text: string) => must<null>(db().rpc('studio_home_feedback', { p_task: task, p_text: text }));
/** Links a family may attach: their own video on YouTube, Vimeo, Google Drive or Google Photos. */
export const okVideoLink = (u: string) =>
  /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|vimeo\.com|drive\.google\.com|photos\.app\.goo\.gl)\/[^\s<>"]+$/.test(u.trim()) && u.trim().length <= 300;

/* ------------------------------------------------------------ programs (multi-week, owner only) */
export type ProgramStatus = 'active' | 'done' | 'archived';
export type Program = {
  id: string; business_id: string; player_id: string | null; group_id: string | null; title: string; goal: string;
  start_on: string; end_on: string; sessions_per_week: number; plan_ids: string[]; home_exercise_ids: string[];
  goals: string; baseline: string; progress: { on: string; text: string }[]; final_evaluation: string; status: ProgramStatus; updated_at: string;
};
const programCols = 'id,business_id,player_id,group_id,title,goal,start_on,end_on,sessions_per_week,plan_ids,home_exercise_ids,goals,baseline,progress,final_evaluation,status,updated_at';
/** null before the SQL runs. */
export const programs = (business: string, player?: string) => {
  let q = db().from('coaching_programs').select(programCols).eq('business_id', business).neq('status', 'archived');
  if (player) q = q.eq('player_id', player);
  return must<Program[]>(q.order('start_on', { ascending: false }).limit(200)).catch(() => null);
};
export const program = (id: string) => must<Program | null>(db().from('coaching_programs').select(programCols).eq('id', id).maybeSingle());
export const saveProgram = (id: string | null, business: string, p: Omit<Program, 'id' | 'business_id' | 'progress' | 'updated_at'>) =>
  must<string>(db().rpc('studio_save_program', { p_id: id, p_business: business, p }));
export const programProgress = (id: string, text: string) => must<null>(db().rpc('studio_program_progress', { p_id: id, p_text: text }));
export const programWeeks = (p: Pick<Program, 'start_on' | 'end_on'>) =>
  Math.max(1, Math.ceil((Date.parse(p.end_on) - Date.parse(p.start_on)) / 86400000 / 7 + 1 / 7));

export const setGoalAchieved = (entry: string, on: boolean) => must<null>(db().rpc('studio_set_goal_achieved', { p_entry: entry, p_on: on }));

/* ------------------------------------------------------------ coach ledger (income and expenses, owner only) */
export type LedgerKind = 'income' | 'expense';
export type LedgerCategory = 'lesson' | 'package' | 'other_income' | 'coach' | 'equipment' | 'venue' | 'transport' | 'other_expense';
export const ledgerCategories: { id: LedgerCategory; kind: LedgerKind; label: string }[] = [
  { id: 'lesson', kind: 'income', label: tx('studio.data.11') }, { id: 'package', kind: 'income', label: tx('studio.data.12') },
  { id: 'other_income', kind: 'income', label: tx('studio.data.13') },
  { id: 'coach', kind: 'expense', label: tx('studio.data.14') }, { id: 'venue', kind: 'expense', label: tx('studio.data.15') },
  { id: 'equipment', kind: 'expense', label: tx('studio.data.16') }, { id: 'transport', kind: 'expense', label: tx('studio.data.17') },
  { id: 'other_expense', kind: 'expense', label: tx('studio.data.18') },
];
export type PayMethod = 'cash' | 'bit' | 'paybox' | 'transfer' | 'card' | 'check' | 'other';
export const payMethods: [PayMethod, string][] = [
  ['cash', tx('studio.data.19')], ['bit', tx('studio.data.20')], ['paybox', tx('studio.data.21')], ['transfer', tx('studio.data.22')], ['card', tx('studio.data.23')], ['check', tx('studio.data.24')], ['other', tx('studio.data.5')],
];
export const payMethodLabel = (m: PayMethod | null | undefined) => payMethods.find((x) => x[0] === m)?.[1] ?? '';
export type LedgerEntry = {
  id: string; business_id: string; kind: LedgerKind; category: LedgerCategory; amount: number; occurred_on: string; note: string; player_id: string | null;
  method?: PayMethod | null;
};
const ledgerCols = 'id,business_id,kind,category,amount,occurred_on,note,player_id,method';
export const ledgerBetween = async (business: string, from: Date, to: Date) =>
  (await must<LedgerEntry[]>(db().from('coaching_ledger').select(ledgerCols).eq('business_id', business)
    .gte('occurred_on', isoDay(from)).lt('occurred_on', isoDay(to)).order('occurred_on', { ascending: false }).limit(2000)))
    .map((e) => ({ ...e, amount: Number(e.amount) }));
export const addLedger = (e: { business_id: string; kind: LedgerKind; category: LedgerCategory; amount: number; occurred_on: string; note: string; player_id: string | null; method?: PayMethod | null }) =>
  must<LedgerEntry>(db().from('coaching_ledger').insert(e).select(ledgerCols).single());
export const updateLedger = (id: string, e: { kind: LedgerKind; category: LedgerCategory; amount: number; occurred_on: string; note: string; player_id: string | null; method?: PayMethod | null }) =>
  must<null>(db().from('coaching_ledger').update(e).eq('id', id));
export const deleteLedger = (id: string) => must<null>(db().from('coaching_ledger').delete().eq('id', id));
export function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const money = (n: number) => `₪${Math.round(n).toLocaleString(intlLocale())}`;

/* ------------------------------------------------------------ family */
export type Child = {
  player_id: string; first_name: string; last_name: string; birth_year: number | null; team_names: string[]; is_self: boolean;
  shirt_number: number | null; position: string;
};
export type OpenSession = {
  session_id: string; player_id: string; player_name: string; business_name: string; title: string;
  starts_at: string; ends_at: string; venue: string; capacity: number; booked: number; is_booked: boolean;
  /** the coach's note to participants ("להגיע עם נעלי ספורט"); empty before the SQL runs */
  note?: string;
  /** the topic of the session from the coach's plan: title and goal only, never the exercises */
  topic?: string;
};
export const myChildren = () => must<Child[]>(db().rpc('studio_children'));
export const setPlayerCard = (player: string, num: number | null, position: string) =>
  must<null>(db().rpc('studio_set_player_card', { p_player: player, p_number: num, p_position: position }));
export type Summary = { attended: number; past_sessions: number; streak: number };
export const playerSummary = async (player: string) =>
  (await must<Summary[]>(db().rpc('studio_player_summary', { p_player: player })))[0] ?? { attended: 0, past_sessions: 0, streak: 0 };
export type Band = { title: string; unit: string; band: 'top10' | 'top25' | 'top50' | 'progress'; cohort: number };
export const cohortBands = (player: string) => must<Band[]>(db().rpc('studio_cohort_bands', { p_player: player }));
export const teamPrivateCount = (player: string) => must<number | null>(db().rpc('studio_team_private_count', { p_player: player }));
/** The player's trainings per week next to players of the same birth year (studio_peer_rhythm).
 *  source 'data' = real medians from 30+ players; 'default' = the 3 + 1 recommendation. */
export type PeerRhythm = {
  birth_year: number | null; cohort: number | null; source: 'data' | 'default';
  typical_team: number; typical_extra: number; extra_share: number | null;
  mine_team: number; mine_extra: number; week_team: number; week_extra: number; week_done: number;
  band: 'top10' | 'top25' | 'top50' | null;
};
/** null before the SQL runs, so the home screen just leaves the card out. */
export const peerRhythm = (player: string) =>
  must<PeerRhythm | null>(db().rpc('studio_peer_rhythm', { p_player: player })).catch(() => null);
export const inviteName = (token: string) => must<string | null>(db().rpc('coaching_invite_name', { p_token: token }));
export const acceptInvite = (token: string, player: string) => must<null>(db().rpc('accept_coaching_invite', { p_token: token, p_player: player }));
export const addChild = (first: string, last: string, birthYear: number | null) =>
  must<string>(db().rpc('add_family_child', { p_first: first, p_last: last, p_birth_year: birthYear }));
export async function familySessions(): Promise<OpenSession[]> {
  const [list, notes, plans] = await Promise.all([
    must<OpenSession[]>(db().rpc('parent_coaching_sessions')),
    must<{ session_id: string; note: string }[]>(db().rpc('studio_family_session_notes')).catch(() => []),
    familyPlanSummaries(),
  ]);
  const byId = new Map((notes ?? []).map((n) => [n.session_id, n.note]));
  const planOf = new Map((plans ?? []).map((p) => [p.session_id, p.goal ? `${p.title} · ${p.goal}` : p.title]));
  return list.map((x) => ({
    ...x,
    ...(byId.has(x.session_id) ? { note: byId.get(x.session_id) } : {}),
    ...(planOf.has(x.session_id) ? { topic: planOf.get(x.session_id) } : {}),
  }));
}
export const setSessionNote = (session: string, note: string) =>
  must<number>(db().rpc('studio_set_session_note', { p_session: session, p_note: note }));
export const book = (session: string, player: string, on: boolean) =>
  must<null>(db().rpc('set_coaching_booking', { p_session: session, p_player: player, p_book: on }));

/* ------------------------------------------------------------ player profile, team, rides */
export type Foot = 'right' | 'left' | 'both';
export const footLabel: Record<Foot, string> = { right: tx('studio.data.25'), left: tx('studio.data.26'), both: tx('studio.data.27') };
/** Same lists as position_list() in the database. Other sports: free text. */
export const positionsFor = (sport: string | null | undefined): string[] =>
  sport === 'basketball' ? [tx('studio.data.28'), tx('studio.data.29'), tx('studio.data.30'), tx('studio.data.31'), tx('studio.data.32')]
    : sport === 'football' || !sport ? [tx('studio.data.33'), tx('studio.data.34'), tx('studio.data.35'), tx('studio.data.36'), tx('studio.data.37'), tx('studio.data.38'), tx('studio.data.39'), tx('studio.data.40'), tx('studio.data.41'), tx('studio.data.42')]
    : [];
/** Football lines for the coach's squad mix. */
export function lineOf(position: string): 'gk' | 'def' | 'mid' | 'att' | null {
  const p = position.trim();
  if (!p) return null;
  if (p.includes('שוער')) return 'gk';
  if (/בלם|מגן|הגנה/.test(p)) return 'def';
  if (/קשר|רכז/.test(p)) return 'mid';
  if (/חלוץ|כנף|התקפה|קלע|פורוורד|סנטר/.test(p)) return 'att';
  return null;
}
export type ProfileTeam = { team_id: string; name: string; club: string | null; sport: string; age_group: string; member: boolean };
export type TeamEvent = {
  kind: 'training' | 'match'; id: string; team_id: string; team_name: string; title: string; starts_at: string; venue: string;
  drivers: number; free_seats: number; needs: number; seated: boolean; needs_ride: boolean;
};
export type ChildProfile = { strong_foot: Foot | null; teams: ProfileTeam[]; pending: { id: string; team_id: string; name: string }[]; events: TeamEvent[] };
export const childProfile = (player: string) => must<ChildProfile>(db().rpc('studio_child_profile', { p_player: player }));
export const setPlayerProfile = (player: string, num: number | null, position: string, foot: Foot | null) =>
  must<null>(db().rpc('studio_set_player_profile', { p_player: player, p_number: num, p_position: position, p_strong_foot: foot }));

export type RosterProfile = { player_id: string; strong_foot: Foot | null; secondary_positions: string[]; team_names: string[]; sport: string | null };
export const rosterProfile = (business: string) => must<RosterProfile[]>(db().rpc('studio_roster_profile', { p_business: business }));
export type RosterGame = { player_id: string; match_id: string; team_name: string; starts_at: string; opponent: string; home: boolean; competition: string };
export const rosterGames = (business: string, days = 14) => must<RosterGame[]>(db().rpc('studio_roster_games', { p_business: business, p_days: days }));

/* ------------------------------------------------------------ team schedule (next to private sessions) */
export type TeamItem = TeamEvent & { player_id: string; first_name: string; minutes: number; canceled: boolean; absent: boolean };
export const familyTeamEvents = (days = 21) => must<TeamItem[]>(db().rpc('studio_family_team_events', { p_days: days }));
/** 'range' = still absent because of a longer report (e.g. a vacation). */
export const setTeamAttendance = (player: string, kind: 'training' | 'match', event: string, coming: boolean) =>
  must<'ok' | 'range'>(db().rpc('studio_set_team_attendance', { p_player: player, p_kind: kind, p_event: event, p_coming: coming }));

/* ------------------------------------------------------------ training photo albums (links only) */
export type SessionAlbum = { id: string; session_id: string; title: string; provider: string; url: string; created_at: string };
export type PlayerAlbum = { id: string; session_id: string; session_title: string; starts_at: string; title: string; provider: string; url: string };
export const sessionAlbums = (session: string) => must<SessionAlbum[]>(db().rpc('studio_session_albums', { p_session: session }));
export const playerAlbums = (player: string) => must<PlayerAlbum[]>(db().rpc('studio_player_albums', { p_player: player }));
export const addSessionAlbum = (session: string, title: string, provider: string, url: string, consentVersion: string) =>
  must<string>(db().rpc('studio_add_session_album', { p_session: session, p_title: title, p_provider: provider, p_url: url, p_consent: true, p_consent_version: consentVersion }));
export const removeSessionAlbum = (album: string) => must<null>(db().rpc('studio_remove_session_album', { p_album: album }));

/* ------------------------------------------------------------ training report */
/** Coach-recorded objective tests. Lower is better for times. Never body measurements. */
export const measures: { title: string; unit: string }[] = [
  { title: tx('studio.data.43'), unit: tx('studio.data.44') }, { title: tx('studio.data.45'), unit: tx('studio.data.44') }, { title: tx('studio.data.46'), unit: tx('studio.data.44') },
  { title: tx('studio.data.47'), unit: tx('studio.data.44') }, { title: tx('studio.data.48'), unit: tx('studio.data.49') }, { title: tx('studio.data.50'), unit: tx('studio.data.51') },
  { title: tx('studio.data.52'), unit: tx('studio.data.53') },
];
export const focusTags = [tx('studio.data.54'), tx('studio.data.55'), tx('studio.data.56'), tx('studio.data.57'), tx('studio.data.58'), tx('studio.data.59'), tx('studio.data.60'), tx('studio.data.61'), tx('studio.data.62')];
export const REPORT_PREFIX = tx('studio.data.63');
export const lowerIsBetter = (unit: string | null | undefined) => /^(s|sec|שנ)/i.test((unit ?? '').trim());

/* ------------------------------------------------------------ helpers */
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'numeric' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' });
export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
export function startOfWeek(d = new Date()) {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  s.setDate(s.getDate() - s.getDay()); // Sunday, as in Israel
  return s;
}
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
export function friendly(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? '');
  if (m.includes('session full')) return tx('studio.data.64');
  if (m.includes('too many cards')) return tx('studio.data.65');
  if (m.includes('bad validity')) return tx('studio.data.66');
  if (m.includes('coupon not valid')) return tx('studio.data.67');
  if (m.includes('coupon used up')) return tx('studio.data.68');
  if (m.includes('session unavailable')) return tx('studio.data.69');
  if (m.includes('not linked')) return tx('studio.data.70');
  if (m.includes('not in group')) return tx('studio.data.71');
  if (m.includes('capacity below')) return tx('studio.data.72');
  if (m.includes('not authorized')) return tx('studio.data.73');
  if (m.includes('slot unavailable')) return tx('studio.data.74');
  if (m.includes('too many bookings')) return tx('studio.data.75');
  if (m.includes('not full')) return tx('studio.data.76');
  if (m.includes('already booked')) return tx('studio.data.77');
  if (m.includes('ride taken')) return tx('studio.data.78');
  if (m.includes('not booked')) return tx('studio.data.79');
  if (m.includes('series ended')) return tx('studio.data.80');
  if (m.includes('start in the past')) return tx('studio.data.81');
  if (m.includes('card full')) return tx('studio.data.82');
  if (m.includes('no manual punch')) return tx('studio.data.83');
  if (m.includes('too many messages')) return tx('studio.data.84');
  if (m.includes('no recipients')) return tx('studio.data.85');
  if (m.includes('reminder sent')) return tx('studio.data.86');
  if (m.includes('bad message')) return tx('studio.data.87');
  if (m.includes('invite')) return tx('studio.data.88');
  if (m.includes('date in the future')) return tx('studio.data.89');
  if (m.includes('exercise not found')) return tx('studio.data.90');
  if (m.includes('more rounds than stations')) return tx('studio.data.91');
  if (m.includes('2 to 8 stations')) return tx('studio.data.92');
  if (m.includes('needs an exercise or a title')) return tx('studio.data.93');
  if (m.includes('plan not found')) return tx('studio.data.94');
  if (m.includes('not on staff')) return tx('studio.data.95');
  if (m.includes('own club')) return tx('studio.data.96');
  if (m.includes('too many invites')) return tx('studio.data.97');
  if (m.includes('session in use')) return tx('studio.data.98');
  if (m.includes('bad time')) return tx('studio.data.99');
  if (m.includes('slug taken')) return tx('studio.data.100');
  if (m.includes('bad slug')) return tx('studio.data.101');
  if (m.includes('page off')) return tx('studio.data.102');
  if (m.includes('bad phone')) return tx('studio.data.103');
  if (m.includes('not adult')) return tx('studio.data.104');
  if (m.includes('too many requests')) return tx('studio.data.105');
  if (m.includes('missing name')) return tx('studio.data.106');
  if (m.includes('bad answers')) return tx('studio.data.107');
  if (m.includes('check constraint') || m.includes('some_value')) return tx('studio.data.108');
  return tx('studio.data.109');
}

/** A trainee's bookings in one business, with the session each belongs to. */
export async function traineeHistory(business: string, player: string) {
  const bookings = await must<Booking[]>(
    db().from('coaching_bookings').select('session_id,player_id,status,attendance,cancelled_at,booked_at').eq('business_id', business).eq('player_id', player),
  );
  const ids = bookings.map((b) => b.session_id);
  const sessions = ids.length
    ? await must<Session[]>(db().from('coaching_sessions').select('id,title,starts_at,ends_at,venue,capacity,status,group_id').in('id', ids).order('starts_at', { ascending: false }))
    : [];
  return sessions.map((s) => ({ session: s, booking: bookings.find((b) => b.session_id === s.id)! }));
}

/** Measurements grouped by name, oldest first, with the personal best (lower or higher is better is guessed from the unit). */
export function measurementSeries(entries: DevEntry[]) {
  const by = new Map<string, DevEntry[]>();
  entries.filter((e) => e.kind === 'measurement' && e.measured_value != null).forEach((e) => by.set(e.title, [...(by.get(e.title) ?? []), e]));
  return [...by.entries()].map(([title, list]) => {
    const pts = [...list].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    const unit = pts[pts.length - 1].unit ?? '';
    const lowerBetter = lowerIsBetter(unit);
    const vals = pts.map((p) => p.measured_value!);
    const best = lowerBetter ? Math.min(...vals) : Math.max(...vals);
    const first = vals[0], last = vals[vals.length - 1];
    const improved = pts.length > 1 && (lowerBetter ? last < first : last > first);
    return { title, unit, pts, best, first, last, improved, lowerBetter };
  });
}

/* ------------------------------------------------------------ coach's own trainee records */
/** The coach's private card for one trainee. Families never see it. */
export type TraineeDetails = { contact_name: string; contact_phone: string; price: number | null; notes: string };
export const traineeDetails = async (business: string, player: string) =>
  (await must<TraineeDetails[]>(db().from('coaching_trainee_details').select('contact_name,contact_phone,price,notes')
    .eq('business_id', business).eq('player_id', player)))[0] ?? null;
/**
 * Update the row, or insert it the first time. Not an upsert: PostgREST's upsert also sets
 * business_id and player_id on conflict, and only the detail columns may be updated.
 */
export async function saveTraineeDetails(business: string, player: string, d: TraineeDetails) {
  const fields = { ...d, updated_at: new Date().toISOString() };
  const updated = await must<{ player_id: string }[]>(
    db().from('coaching_trainee_details').update(fields).eq('business_id', business).eq('player_id', player).select('player_id'),
  );
  if (updated.length) return null;
  return must<null>(db().from('coaching_trainee_details').insert({ business_id: business, player_id: player, ...fields }));
}
/** The coach adds a child by name, before the family has an account. */
export const addTrainee = (business: string, first: string, last: string, birthYear: number | null) =>
  must<string>(db().rpc('studio_add_trainee', { p_business: business, p_first: first, p_last: last, p_birth_year: birthYear }));
/** Who already joined for a trainee: a parent, the player himself. */
export const traineeFamily = (business: string, player: string) =>
  must<{ parent: boolean; self: boolean } | null>(db().rpc('studio_trainee_family', { p_business: business, p_player: player }));
/** One-use link (14 days) for the parent or for the child himself. */
export const traineeLink = (business: string, player: string, relation: 'parent' | 'self') =>
  must<string>(db().rpc('studio_trainee_link', { p_business: business, p_player: player, p_relation: relation }));
export type InviteTrainee = { player_id: string; first_name: string; birth_year: number | null; relation?: 'parent' | 'self' | null };
export const inviteTrainee = (token: string) => must<InviteTrainee | null>(db().rpc('studio_invite_trainee', { p_token: token }));
export const claimTrainee = (token: string, self: boolean) => must<string>(db().rpc('studio_claim_trainee', { p_token: token, p_self: self }));

/* ------------------------------------------------------------ punch cards and balances */
/** Positive balance = the family owes the coach. Nothing is charged through iPlays. */
export type Account = {
  player_id: string; charged: number; paid: number; balance: number; uncovered: number;
  sessions_left: number; cards_open: number; next_expiry: string | null;
};
export type Card = {
  id: string; sessions_total: number; price: number; started_on: string; expires_on: string | null; note: string;
  closed: boolean; used: number; manual: number;
};
const numAcc = (a: Account): Account => ({ ...a, charged: Number(a.charged), paid: Number(a.paid), balance: Number(a.balance) });
export const accounts = async (business: string) => (await must<Account[]>(db().rpc('studio_accounts', { p_business: business }))).map(numAcc);
export const traineeAccount = async (business: string, player: string) => {
  const r = await must<{ account: Account | null; cards: Card[] } | null>(db().rpc('studio_trainee_account', { p_business: business, p_player: player }));
  return r ? { account: r.account ? numAcc(r.account) : null, cards: r.cards.map((c) => ({ ...c, price: Number(c.price) })) } : null;
};
export const addCard = (business: string, player: string, c: { sessions: number; price: number; started: string; expires: string | null; note: string }) =>
  must<string>(db().rpc('studio_add_package', {
    p_business: business, p_player: player, p_sessions: c.sessions, p_price: c.price, p_started: c.started, p_expires: c.expires, p_note: c.note,
  }));
export type BusinessCard = Omit<Card, 'manual'> & { player_id: string };
/** All punch cards in the business; [] before the cards-overview SQL runs. */
export const businessCards = async (business: string): Promise<BusinessCard[] | null> => {
  try {
    const r = await must<BusinessCard[]>(db().rpc('studio_business_cards', { p_business: business }));
    return (r ?? []).map((c) => ({ ...c, price: Number(c.price), used: Number(c.used) }));
  } catch { return null; }
};
export const punchCard = (card: string, add: boolean) => must<null>(db().rpc('studio_package_adjust', { p_package: card, p_add: add }));
export const closeCard = (card: string) => must<null>(db().rpc('studio_close_package', { p_package: card }));
export type FamilyAccount = { business_name: string; balance: number; sessions_left: number; cards_open: number; next_expiry: string | null; card_total: number | null };
export const familyAccount = async (player: string) =>
  (await must<FamilyAccount[]>(db().rpc('studio_family_account', { p_player: player }))).map((a) => ({ ...a, balance: Number(a.balance) }));

/* ------------------------------------------------------------ price list (single session + punch cards) */
/** A punch-card offer on the coach's price list. Selling one to a trainee is still addCard. */
export type PriceCard = { id: string; sessions: number; price: number; valid_days: number | null; title: string };
export type PriceList = { single: number | null; cards: PriceCard[] };
const numCards = (c: PriceCard[] | null | undefined): PriceCard[] => (c ?? []).map((x) => ({ ...x, price: Number(x.price) }));
/** The owner's list; null before the price-list SQL runs. */
export const priceList = async (business: string): Promise<PriceList | null> => {
  try {
    const r = await must<PriceList>(db().rpc('studio_price_list', { p_business: business }));
    return { single: r.single == null ? null : Number(r.single), cards: numCards(r.cards) };
  } catch { return null; }
};
export const savePriceCard = (business: string, c: { id: string | null; sessions: number; price: number; valid_days: number | null; title: string }) =>
  must<string>(db().rpc('studio_save_price_card', {
    p_business: business, p_id: c.id, p_sessions: c.sessions, p_price: c.price, p_valid_days: c.valid_days, p_title: c.title,
  }));
export const deletePriceCard = (id: string) => must<null>(db().rpc('studio_delete_price_card', { p_id: id }));
export type FamilyPrices = { business_id: string; business_name: string; single: number | null; cards: PriceCard[] };
/** Each coach's prices for one child; [] before the SQL runs. */
export const familyPrices = async (player: string): Promise<FamilyPrices[]> => {
  try {
    return (await must<FamilyPrices[]>(db().rpc('studio_family_prices', { p_player: player })))
      .map((b) => ({ ...b, single: b.single == null ? null : Number(b.single), cards: numCards(b.cards) }));
  } catch { return []; }
};
/** "10 אימונים · ₪1,300 · תוקף 4 חודשים" */
export const cardLabel = (c: PriceCard) => [
  c.title || tx('studio.data.110', { v0: c.sessions }), c.title ? tx('studio.data.110', { v0: c.sessions }) : '', money(c.price),
  c.valid_days ? tx('studio.data.111', { v0: validLabel(c.valid_days) }) : '',
].filter(Boolean).join(' · ');
export const validLabel = (days: number) =>
  days % 30 === 0 ? (days === 30 ? tx('studio.data.112') : days === 60 ? tx('studio.data.113') : tx('studio.data.114', { v0: days / 30 })) : days % 7 === 0 ? (days === 7 ? tx('studio.data.115') : tx('studio.data.116', { v0: days / 7 })) : tx('studio.data.117', { v0: days });
/** Per-session price of a card, rounded: "₪130 לאימון". */
export const perSession = (c: PriceCard) => money(Math.round(c.price / c.sessions));

/* ------------------------------------------------------------ fixed (weekly) sessions */
export const createSeries = (b: {
  business: string; title: string; first: string; minutes: number; venue: string; capacity: number; price: number | null;
  weeks: number; group: string | null; players: string[];
}) => must<string>(db().rpc('studio_create_series', {
  p_business: b.business, p_title: b.title, p_first: b.first, p_minutes: b.minutes, p_venue: b.venue, p_capacity: b.capacity,
  p_price: b.price, p_weeks: b.weeks, p_group: b.group, p_players: b.players,
}));
export const extendSeries = (series: string, weeks: number) => must<number>(db().rpc('studio_extend_series', { p_series: series, p_weeks: weeks }));
export const endSeries = (series: string, reason: string) => must<number>(db().rpc('studio_end_series', { p_series: series, p_reason: reason }));
export const seriesMembers = (series: string) =>
  must<{ player_id: string }[]>(db().from('coaching_series_members').select('player_id').eq('series_id', series));
export const familyFixed = () => must<{ session_id: string; player_id: string; series_id: string }[]>(db().rpc('studio_family_fixed'));

/* ------------------------------------------------------------ rides to a coach's session */
export type RideDir = 'to' | 'from' | 'both';
export const rideDirLabel: Record<RideDir, string> = { to: tx('studio.data.118'), from: tx('studio.data.119'), both: tx('studio.data.120') };
export type RideNeed = {
  id: string; player_id: string; first_name: string; direction: RideDir; area: string; note: string;
  mine: boolean; taken: boolean; taken_by_me: boolean; driver_name: string | null; driver_phone: string | null;
  address: string | null; asker_phone: string | null;
};
export const sessionRides = (session: string) => must<RideNeed[]>(db().rpc('studio_session_rides', { p_session: session }));
export const requestRide = (session: string, player: string, dir: RideDir, area: string, address: string, note: string) =>
  must<string>(db().rpc('studio_ride_request', { p_session: session, p_player: player, p_direction: dir, p_area: area, p_address: address, p_note: note }));
export const withdrawRide = (need: string) => must<null>(db().rpc('studio_ride_withdraw', { p_need: need }));
export const takeRide = (need: string, take: boolean) => must<null>(db().rpc('studio_ride_take', { p_need: need, p_take: take }));
export const familyRides = () => must<{ session_id: string; open_needs: number; my_status: 'waiting' | 'taken' | null }[]>(db().rpc('studio_family_rides'));

/* ------------------------------------------------------------ free hours, self booking, waitlist, cancel policy */
export type Availability = { id: string; weekday: number; start_time: string; end_time: string; slot_minutes: number; venue: string; price: number | null };
export const availability = (business: string) =>
  must<Availability[]>(db().from('coaching_availability').select('id,weekday,start_time,end_time,slot_minutes,venue,price')
    .eq('business_id', business).order('weekday').order('start_time'));
export const addAvailability = (business: string, a: Omit<Availability, 'id'>) =>
  must<null>(db().from('coaching_availability').insert({ business_id: business, ...a }));
export const deleteAvailability = (id: string) => must<null>(db().from('coaching_availability').delete().eq('id', id));
export type Slot = { business_id: string; business_name: string; starts_at: string; ends_at: string; venue: string; price: number | null };
export const familySlots = (player: string, days = 14) => must<Slot[]>(db().rpc('studio_family_slots', { p_player: player, p_days: days }));
export const bookSlot = (player: string, business: string, starts: string) =>
  must<string>(db().rpc('studio_book_slot', { p_player: player, p_business: business, p_starts: starts }));
export const setWaitlist = (session: string, player: string, on: boolean) =>
  must<null>(db().rpc('studio_set_waitlist', { p_session: session, p_player: player, p_on: on }));
export const myWaitlist = () => must<{ session_id: string; player_id: string; place: number }[]>(db().rpc('studio_my_waitlist'));
export type Policy = { business_id: string; business_name: string; cancel_hours: number; late_cancel_charge: boolean; self_booking: boolean };
export const familyPolicies = () => must<Policy[]>(db().rpc('studio_family_policies'));
export type SessionExtras = { waitlist: { player_id: string; first_name: string; last_name: string }[]; late: { player_id: string; first_name: string; last_name: string; cancelled_at: string }[] };
export const sessionExtras = (session: string) => must<SessionExtras | null>(db().rpc('studio_session_extras', { p_session: session }));
export const waiveLateCancel = (session: string, player: string) => must<null>(db().rpc('studio_waive_late_cancel', { p_session: session, p_player: player }));

/* ------------------------------------------------------------ bell, reminders, messages */
export type InboxRow = { id: string; kind: string; title: string; body: string; url: string; created_at: string; read_at: string | null };
export const inbox = () =>
  must<InboxRow[]>(db().from('notification_outbox').select('id,kind,title,body,url,created_at,read_at').order('created_at', { ascending: false }).limit(50));
export async function unreadInbox(): Promise<number> {
  const { count, error } = await db().from('notification_outbox').select('id', { count: 'exact', head: true }).is('read_at', null);
  return error ? 0 : count ?? 0;
}
export const markInboxRead = () => must<null>(db().rpc('mark_notifications_read', { p_ids: null }));
/** Queue my due session reminders (no-op before the migration runs). */
export async function queueMyReminders() {
  await db().rpc('studio_my_reminders');
}

export type Audience = 'all' | 'group' | 'player' | 'session';
export type SentMessage = { id: string; kind: 'message' | 'reminder'; audience: Audience; target_id: string | null; target_label: string; body: string; created_at: string; players: number };
export type FamilyMessage = { id: string; kind: 'message' | 'reminder'; body: string; created_at: string; business_id: string; business_name: string; coach_phone: string | null; first_names: string | null };
export const sendMessage = (business: string, audience: Audience, target: string | null, body: string, kind: 'message' | 'reminder' = 'message') =>
  must<{ id: string; players: number; families: number }>(db().rpc('studio_send_message', { p_business: business, p_audience: audience, p_target: target, p_body: body, p_kind: kind }));
export const deleteMessage = (id: string) => must<null>(db().rpc('studio_delete_message', { p_message: id }));
export const coachMessages = (business: string) => must<SentMessage[]>(db().rpc('studio_messages', { p_business: business, p_limit: 50 }));
export const familyMessages = () => must<FamilyMessage[]>(db().rpc('studio_family_messages', { p_limit: 50 }));
export function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return tx('studio.data.121');
  if (m < 60) return tx('studio.data.122', { v0: m });
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? tx('studio.data.123') : tx('studio.data.124', { v0: h });
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? tx('studio.data.125') : tx('studio.data.126', { v0: d });
  return new Date(iso).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric' });
}

/* ------------------------------------------------------------ payment reports (Bit / PayBox / cash) */
export type ReportMethod = 'bit' | 'paybox' | 'cash';
export type PayPending = { id: string; amount: number; method: ReportMethod; reported_at: string };
export type PayOptions = {
  business_id: string; business_name: string; bit_phone: string | null; paybox_url: string | null; cash: boolean; pending: PayPending[];
};
export const familyPayOptions = (player: string) => must<PayOptions[]>(db().rpc('studio_family_pay_options', { p_player: player }));
export const reportPayment = (business: string, player: string, amount: number, method: ReportMethod, note = '') =>
  must<string>(db().rpc('studio_report_payment', { p_business: business, p_player: player, p_amount: amount, p_method: method, p_note: note }));
export const withdrawPayment = (report: string) => must<null>(db().rpc('studio_withdraw_payment', { p_report: report }));
export type PayReport = {
  id: string; player_id: string; first_name: string; last_name: string; amount: number; method: ReportMethod; note: string;
  status: 'pending' | 'confirmed' | 'rejected'; reported_at: string; decided_at: string | null; reporter: string;
};
export const payReports = (business: string) => must<PayReport[]>(db().rpc('studio_pay_reports', { p_business: business }));
export const decidePayment = (report: string, ok: boolean, amount?: number) =>
  must<null>(db().rpc('studio_decide_payment', { p_report: report, p_ok: ok, p_amount: amount ?? null }));

/* ------------------------------------------------------------ team games: schedule upload + coach view */
export type GameSetup = {
  teams: { team_id: string; team_name: string; first_names: string[]; games_ahead: number }[];
  coaches: { business_id: string; business_name: string; player_id: string; first_name: string; share_games: boolean }[];
};
export const familyGameSetup = () => must<GameSetup>(db().rpc('studio_family_game_setup'));
export const setShareGames = (business: string, player: string, on: boolean) =>
  must<null>(db().rpc('studio_set_share_games', { p_business: business, p_player: player, p_on: on }));
export type TraineeGame = {
  id: string; player_id: string; first_name: string; last_name: string; team_name: string; opponent: string;
  home: boolean; starts_at: string; time_known: boolean; venue: string; canceled: boolean;
};
export const traineeGames = (business: string, from: Date, to: Date) =>
  must<TraineeGame[]>(db().rpc('studio_trainee_games', { p_business: business, p_from: from.toISOString(), p_to: to.toISOString() }));

/* ------------------------------------------------------------ body metrics (player + parent; coach only if shared) */
export type BodyKey = 'height_cm' | 'weight_kg' | 'arm_cm' | 'chest_cm' | 'thigh_cm';
export const BODY_FIELDS: { key: BodyKey; label: string; unit: string; min: number; max: number }[] = [
  { key: 'weight_kg', label: tx('studio.data.127'), unit: tx('studio.data.128'), min: 10, max: 200 },
  { key: 'height_cm', label: tx('studio.data.129'), unit: tx('studio.data.130'), min: 50, max: 250 },
  { key: 'arm_cm', label: tx('studio.data.131'), unit: tx('studio.data.130'), min: 5, max: 60 },
  { key: 'chest_cm', label: tx('studio.data.132'), unit: tx('studio.data.130'), min: 30, max: 200 },
  { key: 'thigh_cm', label: tx('studio.data.133'), unit: tx('studio.data.130'), min: 10, max: 120 },
];
export type BodyRow = { id: string; date: string; note?: string; mine?: boolean } & Partial<Record<BodyKey, number | null>>;
export type BodyView = { measurements: BodyRow[]; coaches: { business_id: string; business_name: string; share_body: boolean }[] };
export const bodyMetrics = (player: string) => must<BodyView | null>(db().rpc('studio_body_metrics', { p_player: player }));
export const addBody = (player: string, on: string, values: Partial<Record<BodyKey, number>>, note: string) =>
  must<string>(db().rpc('add_body_measurement', { p_player: player, p_on: on, p_values: values, p_custom: [], p_note: note }));
export const removeBody = (id: string) => must<null>(db().rpc('studio_remove_body', { p_id: id }));
export const setShareBody = (business: string, player: string, on: boolean) =>
  must<null>(db().rpc('studio_set_share_body', { p_business: business, p_player: player, p_on: on }));
export const traineeBody = (business: string, player: string) =>
  must<BodyRow[] | null>(db().rpc('studio_trainee_body', { p_business: business, p_player: player }));
/** BMI from the latest height and weight (each may come from a different day). A number only: no category. */
export function bodyBmi(rows: BodyRow[]): number | null {
  const last = (k: BodyKey) => [...rows].reverse().find((r) => r[k] != null)?.[k] ?? null;
  const h = last('height_cm'), w = last('weight_kg');
  if (!h || !w) return null;
  return Math.round((Number(w) / (Number(h) / 100) ** 2) * 10) / 10;
}

/* ------------------------------------------------------------ training plans (the coach's own; families see title + goal) */
export type StudioPlanRow = {
  id: string; title: string; goal: string; total_min: number; blocks: number; assigned: number; updated_at: string;
  age_group?: string; level?: number | null; is_template?: boolean; favorite?: boolean;
};
export type SessionPlanLink = { session_id: string; plan_id: string | null; assigned_at: string; snapshot: Parameters<typeof fromJson>[0] & { total_min: number } };
export const studioPlans = (business: string) => must<StudioPlanRow[]>(db().rpc('studio_plans', { p_business: business }));
export async function studioPlan(id: string): Promise<Plan | null> {
  const j = await must<Parameters<typeof fromJson>[0] | null>(db().rpc('studio_plan', { p_plan: id }));
  return j ? fromJson(fixDiagrams(j)) : null;
}
/** Plan.team_id carries the business id here (the Club OS model is shared). */
export const saveStudioPlan = (p: Plan) =>
  must<string>(db().rpc('studio_save_plan', { p_id: p.id, p_business: p.team_id, p: toSaveJson(p) }));
export const duplicateStudioPlan = (id: string, title?: string) =>
  must<string>(db().rpc('studio_duplicate_plan', { p_id: id, p_title: title ?? null }));
/** Training mode: blocks marked done and the notes after the session. null before the SQL runs. */
export type RunState = { done_blocks: number[]; run_notes: string; run_updated_at: string | null };
export const runState = (session: string) => must<RunState | null>(db().rpc('studio_run_state', { p_session: session })).catch(() => null);
export const runMark = (session: string, block: number, done: boolean) =>
  must<null>(db().rpc('studio_run_mark', { p_session: session, p_block: block, p_done: done }));
export const runNotes = (session: string, notes: string) => must<null>(db().rpc('studio_run_notes', { p_session: session, p_notes: notes }));
export const archiveStudioPlan = (id: string) => must<null>(db().rpc('studio_archive_plan', { p_id: id }));
export const assignStudioPlan = (session: string, plan: string) => must<null>(db().rpc('studio_assign_plan', { p_session: session, p_plan: plan }));
export const unassignStudioPlan = (session: string) => must<null>(db().rpc('studio_unassign_plan', { p_session: session }));
export async function sessionPlanLinks(business: string, from: Date, to: Date): Promise<SessionPlanLink[]> {
  const rows = await must<SessionPlanLink[]>(db().rpc('studio_session_plans', { p_business: business, p_from: from.toISOString(), p_to: to.toISOString() }));
  return fixDiagrams(rows ?? []);
}
export const familyPlanSummaries = () =>
  must<{ session_id: string; title: string; goal: string }[]>(db().rpc('studio_family_plan_summaries')).catch(() => []);

/* ------------------------------------------------------------ calendar board */
/** 'training' and 'fitness' are older kinds: shown as אימון אישי and אחר, never offered. */
export type EventKind = 'team' | 'private' | 'game' | 'other' | 'training' | 'fitness';
export const EVENT_KINDS: { id: EventKind; label: string }[] = [
  { id: 'team', label: tx('studio.data.134') }, { id: 'private', label: tx('studio.data.135') }, { id: 'game', label: tx('studio.data.136') }, { id: 'other', label: tx('studio.data.5') },
];
/** The colour and icon family of a calendar item, the same across the app. */
export type Tone = 'team' | 'solo' | 'game' | 'other';
export const toneOf = (k: EventKind): Tone => (k === 'team' ? 'team' : k === 'private' || k === 'training' ? 'solo' : k === 'game' ? 'game' : 'other');
export const offeredKind = (k: EventKind): EventKind => (k === 'training' ? 'private' : k === 'fitness' ? 'other' : k);
export const kindLabel = (k: EventKind) => EVENT_KINDS.find((x) => x.id === offeredKind(k))?.label ?? '';
/** The player's own calendar items (extra training, gym, a game with friends). Family only. */
export type PlayerEvent = {
  id: string; player_id: string; first_name: string; kind: EventKind; title: string;
  starts_at: string; ends_at: string; venue: string; note: string;
};
/** [] before the SQL runs, so the calendar keeps working. */
export const familyEvents = (from: Date, to: Date) =>
  must<PlayerEvent[]>(db().rpc('studio_family_events', { p_from: from.toISOString(), p_to: to.toISOString() })).catch(() => [] as PlayerEvent[]);
export const saveEvent = (e: { id: string | null; player: string | null; kind: EventKind; title: string; starts: Date; minutes: number; venue: string; note: string }) =>
  must<string>(db().rpc('studio_save_event', {
    p_id: e.id, p_player: e.player, p_kind: e.kind, p_title: e.title, p_starts: e.starts.toISOString(), p_minutes: e.minutes, p_venue: e.venue, p_note: e.note,
  }));
export const removeEvent = (id: string) => must<null>(db().rpc('studio_remove_event', { p_id: id }));
/** Deletes a session nobody booked; otherwise throws 'session in use' (cancel it instead). */
export const deleteSession = (id: string) => must<null>(db().rpc('studio_delete_session', { p_session: id }));

/* ------------------------------------------------------------ club staff */
/** A club where the signed-in coach is on the staff. */
export type Club = { id: string; name: string; sport: Sport };
/** [] before the SQL runs. */
export const myClubs = () => must<Club[] | null>(db().rpc('studio_my_clubs')).then((r) => r ?? []).catch(() => [] as Club[]);
/** A session the staff coach runs: no price. */
export type StaffSession = Session & { business_id: string; business_name: string; booked: number };
export const staffSessions = (business: string | null, from: Date, to: Date) =>
  must<StaffSession[] | null>(db().rpc('studio_staff_sessions', { p_business: business, p_from: from.toISOString(), p_to: to.toISOString() })).then((r) => r ?? []);
/** One session the caller runs (owner or the assigned staff coach), without the price. */
export const runSession = (id: string) => must<Session | null>(db().rpc('studio_run_session', { p_session: id }));
/** The session for live check-in, the report and training mode (owner or staff coach); the table read before the SQL runs. */
export const sessionToRun = (id: string) => runSession(id).then((s) => s ?? sessionById(id), () => sessionById(id));
export type StaffMember = { user_id: string; name: string; joined_at: string; sessions_ahead: number };
export type StaffInvite = { token: string; created_at: string; expires_at: string };
export const staffList = (business: string) => must<{ staff: StaffMember[]; invites: StaffInvite[] } | null>(db().rpc('studio_staff', { p_business: business }));
export const staffInvite = (business: string) => must<string>(db().rpc('studio_staff_invite', { p_business: business }));
export const staffRevokeInvite = (token: string) => must<null>(db().rpc('studio_staff_revoke_invite', { p_token: token }));
export const staffRemove = (business: string, user: string) => must<number>(db().rpc('studio_staff_remove', { p_business: business, p_user: user }));
export const assignCoach = (session: string, user: string | null) => must<null>(db().rpc('studio_assign_coach', { p_session: session, p_user: user }));
/** This fixed session and every later one in its series (and ones the series adds later). Returns how many sessions changed. */
/** The owner books (true) or cancels (false) a trainee for a future session. */
export const coachBook = (session: string, player: string, on: boolean) =>
  must<string>(db().rpc('studio_coach_book', { p_session: session, p_player: player, p_book: on }));
export const assignCoachSeries = (session: string, user: string | null) => must<number>(db().rpc('studio_assign_coach_series', { p_session: session, p_user: user }));
export const staffInviteName = (token: string) => must<string | null>(db().rpc('studio_staff_invite_name', { p_token: token }));
export const staffAccept = (token: string) => must<string>(db().rpc('studio_staff_accept', { p_token: token }));
export const staffLink = (token: string) => `${window.location.origin}${window.location.pathname}#studio/staff/${token}`;

/* ------------------------------------------------------------ public page */
/** The coach's public page settings (owner only). */
export type PublicPage = {
  slug: string; published: boolean; area: string; show_phone: boolean; show_price: boolean;
  trial_on: boolean; trial_price: number | null;
};
/** null before the first save, or before the SQL runs. */
export const publicPage = (business: string) =>
  must<PublicPage | null>(db().rpc('studio_public_page', { p_business: business })).catch(() => null);
export const savePublicPage = (business: string, p: PublicPage) =>
  must<string>(db().rpc('studio_save_public_page', {
    p_business: business, p_slug: p.slug, p_published: p.published, p_area: p.area, p_show_phone: p.show_phone,
    p_show_price: p.show_price, p_trial_on: p.trial_on, p_trial_price: p.trial_price,
  }));
export const publicLink = (slug: string) => `${window.location.origin}${window.location.pathname}#c/${slug}`;
/** What anyone with the link sees. */
export type PublicCoach = {
  slug: string; name: string; sport: Sport; bio: string; area: string; phone: string | null; price: number | null;
  minutes: number; trial_on: boolean; trial_price: number | null; cards?: PriceCard[]; slots: { starts_at: string; ends_at: string }[];
};
export const publicCoach = (slug: string) => must<PublicCoach | null>(db().rpc('studio_public_coach', { p_slug: slug }));
export const sendTrialRequest = (r: { slug: string; parent: string; phone: string; child: string; birthYear: number | null; preferred: string | null; note: string; adult: boolean }) =>
  must<string>(db().rpc('studio_trial_request', {
    p_slug: r.slug, p_parent: r.parent, p_phone: r.phone, p_child: r.child, p_birth_year: r.birthYear,
    p_preferred: r.preferred, p_note: r.note, p_adult: r.adult,
  }));
export type TrialStatus = 'new' | 'contacted' | 'joined' | 'closed';
export type TrialRequest = {
  id: string; parent_name: string; phone: string; child_name: string; birth_year: number | null;
  preferred_at: string | null; note: string; status: TrialStatus; created_at: string;
};
/** [] before the SQL runs. */
export const trialRequests = (business: string) =>
  must<TrialRequest[] | null>(db().rpc('studio_trial_requests', { p_business: business })).then((r) => r ?? []).catch(() => [] as TrialRequest[]);
export const setTrialStatus = (id: string, status: TrialStatus) => must<null>(db().rpc('studio_set_trial_status', { p_request: id, p_status: status }));
/** A suggested page address from the business name: Latin letters and digits, or a short random one. */
export function suggestSlug(name: string): string {
  const latin = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  return latin.length >= 3 ? latin : `coach-${Math.random().toString(36).slice(2, 7)}`;
}
/** WhatsApp link for an Israeli phone number. */
export function waLink(phone: string, text = ''): string {
  const d = phone.replace(/\D/g, '');
  const intl = d.startsWith('972') ? d : d.startsWith('0') ? '972' + d.slice(1) : d;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/* ------------------------------------------------------------ health declaration */
export const HEALTH_QUESTIONS: { id: string; text: string }[] = [
  { id: 'heart', text: tx('studio.data.137') },
  { id: 'chest_pain', text: tx('studio.data.138') },
  { id: 'dizzy', text: tx('studio.data.139') },
  { id: 'lungs', text: tx('studio.data.140') },
  { id: 'family_heart', text: tx('studio.data.141') },
  { id: 'supervision', text: tx('studio.data.142') },
  { id: 'chronic', text: tx('studio.data.143') },
  { id: 'injury', text: tx('studio.data.144') },
];
export type HealthDeclaration = {
  id: string; answers: Record<string, boolean>; any_yes: boolean; details: string;
  signer_name: string; signed_at: string; valid_until: string;
};
/** null when nothing was signed, or before the SQL runs (then undefined-safe: also null). */
export const healthFor = (player: string) =>
  must<HealthDeclaration | null>(db().rpc('studio_health', { p_player: player }));
export const signHealth = (player: string, answers: Record<string, boolean>, details: string, signer: string) =>
  must<string>(db().rpc('studio_sign_health', { p_player: player, p_answers: answers, p_details: details, p_signer_name: signer }));
export type HealthStatus = {
  player_id: string; signed_at: string | null; valid_until: string | null; any_yes: boolean | null;
  answers: Record<string, boolean> | null; details: string | null;
};
/** [] before the SQL runs. */
export const healthStatus = (business: string) =>
  must<HealthStatus[] | null>(db().rpc('studio_health_status', { p_business: business })).then((r) => r ?? []).catch(() => [] as HealthStatus[]);
/** 'none' | 'expired' | 'yes' (signed, something to read) | 'ok' */
export function healthState(h: { signed_at: string | null; valid_until: string | null; any_yes: boolean | null } | null): 'none' | 'expired' | 'yes' | 'ok' {
  if (!h || !h.signed_at || !h.valid_until) return 'none';
  if (new Date(h.valid_until + 'T23:59:59') < new Date()) return 'expired';
  return h.any_yes ? 'yes' : 'ok';
}

/* ------------------------------------------------------------ the coach's iPlays plan (price, coupon, free trial; nothing is charged) */
export type PlanStatus = 'trial' | 'free' | 'expired';
export type MyPlan = {
  monthly_price: number; currency: string; coupon: string | null; percent_off: number; coupon_at: string | null; net_price: number;
  // from the trial SQL (iplays-studio-coach-trial.sql); absent before it runs
  status?: PlanStatus; trial_days?: number; trial_ends_at?: string; days_left?: number;
};
const numPlan = (p: MyPlan): MyPlan => ({ ...p, monthly_price: Number(p.monthly_price), net_price: Number(p.net_price), percent_off: Number(p.percent_off),
  ...(p.days_left != null ? { days_left: Number(p.days_left), trial_days: Number(p.trial_days) } : {}) });
/**
 * Launch (user decision 2026-12-07 11:42 IL): everyone uses iPlays free, with no limit, until the owner decides otherwise.
 * No lock, no trial countdown, no coupon needed, no card. The trial fields on the server stay as they are (dormant):
 * set LAUNCH_FREE to false to bring the trial and the lock back.
 */
export const LAUNCH_FREE = true;
/** Is the coach app closed? Never during the free launch; otherwise after the trial ends (or, before the trial SQL, without a full coupon). */
export const planLocked = (p: MyPlan | null | undefined): boolean => !LAUNCH_FREE && !!p && (p.status ? p.status === 'expired' : p.net_price > 0);
/** A coupon code's benefit, before the business exists (sign-up form). Throws when the code is not valid. */
export async function checkCoupon(code: string): Promise<{ percent_off: number; trial_days: number | null }> {
  const { data, error } = await db().rpc('studio_check_coupon', { p_code: code });
  if (error) throw error;
  return data as { percent_off: number; trial_days: number | null };
}
export async function myPlan(businessId: string): Promise<MyPlan> {
  const { data, error } = await db().rpc('studio_my_plan', { p_business: businessId });
  if (error) throw error;
  return numPlan(data as MyPlan);
}
export async function applyCoupon(businessId: string, code: string): Promise<MyPlan> {
  const { data, error } = await db().rpc('studio_apply_coupon', { p_business: businessId, p_code: code });
  if (error) throw error;
  return numPlan(data as MyPlan);
}
export async function removeCoupon(businessId: string): Promise<MyPlan> {
  const { data, error } = await db().rpc('studio_remove_coupon', { p_business: businessId });
  if (error) throw error;
  return numPlan(data as MyPlan);
}
