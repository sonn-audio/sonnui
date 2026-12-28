/**
 * The language of the screen, chosen in the menu under the name (`YouPanel`, and the phone's menu):
 * the languages offered side by side, each in its own words, the one on the screen in white. The
 * first choice is the browser's; a choice made here is kept in this browser.
 */
import { LANGUAGES, useLanguage, useT } from '@/i18n';

export function LanguageChoice() {
  const t = useT();
  const [language, setLanguage] = useLanguage();
  return (
    <span className="cx-lang" role="radiogroup" aria-label={t('language.name')}>
      {LANGUAGES.map((one) => (
        <button
          key={one.id}
          type="button"
          role="radio"
          lang={one.id}
          className="cx-lang-opt"
          aria-checked={one.id === language}
          data-on={one.id === language || undefined}
          onClick={() => setLanguage(one.id)}
        >
          {one.name}
        </button>
      ))}
    </span>
  );
}
