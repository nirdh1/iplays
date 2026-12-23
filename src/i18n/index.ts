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
const loaders = import.meta.glob<{ default: Record<string, unknown> }>('./locales/*.json');

function pickInitial(): LangCode {
  try {
    const fromUrl = languageOf(new URLSearchParams(window.location.search).get('lang'));
    if (fromUrl) {
      localStorage.setItem(STORE_KEY, fromUrl.code);
      return fromUrl.code;
    }
    const saved = languageOf(localStorage.getItem(STORE_KEY));
    if (saved) return saved.code;
    for (const tag of navigator.languages ?? [navigator.language]) {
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
  const html = document.documentElement;
  html.lang = lang.code;
  html.dir = lang.dir;
}

export function currentLanguage(): Language {
  return languageOf(i18n.language) ?? LANGUAGES[0];
}

/** Switch language, save it on this device and flip the page direction. */
export async function setLanguage(code: LangCode) {
  // fallbacks first, so a half-translated screen shows English, not keys
  await Promise.all([ensureLoaded('en'), ensureLoaded(code)]);
  try {
    localStorage.setItem(STORE_KEY, code);
  } catch {
    /* ignore */
  }
  await i18n.changeLanguage(code);
}

i18n.on('languageChanged', (code) => applyToDocument(languageOf(code) ?? LANGUAGES[0]));

const initial = pickInitial();
void i18n.use(initReactI18next).init({
  resources: { he: { translation: he } },
  lng: DEFAULT_LANG,
  fallbackLng: (code) => (code === 'he' ? ['he'] : ['en', 'he']),
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
});
applyToDocument(languageOf(DEFAULT_LANG)!);
if (initial !== DEFAULT_LANG) void setLanguage(initial);

export { i18n };
