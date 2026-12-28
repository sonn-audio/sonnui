/**
 * The room's speaker, the first tab of its setup, as the admin UI had it: at the top the two things
 * a room can play through, a Sonn Client or a player of one's own, the one it uses said so.
 *
 *  - **Sonn Client**: the one playing the room, with what is set on it (sound card, volume, delay,
 *    the speakers that play along) and remove; with none, the Sonn Clients there are to pick from
 *    and the line that installs a new one.
 *  - **Another player**: what the room plays through, with change for what the network search
 *    found; by hand, what that player is set up with, and a player at an address or per kind.
 */
import { useCallback, useEffect, useState } from 'react';
import type { FoundSpeaker, OutputKind, RoomOutput, SonnDevice, SonnPlayer } from '@/api/client';
import { copy } from '@/art/FirstMusic';
import { useApi } from '@/state/ServerContext';
import { Act, Acts, ChoiceRow, Choose, Field, Lbl, Row, Said, useChange, numberOf, type Option } from '@/art/setup/parts';
import { Item, Lead } from '@/art/settings/Panel';
import type { SetupPage, SetupProps } from '@/art/setup/RoomSetup';
import {
  SONN_CLIENT_INSTALL,
  controllerFor,
  deviceLabel,
  deviceOfPlayer,
  hostOf,
  outputFromWay,
  outputName,
  outputOf,
  protocolWord,
  roomsOfDevice,
  satellitesOf,
  sendspinClientOf,
} from '@/art/setup/room';

/** Each kind's own search, as the server serves it; MA needs a bridge first. */
const SEARCHES: Record<string, string> = {
  airplay: 'airplay/devices',
  googleCast: 'googlecast/devices',
  dlna: 'dlna/devices',
  sonos: 'sonos/devices',
  bluos: 'bluos/devices',
  squeezelite: 'squeezelite/clients',
  snapcast: 'snapcast/clients',
  sendspin: 'sendspin/clients',
  'snapcast-cast': 'googlecast/devices',
  'sendspin-cast': 'googlecast/devices',
};

/** The kinds that can be asked for the one device at an address. */
const BY_ADDRESS: FoundSpeaker['ways'][number]['protocol'][] = ['airplay', 'googleCast', 'dlna', 'bluos'];

/** Fields of a kind that the page sets another way, or that only the search fills in. */
const NOT_TYPED: Record<string, string[]> = {
  // The delay is set live, with the others that play along (`SendspinSettings`).
  sendspin: ['clientId', 'satellites', 'latencyMs'],
  airplay: ['et', 'md'],
};

/** Which of the two a room plays through: a Sonn Client, or a player of one's own. */
type Side = 'sonn' | 'custom';

/** The room's speaker tab (`RoomSetup`). */
export function SpeakerPage(props: SetupProps & { open: (page: SetupPage) => void }) {
  const { room, devices } = props;
  const output = outputOf(room);
  const device = deviceOfPlayer(devices, sendspinClientOf(output)) ?? null;
  const custom = output && !device ? output : null;
  /* What is looked at is chosen here; what plays changes only when a speaker is picked under it. */
  const [chosen, setChosen] = useState<Side | null>(null);
  const side: Side = chosen ?? (device || (!output && devices.length > 0) ? 'sonn' : 'custom');
  /* The two ways a room can play, as rows: the one looked at ticked, what plays said at its right. */
  return (
    <div className="cx-set">
      <span className="cx-sx-lbl">How it plays</span>
      <Item
        lead={<Lead done={side === 'sonn'} n={1} />}
        name="Sonn Client"
        desc="Sonn's own player: plays in sync, set up from here"
        value={device ? 'In use' : undefined}
        onOpen={side === 'sonn' ? undefined : () => setChosen('sonn')}
      />
      <Item
        lead={<Lead done={side === 'custom'} n={2} />}
        name="Another player"
        desc="One you have: AirPlay, Sonos, BluOS, Cast, DLNA"
        value={custom ? protocolWord(custom.id) : undefined}
        onOpen={side === 'custom' ? undefined : () => setChosen('custom')}
      />
      {side === 'sonn' ? device && output ? <SonnNow {...props} device={device} output={output} /> : <SonnChoice {...props} /> : <CustomSide {...props} output={custom} />}
    </div>
  );
}

