import { tx } from '../../i18n';
/**
 * Diagram model shared by exercises and (later) lineups. Coordinates are in
 * metres: x along the length of the area (0..length), y across it (0..width).
 * Stored as JSON in exercises.diagram; the same JSON draws identically on a
 * phone and on a desktop because only the scale changes.
 */
export type PitchPreset = '11v11' | '9v9' | '7v7' | 'half' | 'third' | 'court' | 'halfcourt' | 'custom';
export type DiagramSport = 'football' | 'basketball';
export type ElementType = 'player' | 'gk' | 'ball' | 'cone' | 'goal' | 'minigoal' | 'mannequin' | 'hoop';
export type LineType = 'pass' | 'run' | 'dribble' | 'shot';
export type Team = 'a' | 'b' | 'n';

export interface DiagramElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  team?: Team;
  label?: string;
  rot?: number;
}
export interface DiagramLine {
  id: string;
  type: LineType;
  pts: [number, number][];
}
export interface Diagram {
  v: 1;
  elements: DiagramElement[];
  lines: DiagramLine[];
}

export const emptyDiagram = (): Diagram => ({ v: 1, elements: [], lines: [] });

/** Size of each preset in metres (length × width). Small-sided sizes follow common youth-format ranges. */
export const presetSize: Record<Exclude<PitchPreset, 'custom'>, { l: number; w: number }> = {
  '11v11': { l: 105, w: 68 },
  '9v9': { l: 70, w: 50 },
  '7v7': { l: 55, w: 35 },
  half: { l: 52.5, w: 68 },
  third: { l: 35, w: 68 },
  // basketball (FIBA): full court 28×15, half court 14×15 with the basket on the right
  court: { l: 28, w: 15 },
  halfcourt: { l: 14, w: 15 },
};

/** Presets that fit each sport (custom fits both). */
export const presetsFor = (sport: DiagramSport): PitchPreset[] =>
  sport === 'basketball' ? ['halfcourt', 'court', 'custom'] : ['11v11', '9v9', '7v7', 'half', 'third', 'custom'];
export const isCourt = (p: PitchPreset) => p === 'court' || p === 'halfcourt';

export const presetLabel: Record<PitchPreset, string> = {
  '11v11': tx('os.pitch.model.0'),
  '9v9': tx('os.pitch.model.1'),
  '7v7': tx('os.pitch.model.2'),
  half: tx('os.pitch.model.3'),
  third: tx('os.pitch.model.4'),
  court: tx('os.pitch.model.5'),
  halfcourt: tx('os.pitch.model.6'),
  custom: tx('os.pitch.model.7'),
};

export function areaOf(preset: PitchPreset, w?: number | null, l?: number | null): { l: number; w: number } {
  if (preset === 'custom') return { l: Math.max(5, l ?? 20), w: Math.max(5, w ?? 15) };
  return presetSize[preset];
}

export function parseDiagram(raw: unknown): Diagram {
  const d = (raw ?? {}) as Partial<Diagram>;
  return {
    v: 1,
    elements: Array.isArray(d.elements) ? d.elements.filter((e) => e && typeof e.x === 'number' && typeof e.y === 'number') : [],
    lines: Array.isArray(d.lines) ? d.lines.filter((l) => l && Array.isArray(l.pts) && l.pts.length >= 2) : [],
  };
}

export const MAX_ITEMS = 200;

/** Short text description of a diagram, for screen readers and as a fallback. */
export function describe(d: Diagram): string {
  const count = (t: ElementType) => d.elements.filter((e) => e.type === t).length;
  const parts = [
    count('player') && tx('os.pitch.model.8', { v0: count('player') }),
    count('gk') && tx('os.pitch.model.9', { v0: count('gk') }),
    count('ball') && tx('os.pitch.model.10', { v0: count('ball') }),
    count('cone') && tx('os.pitch.model.11', { v0: count('cone') }),
    count('goal') + count('minigoal') && tx('os.pitch.model.12', { v0: count('goal') + count('minigoal') }),
    count('hoop') && tx('os.pitch.model.13', { v0: count('hoop') }),
    d.lines.filter((l) => l.type === 'pass').length && tx('os.pitch.model.14', { v0: d.lines.filter((l) => l.type === 'pass').length }),
    d.lines.filter((l) => l.type !== 'pass').length && tx('os.pitch.model.15', { v0: d.lines.filter((l) => l.type !== 'pass').length }),
  ].filter(Boolean);
  return parts.length ? tx('os.pitch.model.16', { v0: parts.join(', ') }) : tx('os.pitch.model.17');
}
