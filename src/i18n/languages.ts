/**
 * The languages iPlays supports. Hebrew is the source language: every key
 * exists in he.json, and the others fall back to English, then Hebrew.
 *
 * READY lists the languages a user can pick. A language joins it only once its
 * translation is complete and checked on screen. Any language can still be
 * opened for testing with ?lang=<code> in the URL.
 */
export type LangCode =
  | 'he' | 'en' | 'zh' | 'hi' | 'es' | 'ar' | 'fr' | 'pt' | 'ru' | 'id'
  | 'de' | 'ja' | 'tr' | 'ko' | 'it' | 'pl' | 'uk' | 'nl';

export interface Language {
  code: LangCode;
  /** the language's own name, shown in the picker */
  name: string;
  dir: 'rtl' | 'ltr';
  /** BCP 47 tag for dates, numbers and money */
  intl: string;
}

/**
 * Picker order: Hebrew and English first, then by number of speakers worldwide.
 * The picker shows only the READY ones, so a language can be listed here
 * before its translation is done.
 */
export const LANGUAGES: Language[] = [
  { code: 'he', name: 'עברית', dir: 'rtl', intl: 'he-IL' },
  { code: 'en', name: 'English', dir: 'ltr', intl: 'en-GB' },
  { code: 'zh', name: '中文（简体）', dir: 'ltr', intl: 'zh-CN' },
  { code: 'hi', name: 'हिन्दी', dir: 'ltr', intl: 'hi-IN' },
  { code: 'es', name: 'Español', dir: 'ltr', intl: 'es-ES' },
  { code: 'ar', name: 'العربية', dir: 'rtl', intl: 'ar' },
  { code: 'fr', name: 'Français', dir: 'ltr', intl: 'fr-FR' },
  { code: 'pt', name: 'Português', dir: 'ltr', intl: 'pt-PT' },
  { code: 'ru', name: 'Русский', dir: 'ltr', intl: 'ru-RU' },
  { code: 'id', name: 'Bahasa Indonesia', dir: 'ltr', intl: 'id-ID' },
  { code: 'de', name: 'Deutsch', dir: 'ltr', intl: 'de-DE' },
  { code: 'ja', name: '日本語', dir: 'ltr', intl: 'ja-JP' },
  { code: 'tr', name: 'Türkçe', dir: 'ltr', intl: 'tr-TR' },
  { code: 'ko', name: '한국어', dir: 'ltr', intl: 'ko-KR' },
  { code: 'it', name: 'Italiano', dir: 'ltr', intl: 'it-IT' },
  { code: 'pl', name: 'Polski', dir: 'ltr', intl: 'pl-PL' },
  { code: 'uk', name: 'Українська', dir: 'ltr', intl: 'uk-UA' },
  { code: 'nl', name: 'Nederlands', dir: 'ltr', intl: 'nl-NL' },
];

/** Languages offered in the picker. Grows as translations are finished. */
export const READY: LangCode[] = ['he', 'en', 'ar', 'es', 'fr', 'de', 'pt', 'ru', 'nl', 'it', 'zh', 'hi', 'id', 'ja', 'tr', 'ko', 'pl', 'uk'];

export const DEFAULT_LANG: LangCode = 'he';

export function languageOf(code: string | null | undefined): Language | undefined {
  if (!code) return undefined;
  const base = code.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((l) => l.code === base);
}