/** Makes an output the room's, with the controller that output brings. */
function useOutput({ room, save }: SetupProps): (next: RoomOutput) => Promise<void> {
  return (next) => save({ output: next, state: { ...(room.state ?? {}), controller: controllerFor(next, room.state?.controller ?? 'internal') } });
}

/** What plays the room, big, and the way to take it off. */
function Now(props: SetupProps & { output: RoomOutput; note: string; name?: string | undefined }) {
  const { output, note, name, devices, save, room } = props;
  const api = useApi();
  const { busy, said, run } = useChange();
  const [asking, setAsking] = useState(false);
  const device = deviceOfPlayer(devices, sendspinClientOf(output));

  /* A Sonn Client stops saying it is in this room first: one that still does is given the room back
     as its output the next time it is saved. */
  const release = async (): Promise<void> => {
    if (device && device.config?.zoneId === room.id) await api.saveSonnClient(device.deviceId, { zoneId: null });
    await save({ output: null, state: { ...(room.state ?? {}), controller: controllerFor(null, room.state?.controller ?? 'internal') } });
  };

  return (
    <>
      <Row
        name={name ?? outputName(output, devices)}
        note={note}
        on
        big
        act={
          asking ? (
            <Acts>
              <Act onClick={() => void run('release', release)} busy={busy === 'release'}>
                Take it off
              </Act>
              <Act onClick={() => setAsking(false)}>keep</Act>
            </Acts>
          ) : (
            <Act onClick={() => setAsking(true)}>Remove</Act>
          )
        }
      />
      <Said text={said?.text} />
    </>
  );
}

// --- a Sonn Client -----------------------------------------------------------

/** The Sonn Client playing the room: what it is, then everything set on it. */
function SonnNow(props: SetupProps & { device: SonnDevice; output: RoomOutput; open: (page: SetupPage) => void }) {
  const { device, output, open } = props;
  const note = [device.registration?.model || device.config?.model, device.online ? 'online' : 'offline', device.status?.version || device.registration?.version].filter(Boolean).join(' · ');
  return (
    <>
      <Lbl>plays this room</Lbl>
      <Now {...props} output={output} note={note} />
      <SonnSettings {...props} clientId={sendspinClientOf(output)} />
      <SendspinSettings {...props} output={output} />
      <Row name="The device" note="its name, address and version, its log, and forgetting it" on act={<Act onClick={() => open('device')}>Open</Act>} />
    </>
  );
}

/** No Sonn Client plays the room: those there are, to pick one, and how to add one. */
function SonnChoice(props: SetupProps) {
  const { room, config, devices } = props;
  const { busy, said, run } = useChange();
  const take = useTakeSonnClient(props);
  const [installing, setInstalling] = useState(false);
  const rooms = config.zones ?? [];
  return (
    <>
      <Lbl>choose a speaker</Lbl>
      {devices.length === 0 && <p className="cx-set-say">No Sonn Client has reported in yet. Install one with the line below and it shows up here by itself.</p>}
      {devices.map((device) => {
        const elsewhere = device.claimed === false ? [] : roomsOfDevice(device, rooms, room.id);
        const noCard = (device.registration?.outputs ?? []).length === 0 && device.registration !== null;
        const note = [device.registration?.model, device.claimed === false ? 'new on the network' : noCard ? 'no sound card found' : elsewhere.length ? `plays ${elsewhere.map((r) => r.name).join(', ')}` : 'free', device.online ? null : 'offline'].filter(Boolean).join(' · ');
        return (
          <Row
            key={device.deviceId}
            name={deviceLabel(device)}
            note={note}
            act={noCard ? undefined : <Act onClick={() => void run(device.deviceId, () => take(device))} busy={busy === device.deviceId}>{elsewhere.length ? 'Move here' : 'Use here'}</Act>}
          />
        );
      })}
      <Said text={said?.text} />
      <Row
        name="A new Sonn Client"
        note="one line on a Raspberry Pi"
        on={installing || devices.length === 0}
        act={devices.length === 0 ? undefined : <Act onClick={() => setInstalling((was) => !was)} expanded={installing}>{installing ? 'Close' : 'Install'}</Act>}
      />
      {(installing || devices.length === 0) && <NewClient />}
    </>
  );
}

