/**
 * The German texts: the English files' twins (`npm run i18n` makes and keeps them), each gathered
 * under its file's name as the English are, so `de/server/log.json` holds `log.*`. A text left
 * empty reads in English until it is written.
 */
const files = import.meta.glob<Record<string, unknown>>('./**/*.json', { eager: true, import: 'default' });

export default Object.fromEntries(Object.entries(files).map(([path, texts]) => [path.replace(/^.*\/|\.json$/g, ''), texts]));
