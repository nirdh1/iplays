import { supabase } from '../lib/supabase';
import { parseDiagram, type Diagram, type DiagramSport, type PitchPreset } from './pitch/model';
import { tx } from '../i18n';

function db() {
  if (!supabase) throw new Error('backend not configured');
  return supabase;
}

export type ExerciseScope = 'iplays' | 'club' | 'personal';
export type ReviewStatus = 'not_needed' | 'pending_review' | 'approved';

export interface Category {
  code: string;
  label: string;
  sort: number;
  approved: boolean;
  /** null = both sports (coach-upgrade SQL); undefined before it */
  sport?: DiagramSport | null;
}

export interface Exercise {
  id: string;
  scope: ExerciseScope;
  owner_id: string | null;
  club_id: string | null;
  status: 'draft' | 'active' | 'archived';
  review_status: ReviewStatus;
  title: string;
  description: string;
  coaching_points: string;
  category: string;
  difficulty: number;
  age_from: number;
  age_to: number;
  players_min: number;
  players_max: number;
  duration_min: number;
  pitch_preset: PitchPreset;
  area_w_m: number | null;
  area_l_m: number | null;
  equipment: string[];
  /** Training topic codes (exercise_topics). Empty when Staging part 8 has not run yet. */
  topics: string[];
  /** YouTube / Vimeo / Google Drive link (Staging part 9). */
  video_url: string | null;
  diagram: Diagram;
  copied_from: string | null;
  updated_at: string;
  /* exercise card (coach-upgrade SQL 20261208120000); defaults before it runs */
  sport: DiagramSport;
  objective: string;
  setup: string;
  steps: string[];
  repetitions: number | null;
  sets: number | null;
  rest_seconds: number | null;
  common_mistakes: string;
  safety_notes: string;
  easier_variation: string;
  harder_variation: string;
  home_practice: boolean;
  reviewed_at: string | null;
  coach_library: boolean;
}

export interface Topic {
  code: string;
  label: string;
  sort: number;
  approved: boolean;
}

export interface ExerciseClub {
  club_id: string;
  name: string;
  can_write: boolean;
}

export type ExerciseInput = Omit<Exercise, 'id' | 'scope' | 'owner_id' | 'club_id' | 'review_status' | 'copied_from' | 'updated_at' | 'reviewed_at' | 'coach_library'>;

const baseCols =
  'id,scope,owner_id,club_id,status,review_status,title,description,coaching_points,category,difficulty,age_from,age_to,players_min,players_max,duration_min,pitch_preset,area_w_m,area_l_m,equipment,diagram,copied_from,updated_at';
const cardCols = 'sport,objective,setup,steps,repetitions,sets,rest_seconds,common_mistakes,safety_notes,easier_variation,harder_variation,home_practice,reviewed_at,coach_library';
const colSets = [`${baseCols},topics,video_url,${cardCols}`, `${baseCols},topics,video_url`, `${baseCols},topics`, baseCols];

const fix = (r: Exercise): Exercise => ({
  ...r, diagram: parseDiagram(r.diagram), equipment: r.equipment ?? [], topics: r.topics ?? [], video_url: r.video_url ?? null,
  sport: r.sport ?? 'football', objective: r.objective ?? '', setup: r.setup ?? '', steps: r.steps ?? [],
  repetitions: r.repetitions ?? null, sets: r.sets ?? null, rest_seconds: r.rest_seconds ?? null,
  common_mistakes: r.common_mistakes ?? '', safety_notes: r.safety_notes ?? '', easier_variation: r.easier_variation ?? '',
  harder_variation: r.harder_variation ?? '', home_practice: r.home_practice ?? false, reviewed_at: r.reviewed_at ?? null,
  coach_library: r.coach_library ?? false,
});

/** topics (part 8) and video_url (part 9) may not exist yet: fall back to fewer columns. */
const missingColumn = (e: { code?: string; message?: string }) => e.code === '42703' || /topics|video_url|sport|objective|coach_library/.test(e.message ?? '');

/** Every exercise this account may read (RLS decides): base library, my clubs, mine. */
export async function listExercises(): Promise<Exercise[]> {
  const run = (c: string) => db().from('exercises').select(c).neq('status', 'archived').order('title').limit(1000);
  let { data, error } = await run(colSets[0]);
  for (let i = 1; error && missingColumn(error) && i < colSets.length; i++) ({ data, error } = await run(colSets[i]));
  if (error) throw error;
  return ((data ?? []) as unknown as Exercise[]).map(fix);
}

export async function getExercise(id: string): Promise<Exercise | null> {
  const run = (c: string) => db().from('exercises').select(c).eq('id', id).maybeSingle();
  let { data, error } = await run(colSets[0]);
  for (let i = 1; error && missingColumn(error) && i < colSets.length; i++) ({ data, error } = await run(colSets[i]));
  if (error) throw error;
  return data ? fix(data as unknown as Exercise) : null;
}

