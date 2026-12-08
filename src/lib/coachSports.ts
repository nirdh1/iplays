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

/** Measurements a coach can record per sport: real performance (time, distance, count), never a made-up score. */
const MEASURES: Record<CoachSport, { title: string; unit: string }[]> = {
  football: [
    { title: 'ספרינט 10 מ׳', unit: 'שנ׳' }, { title: 'ספרינט 30 מ׳', unit: 'שנ׳' }, { title: 'זריזות 5-10-5', unit: 'שנ׳' },
    { title: 'סלאלום עם כדור', unit: 'שנ׳' }, { title: 'ג׳אגלינג ברצף', unit: 'חזרות' },
    { title: 'מסירות למטרה מ-10 מ׳ (מתוך 10)', unit: 'הצלחות' }, { title: 'מסירות ברגל חלשה (מתוך 10)', unit: 'הצלחות' },
    { title: 'בעיטות למסגרת (מתוך 10)', unit: 'הצלחות' }, { title: 'קפיצה לרוחק', unit: 'ס״מ' },
  ],
  basketball: [
    { title: 'זריקות עונשין (מתוך 10)', unit: 'הצלחות' }, { title: 'זריקות מטווח בינוני (מתוך 10)', unit: 'הצלחות' },
    { title: 'לייאפ ביד חלשה (מתוך 10)', unit: 'הצלחות' }, { title: 'כדרור סלאלום', unit: 'שנ׳' },
    { title: 'ספרינט לאורך המגרש', unit: 'שנ׳' }, { title: 'זריזות הגנתית (צעדי צד)', unit: 'שנ׳' },
    { title: 'קפיצה אנכית', unit: 'ס״מ' }, { title: 'מסירות חזה לקיר ב-30 שנ׳', unit: 'חזרות' },
  ],
};
/** Areas for goals, strengths and things to improve, per sport. */
const FOCUS: Record<CoachSport, string[]> = {
  football: ['שליטה בכדור', 'מסירה', 'רגל חלשה', 'סיומת', '1 על 1 בהתקפה', 'הגנה', 'ראיית משחק', 'מהירות וזריזות'],
  basketball: ['כדרור', 'מסירה', 'קליעה', 'סיום ליד הסל', 'יד חלשה', 'הגנה', 'קריאת משחק', 'מהירות וזריזות'],
};
export const sportMeasures = (s: string | null | undefined) => MEASURES[isCoachSport(s) ? s : 'football'];
export const sportFocus = (s: string | null | undefined) => FOCUS[isCoachSport(s) ? s : 'football'];
