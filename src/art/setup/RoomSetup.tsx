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

export type SetupPage = 'bluetooth' | 'power' | 'remotes' | 'device';

/** The room's four parts, a tab each. */
export type RoomTab = 'speaker' | 'inputs' | 'sound' | 'control';

const TABS: RoomTab[] = ['speaker', 'inputs', 'sound', 'control'];
const TAB_NAMES: Record<RoomTab, string> = { speaker: 'Speaker', inputs: 'Inputs', sound: 'Sound', control: 'Control' };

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
  const [config, setConfig] = useState<RoomsConfig | null>(null);
  const [devices, setDevices] = useState<SonnDevice[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [page, setPage] = useState<SetupPage | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setConfig(await api.roomsConfig());
      setFailed(null);
    } catch (err) {
      setFailed(err instanceof Error ? err.message : 'The setup could not be read.');
    }
  }, [api]);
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
    return <p className="cx-set-say cx-set-wait">{failed ? failed : 'Reading how this room is set up…'}</p>;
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
      <nav className="cx-room-tabs" aria-label={`${room.name}: its setup`}>
        {TABS.map((word) => (
          <button type="button" key={word} className="cx-room-tab" data-on={tab === word || undefined} aria-current={tab === word || undefined} onClick={() => setTabNow(word)}>
            {TAB_NAMES[word]}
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
  const { busy, said, run } = useChange();
  const [soloist, setSoloist] = useState(false);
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

  const setInput = (key: 'airplay' | 'spotify' | 'dlna', enabled: boolean): Promise<boolean> =>
    run(key, () => save({ inputs: { ...inputs, [key]: { ...(inputs[key] ?? {}), enabled } } }));

  const spotifyAccounts = config.content?.spotify?.accounts?.length ?? 0;
  const eq = room.equalizer?.provider ?? 'off';
  const controller = room.state?.controller ?? 'internal';
  const controllerOptions: Option<string>[] = (controllers.length ? controllers : [{ id: 'internal', label: 'Internal' }]).map((entry) => ({
    value: entry.id,
    label: entry.id === 'internal' ? 'Sonn itself' : entry.label,
    disabled: controllerRefused(entry.id, output),
  }));

  const bluetooth = inputs.bluetooth;
  const remote = inputs.beoremote;
  const remoteModels = remote?.enabled ? [remote.models?.one !== false && 'One', remote.models?.essence !== false && 'Essence'].filter(Boolean).join(' · ') : '';

  return (
    <div className="cx-set">
      {part === 'inputs' && (
        <>
      <Row name="AirPlay" note="from iPhone, Mac and Apple TV" on={inputs.airplay?.enabled === true} act={<Toggle on={inputs.airplay?.enabled === true} busy={busy === 'airplay'} onChange={(next) => void setInput('airplay', next)} />} />
      <Row
        name="Spotify Connect"
        note={soloist ? 'always, while Soloist plays Spotify' : spotifyAccounts === 0 ? 'add a Spotify account under Music first' : 'from the Spotify app'}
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
      <Row name="DLNA" note="from DLNA apps and controllers" on={inputs.dlna?.enabled === true} act={<Toggle on={inputs.dlna?.enabled === true} busy={busy === 'dlna'} onChange={(next) => void setInput('dlna', next)} />} />
      <Row name="Bluetooth" note={bluetooth?.enabled ? 'on' : 'a phone pairs with the speaker'} on={bluetooth?.enabled === true} act={<Act onClick={() => open('bluetooth')}>{bluetooth?.enabled ? 'Open' : 'Set up'}</Act>} />
      <Said text={said && ['airplay', 'spotify', 'dlna'].includes(said.what) ? said.text : null} />
        </>
      )}

      {part === 'sound' && (
        <>
      <ChoiceRow
        name="Equalizer"
        value={eq}
        busy={busy === 'eq'}
        lead="Where the equalizer set in the Loxone app is applied. Off keeps the bands without using them."
        options={[
          { value: 'off', label: 'off' },
          { value: 'builtin', label: 'built in' },
          { value: 'squeezelite-mr', label: 'Squeezelite Multi-Room' },
        ]}
        onPick={(provider) => void run('eq', () => save({ equalizer: { ...(room.equalizer ?? {}), provider } }))}
      />
      {eq === 'squeezelite-mr' && (
        <Field
          name="Callback address"
          note="of the Squeezelite Multi-Room plugin"
          value={room.equalizer?.callbackUrl ?? ''}
          placeholder="http://loxberry/plugins/…"
          wide
          onSave={(callbackUrl) => void run('eq', () => save({ equalizer: { ...(room.equalizer ?? {}), callbackUrl } }))}
        />
      )}
      <Row
        name="Volume back on pause"
        note="to where the room starts"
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
        name="Kept by"
        value={controller}
        busy={busy === 'controller'}
        lead="Who knows what this room plays: Sonn itself, or the system its speaker belongs to, which then also tells Sonn what was played there."
        options={controllerOptions}
        onPick={(next) => void run('controller', () => save({ state: { ...(room.state ?? {}), controller: next } }))}
      />
      <Row name="Power" note={powerSummary(room, config)} on={Boolean(room.powerManager)} act={<Act onClick={() => open('power')}>Open</Act>} />
      <Row name="Remotes" note={remote?.enabled ? `Beoremote ${remoteModels}` : 'none'} on={remote?.enabled === true} act={<Act onClick={() => open('remotes')}>Open</Act>} />
      <Said text={said?.what === 'controller' ? said.text : null} />

      {!loxone && <RemoveRoom room={room} />}
        </>
      )}
    </div>
  );
}

/** The volumes a Loxone room keeps: set in the Loxone app, on the room, and only read here. */
function Volumes({ volumes }: { volumes: NonNullable<RoomConfig['volumes']> }) {
  /* How the room plays, then how loud what the house says in it is: each a figure with its word. */
  const groups: [string, number | undefined][][] = [
    [
      ['max', volumes.maxVolume],
      ['starts at', volumes.default],
      ['step', volumes.volstep],
    ],
    [
      ['bell', volumes.bell],
      ['buzzer', volumes.buzzer],
      ['speech', volumes.tts],
      ['alarm', volumes.alarm],
      ['fire', volumes.fire],
    ],
  ];
  return (
    <Row name="Volumes" note="set in the Loxone app, on the room">
      <div className="cx-set-vols">
        {groups.map((group, index) => (
          <dl key={index}>
            {group
              .filter((entry): entry is [string, number] => typeof entry[1] === 'number')
              .map(([word, value]) => (
                <div key={word}>
                  <dt>{word}</dt>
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
  const [asking, setAsking] = useState(false);
  const { busy, said, run } = useChange();
  return (
    <div className="cx-set-end">
      {asking ? (
        <span className="cx-set-more">
          <span className="cx-set-ask">Remove {room.name}, with its queue and favourites?</span>
          <Act onClick={() => void run('remove', () => api.removeRoom(room.id))} busy={busy === 'remove'}>
            Remove
          </Act>
          <Act onClick={() => setAsking(false)}>keep it</Act>
        </span>
      ) : (
        <Act onClick={() => setAsking(true)}>Remove this room</Act>
      )}
      <Said text={said?.text} />
    </div>
  );
}

