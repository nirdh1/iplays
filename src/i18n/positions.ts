/* i18n-ignore-file (stored values) */
/**
 * Player positions are stored in the database as Hebrew words, and the server
 * checks them against position_list(). These are those stored values: never
 * translate them, send them to the server as they are, and show them with
 * positionLabel(), which translates a known value and leaves free text as typed.
 */
import { tx } from './index';

export const POSITION_VALUES: Record<'football' | 'basketball', string[]> = {
  football: ['שוער', 'בלם', 'מגן ימני', 'מגן שמאלי', 'קשר אחורי', 'קשר מרכזי', 'קשר התקפי', 'כנף ימין', 'כנף שמאל', 'חלוץ'],
  basketball: ['רכז', 'קלע', 'סמול פורוורד', 'פאוור פורוורד', 'סנטר'],
};

const KEY: Record<string, string> = {
  'שוער': 'gk', 'בלם': 'cb', 'מגן ימני': 'rb', 'מגן שמאלי': 'lb', 'קשר אחורי': 'dm', 'קשר מרכזי': 'cm',
  'קשר התקפי': 'am', 'כנף ימין': 'rw', 'כנף שמאל': 'lw', 'חלוץ': 'st',
  'רכז': 'pg', 'קלע': 'sg', 'סמול פורוורד': 'sf', 'פאוור פורוורד': 'pf', 'סנטר': 'c',
};

/** The position in the user's language. Free text (other sports) is shown as typed. */
export function positionLabel(value: string | null | undefined): string {
  const v = (value ?? '').trim();
  const k = KEY[v];
  return k ? tx(`positions.${k}`) : v;
}