/* A Sonn Client plays one room: taken from another, that room is left without a speaker first. */
function useTakeSonnClient(props: SetupProps): (device: SonnDevice) => Promise<void> {
  const { room, config, reloadDevices, reload } = props;
  const api = useApi();
  const use = useOutput(props);
  const output = outputOf(room);
  return async (device) => {
    const target = device.claimed === false ? await api.claimSonnClient(device.deviceId) : device;
    for (const other of roomsOfDevice(target, config.zones ?? [], room.id)) {
      await api.saveRoom({ id: other.id, output: null });
    }
    const players = target.config?.players ?? [];
    let player = players.find((entry) => entry.enabled !== false);
    const update: { players?: SonnPlayer[]; zoneId?: number } = {};
    if (!player) {
      const cards = target.registration?.outputs ?? [];
      const card = cards.find((entry) => entry.is_default) ?? cards.find((entry) => /^alsa:(plug)?hw:/.test(entry.id)) ?? cards[0];
      player = { clientId: nextClientId(target), ...(card ? { output: card.id } : {}), enabled: true };
      update.players = [...players, player];
    }
    // The box is in the room it plays: that makes its Bluetooth and its remote this room's too.
    if (target.config?.zoneId !== room.id) update.zoneId = room.id;
    if (Object.keys(update).length > 0) await api.saveSonnClient(target.deviceId, update);
    const satellites = output?.id === 'sendspin' ? satellitesOf(output).filter((s) => s.clientId !== player.clientId) : [];
    await use({ id: 'sendspin', clientId: player.clientId, ...(satellites.length ? { satellites } : {}) });
    await reloadDevices();
    await reload();
  };
}

/** A Sonn Client's speaker: the card it plays on and how its volume is turned. */
function SonnSettings({ device, clientId, reloadDevices }: SetupProps & { device: SonnDevice; clientId: string }) {
  const api = useApi();
  const { busy, said, run } = useChange();
  const player = device.config?.players?.find((entry) => entry.clientId === clientId);
  if (!player) return null;
  const cards = device.registration?.outputs ?? [];
  const control = player.volumeControl ?? 'auto';

  const update = (change: Partial<SonnPlayer>): Promise<boolean> =>
    run('player', async () => {
      // The whole list goes back: a device may have more than one speaker.
      const players = (device.config?.players ?? []).map((entry) => (entry.clientId === player.clientId ? { ...entry, ...change } : entry));
      await api.saveSonnClient(device.deviceId, { players });
      await reloadDevices();
    });

  const cardOptions: Option<string>[] = [
    { value: '', label: 'what the device uses by default' },
    ...cards.map((card) => ({ value: card.id, label: card.name?.split(',').pop()?.trim() || card.id.replace(/^alsa:/, '') })),
    ...(player.output && !cards.some((card) => card.id === player.output) ? [{ value: player.output, label: `${player.output.replace(/^alsa:/, '')} (not connected now)` }] : []),
  ];
  return (
    <>
      <ChoiceRow name="Sound card" value={player.output ?? ''} options={cardOptions} busy={busy === 'player'} onPick={(value) => void update({ output: value || undefined })} />
      <ChoiceRow
        name="Volume"
        value={control}
        busy={busy === 'player'}
        options={[
          { value: 'auto', label: 'on the sound card, if it has one' },
          { value: 'alsa', label: 'always on the sound card' },
          { value: 'software', label: 'always in software' },
          { value: 'hook', label: 'by the volume script' },
        ]}
        onPick={(value) => void update({ volumeControl: value })}
      />
      {control !== 'software' && control !== 'hook' && (
        <ChoiceRow
          name="Volume scale"
          value={player.mixerMapped === undefined ? 'auto' : player.mixerMapped ? 'even' : 'own'}
          busy={busy === 'player'}
          lead="How a percentage lands on the speaker's own volume. Spread by loudness suits most speakers."
          options={[
            { value: 'auto', label: 'let the speaker decide' },
            { value: 'even', label: 'spread by loudness' },
            { value: 'own', label: "the speaker's own scale" },
          ]}
          onPick={(value) => void update({ mixerMapped: value === 'auto' ? undefined : value === 'even' })}
        />
      )}
      {(control === 'hook' || Boolean(player.volumeHook)) && (
        <Field name="Volume script" note="for a speaker with its own volume" value={player.volumeHook ?? ''} placeholder="/usr/local/bin/volume" wide onSave={(value) => void update({ volumeHook: value || undefined })} />
      )}
      <Said text={said?.text} />
    </>
  );
}