/** Training topics ("what are we working on today"). Empty if the list does not exist yet. */
export async function listTopics(): Promise<Topic[]> {
  const { data, error } = await db().from('exercise_topics').select('code,label,sort,approved').order('sort');
  if (error) return [];
  return (data ?? []) as Topic[];
}

export async function setExerciseVideo(id: string, url: string | null): Promise<void> {
  const { error } = await db().rpc('set_exercise_video', { p_id: id, p_url: url ?? '' });
  if (error) throw error;
}

export async function setExerciseTopics(id: string, topics: string[]): Promise<void> {
  const { error } = await db().rpc('set_exercise_topics', { p_id: id, p_topics: topics });
  if (error) throw error;
}

export { byTopics } from './topics';

export async function listCategories(): Promise<Category[]> {
  const run = (c: string) => db().from('exercise_categories').select(c).order('sort');
  let { data, error } = await run('code,label,sort,approved,sport');
  if (error && missingColumn(error)) ({ data, error } = await run('code,label,sort,approved'));
  if (error) throw error;
  return (data ?? []) as unknown as Category[];
}

/** Categories that fit a sport (a category without a sport fits both). */
export const catsFor = (cats: Category[], sport: DiagramSport) => cats.filter((c) => !c.sport || c.sport === sport);

/** My favourite exercises (ids). Empty before the coach-upgrade SQL. */
export async function listFavorites(): Promise<Set<string>> {
  const { data, error } = await db().from('exercise_favorites').select('exercise_id');
  if (error) return new Set();
  return new Set((data ?? []).map((r: { exercise_id: string }) => r.exercise_id));
}
export async function setFavorite(id: string, on: boolean): Promise<void> {
  const { error } = on
    ? await db().from('exercise_favorites').insert({ exercise_id: id })
    : await db().from('exercise_favorites').delete().eq('exercise_id', id);
  if (error && !(on && error.code === '23505')) throw error;
}

/** Studio wording: three levels (the 4th Club OS level counts as advanced). */
export const levelLabel = (d: number) => (d <= 1 ? tx('os.exercisesApi.0') : d === 2 ? tx('os.exercisesApi.1') : tx('os.exercisesApi.2'));
export const ageGroups: { id: string; label: string; from: number; to: number }[] = [
  { id: '6-8', label: '6–8', from: 6, to: 8 },
  { id: '9-12', label: '9–12', from: 9, to: 12 },
  { id: '13-15', label: '13–15', from: 13, to: 15 },
  { id: '16-18', label: '16–18', from: 16, to: 18 },
  { id: 'adult', label: tx('os.exercisesApi.3'), from: 19, to: 99 },
];

export async function myExerciseClubs(): Promise<ExerciseClub[]> {
  const { data, error } = await db().rpc('my_exercise_clubs');
  if (error) throw error;
  return (data ?? []) as ExerciseClub[];
}

export async function saveExercise(id: string | null, scope: 'club' | 'personal', clubId: string | null, input: ExerciseInput): Promise<string> {
  const { data, error } = await db().rpc('save_exercise', { p_id: id, p_scope: scope, p_club: clubId, p: input });
  if (error) throw error;
  return data as string;
}

export async function copyExercise(id: string, scope: 'club' | 'personal', clubId: string | null): Promise<string> {
  const { data, error } = await db().rpc('copy_exercise', { p_id: id, p_scope: scope, p_club: clubId });
  if (error) throw error;
  return data as string;
}

export async function archiveExercise(id: string, archived = true): Promise<void> {
  const { error } = await db().rpc('archive_exercise', { p_id: id, p_archived: archived });
  if (error) throw error;
}

export const scopeLabel: Record<ExerciseScope, string> = { iplays: tx('os.exercisesApi.4'), club: tx('os.exercisesApi.5'), personal: tx('os.exercisesApi.6') };
export const difficultyLabel = ['', tx('os.exercisesApi.7'), tx('os.exercisesApi.8'), tx('os.exercisesApi.9'), tx('os.exercisesApi.10')];

export const blankExercise = (category: string): ExerciseInput => ({
  status: 'active',
  title: '',
  description: '',
  coaching_points: '',
  category,
  difficulty: 2,
  age_from: 8,
  age_to: 14,
  players_min: 4,
  players_max: 12,
  duration_min: 15,
  pitch_preset: 'custom',
  area_w_m: 20,
  area_l_m: 25,
  equipment: [],
  topics: [],
  video_url: null,
  diagram: { v: 1, elements: [], lines: [] },
  sport: 'football',
  objective: '',
  setup: '',
  steps: [],
  repetitions: null,
  sets: null,
  rest_seconds: null,
  common_mistakes: '',
  safety_notes: '',
  easier_variation: '',
  harder_variation: '',
  home_practice: false,
});
