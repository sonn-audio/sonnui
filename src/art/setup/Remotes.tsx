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

const WATCH_MS = 3000;

/** The keys of a Beoremote One that can be given something, in the order they sit. */
const KEY_WORDS: Record<string, string> = {
  red: 'Red',
  green: 'Green',
  yellow: 'Yellow',
  blue: 'Blue',
  dot1: 'Dot, top left',
  dot2: 'Dot, top right',
  dot3: 'Dot, bottom left',
  dot4: 'Dot, bottom right',
};

export function RemotesPage(props: SetupProps & { back: () => void }) {
  const { room, devices, save, reloadDevices, back } = props;
  const api = useApi();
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
      <PageHead title="Remotes" back={back} lead={`A Beoremote works ${room.name} as it works a B&O speaker: volume, play, skip and the sources on its keys. It pairs with the room's Sonn Client.`} />
      <Row name="Beoremote One" note="keys, wheel and a menu of sources" on={one} act={<Toggle on={one} busy={busy === 'config'} onChange={(next) => void setModel('one', next)} />} />
      <Row name="Beoremote Essence" note="its fixed keys and wheel" on={essence} act={<Toggle on={essence} busy={busy === 'config'} onChange={(next) => void setModel('essence', next)} />} />
      <Row name="Beoremote Halo" note="not supported yet" />
      <Said text={said?.what === 'config' ? said.text : null} />

      {enabled && (
        <>
          <ChoiceRow
            name="Radio of"
            value={config?.deviceId ?? ''}
            options={[
              { value: '', label: follows ? `the speaker in this room, ${deviceLabel(follows)}` : 'the speaker in this room' },
              ...devices.map((entry) => ({ value: entry.deviceId, label: `${deviceLabel(entry)}${entry.online ? '' : ' (offline)'}` })),
            ]}
            onPick={(deviceId) => void update({ deviceId: deviceId || undefined })}
          />

          <Lbl>Paired</Lbl>
          {!radio ? (
            <p className="cx-set-say">No Sonn Client hears remotes for this room. Give the room a Sonn Client as its speaker, or pick one above.</p>
          ) : (
            <>
              {paired.map((remote) => (
                <Row
                  key={remote.address}
                  name={remote.name || (remote.kind === 'essence' ? 'Beoremote Essence' : 'Beoremote One')}
                  note={[remote.connected ? 'in the room' : 'paired, not in range', remote.address].join(' · ')}
                  on={remote.connected === true}
                  act={
                    <Act onClick={() => void run(remote.address, () => api.sonnCommand(radio.deviceId, 'forget_remote', [remote.address]))} busy={busy === remote.address}>
                      Forget
                    </Act>
                  }
                />
              ))}
              <Row
                name={windowOpen ? (pairing?.state === 'pairing' ? 'Pairing…' : 'Looking for the remote…') : 'Pair a remote'}
                note={windowOpen ? 'hold the remote close, in its pairing mode' : (pairing?.state === 'failed' || pairing?.state === 'timeout') && pairing.message ? pairing.message : `with ${deviceLabel(radio)}`}
                on={windowOpen}
                act={
                  !windowOpen && (
                    <Act onClick={() => void run('pair', () => api.sonnCommand(radio.deviceId, 'pair_remote'))} busy={busy === 'pair'}>
                      Pair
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
                name="Turntable, CD player and other inputs"
                note="as sources on the remote"
                on={config?.includeLineIns !== false}
                act={<Toggle on={config?.includeLineIns !== false} onChange={(includeLineIns) => void update({ includeLineIns })} />}
              />
              <ChoiceRow
                name="Extra list"
                value={config?.submenuSource ?? ''}
                lead="The one list the remote's menu can hold besides the sources."
                options={[
                  { value: '', label: 'nothing' },
                  { value: 'radio', label: 'radio stations' },
                  { value: 'favorites', label: 'favourites' },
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
  const choices = (defaultSlot: number): Option<string>[] => {
    const favourite = options.favorites.find((entry) => entry.slot === defaultSlot);
    return [
      { value: 'default', label: favourite ? `as normal: ${favourite.name}` : 'as normal' },
      { value: 'none', label: 'nothing' },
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
      <Lbl>Keys</Lbl>
      {options.buttons.map((button) => (
        <ChoiceRow key={button.button} name={KEY_WORDS[button.button] ?? button.button} value={valueOf(bindings[button.button])} options={choices(button.defaultSlot)} onPick={(value) => pick(button.button, value)} />
      ))}
    </>
  );
}