/** Sendspin: the speaker's delay, and other Sonn Clients that play along with it, each a row. */
function SendspinSettings({ zone, output, devices, save }: SetupProps & { output: RoomOutput }) {
  const api = useApi();
  const { busy, said, run } = useChange();
  const [adding, setAdding] = useState(false);
  const satellites = satellitesOf(output);
  const main = sendspinClientOf(output);
  const delay = zone.output?.sync?.delayMs;
  const players = devices.flatMap((device) => (device.config?.players ?? []).map((player) => ({ device, player })));
  const nameOf = (clientId: string): string => {
    const found = players.find((entry) => entry.player.clientId === clientId);
    return found ? deviceLabel(found.device) : clientId;
  };
  const free = players.filter(({ player }) => player.clientId !== main && !satellites.some((s) => s.clientId === player.clientId));
  const setSatellites = (next: { clientId: string; latencyMs?: number }[]): Promise<boolean> =>
    run('satellites', () => save({ output: { ...output, ...(next.length ? { satellites: next } : { satellites: undefined }) } }));

  return (
    <>
      <Field
        name="Delay"
        note="ms, for an amplifier that adds its own"
        type="number"
        value={delay !== undefined ? String(delay) : ''}
        placeholder="0"
        onSave={(value) => void run('delay', () => api.setOutputDelay(zone.id, Math.max(0, Math.round(numberOf(value) ?? 0))))}
      />
      <Row
        name="Playing along"
        note={satellites.length ? `${satellites.length} in sync with it` : 'no other speakers'}
        on={adding}
        act={
          <Act onClick={() => setAdding((was) => !was)} busy={busy === 'satellites'} expanded={adding}>
            {adding ? 'Close' : 'Add'}
          </Act>
        }
      >
        {adding && (
          <div className="cx-set-under">
            {free.length === 0 ? (
              <p className="cx-set-say">There is no other Sonn Client to add.</p>
            ) : (
              <Choose
                options={free.map(({ device, player }) => ({ value: player.clientId, label: deviceLabel(device) }))}
                value={undefined}
                onPick={(clientId) => {
                  setAdding(false);
                  void setSatellites([...satellites, { clientId }]);
                }}
              />
            )}
          </div>
        )}
      </Row>
      {satellites.map((satellite) => (
        <Row key={satellite.clientId} name={nameOf(satellite.clientId)} note="plays along" act={<Act onClick={() => void setSatellites(satellites.filter((s) => s.clientId !== satellite.clientId))}>Remove</Act>}>
          <Field
            name="Its delay"
            note="ms"
            type="number"
            value={satellite.latencyMs !== undefined ? String(satellite.latencyMs) : ''}
            placeholder="0"
            onSave={(value) => void run('delay', () => api.setOutputDelay(zone.id, Math.max(0, Math.round(numberOf(value) ?? 0)), satellite.clientId))}
          />
        </Row>
      ))}
      <Said text={said?.text} />
    </>
  );
}

