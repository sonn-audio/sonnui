/**
 * Home Assistant, in the settings panel: the connection with it, and the rooms as media players there.
 *
 * It stands apart from where the rooms come from: with Loxone, or with rooms set up here, they are
 * players there just the same. Whether its areas are the rooms is asked where rooms are set up
 * (`Configure`). After the sign-in the server installs and adds by itself; what it cannot do alone,
 * a restart or what the Marketplace asks its owner, stands here as the word that does it.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { HomeAssistantPlayers, HomeAssistantStatus } from '@/api/client';
import { HomeAssistantGlyph } from '@/art/glyphs';
import { Btn, Group, SettingsPanel } from '@/art/settings/Panel';
import { openByHand, openMarketplace, refusalOf, useHomeAssistant, useHomeAssistantPlayers } from '@/art/setup/HomeAssistant';
import { Act, Row, Said } from '@/art/setup/parts';
import { useT } from '@/i18n';
import { signInAtHomeAssistant } from '@/state/homeAssistantReturn';
import { useApi } from '@/state/ServerContext';

const plain = (url: string): string => url.replace(/^https?:\/\//, '');

export function HomeAssistantPanel({ open, onClose, refused, changed }: { open: boolean; onClose: () => void; refused: string | null; changed: (status: HomeAssistantStatus) => void }) {
  const api = useApi();
  const t = useT();
  const { status, reload } = useHomeAssistant(open);
  const enabled = status?.enabled === true;
  const { players, taking, said: stepSaid, take } = useHomeAssistantPlayers(open && enabled);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(refused);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (status) changed(status);
  }, [status, changed]);

  const signIn = (url: string): void => {
    setBusy(url);
    setSaid(null);
    void signInAtHomeAssistant(api, url, status?.suppliesRooms === true).catch((err: unknown) => {
      setSaid(refusalOf(err));
      setBusy(null);
    });
  };
  const leave = async (): Promise<void> => {
    setBusy('leave');
    setSaid(null);
    try {
      await api.leaveHomeAssistant();
      setLeaving(false);
      reload();
    } catch (err) {
      setSaid(refusalOf(err));
    } finally {
      setBusy(null);
    }
  };

  const doing = (step: NonNullable<HomeAssistantPlayers['step']>): ReactNode => {
    if (step === 'prepare') return <Act onClick={() => openMarketplace(status?.url)}>{t('homeAssistant.players.act.prepare')}</Act>;
    if (step === 'by-hand') return <Act onClick={() => openByHand()}>{t('homeAssistant.players.act.by-hand')}</Act>;
    if (step === 'restarting' || step === 'added') return undefined;
    const on = taking || players?.working === true;
    return (
      <Act onClick={() => void take(step)} busy={on} disabled={!status?.connected}>
        {t(on ? `homeAssistant.players.taking.${step}` : `homeAssistant.players.act.${step}`)}
      </Act>
    );
  };

  const problem = status?.problem ?? null;
  const state = !status
    ? null
    : !enabled
      ? { text: t('homeAssistant.panel.off'), ok: false }
      : status.connected
        ? { text: t('homeAssistant.panel.connected'), ok: true }
        : { text: t(problem ? `homeAssistant.panel.${problem}` : 'homeAssistant.panel.connecting'), ok: false };

  return (
    <SettingsPanel open={open} onClose={onClose} label="Home Assistant" mark={<HomeAssistantGlyph size={22} />} title="Home Assistant" state={state}>
      {status && !enabled && (
        <>
          <p className="cx-sx-lead">{t('homeAssistant.panel.lead')}</p>
          {status.found.length > 0 && (
            <Group label={t('homeAssistant.panel.found')}>
              {status.found.map((one) => (
                <Row
                  key={one.url}
                  name={one.name}
                  note={plain(one.url)}
                  act={
                    <Act onClick={() => signIn(one.url)} busy={busy === one.url} disabled={busy !== null}>
                      {t('homeAssistant.signIn')}
                    </Act>
                  }
                />
              ))}
            </Group>
          )}
          <Group label={status.found.length > 0 ? t('homeAssistant.panel.different') : ''}>
            <Row name={t('homeAssistant.address')} note={status.found.length > 0 ? undefined : t('homeAssistant.panel.searching')}>
              <form
                className="cx-sx-inline"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (address.trim() && busy === null) signIn(address.trim());
                }}
              >
                <input
                  className="cx-sx-input"
                  aria-label={t('homeAssistant.address')}
                  placeholder={t('homeAssistant.addressPlaceholder')}
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  inputMode="url"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                />
                <Act onClick={() => signIn(address.trim())} busy={busy !== null && busy === address.trim()} disabled={busy !== null || address.trim() === ''}>
                  {t('homeAssistant.signIn')}
                </Act>
              </form>
            </Row>
          </Group>
        </>
      )}
      {status && enabled && (
        <Group>
          <Row
            name={status.name ?? 'Home Assistant'}
            note={status.url ? plain(status.url) : undefined}
            act={
              problem === 'signed-out' && status.url ? (
                <Act onClick={() => signIn(status.url ?? '')} busy={busy === status.url}>
                  {t('homeAssistant.signIn')}
                </Act>
              ) : undefined
            }
          />
          {players?.step && (
            <Row
              name={t('homeAssistant.players.name')}
              note={stepSaid ?? t(`homeAssistant.players.note.${players.step}`)}
              value={players.step === 'added' ? t('homeAssistant.players.added') : players.step === 'restarting' ? t('homeAssistant.players.restarting') : undefined}
              act={doing(players.step)}
            />
          )}
          <Row
            name={t('homeAssistant.panel.leave')}
            note={t(status.suppliesRooms ? 'homeAssistant.panel.leaveNoteRooms' : 'homeAssistant.panel.leaveNote')}
            onOpen={() => setLeaving((now) => !now)}
            expanded={leaving}
          >
            {leaving && (
              <div className="cx-sx-ask">
                <p className="cx-set-say">{t('homeAssistant.panel.leaveAsk')}</p>
                <Btn go onClick={() => void leave()} busy={busy === 'leave'}>
                  {t('homeAssistant.panel.leaveNow')}
                </Btn>
              </div>
            )}
          </Row>
        </Group>
      )}
      <Said text={said} />
    </SettingsPanel>
  );
}
