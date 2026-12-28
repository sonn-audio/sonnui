/**
 * Bluetooth into the room, as a page of its setup: a phone pairs with a Sonn Client and plays here.
 *
 * The radio is the box's, so which box carries the room's Bluetooth is chosen here, nearly always
 * the one that plays the room. Pairing is asked of that box: it becomes findable for a while, and
 * the phones it knows are listed with what they play.
 */
import { useEffect } from 'react';
import type { RoomBluetooth } from '@/api/client';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';
import { Act, ChoiceRow, Field, Lbl, PageHead, Row, Said, Toggle, useChange, numberOf } from '@/art/setup/parts';
import type { SetupProps } from '@/art/setup/RoomSetup';
import { deviceLabel, deviceOfPlayer, outputOf, sendspinClientOf } from '@/art/setup/room';

/** How long the box is findable when nothing is set, in seconds. */
const FINDABLE_S = 120;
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

  const follows = deviceOfPlayer(devices, sendspinClientOf(outputOf(room)));
  const device = config?.deviceId ? devices.find((entry) => entry.deviceId === config.deviceId) : follows;
  const status = device?.status?.bluetooth;
  const phones = status?.devices ?? [];

  const update = (change: Partial<RoomBluetooth>): Promise<boolean> =>
    run('config', () => save({ inputs: { ...(room.inputs ?? {}), bluetooth: { ...(config ?? {}), enabled: true, ...change } } }));

  return (
    <div className="cx-set">
      <PageHead title="Bluetooth" back={back} lead={t('bluetooth.lead', { room: room.name })} />
      <Row
        name="Bluetooth"
        note={t(enabled ? 'bluetooth.phonesCanPlay' : 'bluetooth.off')}
        on={enabled}
        act={
          <Toggle
            on={enabled}
            busy={busy === 'config'}
            onChange={(next) => void run('config', () => save({ inputs: { ...(room.inputs ?? {}), bluetooth: next ? { ...(config ?? {}), enabled: true } : null } }))}
          />
        }
      />
      {enabled && (
        <>
          <ChoiceRow
            name={t('bluetooth.radioOf')}
            value={config?.deviceId ?? ''}
            options={[
              { value: '', label: follows ? t('bluetooth.speakerInRoomNamed', { device: deviceLabel(follows) }) : t('bluetooth.speakerInRoom') },
              ...devices.map((entry) => ({ value: entry.deviceId, label: entry.online ? deviceLabel(entry) : t('bluetooth.offline', { device: deviceLabel(entry) }) })),
            ]}
            onPick={(deviceId) => void update({ deviceId: deviceId || undefined })}
          />
          <Field name={t('bluetooth.shownAs')} value={config?.publishName ?? ''} placeholder={room.name} onSave={(publishName) => void update({ publishName: publishName || undefined })} />
          <Field
            name={t('bluetooth.findableFor')}
            note={t('bluetooth.findableNote')}
            type="number"
            value={config?.discoverableSeconds !== undefined ? String(config.discoverableSeconds) : ''}
            placeholder={String(FINDABLE_S)}
            onSave={(value) => void update({ discoverableSeconds: numberOf(value) })}
          />
          <Field name={t('bluetooth.passkey')} note={t('bluetooth.passkeyNote')} value={config?.pin ?? ''} placeholder={t('bluetooth.passkeyPlaceholder')} onSave={(pin) => void update({ pin: pin || undefined })} />
          <Row
            name={t('bluetooth.phoneControls')}
            note={t('bluetooth.phoneControlsNote')}
            on={config?.control !== false}
            act={<Toggle on={config?.control !== false} onChange={(control) => void update({ control })} />}
          />
          <Said text={said?.what === 'config' ? said.text : null} />

          <Lbl>{t('bluetooth.phones')}</Lbl>
          {!device ? (
            <p className="cx-set-say">{t('bluetooth.noClient')}</p>
          ) : (
            <>
              <Row
                name={status?.discoverable ? t('bluetooth.findableNow', { name: status.name || config?.publishName || room.name }) : t('bluetooth.pairPhone')}
                note={status?.discoverable ? t('bluetooth.lookForIt') : t('bluetooth.makesFindable', { device: deviceLabel(device) })}
                on={status?.discoverable === true}
                act={
                  !status?.discoverable && (
                    <Act onClick={() => void run('pair', () => api.sonnCommand(device.deviceId, 'bluetooth_discoverable'))} busy={busy === 'pair'}>
                      {t('bluetooth.pairPhone')}
                    </Act>
                  )
                }
              />
              {phones.map((phone) => (
                <Row
                  key={phone.address}
                  name={phone.name || phone.address}
                  note={[t(phone.streaming ? 'bluetooth.playing' : phone.connected ? 'bluetooth.connected' : 'bluetooth.paired'), phone.address].join(' · ')}
                  on={phone.connected === true}
                  act={
                    <Act onClick={() => void run(phone.address, () => api.sonnCommand(device.deviceId, 'bluetooth_forget', [phone.address]))} busy={busy === phone.address}>
                      {t('bluetooth.forget')}
                    </Act>
                  }
                >
                  {phone.streaming && status?.now_playing && (
                    <span className="cx-set-facts">{[status.now_playing.title, status.now_playing.artist, status.now_playing.album].filter(Boolean).join(' · ')}</span>
                  )}
                </Row>
              ))}
              {status?.last_error && <p className="cx-set-say">{status.last_error}</p>}
              <Said text={said && said.what !== 'config' ? said.text : null} />
            </>
          )}
        </>
      )}
    </div>
  );
}
