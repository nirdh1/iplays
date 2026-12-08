// Tiny DSL for the exercise diagrams of the coach library (top view, metres).
// x runs along the length of the area (0..l, left to right on screen), y across it (0..w).
// The output is the same JSON the shared <Pitch> draws (src/os/pitch/model.ts).
export const P = (x, y, label, team = 'a') => ({ type: 'player', x, y, team, ...(label ? { label: String(label) } : {}) });
export const D = (x, y, label) => P(x, y, label, 'b'); // defender / second team
export const N = (x, y, label) => P(x, y, label, 'n'); // neutral / coach
export const GK = (x, y) => ({ type: 'gk', x, y });
export const B = (x, y) => ({ type: 'ball', x, y });
export const C = (x, y) => ({ type: 'cone', x, y });
export const M = (x, y) => ({ type: 'mannequin', x, y });
export const G = (x, y, rot = 90) => ({ type: 'goal', x, y, rot });
export const MG = (x, y, rot = 90) => ({ type: 'minigoal', x, y, rot });
export const H = (x, y, rot = 0) => ({ type: 'hoop', x, y, rot });
const line = (type) => (...pts) => ({ kind: 'line', type, pts });
export const pass = line('pass');
export const run = line('run');
export const drib = line('dribble');
export const shot = line('shot');

/** A row of cones from (x0,y) every `gap` metres. */
export const cones = (n, x0, y, gap) => Array.from({ length: n }, (_, i) => C(x0 + i * gap, y));
/** Slalom path through cones in a row (weaving ±off around y). */
export const weave = (n, x0, y, gap, off = 0.8) => {
  const pts = [[x0 - gap, y]];
  for (let i = 0; i < n; i++) pts.push([x0 + i * gap, y + (i % 2 ? -off : off)]);
  pts.push([x0 + n * gap, y]);
  return pts;
};
/** Square of cones. */
export const square = (x, y, s) => [C(x, y), C(x + s, y), C(x + s, y + s), C(x, y + s)];

/** Build { pitch_preset, area_l_m, area_w_m, diagram }. preset: 'custom' needs [l, w]. */
export function d(preset, area, ...items) {
  const flat = items.flat();
  const elements = [];
  const lines = [];
  for (const it of flat) {
    if (it.kind === 'line') lines.push({ id: `l${lines.length + 1}`, type: it.type, pts: it.pts });
    else elements.push({ id: `e${elements.length + 1}`, ...it });
  }
  const [l, w] = area ?? [];
  return { pitch_preset: preset, area_l_m: preset === 'custom' ? l : null, area_w_m: preset === 'custom' ? w : null, diagram: { v: 1, elements, lines } };
}