// --- another player ----------------------------------------------------------

/**
 * A player of one's own: what the room plays through, with change for the others the network
 * shows; and by hand, what that player is set up with and the ways to a player the search misses.
 */
function CustomSide(props: SetupProps & { output: RoomOutput | null }) {
  const { output, save } = props;
  const api = useApi();
  const use = useOutput(props);
  const [kinds, setKinds] = useState<OutputKind[]>([]);
  const [changing, setChanging] = useState(false);
  const [hand, setHand] = useState(false);
  useEffect(() => {
    void api
      .outputKinds()
      .then(setKinds)
      .catch(() => undefined);
  }, [api]);
  const kind = output ? kinds.find((entry) => entry.id === output.id) : undefined;
  const look = useFound();
  /* A player the room has no name for has one once the search has met it. */
  const met = output ? metBySearch(look.found, output) : undefined;
  const said = output ? outputName(output, props.devices) : '';
  const name = output && said === output.id && met ? met.name.replace(/^[0-9A-F]{12}@/i, '') : said;
  const kindWord = output ? (kind?.label ?? protocolWord(output.id)) : '';
  return (
    <>
      {output ? (
        <>
          <div className="cx-set-head">
            <Lbl>plays through</Lbl>
            <Act onClick={() => setChanging((was) => !was)} expanded={changing}>
              {changing ? 'Close' : 'Change'}
            </Act>
          </div>
          <Now {...props} output={output} name={name} note={[name.toLowerCase() === kindWord.toLowerCase() ? null : kindWord, hostOf(output) || met?.address].filter(Boolean).join(' · ')} />
        </>
      ) : (
        <Lbl>choose a player</Lbl>
      )}
      {(!output || changing) && <Found {...props} {...look} met={met} use={use} />}
      <Row
        name="By hand"
        note={output ? 'its address, its buffer, a player the search misses' : 'an address, Music Assistant, a player the search misses'}
        on={hand}
        act={
          <Act onClick={() => setHand((was) => !was)} expanded={hand}>
            {hand ? 'Close' : 'Open'}
          </Act>
        }
      />
      {hand && (
        <div className="cx-set-under">
          {output?.id === 'sendspin' && <SendspinSettings {...props} output={output} />}
          {output && kind && <KindFields kind={kind} output={output} save={save} />}
          <Lbl>at an address</Lbl>
          <ByAddress output={output} use={use} />
          <Lbl>per kind</Lbl>
          <ByHand output={output} use={use} />
        </div>
      )}
    </>
  );
}

/** The fields a kind of output is set up with, as the server describes them. */
function KindFields({ kind, output, save }: { kind: OutputKind; output: RoomOutput; save: SetupProps['save'] }) {
  const { busy, said, run } = useChange();
  const skip = NOT_TYPED[kind.id] ?? [];
  const fields = kind.fields.filter((field) => !skip.includes(field.id));
  if (fields.length === 0) return null;
  const value = (id: string): string => {
    const raw = output[id];
    return typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : '';
  };
  const set = (id: string, next: string): Promise<boolean> =>
    run(id, () => {
      const changed: RoomOutput = { ...output };
      if (next === '') delete changed[id];
      else changed[id] = next;
      return save({ output: changed });
    });
  /* Sound quality is a word to choose: the definition keeps it as text for older admin UIs. */
  const quality = (id: string): Option<string>[] | null =>
    id === 'streamFormat'
      ? kind.id === 'dlna'
        ? [
            { value: '', label: 'automatic' },
            { value: 'mp3', label: 'MP3' },
            { value: 'lossless', label: 'lossless (FLAC)' },
          ]
        : [
            { value: '', label: 'automatic' },
            { value: 'lossless', label: 'lossless (FLAC)' },
          ]
      : null;
  return (
    <>
      {fields.map((field) => {
        const options = quality(field.id) ?? (field.type === 'select' && field.options ? field.options.map((option) => ({ value: option.value, label: option.label })) : field.type === 'boolean' ? [{ value: 'true', label: 'yes' }, { value: 'false', label: 'no' }] : null);
        // Hi-res only means something with lossless.
        if (kind.id === 'dlna' && field.id === 'hiRes' && value('streamFormat') !== 'lossless') return null;
        if (options) {
          const now = value(field.id) || (field.type === 'select' ? options[0]?.value ?? '' : '');
          return <ChoiceRow key={field.id} name={field.label ?? field.id} value={now} options={options} busy={busy === field.id} lead={field.description} onPick={(next) => void set(field.id, next)} />;
        }
        return (
          <Field
            key={field.id}
            name={field.label ?? field.id}
            type={field.type === 'number' ? 'number' : 'text'}
            value={value(field.id)}
            placeholder={field.placeholder ?? ''}
            wide={field.type !== 'number'}
            onSave={(next) => void set(field.id, next)}
          />
        );
      })}
      <Said text={said?.text} />
    </>
  );
}

