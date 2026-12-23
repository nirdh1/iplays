/**
 * Session plan model (mirrors session_plan_json()). Minutes follow the rule
 * in the migration: a stations block takes rounds × station + (rounds − 1) ×
 * transition, because all groups rotate together (no double counting).
 */
import type { Diagram, PitchPreset } from '../pitch/model';
import { tx } from '../../i18n';

export interface PlanExercise {
  id: string;
  title: string;
  category: string;
  pitch_preset: PitchPreset;
  area_w_m: number | null;
  area_l_m: number | null;
  diagram: Diagram;
  coaching_points?: string;
  equipment?: string[];
  sport?: string;
  objective?: string;
  steps?: string[];
  duration_min?: number;
  safety_notes?: string;
}
export interface PlanStation {
  exercise: PlanExercise | null;
  title: string;
  responsible: string;
}
export type BlockKind = 'exercise' | 'stations' | 'break';
export interface PlanBlock {
  key: string; // client-only id for React lists
  kind: BlockKind;
  title: string;
  goal: string;
  exercise: PlanExercise | null;
  duration_min: number;
  groups: number;
  rounds: number;
  station_min: number;
  transition_min: number;
  stations: PlanStation[];
  /** Coach studio only (Club OS ignores these). */
  phase?: Phase | null;
  reps?: number | null;
  sets?: number | null;
  rest_min?: number;
  notes?: string;
}
export type Phase = 'warmup' | 'technical' | 'skill' | 'tactical' | 'game' | 'cooldown';
export const PHASES: { id: Phase; label: string }[] = [
  { id: 'warmup', label: tx('os.plans.model.0') }, { id: 'technical', label: tx('os.plans.model.1') }, { id: 'skill', label: tx('os.plans.model.2') },
  { id: 'tactical', label: tx('os.plans.model.3') }, { id: 'game', label: tx('os.plans.model.4') }, { id: 'cooldown', label: tx('os.plans.model.5') },
];
export const phaseLabel = (p: Phase | null | undefined) => PHASES.find((x) => x.id === p)?.label ?? '';
/** Coach studio plan details (Club OS plans leave them empty). */
export interface PlanMeta {
  age_group: string;
  level: number | null;
  participants: number | null;
  equipment: string[];
  is_template: boolean;
  favorite: boolean;
}
export interface Plan {
  id: string | null;
  team_id: string;
  title: string;
  goal: string;
  notes: string;
  status: 'draft' | 'ready';
  blocks: PlanBlock[];
  meta?: PlanMeta;
}

/** Minutes of the work itself (stations: all groups rotate together, no double counting). */
export function workMinutes(b: Pick<PlanBlock, 'kind' | 'duration_min' | 'rounds' | 'station_min' | 'transition_min'>): number {
  if (b.kind === 'stations') return b.rounds * b.station_min + Math.max(b.rounds - 1, 0) * b.transition_min;
  return b.duration_min;
}
/** Work plus the rest after the block. */
export function blockMinutes(b: Pick<PlanBlock, 'kind' | 'duration_min' | 'rounds' | 'station_min' | 'transition_min' | 'rest_min'>): number {
  return workMinutes(b) + (b.rest_min ?? 0);
}
export const planMinutes = (blocks: PlanBlock[]) => blocks.reduce((t, b) => t + blockMinutes(b), 0);

