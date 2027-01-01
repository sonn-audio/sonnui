/**
 * A station TuneIn does not have, by the address of its stream: its name and that address, and it stands
 * among the stations of the house. Where the address was given already, pasted in the field that finds
 * stations, only the name is asked.
 */
import { useState, type FormEvent } from 'react';
import { refused } from '@/art/FirstMusic';
import { readRadio } from '@/art/stations';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/** Whether what was typed is an address and not the name of a station. */
export const isAddress = (text: string): boolean => /^https?:\/\//i.test(text.trim());

export function AddStream({ address, focus = true, onAdded }: { address?: string | undefined; /** Not where it stands among other things. */ focus?: boolean; onAdded: () => void }) {
  const api = useApi();
  const t = useT();
  const [name, setName] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const stream = (address ?? typed).trim();
  const ready = Boolean(name.trim()) && /^https?:\/\/[^\s/]+\S*$/i.test(stream);

  const add = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      await api.addStation({ name: name.trim(), stream });
      await readRadio(api);
      onAdded();
    } catch (err) {
      setSaid(refused(err));
      setBusy(false);
    }
  };

  return (
    <div className="cx-radio-add">
      <p className="cx-radio-say">{t(address === undefined ? 'browse.radio.byAddress' : 'browse.radio.thisAddress')}</p>
      <form className="cx-sx-form" onSubmit={(event) => void add(event)}>
        <input
          className="cx-sx-input"
          value={name}
          placeholder={t('browse.radio.itsName')}
          aria-label={t('browse.radio.itsName')}
          autoComplete="off"
          /* Opened by a press to type in; a pasted address keeps the field it was pasted in. */
          autoFocus={focus && address === undefined}
          onChange={(event) => setName(event.target.value)}
        />
        {address === undefined && (
          <input
            className="cx-sx-input"
            type="url"
            inputMode="url"
            value={typed}
            placeholder="https://…"
            aria-label={t('browse.radio.itsAddress')}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
        <button className="cx-sx-btn" type="submit" disabled={!ready || busy}>
          {t(busy ? 'browse.radio.adding' : 'browse.radio.add')}
        </button>
      </form>
      {said && (
        <p className="cx-set-say" role="status">
          {said}
        </p>
      )}
    </div>
  );
}
