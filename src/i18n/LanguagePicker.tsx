/**
 * Language picker: the ready languages, each in its own name. Renders nothing
 * while only one language is ready, so screens can include it already.
 */
import { useTranslation } from 'react-i18next';
import { LANGUAGES, READY, type LangCode } from './languages';
import { setLanguage } from './index';

export function LanguagePicker({ className, all = false }: { className?: string; all?: boolean }) {
  const { t, i18n } = useTranslation();
  const options = all ? LANGUAGES : LANGUAGES.filter((l) => READY.includes(l.code) || l.code === i18n.language);
  if (options.length < 2) return null;
  return (
    <label className={className ?? 'ip-lang-picker'}>
      <span>{t('common.language')}</span>
      <select value={i18n.language} onChange={(e) => void setLanguage(e.target.value as LangCode)}>
        {options.map((l) => (
          <option key={l.code} value={l.code} lang={l.code} dir={l.dir}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}
