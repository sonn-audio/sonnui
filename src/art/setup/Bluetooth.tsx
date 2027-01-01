/**
 * Bluetooth into the room, as a page of its setup: a phone pairs with a Sonn Client and plays here.
 *
 * The phone connects to the room's own Sonn Client, so there is nothing to choose. Pairing is asked
 * of that box: it becomes findable for a while, and the phones it knows are listed with what they play.
 */
import { useEffect, useState } from 'react';
import type { RoomBluetooth } from '@/api/client';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';
import { Act, Field, PageHead, Part, Row, Said, Toggle, useChange } from '@/art/setup/parts';
import type { SetupProps } from '@/art/setup/RoomSetup';
import { deviceOfRoom } from '@/art/setup/room';

/** How long to wait for the box to say it is findable, before it can be asked again. */
const ASKED_MS = 15_000;
/** How often the box's report is asked for while pairing is under way. */
const WATCH_MS = 4000;

export function BluetoothPage(props: SetupProps & { back: () => void }) {
  const { room, devices, save, reloadDevices, back } = props;
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const config = room.inputs?.bluetooth ?? null;
  const enabled = config?.enabled === true;

  useEffect(() => {
    if (!enabled) return undefined;
    const timer = window.setInterval(() => void reloadDevices(), WATCH_MS);
    return () => window.clearInterval(timer);
  }, [enabled, reloadDevices]);

  /* A room set up before this was the room's own box can still name another one, and the server follows it. */
  const device = config?.deviceId ? devices.find((entry) => entry.deviceId === config.deviceId) : deviceOfRoom(devices, room);
  const status = device?.status?.bluetooth;
  const phones = status?.devices ?? [];

  const update = (change: Partial<RoomBluetooth>): Promise<boolean> =>
    run('config', () => save({ inputs: { ...(room.inputs ?? {}), bluetooth: { ...(config ?? {}), enabled: true, ...change } } }));

  const findable = status?.discoverable === true;
  const shownAs = status?.name || config?.publishName || room.name;
  /* The box fetches what it is asked a moment later: until it says it is findable, the word keeps breathing. */
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return undefined;
    if (findable) {
      setAsked(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setAsked(false), ASKED_MS);
    return () => window.clearTimeout(timer);
  }, [asked, findable]);

  const pair = async (deviceId: string): Promise<void> => {
    if (await run('pair', () => api.sonnCommand(deviceId, 'bluetooth_discoverable'))) setAsked(true);
  };

  /* A phone keeps its stream open while it pauses, so what it says itself decides. */
  const stateOf = (phone: (typeof phones)[number]): string => {
    if (!phone.connected) return t('bluetooth.notConnected');
    const now = status?.now_playing;
    if (!phone.streaming || (now?.status && now.status !== 'playing')) return t('bluetooth.connected');
    return [t('bluetooth.playing'), now?.title, now?.artist].filter(Boolean).join(' · ');
  };

  return (
    <div className="cx-set cx-spk">
      <PageHead title="Bluetooth" back={back} lead={t('bluetooth.lead', { room: room.name })} />
      <Row
        name={t('bluetooth.phonesCanPlay')}
        on={enabled}
        act={
          <Toggle
            on={enabled}
            busy={busy === 'config'}
            onChange={(next) => void run('config', () => save({ inputs: { ...(room.inputs ?? {}), bluetooth: next ? { ...(config ?? {}), enabled: true } : null } }))}
          />
        }
      />
      <Said text={said?.what === 'config' ? said.text : null} />
      {enabled && !device && <p className="cx-set-say">{t('bluetooth.noClient', { room: room.name })}</p>}
      {enabled && device && (
        <>
          <Part name={t('bluetooth.phones')}>
            {phones.map((phone) => (
              <Row
                key={phone.address}
                name={phone.name || phone.address}
                note={stateOf(phone)}
                on={phone.connected === true}
                act={
                  <Act quiet onClick={() => void run(phone.address, () => api.sonnCommand(device.deviceId, 'bluetooth_forget', [phone.address]))} busy={busy === phone.address}>
                    {t('bluetooth.forget')}
                  </Act>
                }
              />
            ))}
            <Row
              name={findable ? t('bluetooth.findableNow', { name: shownAs }) : t(phones.length ? 'bluetooth.another' : 'bluetooth.first')}
              note={t(findable ? 'bluetooth.lookForIt' : 'bluetooth.howTo')}
              act={
                findable ? (
                  <i className="cx-first-dot" aria-hidden="true" />
                ) : (
                  <Act onClick={() => void pair(device.deviceId)} busy={busy === 'pair' || asked}>
                    {t('bluetooth.pair')}
                  </Act>
                )
              }
            />
            {status?.last_error && <p className="cx-set-say">{status.last_error}</p>}
            <Said text={said && said.what !== 'config' ? said.text : null} />
          </Part>
          <Part name={t('bluetooth.settings')}>
            <Field name={t('bluetooth.shownAs')} value={config?.publishName ?? ''} placeholder={room.name} onSave={(publishName) => void update({ publishName: publishName || undefined })} />
            <Row
              name={t('bluetooth.linked')}
              note={t('bluetooth.linkedNote')}
              on={config?.control !== false}
              act={<Toggle on={config?.control !== false} onChange={(control) => void update({ control })} />}
            />
            {/* Phones pair without one; a room that was given one can still take it away. */}
            {config?.pin && <Field name={t('bluetooth.passkey')} note={t('bluetooth.passkeyNote')} value={config.pin} onSave={(pin) => void update({ pin: pin || undefined })} />}
          </Part>
        </>
      )}
    </div>
  );
}
