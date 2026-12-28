/**
 * B&O remotes in the room, as a page of its setup: which models the room listens to, whose radio
 * hears them, pairing, and for the Beoremote One its menu and its coloured and dot keys.
 *
 * As with Bluetooth, the radio is a Sonn Client's: pairing is asked of that box, and the remotes it
 * knows are listed with whether they are in the room.
 */
import { useEffect, useState } from 'react';
import type { RemoteKey, RemoteKeyOptions, RoomRemote } from '@/api/client';
import { useApi } from '@/state/ServerContext';
import { Act, ChoiceRow, Lbl, PageHead, Row, Said, Toggle, useChange, type Option } from '@/art/setup/parts';
import type { SetupProps } from '@/art/setup/RoomSetup';
import { deviceLabel, deviceOfPlayer, outputOf, sendspinClientOf } from '@/art/setup/room';
import { useT } from '@/i18n';

const WATCH_MS = 3000;

/** The keys of a Beoremote One that can be given something, in the order they sit. */
const KEY_NAMES = ['red', 'green', 'yellow', 'blue', 'dot1', 'dot2', 'dot3', 'dot4'] as const;
type KeyName = (typeof KEY_NAMES)[number];
const isKeyName = (button: string): button is KeyName => (KEY_NAMES as readonly string[]).includes(button);

