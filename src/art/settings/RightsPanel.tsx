/**
 * The admin's password again, where the settings open.
 *
 * Signed in to listen lasts; the rights to manage the server last some hours from the password. What
 * was pressed after that waits behind this and goes on once it is given (`ApiClient.askRights`), so
 * nobody meets an empty page or a reason that is not the real one.
 */
import { useState, type FormEvent } from 'react';
import { SettingsPanel } from '@/art/settings/Panel';
import { Said } from '@/art/setup/parts';
import { useT } from '@/i18n';
import { useSession } from '@/state/SessionContext';

export function RightsPanel() {
  const t = useT();
  const session = useSession();
  const asking = session?.asking ?? null;
  return (
    <SettingsPanel open={asking !== null} onClose={() => asking?.leave()} label={t('panel.rights.title')} title={t('panel.rights.title')} asks>
      <Ask name={session?.username ?? ''} give={asking?.give ?? null} />
    </SettingsPanel>
  );
}

function Ask({ name, give }: { name: string; give: ((password: string) => Promise<string | null>) | null }) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!give || !password || busy) return;
    setBusy(true);
    setSaid(null);
    const no = await give(password);
    // Given, the panel goes and this with it.
    if (no) {
      setSaid(no);
      setPassword('');
      setBusy(false);
    }
  };
  return (
    <form className="cx-sx-form" onSubmit={(event) => void send(event)}>
      <span className="cx-set-say">{t('panel.rights.say', { name })}</span>
      {/* For the browser's own keeper of passwords: whose this is. */}
      <input type="text" name="username" autoComplete="username" value={name} readOnly hidden />
      <input
        className="cx-sx-input"
        type="password"
        aria-label={t('panel.rights.label', { name })}
        placeholder={t('panel.rights.placeholder')}
        autoComplete="current-password"
        autoFocus
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <button className="cx-sx-btn" data-go type="submit" disabled={!password || busy}>
        {t(busy ? 'panel.rights.checking' : 'panel.rights.goOn')}
      </button>
      <Said text={said} />
    </form>
  );
}
