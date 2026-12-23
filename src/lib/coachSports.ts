/**
 * The sports iPlays supports for private coaches: football and basketball only.
 * The database keeps older values (tennis, swimming, ...) so no data is lost; a coach whose
 * business has one of them is asked to pick a supported sport (nothing is deleted).
 */
import type { IconName } from '../components/Icon';
import { tx } from '../i18n';

export type CoachSport = 'football' | 'basketball';
export const COACH_SPORTS: { id: CoachSport; label: string; icon: IconName; hint: string }[] = [
  { id: 'football', label: tx('lib.coachSports.0'), icon: 'football', hint: tx('lib.coachSports.1') },
  { id: 'basketball', label: tx('lib.coachSports.2'), icon: 'basketball', hint: tx('lib.coachSports.3') },
];
export const isCoachSport = (s: string | null | undefined): s is CoachSport => s === 'football' || s === 'basketball';
export const sportLabelOf = (s: string | null | undefined) => COACH_SPORTS.find((x) => x.id === s)?.label ?? '';

/** Measurements a coach can record per sport: real performance (time, distance, count), never a made-up score. */
const MEASURES: Record<CoachSport, { title: string; unit: string }[]> = {
  football: [
    { title: tx('lib.coachSports.4'), unit: tx('lib.coachSports.5') }, { title: tx('lib.coachSports.6'), unit: tx('lib.coachSports.5') }, { title: tx('lib.coachSports.7'), unit: tx('lib.coachSports.5') },
    { title: tx('lib.coachSports.8'), unit: tx('lib.coachSports.5') }, { title: tx('lib.coachSports.9'), unit: tx('lib.coachSports.10') },
    { title: tx('lib.coachSports.11'), unit: tx('lib.coachSports.12') }, { title: tx('lib.coachSports.13'), unit: tx('lib.coachSports.12') },
    { title: tx('lib.coachSports.14'), unit: tx('lib.coachSports.12') }, { title: tx('lib.coachSports.15'), unit: tx('lib.coachSports.16') },
  ],
  basketball: [
    { title: tx('lib.coachSports.17'), unit: tx('lib.coachSports.12') }, { title: tx('lib.coachSports.18'), unit: tx('lib.coachSports.12') },
    { title: tx('lib.coachSports.19'), unit: tx('lib.coachSports.12') }, { title: tx('lib.coachSports.20'), unit: tx('lib.coachSports.5') },
    { title: tx('lib.coachSports.21'), unit: tx('lib.coachSports.5') }, { title: tx('lib.coachSports.22'), unit: tx('lib.coachSports.5') },
    { title: tx('lib.coachSports.23'), unit: tx('lib.coachSports.16') }, { title: tx('lib.coachSports.24'), unit: tx('lib.coachSports.10') },
  ],
};
/** Areas for goals, strengths and things to improve, per sport. */
const FOCUS: Record<CoachSport, string[]> = {
  football: [tx('lib.coachSports.25'), tx('lib.coachSports.26'), tx('lib.coachSports.27'), tx('lib.coachSports.28'), tx('lib.coachSports.29'), tx('lib.coachSports.30'), tx('lib.coachSports.31'), tx('lib.coachSports.32')],
  basketball: [tx('lib.coachSports.33'), tx('lib.coachSports.26'), tx('lib.coachSports.34'), tx('lib.coachSports.35'), tx('lib.coachSports.36'), tx('lib.coachSports.30'), tx('lib.coachSports.37'), tx('lib.coachSports.32')],
};
export const sportMeasures = (s: string | null | undefined) => MEASURES[isCoachSport(s) ? s : 'football'];
export const sportFocus = (s: string | null | undefined) => FOCUS[isCoachSport(s) ? s : 'football'];
