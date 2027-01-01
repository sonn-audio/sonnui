import { useState } from 'react';
import type { LibraryShare } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { Btn, Group } from '@/art/settings/Panel';
import { Row, Toggle } from '@/art/setup/parts';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/**
 * A share's details as one form, saved together: a mount is replaced whole, and the server puts
 * the old one back when the new details do not mount. The password is never shown; empty keeps it.
 */
export function ShareForm({ share, saved }: { share: LibraryShare; saved: () => void }) {
  const api = useApi();
  const t = useT();
  const [name, setName] = useState(share.name);
  const [address, setAddress] = useState(`//${share.server}/${share.folder.replace(/^\//, '')}`);
  const [guest, setGuest] = useState(share.guest === true);
  const [username, setUsername] = useState(share.username ?? '');
  const [password, setPassword] = useState('');
  const [options, setOptions] = useState(share.options ?? '');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; ok: boolean } | null>(null);

  const changed =
    name.trim() !== share.name ||
    address.trim() !== `//${share.server}/${share.folder.replace(/^\//, '')}` ||
    guest !== (share.guest === true) ||
    username.trim() !== (share.username ?? '') ||
    password !== '' ||
    options.trim() !== (share.options ?? '');

  const send = async (): Promise<void> => {
    const plain = address.trim().replace(/^smb:/i, '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    const at = plain.indexOf('/');
    if (at <= 0 || at === plain.length - 1) {
      setSaid({ text: t('shareForm.shareFormat'), ok: false });
      return;
    }
    setBusy(true);
    setSaid(null);
    try {
      await api.updateShare(share.id, {
        name:
          name.trim() ||
          plain
            .slice(at + 1)
            .split('/')
            .pop() ||
          share.name,
        server: plain.slice(0, at),
        folder: plain.slice(at + 1),
        guest,
        ...(guest ? {} : { username: username.trim(), ...(password ? { password } : {}) }),
        options: options.trim(),
      });
      setPassword('');
      setSaid({ text: t('shareForm.saved'), ok: true });
      saved();
    } catch (err) {
      setSaid({ text: refused(err), ok: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Group label={t('shareForm.theShare')}>
        <Row name={t('shareForm.name')} note={t('shareForm.nameNote')}>
          <input className="cx-sx-input" aria-label={t('shareForm.name')} value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
        </Row>
        <Row name={t('shareForm.whereItIs')} note={t('shareForm.whereNote')}>
          <input
            className="cx-sx-input"
            aria-label={t('shareForm.whereItIs')}
            placeholder="//nas/music"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={address}
            disabled={busy}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Row>
        <Row name={t('shareForm.guest')} note={t('shareForm.guestNote')} act={<Toggle on={guest} onChange={setGuest} disabled={busy} />} />
        {!guest && (
          <>
            <Row name={t('shareForm.signInName')}>
              <input
                className="cx-sx-input"
                aria-label={t('shareForm.signInName')}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                value={username}
                disabled={busy}
                onChange={(event) => setUsername(event.target.value)}
              />
            </Row>
            <Row name={t('shareForm.password')} note={t('shareForm.passwordNote')}>
              <input className="cx-sx-input" type="password" aria-label={t('shareForm.password')} autoComplete="new-password" value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} />
            </Row>
          </>
        )}
        <Row name={t('shareForm.mountOptions')} note={t('shareForm.mountNote')}>
          <input
            className="cx-sx-input"
            aria-label={t('shareForm.mountOptions')}
            placeholder="vers=3.0"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={options}
            disabled={busy}
            onChange={(event) => setOptions(event.target.value)}
          />
        </Row>
      </Group>
      <div className="cx-sx-ask">
        <p className="cx-set-say">{t(busy ? 'shareForm.trying' : changed ? 'shareForm.notSaved' : 'shareForm.nothingChanged')}</p>
        <Btn go onClick={() => void send()} busy={busy} disabled={!changed || busy}>
          {t('shareForm.save')}
        </Btn>
      </div>
      {said && (
        <p className="cx-sx-note" role={said.ok ? 'status' : 'alert'}>
          {said.text}
        </p>
      )}
    </>
  );
}