let seq = 0;
export const newKey = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`;

export function newBlock(kind: BlockKind, exercise: PlanExercise | null = null, duration = 15): PlanBlock {
  return {
    key: newKey(),
    kind,
    title: kind === 'break' ? tx('os.plans.model.6') : '',
    goal: '',
    exercise,
    duration_min: kind === 'break' ? 3 : duration,
    groups: 4,
    rounds: 4,
    station_min: 10,
    transition_min: 2,
    stations: kind === 'stations' ? Array.from({ length: 4 }, () => ({ exercise: null, title: '', responsible: '' })) : [],
  };
}

/** Problems that block saving, in Hebrew. Empty = OK. */
export function validate(p: Plan): string[] {
  const out: string[] = [];
  if (p.title.trim().length < 2) out.push(tx('os.plans.model.7'));
  if (p.blocks.length > 30) out.push(tx('os.plans.model.8'));
  p.blocks.forEach((b, i) => {
    const n = tx('os.plans.model.9', { v0: i + 1 });
    if (b.kind === 'exercise' && !b.exercise && !b.title.trim()) out.push(tx('os.plans.model.10', { v0: n }));
    if (b.kind === 'stations') {
      if (b.stations.length < 2 || b.stations.length > 8) out.push(tx('os.plans.model.11', { v0: n }));
      if (b.rounds > b.stations.length) out.push(tx('os.plans.model.12', { v0: n }));
      if (b.stations.some((s) => !s.exercise && !s.title.trim())) out.push(tx('os.plans.model.13', { v0: n }));
    }
  });
  return out;
}

/** JSON for save_session_plan(). */
export function toSaveJson(p: Plan) {
  return {
    title: p.title.trim(),
    goal: p.goal.trim(),
    notes: p.notes.trim(),
    status: p.status,
    blocks: p.blocks.map((b) => ({
      kind: b.kind,
      title: b.title.trim(),
      goal: b.goal.trim(),
      exercise_id: b.kind === 'exercise' ? b.exercise?.id ?? null : null,
      duration_min: b.duration_min,
      groups: b.groups,
      rounds: b.rounds,
      station_min: b.station_min,
      transition_min: b.transition_min,
      stations: b.kind === 'stations' ? b.stations.map((s) => ({ exercise_id: s.exercise?.id ?? null, title: s.title.trim(), responsible: s.responsible.trim() })) : [],
      phase: b.phase ?? null,
      reps: b.reps ?? null,
      sets: b.sets ?? null,
      rest_min: b.rest_min ?? 0,
      notes: (b.notes ?? '').trim(),
    })),
    ...(p.meta ? { ...p.meta, age_group: p.meta.age_group.trim(), equipment: p.meta.equipment.map((x) => x.trim()).filter(Boolean) } : {}),
  };
}

interface RawBlock {
  kind: BlockKind;
  title: string;
  goal: string;
  exercise: PlanExercise | null;
  duration_min: number | null;
  groups: number | null;
  rounds: number | null;
  station_min: number | null;
  transition_min: number | null;
  stations: { exercise: PlanExercise | null; title: string; responsible: string }[];
  phase?: Phase | null;
  reps?: number | null;
  sets?: number | null;
  rest_min?: number | null;
  notes?: string | null;
}
/** From session_plan_json() (or an assignment snapshot) to the editor model. */
export function fromJson(j: {
  id: string; team_id: string; title: string; goal: string; notes: string; status: 'draft' | 'ready'; blocks: RawBlock[];
  age_group?: string | null; level?: number | null; participants?: number | null; equipment?: string[] | null; is_template?: boolean | null; favorite?: boolean | null;
}): Plan {
  return {
    id: j.id,
    team_id: j.team_id,
    title: j.title,
    goal: j.goal,
    notes: j.notes,
    status: j.status,
    blocks: (j.blocks ?? []).map((b) => ({
      key: newKey(),
      kind: b.kind,
      title: b.title ?? '',
      goal: b.goal ?? '',
      exercise: b.exercise ?? null,
      duration_min: b.duration_min ?? 15,
      groups: b.groups ?? 4,
      rounds: b.rounds ?? 4,
      station_min: b.station_min ?? 10,
      transition_min: b.transition_min ?? 2,
      stations: (b.stations ?? []).map((s) => ({ exercise: s.exercise ?? null, title: s.title ?? '', responsible: s.responsible ?? '' })),
      phase: b.phase ?? null,
      reps: b.reps ?? null,
      sets: b.sets ?? null,
      rest_min: b.rest_min ?? 0,
      notes: b.notes ?? '',
    })),
    ...(j.age_group !== undefined || j.is_template !== undefined ? {
      meta: {
        age_group: j.age_group ?? '', level: j.level ?? null, participants: j.participants ?? null,
        equipment: j.equipment ?? [], is_template: !!j.is_template, favorite: !!j.favorite,
      },
    } : {}),
  };
}
