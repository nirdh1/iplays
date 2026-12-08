/**
 * The sports iPlays supports for private coaches: football and basketball only.
 * The database keeps older values (tennis, swimming, ...) so no data is lost; a coach whose
 * business has one of them is asked to pick a supported sport (nothing is deleted).
 */
import type { IconName } from '../components/Icon';

export type CoachSport = 'football' | 'basketball';
export const COACH_SPORTS: { id: CoachSport; label: string; icon: IconName; hint: string }[] = [
  { id: 'football', label: 'כדורגל', icon: 'football', hint: 'מגרש, שערים, רגל חלשה, סיומת' },
  { id: 'basketball', label: 'כדורסל', icon: 'basketball', hint: 'מגרש, סל, יד חלשה, קליעה' },
];
export const isCoachSport = (s: string | null | undefined): s is CoachSport => s === 'football' || s === 'basketball';
export const sportLabelOf = (s: string | null | undefined) => COACH_SPORTS.find((x) => x.id === s)?.label ?? '';
