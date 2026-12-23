/**
 * The languages iPlays supports. Hebrew is the source language: every key
 * exists in he.json, and the others fall back to English, then Hebrew.
 *
 * READY lists the languages a user can pick. A language joins it only once its
 * translation is complete and checked on screen. Any language can still be
 * opened for testing with ?lang=<code> in the URL.
 */
export type LangCode = 'he' | 'en' | 'ar' | 'es' | 'fr' | 'de' | 'pt' | 'ru' | 'nl' | 'it';

export interface Language {
  code: LangCode;
  /** the language's own name, shown in the picker */
  name: string;
  dir: 'rtl' | 'ltr';
  /** BCP 47 tag for dates, numbers and money */
  intl: string;
}

export const LANGUAGES: Language[] = [
  { code: 'he', name: 'עברית', dir: 'rtl', intl: 'he-IL' },
  { code: 'en', name: 'English', dir: 'ltr', intl: 'en-GB' },
  { code: 'ar', name: 'العربية', dir: 'rtl', intl: 'ar' },
  { code: 'es', name: 'Español', dir: 'ltr', intl: 'es-ES' },
  { code: 'fr', name: 'Français', dir: 'ltr', intl: 'fr-FR' },
  { code: 'de', name: 'Deutsch', dir: 'ltr', intl: 'de-DE' },
  { code: 'pt', name: 'Português', dir: 'ltr', intl: 'pt-PT' },
  { code: 'ru', name: 'Русский', dir: 'ltr', intl: 'ru-RU' },
  { code: 'nl', name: 'Nederlands', dir: 'ltr', intl: 'nl-NL' },
  { code: 'it', name: 'Italiano', dir: 'ltr', intl: 'it-IT' },
];

/** Languages offered in the picker. Grows as translations are finished. */
export const READY: LangCode[] = ['he', 'en'];

export const DEFAULT_LANG: LangCode = 'he';

export function languageOf(code: string | null | undefined): Language | undefined {
  if (!code) return undefined;
  const base = code.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((l) => l.code === base);
}