/** The network's players, searched for once the tab opens; `search` asks again. */
function useFound(): { found: FoundSpeaker[] | null | 'searching'; search: () => Promise<void> } {
  const api = useApi();
  const [found, setFound] = useState<FoundSpeaker[] | null | 'searching'>('searching');
  const search = useCallback(async (): Promise<void> => {
    setFound('searching');
    setFound(await api.findSpeakers().catch(() => []));
  }, [api]);
  useEffect(() => {
    void search();
  }, [search]);
  return { found, search };
}

/** The player the search met that this output plays to: by its id over that way, else its address. */
function metBySearch(found: FoundSpeaker[] | null | 'searching', output: RoomOutput): FoundSpeaker | undefined {
  if (!Array.isArray(found)) return undefined;
  const id = typeof output.clientId === 'string' ? output.clientId : '';
  const host = hostOf(output);
  return found.find((speaker) => speaker.ways.some((way) => way.protocol === output.id && ((id !== '' && String(way.device.clientId ?? '') === id) || (host !== '' && speaker.address === host))));
}

/** What the network search found, Sonn Clients left to their own side, and a way to look again. */
function Found(props: SetupProps & { found: FoundSpeaker[] | null | 'searching'; search: () => Promise<void>; met: FoundSpeaker | undefined; use: (next: RoomOutput) => Promise<void> }) {
  const { room, devices, use, found, search, met } = props;
  const { busy, said, run } = useChange();
  const output = outputOf(room);

  const sonnIds = new Set(devices.flatMap((device) => (device.config?.players ?? []).map((player) => player.clientId)));
  const here = hostOf(output);
  const speakers = Array.isArray(found)
    ? found.filter((speaker) => {
        // A Sonn Client is picked on its own side; the speaker this room plays through stands above.
        if (speaker.ways.every((way) => way.protocol === 'sendspin' && sonnIds.has(String(way.device.clientId ?? '')))) return false;
        return speaker !== met && !(here && speaker.address === here);
      })
    : [];

  return (
    <>
      {found === 'searching' && <p className="cx-set-say cx-set-wait">Looking for players on the network…</p>}
      {found === null && <p className="cx-set-say">This server searches per kind only: use by hand, below.</p>}
      {speakers.map((speaker) => (
        <FoundRow key={`${speaker.address}-${speaker.name}`} speaker={speaker} busy={busy === speaker.address} onUse={(way) => void run(speaker.address, () => use(outputFromWay(way, output)))} />
      ))}
      {Array.isArray(found) && speakers.length === 0 && <p className="cx-set-say">No other players found.</p>}
      <Said text={said?.text} />
      <div className="cx-set-more">
        <Act onClick={() => void search()} busy={found === 'searching'}>
          Search again
        </Act>
      </div>
    </>
  );
}

