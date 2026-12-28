/**
 * The language of the screen, on the Server page: a row of the languages offered, each in its own
 * words. It shows once there is a language besides English; the first choice is the browser's.
 */
import { Choose, Row } from '@/art/setup/parts';
import { LANGUAGES, useLanguage, useT } from '@/i18n';

export function LanguageRow() {
  const t = useT();
  const [language, setLanguage] = useLanguage();
  if (LANGUAGES.length < 2) return null;
  return (
    <Row name={t('language.name')} note={LANGUAGES.find((one) => one.id === language)?.name} on>
      <Choose options={LANGUAGES.map((one) => ({ value: one.id, label: one.name }))} value={language} onPick={setLanguage} />
    </Row>
  );
}
