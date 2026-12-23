/**
 * Locale-aware formatting. Use these (or pass intlLocale() to toLocale*)
 * instead of a fixed 'he-IL', so dates, times and numbers follow the
 * language the user picked.
 */
import { currentLanguage } from './index';

/** BCP 47 tag of the current language, e.g. 'he-IL' or 'en-GB'. */
export function intlLocale(): string {
  return currentLanguage().intl;
}

/** 'rtl' or 'ltr' for the current language. */
export function textDir(): 'rtl' | 'ltr' {
  return currentLanguage().dir;
}

export function formatNumber(n: number, opts?: Intl.NumberFormatOptions): string {
  return n.toLocaleString(intlLocale(), opts);
}

/** Money in the given ISO currency (default ILS until per-coach currency lands). */
export function formatMoney(amount: number, currency = 'ILS', opts?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale(), { style: 'currency', currency, maximumFractionDigits: 2, ...opts }).format(amount);
}
