/**
 * Brings the presets of a TuneIn account over to the favourites: the username, once. It is not kept,
 * since from then on the stations are kept here.
 */
import { useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { readRadio } from '@/art/stations';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

export function TuneInImport({ onDone }: { onDone?: () => Promise<void> }) {
  const api = useApi();
  const t = useT();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const bring = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const username = name.trim();
    if (!username || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      const { presets, added, complete } = await api.importTuneIn(username);
      if (!complete) setSaid(t('tuneInImport.partly', { count: added }));
      else if (presets === 0) setSaid(t('tuneInImport.empty'));
      else setSaid(added === 0 ? t('tuneInImport.allThere') : t('tuneInImport.added', { count: added }));
      if (complete && presets > 0) setName('');
      await Promise.all([readRadio(api), onDone?.()]);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      if (code === 'tunein-username-unknown') setSaid(t('tuneInImport.unknown', { username }));
      else setSaid(code === 'tunein-unreachable' ? t('tuneInImport.unreachable') : refused(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form className="cx-sx-inline" onSubmit={(event) => void bring(event)}>
        <input
          className="cx-sx-input"
          data-short
          value={name}
          placeholder={t('tuneInImport.username')}
          aria-label={t('tuneInImport.username')}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setName(event.target.value)}
        />
        <button className="cx-sx-btn" type="submit" disabled={!name.trim() || busy}>
          {t(busy ? 'tuneInImport.importing' : 'tuneInImport.import')}
        </button>
      </form>
      {said && (
        <p className="cx-set-say" role="status">
          {said}
        </p>
      )}
    </>
  );
}