/** A speaker the search found: the way the server would take, and the others it offers. */
function FoundRow({ speaker, busy, onUse }: { speaker: FoundSpeaker; busy: boolean; onUse: (way: FoundSpeaker['ways'][number]) => void }) {
  const [ways, setWays] = useState(false);
  const suggested = speaker.ways.find((way) => way.protocol === speaker.suggested) ?? speaker.ways[0]!;
  const note = [speaker.model, speaker.ways.map((way) => protocolWord(way.protocol)).join(' · '), speaker.address].filter(Boolean).join(' · ');
  return (
    <Row
      name={speaker.name || speaker.address}
      note={note}
      on={ways}
      act={
        <Acts>
          {speaker.ways.length > 1 && (
            <Act onClick={() => setWays((was) => !was)} expanded={ways}>
              {ways ? 'Close' : 'Which way'}
            </Act>
          )}
          <Act onClick={() => onUse(suggested)} busy={busy}>
            Use here
          </Act>
        </Acts>
      }
    >
      {ways && (
        <div className="cx-set-under">
          <p className="cx-set-say">The server would take {protocolWord(suggested.protocol)}. Another way plays to the same speaker:</p>
          <Choose options={speaker.ways.map((way) => ({ value: way.protocol, label: protocolWord(way.protocol) }))} value={undefined} onPick={(protocol) => onUse(speaker.ways.find((way) => way.protocol === protocol)!)} />
        </div>
      )}
    </Row>
  );
}

/** The device at an address, asked of each kind that can say: for a speaker on another network. */
function ByAddress({ output, use }: { output: RoomOutput | null; use: (next: RoomOutput) => Promise<void> }) {
  const api = useApi();
  const { busy, said, run } = useChange();
  const [address, setAddress] = useState('');
  const [found, setFound] = useState<{ protocol: FoundSpeaker['ways'][number]['protocol']; device: Record<string, unknown> }[] | null>(null);
  const look = async (): Promise<void> => {
    const host = address.trim();
    if (!/^[a-z0-9_[\]:.-]+$/i.test(host)) return;
    setFound(null);
    const answers = await Promise.all(
      BY_ADDRESS.map(async (protocol) => {
        const list = await api.searchKind(SEARCHES[protocol]!, `?host=${encodeURIComponent(host)}`).catch(() => []);
        return list.map((device) => ({ protocol, device }));
      }),
    );
    setFound(answers.flat());
  };
  return (
    <div className="cx-set-under">
      <form
        className="cx-sx-inline"
        onSubmit={(event) => {
          event.preventDefault();
          void run('look', look);
        }}
      >
        <input className="cx-sx-input" placeholder="192.168.1.40 or speaker.local" value={address} spellCheck={false} autoCapitalize="none" autoCorrect="off" onChange={(event) => setAddress(event.target.value)} />
        <button className="cx-sx-btn" data-go type="submit" disabled={!address.trim() || busy === 'look'}>
          {busy === 'look' ? 'Asking' : 'Ask'}
        </button>
      </form>
      {found && found.length === 0 && <p className="cx-set-say">Nothing at {address.trim()} answers as AirPlay, Cast, DLNA or BluOS.</p>}
      {found?.map((way, index) => (
        <Row
          key={index}
          name={String(way.device.name ?? way.device.host ?? address)}
          note={protocolWord(way.protocol)}
          act={<Act onClick={() => void run(`at-${index}`, () => use(outputFromWay(way, output)))} busy={busy === `at-${index}`}>use here</Act>}
        />
      ))}
      <Said text={said?.text} />
    </div>
  );
}

