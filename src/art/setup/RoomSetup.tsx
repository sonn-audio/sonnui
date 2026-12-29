/**
 * A room's setup, an admin's: what a room's sleeve opens, in a dialog (`RoomDialog`).
 *
 * Four tabs, as the admin UI's room dialog had them: what it plays through, what may play to it, how it sounds and
 * who keeps it. A row that is on or off is switched where it stands; one that asks more opens a
 * page in the tab's place, with the tabs, until it is left.
 *
 * Everything is the admin API's, as the admin UI's room dialog was, and saved as it is changed.
 */
import { useCallback, useEffect, useState } from 'react';
import type { RoomConfig, RoomsConfig, SonnDevice } from '@/api/client';
import type { ApiZoneState } from '@/api/types';
import { useApi } from '@/state/ServerContext';
import { Act, ChoiceRow, Field, Row, Said, Toggle, useChange, type Option } from '@/art/setup/parts';
import { controllerRefused, outputOf } from '@/art/setup/room';
import { SpeakerPage } from '@/art/setup/Speaker';
import { PowerPage, powerSummary } from '@/art/setup/Power';
import { BluetoothPage } from '@/art/setup/Bluetooth';
import { RemotesPage } from '@/art/setup/Remotes';
import { DevicePage } from '@/art/setup/Device';
import { useT } from '@/i18n';

export type SetupPage = 'bluetooth' | 'power' | 'remotes' | 'device';

/** The room's four parts, a tab each. */
export type RoomTab = 'speaker' | 'inputs' | 'sound' | 'control';

const TABS: RoomTab[] = ['speaker', 'inputs', 'sound', 'control'];

/** What every page of the setup is given: the room as it is set up, and the way to change it. */
export type SetupProps = {
  zone: ApiZoneState;
  config: RoomsConfig;
  room: RoomConfig;
  devices: SonnDevice[];
  /** Changes the room; what is given replaces what was there, part by part. */
  save: (patch: Partial<RoomConfig>) => Promise<void>;
  /** Reads the configuration again, after something else than this room changed. */
  reload: () => Promise<void>;
  reloadDevices: () => Promise<void>;
};

/** How long a room's problems are looked back over. */
/** How often the Sonn Clients are asked again while the setup is open: they report on their own. */
const DEVICES_MS = 5000;

export function RoomSetup({ zone }: { zone: ApiZoneState }) {
  const [tab, setTabNow] = useState<RoomTab>('speaker');
  const api = useApi();
  const t = useT();
  const [config, setConfig] = useState<RoomsConfig | null>(null);
  const [devices, setDevices] = useState<SonnDevice[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [page, setPage] = useState<SetupPage | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setConfig(await api.roomsConfig());
      setFailed(null);
    } catch (err) {
      setFailed(err instanceof Error ? err.message : t('roomSetup.unreadable'));
    }
  }, [api, t]);
  const reloadDevices = useCallback(async (): Promise<void> => {
    setDevices(await api.sonnClients().catch(() => []));
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    void reloadDevices();
    const timer = window.setInterval(() => void reloadDevices(), DEVICES_MS);
    return () => window.clearInterval(timer);
  }, [reloadDevices]);

  /* Not with a view transition (`swap`): it snapshots the whole page, and what comes in here only
   * has to fade in where it stands. */
  const room = config?.zones?.find((entry) => entry.id === zone.id);
  if (!config || !room) {
    return <p className="cx-set-say cx-set-wait">{failed ? failed : t('roomSetup.reading')}</p>;
  }

  const save = async (patch: Partial<RoomConfig>): Promise<void> => {
    await api.saveRoom({ id: room.id, ...patch });
    await reload();
  };
  const props: SetupProps = { zone, config, room, devices, save, reload, reloadDevices };

  if (page)
    return (
      <div className="cx-room-part" key={page}>
        {page === 'power' && <PowerPage {...props} back={() => setPage(null)} />}
        {page === 'bluetooth' && <BluetoothPage {...props} back={() => setPage(null)} />}
        {page === 'remotes' && <RemotesPage {...props} back={() => setPage(null)} />}
        {page === 'device' && <DevicePage {...props} back={() => setPage(null)} />}
      </div>
    );
  return (
    <>
      <nav className="cx-room-tabs" aria-label={t('roomSetup.tabsLabel', { room: room.name })}>
        {TABS.map((word) => (
          <button type="button" key={word} className="cx-room-tab" data-on={tab === word || undefined} aria-current={tab === word || undefined} onClick={() => setTabNow(word)}>
            {t(`roomSetup.tabs.${word}`)}
          </button>
        ))}
      </nav>
      <div className="cx-room-part" key={tab}>{tab === 'speaker' ? <SpeakerPage {...props} open={setPage} /> : <Overview {...props} part={tab} open={setPage} />}</div>
    </>
  );
}

// --- the overview ------------------------------------------------------------

