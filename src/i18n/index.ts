/**
 * Translation setup (i18next). Hebrew is bundled; every other language is
 * loaded on demand. The chosen language is kept on this device and applied to
 * <html lang dir>, so the whole layout flips between RTL and LTR.
 *
 * Pick order: ?lang= in the URL (testing), then the saved choice, then the
 * device language if it is ready, then Hebrew.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import he from './locales/he.json';
import { DEFAULT_LANG, LANGUAGES, READY, languageOf, type LangCode, type Language } from './languages';

const STORE_KEY = 'iplays.lang';
type Loader = () => Promise<{ default: Record<string, unknown> }>;
let loaders: Record<string, Loader> = {};
try {
  loaders = import.meta.glob<{ default: Record<string, unknown> }>('./locales/*.json');
} catch {
  /* outside Vite (unit tests): Hebrew only */
}

function pickInitial(): LangCode {
  try {
    const fromUrl = languageOf(new URLSearchParams(window.location.search).get('lang'));
    if (fromUrl) {
      localStorage.setItem(STORE_KEY, fromUrl.code);
      return fromUrl.code;
    }
    const saved = languageOf(localStorage.getItem(STORE_KEY));
    if (saved) return saved.code;
    // Most users are in Israel and many phones there are set to English, so a
    // device that lists Hebrew anywhere, or is on Israel time, stays in Hebrew.
    const tags = navigator.languages ?? [navigator.language];
    const inIsrael = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Jerusalem';
    if (inIsrael || tags.some((t) => languageOf(t)?.code === 'he')) return DEFAULT_LANG;
    for (const tag of tags) {
      const l = languageOf(tag);
      if (l && READY.includes(l.code)) return l.code;
    }
  } catch {
    /* private mode or no window: fall through */
  }
  return DEFAULT_LANG;
}

async function ensureLoaded(code: LangCode) {
  if (i18n.hasResourceBundle(code, 'translation')) return;
  const load = loaders[`./locales/${code}.json`];
  if (!load) return;
  const mod = await load();
  i18n.addResourceBundle(code, 'translation', mod.default, true, true);
}

function applyToDocument(lang: Language) {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.lang = lang.code;
  html.dir = lang.dir;
}

export function currentLanguage(): Language {
  return languageOf(i18n.language) ?? LANGUAGES[0];
}

async function activate(code: LangCode) {
  // fallbacks first, so a half-translated screen shows English, not keys
  await Promise.all([code === 'he' ? null : ensureLoaded('en'), ensureLoaded(code)]);
  await i18n.changeLanguage(code);
}

/**
 * Switch language: save it on this device and reload, so every screen (and
 * text kept in module constants) is built again in the new language.
 */
export function setLanguage(code: LangCode) {
  try {
    localStorage.setItem(STORE_KEY, code);
  } catch {
    /* ignore */
  }
  const url = new URL(window.location.href);
  url.searchParams.delete('lang');
  window.location.replace(url.toString());
}

/** Translate outside React components (and inside them: the app reloads on change). */
export function tx(key: string, params?: Record<string, unknown>): string {
  return String(i18n.t(key, params as never));
}

i18n.on('languageChanged', (code) => applyToDocument(languageOf(code) ?? LANGUAGES[0]));

const initial = pickInitial();
/** Resolves once the chosen language is loaded. main.tsx waits for it before loading the app. */
void i18n.use(initReactI18next).init({
  resources: { he: { translation: he } },
  lng: DEFAULT_LANG,
  initAsync: false,
  fallbackLng: (code) => (code === 'he' ? ['he'] : ['en', 'he']),
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
});
applyToDocument(languageOf(DEFAULT_LANG)!);
export const i18nReady: Promise<void> = initial === DEFAULT_LANG ? Promise.resolve() : activate(initial).catch(() => undefined);

export { i18n };