/** Per kind of output, its own list: for what the network search does not find. */
function ByHand({ output, use }: { output: RoomOutput | null; use: (next: RoomOutput) => Promise<void> }) {
  const api = useApi();
  const { busy, said, run } = useChange();
  const [kinds, setKinds] = useState<OutputKind[]>([]);
  const [kind, setKind] = useState<string | null>(null);
  const [bridge, setBridge] = useState<string | null>(null);
  const [list, setList] = useState<Record<string, unknown>[] | null>(null);
  useEffect(() => {
    void api
      .outputKinds()
      .then((all) => setKinds(all.filter((entry) => entry.id !== 'snapcast-cast')))
      .catch(() => undefined);
  }, [api]);

  const open = async (id: string, bridgeId?: string): Promise<void> => {
    setKind(id);
    setList(null);
    if (id === 'musicassistant' && !bridgeId) {
      setBridge(null);
      const bridges = await api.searchKind('musicassistant/bridges').catch(() => []);
      setList(bridges.filter((entry) => entry.mode === 'sink' && entry.enabled !== false));
      return;
    }
    const path = id === 'musicassistant' ? `musicassistant/devices` : SEARCHES[id];
    if (!path) {
      setList([]);
      return;
    }
    const query = id === 'musicassistant' ? `?bridgeId=${encodeURIComponent(bridgeId ?? '')}` : id === 'sendspin' ? '?role=player@v1' : '';
    setList(await api.searchKind(path, query).catch(() => []));
  };

  /* What one entry of a kind's list becomes, by the same rules as a found speaker. */
  const outputOfEntry = (id: string, entry: Record<string, unknown>): RoomOutput => {
    if (id === 'musicassistant') return { id: 'musicassistant', bridgeId: bridge, playerId: entry.id, playerName: entry.name ?? entry.id };
    if (id === 'sendspin-cast') return { id: 'sendspin-cast', host: entry.address ?? entry.host, name: entry.name };
    const protocol = id as FoundSpeaker['ways'][number]['protocol'];
    return outputFromWay({ protocol, device: entry }, output);
  };

  const label = (entry: Record<string, unknown>): string => String(entry.name ?? entry.playerName ?? entry.clientId ?? entry.id ?? entry.host ?? '');
  const sub = (entry: Record<string, unknown>): string => [entry.model, entry.address ?? entry.host, entry.state].filter((part) => typeof part === 'string' && part).join(' · ');

  return (
    <div className="cx-set-under">
      <Choose options={kinds.map((entry) => ({ value: entry.id, label: entry.label }))} value={kind ?? undefined} onPick={(id) => void open(id)} />
      {kind === 'musicassistant' && !bridge && list && (
        <>
          {list.length === 0 && <p className="cx-set-say">No Music Assistant server in sink mode. Add one under Music.</p>}
          {list.map((entry) => (
            <Row key={String(entry.id)} name={label(entry)} note="Music Assistant" act={<Act onClick={() => { setBridge(String(entry.id)); void open('musicassistant', String(entry.id)); }}>its players</Act>} />
          ))}
        </>
      )}
      {list === null && kind && <p className="cx-set-say cx-set-wait">Looking…</p>}
      {list && (kind !== 'musicassistant' || bridge) && (
        <>
          {list.length === 0 && <p className="cx-set-say">None found.</p>}
          {list.map((entry, index) => (
            <Row key={index} name={label(entry)} note={sub(entry)} act={<Act onClick={() => void run(`hand-${index}`, () => use(outputOfEntry(kind!, entry)))} busy={busy === `hand-${index}`}>use here</Act>} />
          ))}
        </>
      )}
      <Said text={said?.text} />
    </div>
  );
}

/** How a Raspberry Pi becomes a Sonn Client: one line over SSH, and it finds the server itself. */
function NewClient() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="cx-set-under">
      <p className="cx-set-say">Run this on the Pi, over SSH. It finds this server by itself and shows up here.</p>
      <div className="cx-sx-code">
        <code>{SONN_CLIENT_INSTALL}</code>
        <button
          type="button"
          className="cx-sx-btn"
          data-quiet
          onClick={() =>
            void copy(SONN_CLIENT_INSTALL).then((ok) => {
              if (!ok) return;
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            })
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

/** The first speaker of a device takes the device's own id, as the client does by itself. */
function nextClientId(device: SonnDevice): string {
  const used = new Set((device.config?.players ?? []).map((player) => player.clientId));
  if (!used.has(device.deviceId)) return device.deviceId;
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${device.deviceId}-${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${device.deviceId}-${Date.now()}`;
}