function Overview(props: SetupProps & { part: Exclude<RoomTab, 'speaker'>; open: (page: SetupPage) => void }) {
  const { config, room, save, open, part } = props;
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [soloist, setSoloist] = useState(false);
  const [refused, setRefused] = useState(false);
  const [controllers, setControllers] = useState<{ id: string; label: string }[]>([]);
  const output = outputOf(room);
  const inputs = room.inputs ?? {};
  const loxone = config.system?.audioserver?.loxoneEnabled === true;

  useEffect(() => {
    let live = true;
    void api.soloistInUse().then((on) => live && setSoloist(on));
    void api
      .stateControllers()
      .then((found) => live && setControllers(found))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);

  const beolink = room.inputs?.beolink;
  const managing = beolink?.enabled === true && beolink.sourceManager === true;
  const otherManager = config.zones?.find((one) => one.id !== room.id && one.inputs?.beolink?.enabled && one.inputs.beolink.sourceManager);

  /* The server first sees whether the ports for it are free, which takes a few seconds. */
  useEffect(() => {
    setRefused(false);
    if (!managing) return undefined;
    let live = true;
    const ask = (): void =>
      void api
        .beolinkSourceManager()
        .then((found) => live && setRefused(found?.zoneId === room.id && found.refused))
        .catch(() => undefined);
    ask();
    const later = window.setTimeout(ask, 6000);
    return () => {
      live = false;
      window.clearTimeout(later);
    };
  }, [api, managing, room.id]);

  const setInput = (key: 'airplay' | 'spotify' | 'dlna' | 'beolink', enabled: boolean): Promise<boolean> =>
    run(key, () => save({ inputs: { ...inputs, [key]: { ...(inputs[key] ?? {}), enabled } } }));

  const spotifyAccounts = config.content?.spotify?.accounts?.length ?? 0;
  const eq = room.equalizer?.provider ?? 'off';
  const controller = room.state?.controller ?? 'internal';
  const controllerOptions: Option<string>[] = (controllers.length ? controllers : [{ id: 'internal', label: 'Internal' }]).map((entry) => ({
    value: entry.id,
    label: entry.id === 'internal' ? t('roomSetup.sonnItself') : entry.label,
    disabled: controllerRefused(entry.id, output),
  }));

  const bluetooth = inputs.bluetooth;
  const remote = inputs.beoremote;
  const remoteModels = remote?.enabled ? [remote.models?.one !== false && 'One', remote.models?.essence !== false && 'Essence'].filter(Boolean).join(' · ') : '';

  return (
    <div className="cx-set">
      {part === 'inputs' && (
        <>
      <Row name="AirPlay" note={t('roomSetup.airplayNote')} on={inputs.airplay?.enabled === true} act={<Toggle on={inputs.airplay?.enabled === true} busy={busy === 'airplay'} onChange={(next) => void setInput('airplay', next)} />} />
      <Row
        name="Spotify Connect"
        note={soloist ? t('roomSetup.spotifySoloist') : spotifyAccounts === 0 ? t('roomSetup.spotifyNoAccount') : t('roomSetup.spotifyNote')}
        on={soloist || inputs.spotify?.enabled === true}
        act={
          <Toggle
            on={soloist || inputs.spotify?.enabled === true}
            busy={busy === 'spotify'}
            disabled={soloist || spotifyAccounts === 0}
            onChange={(next) => void setInput('spotify', next)}
          />
        }
      />
      <Row name="DLNA" note={t('roomSetup.dlnaNote')} on={inputs.dlna?.enabled === true} act={<Toggle on={inputs.dlna?.enabled === true} busy={busy === 'dlna'} onChange={(next) => void setInput('dlna', next)} />} />
      {output?.id !== 'beolink' && (
        <Row name="BeoLink" note={t('roomSetup.beolinkNote')} on={inputs.beolink?.enabled === true} act={<Toggle on={inputs.beolink?.enabled === true} busy={busy === 'beolink'} onChange={(next) => void setInput('beolink', next)} />} />
      )}
      {output?.id !== 'beolink' && beolink?.enabled && (
        <Row
          name="Beoconnect Core"
          note={otherManager && !managing ? t('roomSetup.connectCoreElsewhere', { room: otherManager.name }) : t(refused ? 'roomSetup.connectCoreRefused' : 'roomSetup.connectCoreNote')}
          on={managing && !refused}
          act={<Toggle on={managing} busy={busy === 'connectCore'} disabled={Boolean(otherManager) && !managing} onChange={(sourceManager) => void run('connectCore', () => save({ inputs: { ...inputs, beolink: { ...beolink, sourceManager } } }))} />}
        />
      )}
      <Row name="Bluetooth" note={bluetooth?.enabled ? t('roomSetup.bluetoothOn') : t('roomSetup.bluetoothNote')} on={bluetooth?.enabled === true} onOpen={() => open('bluetooth')} />
      <Said text={said && ['airplay', 'spotify', 'dlna', 'beolink', 'connectCore'].includes(said.what) ? said.text : null} />
        </>
      )}

      {part === 'sound' && (
        <>
      <ChoiceRow
        name={t('roomSetup.equalizer')}
        value={eq}
        busy={busy === 'eq'}
        lead={t('roomSetup.equalizerLead')}
        options={[
          { value: 'off', label: t('roomSetup.equalizerOff') },
          { value: 'builtin', label: t('roomSetup.equalizerBuiltIn') },
          { value: 'squeezelite-mr', label: 'Squeezelite Multi-Room' },
        ]}
        onPick={(provider) => void run('eq', () => save({ equalizer: { ...(room.equalizer ?? {}), provider } }))}
      />
      {eq === 'squeezelite-mr' && (
        <Field
          name={t('roomSetup.callback')}
          note={t('roomSetup.callbackNote')}
          value={room.equalizer?.callbackUrl ?? ''}
          placeholder="http://loxberry/plugins/…"
          wide
          onSave={(callbackUrl) => void run('eq', () => save({ equalizer: { ...(room.equalizer ?? {}), callbackUrl } }))}
        />
      )}
      <Row
        name={t('roomSetup.resetVolume')}
        note={t('roomSetup.resetVolumeNote')}
        on={room.playback?.resetVolumeOnPause === true}
        act={<Toggle on={room.playback?.resetVolumeOnPause === true} busy={busy === 'pause'} onChange={(next) => void run('pause', () => save({ playback: { ...(room.playback ?? {}), resetVolumeOnPause: next } }))} />}
      />
      {loxone && room.volumes && <Volumes volumes={room.volumes} />}
      <Said text={said && ['eq', 'pause'].includes(said.what) ? said.text : null} />
        </>
      )}

      {part === 'control' && (
        <>
      <ChoiceRow
        name={t('roomSetup.keptBy')}
        value={controller}
        busy={busy === 'controller'}
        lead={t('roomSetup.keptByLead')}
        options={controllerOptions}
        onPick={(next) => void run('controller', () => save({ state: { ...(room.state ?? {}), controller: next } }))}
      />
      <Row name={t('roomSetup.power')} value={powerSummary(room, config)} onOpen={() => open('power')} />
      <Row name={t('roomSetup.remotes')} value={remote?.enabled ? `Beoremote ${remoteModels}` : t('roomSetup.none')} onOpen={() => open('remotes')} />
      <Said text={said?.what === 'controller' ? said.text : null} />

      {!loxone && <RemoveRoom room={room} />}
        </>
      )}
    </div>
  );
}

/** The volumes a Loxone room keeps: set in the Loxone app, on the room, and only read here. */
type VolumeWord = 'max' | 'default' | 'volstep' | 'bell' | 'buzzer' | 'tts' | 'alarm' | 'fire';

function Volumes({ volumes }: { volumes: NonNullable<RoomConfig['volumes']> }) {
  const t = useT();
  /* How the room plays, then how loud what the house says in it is: each a figure with its word. */
  const groups: [VolumeWord, number | undefined][][] = [
    [
      ['max', volumes.maxVolume],
      ['default', volumes.default],
      ['volstep', volumes.volstep],
    ],
    [
      ['bell', volumes.bell],
      ['buzzer', volumes.buzzer],
      ['tts', volumes.tts],
      ['alarm', volumes.alarm],
      ['fire', volumes.fire],
    ],
  ];
  return (
    <Row name={t('roomSetup.volumes')} note={t('roomSetup.volumesNote')}>
      <div className="cx-set-vols">
        {groups.map((group, index) => (
          <dl key={index}>
            {group
              .filter((entry): entry is [VolumeWord, number] => typeof entry[1] === 'number')
              .map(([word, value]) => (
                <div key={word}>
                  <dt>{t(`roomSetup.volume.${word}`)}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        ))}
      </div>
    </Row>
  );
}

/** Removing a room, asked once more on the row itself. Only for rooms made here, not Loxone's. */
function RemoveRoom({ room }: { room: RoomConfig }) {
  const api = useApi();
  const t = useT();
  const [asking, setAsking] = useState(false);
  const { busy, said, run } = useChange();
  return (
    <div className="cx-set-end">
      {asking ? (
        <span className="cx-set-more">
          <span className="cx-set-ask">{t('roomSetup.removeAsk', { room: room.name })}</span>
          <Act onClick={() => void run('remove', () => api.removeRoom(room.id))} busy={busy === 'remove'}>
            {t('roomSetup.remove')}
          </Act>
          <Act onClick={() => setAsking(false)}>{t('roomSetup.keepIt')}</Act>
        </span>
      ) : (
        <Act onClick={() => setAsking(true)}>{t('roomSetup.removeRoom')}</Act>
      )}
      <Said text={said?.text} />
    </div>
  );
}