export function RemotesPage(props: SetupProps & { back: () => void }) {
  const { room, devices, save, reloadDevices, back } = props;
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const config = room.inputs?.beoremote ?? null;
  const enabled = config?.enabled === true;
  const [keys, setKeys] = useState<RemoteKeyOptions | null>(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const timer = window.setInterval(() => void reloadDevices(), WATCH_MS);
    return () => window.clearInterval(timer);
  }, [enabled, reloadDevices]);
  useEffect(() => {
    if (!enabled || config?.models?.one === false) return;
    void api
      .remoteKeys(room.id)
      .then(setKeys)
      .catch(() => setKeys(null));
  }, [api, room.id, enabled, config?.models?.one]);

  const follows = deviceOfPlayer(devices, sendspinClientOf(outputOf(room)));
  const radio = config?.deviceId ? devices.find((entry) => entry.deviceId === config.deviceId) : follows;
  const paired = radio?.status?.beoremote?.devices ?? [];
  const pairing = radio?.status?.pairing;
  const windowOpen = pairing?.state === 'scanning' || pairing?.state === 'pairing';

  const update = (change: Partial<RoomRemote>): Promise<boolean> =>
    run('config', () => save({ inputs: { ...(room.inputs ?? {}), beoremote: { ...(config ?? {}), enabled: true, ...change } } }));

  /* A model switched off is a filter: with both off the room listens to no remote at all. */
  const setModel = (model: 'one' | 'essence', on: boolean): Promise<boolean> => {
    const models = { one: config?.models?.one !== false, essence: config?.models?.essence !== false, [model]: on };
    if (!enabled && on) return run('config', () => save({ inputs: { ...(room.inputs ?? {}), beoremote: { enabled: true, models: { one: model === 'one', essence: model === 'essence' } } } }));
    if (!models.one && !models.essence) return run('config', () => save({ inputs: { ...(room.inputs ?? {}), beoremote: null } }));
    return update({ models });
  };

  const one = enabled && config?.models?.one !== false;
  const essence = enabled && config?.models?.essence !== false;

  return (
    <div className="cx-set">
      <PageHead title={t('remotes.title')} back={back} lead={t('remotes.lead', { room: room.name })} />
      <Row name="Beoremote One" note={t('remotes.oneNote')} on={one} act={<Toggle on={one} busy={busy === 'config'} onChange={(next) => void setModel('one', next)} />} />
      <Row name="Beoremote Essence" note={t('remotes.essenceNote')} on={essence} act={<Toggle on={essence} busy={busy === 'config'} onChange={(next) => void setModel('essence', next)} />} />
      <Row name="Beoremote Halo" note={t('remotes.haloNote')} />
      <Said text={said?.what === 'config' ? said.text : null} />

      {enabled && (
        <>
          <ChoiceRow
            name={t('remotes.radioOf')}
            value={config?.deviceId ?? ''}
            options={[
              { value: '', label: follows ? t('remotes.thisRoomsSpeakerNamed', { device: deviceLabel(follows) }) : t('remotes.thisRoomsSpeaker') },
              ...devices.map((entry) => ({ value: entry.deviceId, label: entry.online ? deviceLabel(entry) : t('remotes.offline', { device: deviceLabel(entry) }) })),
            ]}
            onPick={(deviceId) => void update({ deviceId: deviceId || undefined })}
          />

          <Lbl>{t('remotes.paired')}</Lbl>
          {!radio ? (
            <p className="cx-set-say">{t('remotes.noRadio')}</p>
          ) : (
            <>
              {paired.map((remote) => (
                <Row
                  key={remote.address}
                  name={remote.name || (remote.kind === 'essence' ? 'Beoremote Essence' : 'Beoremote One')}
                  note={[remote.connected ? t('remotes.inRoom') : t('remotes.notInRange'), remote.address].join(' · ')}
                  on={remote.connected === true}
                  act={
                    <Act onClick={() => void run(remote.address, () => api.sonnCommand(radio.deviceId, 'forget_remote', [remote.address]))} busy={busy === remote.address}>
                      {t('remotes.forget')}
                    </Act>
                  }
                />
              ))}
              <Row
                name={windowOpen ? (pairing?.state === 'pairing' ? t('remotes.pairing') : t('remotes.looking')) : t('remotes.pairRemote')}
                note={windowOpen ? t('remotes.holdClose') : (pairing?.state === 'failed' || pairing?.state === 'timeout') && pairing.message ? pairing.message : t('remotes.with', { device: deviceLabel(radio) })}
                on={windowOpen}
                act={
                  !windowOpen && (
                    <Act onClick={() => void run('pair', () => api.sonnCommand(radio.deviceId, 'pair_remote'))} busy={busy === 'pair'}>
                      {t('remotes.pair')}
                    </Act>
                  )
                }
              />
              {radio.status?.beoremote?.last_error && <p className="cx-set-say">{radio.status.beoremote.last_error}</p>}
              <Said text={said && said.what !== 'config' ? said.text : null} />
            </>
          )}

          {one && (
            <>
              <Lbl>Beoremote One</Lbl>
              <Row
                name={t('remotes.lineIns')}
                note={t('remotes.lineInsNote')}
                on={config?.includeLineIns !== false}
                act={<Toggle on={config?.includeLineIns !== false} onChange={(includeLineIns) => void update({ includeLineIns })} />}
              />
              <ChoiceRow
                name={t('remotes.extraList')}
                value={config?.submenuSource ?? ''}
                lead={t('remotes.extraListLead')}
                options={[
                  { value: '', label: t('remotes.nothing') },
                  { value: 'radio', label: t('remotes.radioStations') },
                  { value: 'favorites', label: t('remotes.favourites') },
                ]}
                onPick={(value) => void update({ submenuSource: value === 'radio' || value === 'favorites' ? value : null })}
              />
              {keys && <Keys options={keys} bindings={config?.keys ?? {}} onBind={(button, binding) => void update({ keys: { ...(config?.keys ?? {}), [button]: binding } })} onDefault={(button) => {
                const next = { ...(config?.keys ?? {}) };
                delete next[button];
                void update({ keys: Object.keys(next).length ? next : null });
              }} />}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** What each coloured and dot key does: its favourite by default, or something chosen. */
function Keys({ options, bindings, onBind, onDefault }: { options: RemoteKeyOptions; bindings: Record<string, RemoteKey>; onBind: (button: string, binding: RemoteKey) => void; onDefault: (button: string) => void }) {
  const t = useT();
  const choices = (defaultSlot: number): Option<string>[] => {
    const favourite = options.favorites.find((entry) => entry.slot === defaultSlot);
    return [
      { value: 'default', label: favourite ? t('remotes.asNormalNamed', { name: favourite.name }) : t('remotes.asNormal') },
      { value: 'none', label: t('remotes.nothing') },
      ...options.favorites.map((entry) => ({ value: `favorite:${entry.slot}`, label: entry.name })),
      ...options.lineIns.map((entry) => ({ value: `lineIn:${entry.id}`, label: entry.name })),
      ...options.radios.map((entry) => ({ value: `radio:${entry.audiopath}`, label: entry.name })),
    ];
  };
  const valueOf = (binding: RemoteKey | undefined): string => {
    if (!binding) return 'default';
    if (binding.kind === 'none') return 'none';
    if (binding.kind === 'favorite') return `favorite:${binding.slot}`;
    if (binding.kind === 'lineIn') return `lineIn:${binding.inputId}`;
    return `radio:${binding.audiopath}`;
  };
  const pick = (button: string, value: string): void => {
    if (value === 'default') return onDefault(button);
    if (value === 'none') return onBind(button, { kind: 'none' });
    const [kind, ...rest] = value.split(':');
    const id = rest.join(':');
    if (kind === 'favorite') return onBind(button, { kind: 'favorite', slot: Number(id) });
    if (kind === 'lineIn') return onBind(button, { kind: 'lineIn', inputId: id });
    onBind(button, { kind: 'radio', audiopath: id, name: options.radios.find((entry) => entry.audiopath === id)?.name ?? '' });
  };
  return (
    <>
      <Lbl>{t('remotes.keysLabel')}</Lbl>
      {options.buttons.map((button) => (
        <ChoiceRow key={button.button} name={isKeyName(button.button) ? t(`remotes.keys.${button.button}`) : button.button} value={valueOf(bindings[button.button])} options={choices(button.defaultSlot)} onPick={(value) => pick(button.button, value)} />
      ))}
    </>
  );
}
