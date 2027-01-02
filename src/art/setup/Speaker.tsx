/**
 * The room's speaker, the first tab of its setup. What plays the room stands at the top, by its mark,
 * with the way to another; under it what is set on it, each subject's name at the left and its rows
 * beside it, as the rooms and the server are laid out where they are set up.
 *
 * Another one is chosen on a page of its own (`Another`), which is also what a room without a speaker
 * opens on: a Sonn Client, those there are and the line that installs a new one, or a player of
 * one's own, from what the network search found or by hand.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { FoundSpeaker, OutputKind, RoomConfig, RoomOutput, SonnCard, SonnDevice, SonnPlayer } from '@/api/client';
import { copy } from '@/art/FirstMusic';
import { LoudspeakerGlyph } from '@/art/glyphs';
import { Mark } from '@/components/Mark';
import { useApi } from '@/state/ServerContext';
import { Act, Acts, ChoiceRow, Choose, Field, Lbl, PageHead, Part, Row, Said, useChange, numberOf, type Option } from '@/art/setup/parts';
import { cardsOf, wayInto } from '@/art/setup/cards';
import { besides, pairsOf, rateFor, shareable, withRoom } from '@/art/setup/sharedCard';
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
import { useT } from '@/i18n';

/** Each kind's own search, as the server serves it; MA needs a bridge first. */
const SEARCHES: Record<string, string> = {
  airplay: 'airplay/devices',
  googleCast: 'googlecast/devices',
  dlna: 'dlna/devices',
  sonos: 'sonos/devices',
  bluos: 'bluos/devices',
  beolink: 'beolink/devices',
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

/** The room's speaker tab (`RoomSetup`): what plays the room, or the choice of it. */
export function SpeakerPage(props: SetupProps & { open: (page: SetupPage) => void }) {
  const { room, devices } = props;
  const [changing, setChanging] = useState(false);
  const output = outputOf(room);
  const device = deviceOfPlayer(devices, sendspinClientOf(output)) ?? null;
  /* Another one taken, or none: the page turns back to what plays the room now. */
  const plays = output ? [output.id, sendspinClientOf(output), hostOf(output), output.playerId, output.port].join(' ') : '';
  useEffect(() => setChanging(false), [plays]);

  if (!output || changing) return <Another {...props} output={output} device={device} back={output ? () => setChanging(false) : undefined} />;
  return device ? <SonnNow {...props} device={device} output={output} change={() => setChanging(true)} /> : <PlayerNow {...props} output={output} change={() => setChanging(true)} />;
}

/** A Sonn Client that stands in this room and is not to play it any more is told so first: else the
 *  room would be given back to it the next time it is saved. */
function useFree({ room, devices }: SetupProps): (next?: string) => Promise<void> {
  const api = useApi();
  const device = deviceOfPlayer(devices, sendspinClientOf(outputOf(room)));
  return async (next) => {
    if (!device || device.config?.zoneId !== room.id) return;
    if (next && device.config.players?.some((player) => player.clientId === next)) return;
    await api.saveSonnClient(device.deviceId, { zoneId: null });
  };
}

/** Makes an output the room's, with the controller that output brings. */
function useOutput(props: SetupProps): (next: RoomOutput) => Promise<void> {
  const { room, save } = props;
  const free = useFree(props);
  return async (next) => {
    await free(sendspinClientOf(next));
    await save({ output: next, state: { ...(room.state ?? {}), controller: controllerFor(next, room) } });
  };
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What plays the room: its mark, its name, what it is, and the way to another. */
function Now({ sonn, name, note, change }: { sonn?: boolean; name: string; note: string; change: () => void }) {
  const t = useT();
  return (
    <header className="cx-spk-now">
      <span className="cx-sx-mark" aria-hidden="true">
        {sonn ? <Mark className="cx-spk-sonn" /> : <LoudspeakerGlyph size={30} />}
      </span>
      <div className="cx-spk-id">
        <h3>{name}</h3>
        <p>{note}</p>
      </div>
      <Act onClick={change}>{t('speaker.change')}</Act>
    </header>
  );
}

// --- what plays the room -----------------------------------------------------

/** The Sonn Client playing the room: what it is, then everything set on it. */
function SonnNow(props: SetupProps & { device: SonnDevice; output: RoomOutput; change: () => void; open: (page: SetupPage) => void }) {
  const { device, output, open, change, room } = props;
  const t = useT();
  const label = deviceLabel(device);
  /* Its own name only where it is not the room's: the panel is headed with that already. */
  const own = same(label, room.name ?? '') ? null : label;
  const model = (device.registration?.model || device.config?.model)?.replace(/ Rev [\d.]+$/, '');
  const version = device.status?.version || device.registration?.version;
  return (
    <div className="cx-set cx-spk">
      <Now sonn name={own ?? 'Sonn Client'} note={[own ? 'Sonn Client' : null, model, version, device.online ? t('speaker.online') : t('speaker.offline')].filter(Boolean).join(' · ')} change={change} />
      <SonnSettings {...props} clientId={sendspinClientOf(output)} />
      <SendspinSettings {...props} output={output} />
      <Part name={t('speaker.parts.device')}>
        <Row name={t('speaker.device')} onOpen={() => open('device')} />
      </Part>
    </div>
  );
}

/** A player of one's own: what it is, what can be chosen on it, and by hand what it is reached with. */
function PlayerNow(props: SetupProps & { output: RoomOutput; change: () => void }) {
  const { output, change, save, devices } = props;
  const t = useT();
  const kinds = useKinds();
  const [hand, setHand] = useState(false);
  const { found } = useFound();
  const kind = kinds.find((entry) => entry.id === output.id);
  /* A player the room has no name for has one once the search has met it. */
  const met = metBySearch(found, output);
  const said = outputName(output, devices);
  const name = said === output.id && met ? met.name.replace(/^[0-9A-F]{12}@/i, '') : said;
  const word = kind?.label ?? protocolWord(output.id);
  const { chosen, typed } = fieldsOf(kind, output);
  return (
    <div className="cx-set cx-spk">
      <Now name={same(name, output.id) ? word : name} note={[same(name, word) || same(name, output.id) ? null : word, hostOf(output) || met?.address].filter(Boolean).join(' · ')} change={change} />
      {kind && chosen.length > 0 && (
        <Part name={t('speaker.parts.output')}>
          <KindFields kind={kind} fields={chosen} output={output} save={save} />
        </Part>
      )}
      {output.id === 'sendspin' && <SendspinSettings {...props} output={output} />}
      {kind && typed.length > 0 && (
        <Part name={t('speaker.parts.connection')}>
          <Row name={t('speaker.byHand')} note={t('speaker.byHandNote')} onOpen={() => setHand((was) => !was)} expanded={hand}>
            {hand && <KindFields kind={kind} fields={typed} output={output} save={save} />}
          </Row>
        </Part>
      )}
    </div>
  );
}

// --- another one -------------------------------------------------------------

/** What the room is to play through: a Sonn Client, or a player of one's own. Nothing changes until one is taken. */
function Another(props: SetupProps & { output: RoomOutput | null; device: SonnDevice | null; back: (() => void) | undefined }) {
  const { output, device, devices, back, room } = props;
  const t = useT();
  const [side, setSide] = useState<Side>(device || (!output && devices.length > 0) ? 'sonn' : 'custom');
  const ways: { way: Side; name: string; desc: string }[] = [
    { way: 'sonn', name: 'Sonn Client', desc: t('speaker.sonnDesc') },
    { way: 'custom', name: t('speaker.another'), desc: t('speaker.anotherDesc') },
  ];
  return (
    <div className="cx-set cx-spk">
      {back && <PageHead title={t('speaker.changeTitle')} lead={t('speaker.changeLead')} back={back} backTo={t('speaker.back')} />}
      <div className="cx-spk-ways" role="radiogroup" aria-label={t('speaker.howItPlays')}>
        {ways.map(({ way, name, desc }) => (
          <button type="button" role="radio" key={way} className="cx-spk-way" aria-checked={side === way} onClick={() => setSide(way)}>
            <b>{name}</b>
            <i>{desc}</i>
          </button>
        ))}
      </div>
      <div className="cx-room-part" key={side}>
        {side === 'sonn' ? <SonnChoice {...props} /> : <PlayerChoice {...props} />}
      </div>
      {output && <None {...props} name={room.name ?? ''} />}
    </div>
  );
}

/** No speaker for the room, asked once more on the row itself. */
function None(props: SetupProps & { name: string }) {
  const { room, save, name } = props;
  const t = useT();
  const free = useFree(props);
  const { busy, said, run } = useChange();
  const [asking, setAsking] = useState(false);
  const release = async (): Promise<void> => {
    await free();
    await save({ output: null, state: { ...(room.state ?? {}), controller: controllerFor(null, room) } });
  };
  return (
    <div className="cx-spk-none">
      <Row
        name={t('speaker.none')}
        note={t('speaker.noneNote', { room: name })}
        act={
          asking ? (
            <Acts>
              <Act onClick={() => void run('release', release)} busy={busy === 'release'}>
                {t('speaker.takeOff')}
              </Act>
              <Act quiet onClick={() => setAsking(false)}>
                {t('speaker.keep')}
              </Act>
            </Acts>
          ) : (
            <Act quiet onClick={() => setAsking(true)}>
              {t('speaker.remove')}
            </Act>
          )
        }
      >
        {said && <Said text={said.text} />}
      </Row>
    </div>
  );
}

/** The Sonn Clients there are, to take one, and how to add one. */
function SonnChoice(props: SetupProps & { device: SonnDevice | null }) {
  const { room, config, devices, device: now } = props;
  const t = useT();
  const { busy, said, run } = useChange();
  const take = useTakeSonnClient(props);
  const join = useJoinSonnClient(props);
  const [installing, setInstalling] = useState(false);
  const rooms = config.zones ?? [];
  return (
    <>
      {devices.length === 0 && <p className="cx-set-say">{t('speaker.noClients')}</p>}
      {devices.map((device) => {
        const elsewhere = device.claimed === false ? [] : roomsOfDevice(device, rooms, room.id);
        const noCard = (device.registration?.outputs ?? []).length === 0 && device.registration !== null;
        const here = device.deviceId === now?.deviceId;
        const place = !here && elsewhere.length > 0 && joinable(device, rooms) !== null;
        const note = [device.registration?.model, here ? null : device.claimed === false ? t('speaker.newOnNetwork') : noCard ? t('speaker.noCard') : elsewhere.length ? t('speaker.plays', { rooms: elsewhere.map((r) => r.name).join(', ') }) : t('speaker.free'), device.online ? null : t('speaker.offline')].filter(Boolean).join(' · ');
        return (
          <Row
            key={device.deviceId}
            name={deviceLabel(device)}
            note={note}
            value={here ? t('speaker.inUse') : undefined}
            act={
              noCard || here ? undefined : (
                <Acts>
                  {place && (
                    <Act onClick={() => void run(`join-${device.deviceId}`, () => join(device))} busy={busy === `join-${device.deviceId}`}>
                      {t('speaker.alsoHere')}
                    </Act>
                  )}
                  {/* With more rooms on it, moving it would silence them all. */}
                  {elsewhere.length < 2 && (
                    <Act quiet={place} onClick={() => void run(device.deviceId, () => take(device))} busy={busy === device.deviceId}>
                      {elsewhere.length ? t('speaker.moveHere') : t('speaker.useHere')}
                    </Act>
                  )}
                </Acts>
              )
            }
          />
        );
      })}
      <Said text={said?.text} />
      <Row
        name={t('speaker.newClient')}
        note={t('speaker.newClientNote')}
        on={installing || devices.length === 0}
        onOpen={devices.length === 0 ? undefined : () => setInstalling((was) => !was)}
        expanded={installing}
      />
      {(installing || devices.length === 0) && <NewClient />}
    </>
  );
}

/** The device's speakers with this room added; null when it has no card or channels left. */
function joinable(device: SonnDevice, rooms: RoomConfig[]): ReturnType<typeof withRoom> {
  const inUse = new Set(rooms.flatMap((room) => {
    const output = outputOf(room);
    return [sendspinClientOf(output), ...satellitesOf(output).map((satellite) => satellite.clientId)];
  }));
  return withRoom(device, inUse, nextClientId(device));
}

/* A Sonn Client that plays another room plays this one too, and the other goes on. */
function useJoinSonnClient(props: SetupProps): (device: SonnDevice) => Promise<void> {
  const { config, reloadDevices, reload } = props;
  const api = useApi();
  const use = useOutput(props);
  return async (device) => {
    const joined = joinable(device, config.zones ?? []);
    if (!joined) return;
    await api.saveSonnClient(device.deviceId, { players: joined.players });
    await use({ id: 'sendspin', clientId: joined.player.clientId });
    await reloadDevices();
    await reload();
  };
}

/* A Sonn Client taken from another, that room is left without a speaker first. */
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

/** A row that says how it stands, and holds everything there is to choose about it. */
function FoldRow({ name, value, busy, children }: { name: string; value: string | undefined; busy: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Row name={name} value={value} onOpen={() => setOpen((was) => !was)} expanded={open} disabled={busy}>
      {open && <div className="cx-spk-fold">{children}</div>}
    </Row>
  );
}

/** One thing to choose inside such a row: its name, the ways it can be, and what they mean. */
function Sub({ name, say, children }: { name: string; say?: string; children: ReactNode }) {
  return (
    <div className="cx-spk-sub">
      <span>{name}</span>
      <div>
        {children}
        {say && <p className="cx-set-say">{say}</p>}
      </div>
    </div>
  );
}

/** A Sonn Client's speaker: the card it plays on and how its volume is turned. */
function SonnSettings({ device, clientId, reloadDevices }: SetupProps & { device: SonnDevice; clientId: string }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const player = device.config?.players?.find((entry) => entry.clientId === clientId);
  if (!player) return null;
  const cards = device.registration?.outputs ?? [];
  const control = player.volumeControl ?? 'auto';

  const card = shareable(device, player);
  const others = besides(device, player);
  const channels = player.outputChannels;
  const taken = new Set(others.flatMap((other) => other.outputChannels ?? []));
  const rate = card && channels ? rateFor(card, player) : undefined;

  const listed = cardsOf(cards, player.output);
  const current = listed.find((one) => one.ways.some(({ id }) => id === player.output));
  const way = current?.ways.find(({ id }) => id === player.output)?.way;
  const channelWords = (some: number[]): string => (some.length === 2 ? t('speaker.channelsPair', { left: some[0]!, right: some[1]! }) : t('speaker.channelsOne', { channel: some[0]! }));
  const turned = channels && control !== 'hook' ? 'software' : control;
  const volumes: Option<NonNullable<SonnPlayer['volumeControl']>>[] = [
    // The card's own volume would turn every room on it.
    ...(channels ? [] : [{ value: 'auto' as const, label: t('speaker.volumeAuto') }, { value: 'alsa' as const, label: t('speaker.volumeAlsa') }]),
    { value: 'software', label: t('speaker.volumeSoftware') },
    { value: 'hook', label: t('speaker.volumeHook') },
  ];

  /** `along` is for the speakers on the same card. */
  const update = (change: Partial<SonnPlayer>, along: Partial<SonnPlayer> = {}): Promise<boolean> =>
    run('player', async () => {
      // The whole list goes back: a device may have more than one speaker.
      const beside = new Set(others.map((other) => other.clientId));
      const players = (device.config?.players ?? []).map((entry) => (entry.clientId === player.clientId ? { ...entry, ...change } : beside.has(entry.clientId) ? { ...entry, ...along } : entry));
      await api.saveSonnClient(device.deviceId, { players });
      await reloadDevices();
    });

  const channelChoice = (on: SonnCard, ways: number[][], words: (some: number[]) => string): ReactNode => (
    <Choose
      value={(channels ?? []).join('-')}
      options={ways.map((some) => ({
        value: some.join('-'),
        label: some.length ? words(some) : t('speaker.channelsAll'),
        disabled: some.some((channel) => taken.has(channel)) ? t('speaker.channelsTaken') : undefined,
      }))}
      onPick={(value) => void update(value ? { output: on.id, outputChannels: value.split('-').map(Number), sampleRate: rateFor(on, player) } : { outputChannels: undefined, sampleRate: undefined })}
    />
  );

  return (
    <Part name={t('speaker.parts.output')}>
      <FoldRow name={t('speaker.soundCard')} value={[current?.label ?? player.output?.replace(/^alsa:/, '') ?? t('speaker.cardDefault'), way && way !== 'direct' ? t(`speaker.cardWays.${way}`) : null, channels ? channelWords(channels) : null].filter(Boolean).join(' · ')} busy={busy === 'player'}>
        {(listed.length > 1 || !current) && (
          <Sub name={t('speaker.card')}>
            <Choose
              value={current?.key ?? ''}
              options={[...(player.output ? [] : [{ value: '', label: t('speaker.cardDefault') }]), ...listed.map(({ key, label }) => ({ value: key, label }))]}
              onPick={(key) => {
                const next = listed.find((one) => one.key === key);
                if (next && next !== current) void update({ output: wayInto(next, way), outputChannels: undefined, sampleRate: channels ? undefined : player.sampleRate });
              }}
            />
          </Sub>
        )}
        {card && (
          <>
            <Sub name={t('speaker.channels')}>{channelChoice(card, [...(others.length === 0 ? [[]] : []), ...pairsOf(card)], channelWords)}</Sub>
            <Sub name={t('speaker.mono')} say={t('speaker.channelsLead')}>
              {channelChoice(card, pairsOf(card).flat().map((channel) => [channel]), String)}
            </Sub>
          </>
        )}
        {card && rate && (card.sample_rates?.length ?? 0) > 1 && (
          <Sub name={t('speaker.rate')} say={t('speaker.rateLead')}>
            <Choose value={String(rate)} options={card.sample_rates!.filter((one) => one >= 44_100).map((one) => ({ value: String(one), label: `${one / 1000} kHz` }))} onPick={(value) => void update({ sampleRate: Number(value) }, { sampleRate: Number(value) })} />
          </Sub>
        )}
        {current && !channels && current.ways.length > 1 && (
          <Sub name={t('speaker.access')} say={t('speaker.cardWayLead')}>
            <Choose value={player.output} options={current.ways.map((one) => ({ value: one.id, label: one.way ? t(`speaker.cardWays.${one.way}`) : one.id.replace(/^alsa:/, '') }))} onPick={(output) => void update({ output })} />
          </Sub>
        )}
      </FoldRow>
      <FoldRow name={t('speaker.volume')} value={volumes.find((one) => one.value === turned)?.label} busy={busy === 'player'}>
        <Sub name={t('speaker.volumeWhere')}>
          <Choose value={turned} options={volumes} onPick={(value) => void update({ volumeControl: value })} />
        </Sub>
        {(turned === 'auto' || turned === 'alsa') && (
          <Sub name={t('speaker.scaleShort')} say={t('speaker.scaleLead')}>
            <Choose
              value={player.mixerMapped === undefined ? 'auto' : player.mixerMapped ? 'even' : 'own'}
              options={[
                { value: 'auto', label: t('speaker.scaleAuto') },
                { value: 'even', label: t('speaker.scaleEven') },
                { value: 'own', label: t('speaker.scaleOwn') },
              ]}
              onPick={(value) => void update({ mixerMapped: value === 'auto' ? undefined : value === 'even' })}
            />
          </Sub>
        )}
      </FoldRow>
      {(control === 'hook' || Boolean(player.volumeHook)) && (
        <Field name={t('speaker.script')} note={t('speaker.scriptNote')} value={player.volumeHook ?? ''} placeholder="/usr/local/bin/volume" wide onSave={(value) => void update({ volumeHook: value || undefined })} />
      )}
      <Said text={said?.text} />
    </Part>
  );
}

/** Sendspin: the speaker's delay, and other Sonn Clients that play along with it, each a row. */
function SendspinSettings({ zone, output, devices, save }: SetupProps & { output: RoomOutput }) {
  const api = useApi();
  const t = useT();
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
    <Part name={t('speaker.parts.sync')}>
      <Field
        name={t('speaker.delay')}
        note={t('speaker.delayNote')}
        type="number"
        unit="ms"
        value={delay !== undefined ? String(delay) : ''}
        placeholder="0"
        onSave={(value) => void run('delay', () => api.setOutputDelay(zone.id, Math.max(0, Math.round(numberOf(value) ?? 0))))}
      />
      <Row
        name={t('speaker.playingAlong')}
        note={satellites.length ? t('speaker.inSync', { count: satellites.length }) : t('speaker.noOthers')}
        act={
          <Act onClick={() => setAdding((was) => !was)} busy={busy === 'satellites'} expanded={adding}>
            {adding ? t('speaker.close') : t('speaker.add')}
          </Act>
        }
      >
        {adding && (
          <div className="cx-set-under">
            {free.length === 0 ? (
              <p className="cx-set-say">{t('speaker.noneToAdd')}</p>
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
        <Row key={satellite.clientId} name={nameOf(satellite.clientId)} note={t('speaker.playsAlong')} act={<Act onClick={() => void setSatellites(satellites.filter((s) => s.clientId !== satellite.clientId))}>{t('speaker.remove')}</Act>}>
          <Field
            name={t('speaker.itsDelay')}
            type="number"
            unit="ms"
            value={satellite.latencyMs !== undefined ? String(satellite.latencyMs) : ''}
            placeholder="0"
            onSave={(value) => void run('delay', () => api.setOutputDelay(zone.id, Math.max(0, Math.round(numberOf(value) ?? 0)), satellite.clientId))}
          />
        </Row>
      ))}
      <Said text={said?.text} />
    </Part>
  );
}

// --- another player ----------------------------------------------------------

/** A player of one's own: those the network shows, and by hand the ones the search misses. */
function PlayerChoice(props: SetupProps & { output: RoomOutput | null }) {
  const { output } = props;
  const t = useT();
  const use = useOutput(props);
  const [hand, setHand] = useState(false);
  const look = useFound();
  return (
    <>
      <Found {...props} {...look} met={output ? metBySearch(look.found, output) : undefined} use={use} />
      <Row name={t('speaker.byHand')} note={t('speaker.byHandNoteEmpty')} onOpen={() => setHand((was) => !was)} expanded={hand}>
        {hand && (
          <>
            <Lbl>{t('speaker.atAddress')}</Lbl>
            <ByAddress output={output} use={use} />
            <Lbl>{t('speaker.perKind')}</Lbl>
            <ByHand output={output} use={use} />
          </>
        )}
      </Row>
    </>
  );
}

/** The kinds of output the server plays to. */
function useKinds(): OutputKind[] {
  const api = useApi();
  const [kinds, setKinds] = useState<OutputKind[]>([]);
  useEffect(() => {
    void api
      .outputKinds()
      .then(setKinds)
      .catch(() => undefined);
  }, [api]);
  return kinds;
}

type KindField = OutputKind['fields'][number];

function valueOf(output: RoomOutput, id: string): string {
  const raw = output[id];
  return typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : '';
}

/** What a kind is set up with: what is chosen from a few, and what is typed. */
function fieldsOf(kind: OutputKind | undefined, output: RoomOutput): { chosen: KindField[]; typed: KindField[] } {
  const skip = NOT_TYPED[output.id] ?? [];
  // Hi-res only means something with lossless.
  const all = (kind?.fields ?? []).filter((field) => !skip.includes(field.id) && !(output.id === 'dlna' && field.id === 'hiRes' && valueOf(output, 'streamFormat') !== 'lossless'));
  const few = (field: KindField): boolean => field.id === 'streamFormat' || (field.type === 'select' && Boolean(field.options)) || field.type === 'boolean';
  return { chosen: all.filter(few), typed: all.filter((field) => !few(field)) };
}

/** The fields a kind of output is set up with, as the server describes them. */
function KindFields({ kind, fields, output, save }: { kind: OutputKind; fields: KindField[]; output: RoomOutput; save: SetupProps['save'] }) {
  const t = useT();
  const { busy, said, run } = useChange();
  const value = (id: string): string => valueOf(output, id);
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
            { value: '', label: t('speaker.automatic') },
            { value: 'mp3', label: 'MP3' },
            { value: 'lossless', label: t('speaker.lossless') },
          ]
        : [
            { value: '', label: t('speaker.automatic') },
            { value: 'lossless', label: t('speaker.lossless') },
          ]
      : null;
  return (
    <>
      {fields.map((field) => {
        const options = quality(field.id) ?? (field.type === 'select' && field.options ? field.options.map((option) => ({ value: option.value, label: option.label })) : field.type === 'boolean' ? [{ value: 'true', label: t('speaker.yes') }, { value: 'false', label: t('speaker.no') }] : null);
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

/**
 * The player the search met that this output plays to: by its id over that way, else its address.
 * One machine can run several of a kind at its address; there the player's id or port says which.
 */
function metBySearch(found: FoundSpeaker[] | null | 'searching', output: RoomOutput): FoundSpeaker | undefined {
  if (!Array.isArray(found)) return undefined;
  const having = (key: string): FoundSpeaker | undefined => {
    const wanted = String(output[key] ?? '');
    return wanted === '' ? undefined : found.find((speaker) => speaker.ways.some((way) => way.protocol === output.id && String(way.device[key] ?? '') === wanted));
  };
  const byId = having('clientId') ?? having('playerId');
  if (byId) return byId;
  const host = hostOf(output);
  if (!host) return undefined;
  const there = found.filter((speaker) => speaker.address === host && speaker.ways.some((way) => way.protocol === output.id));
  if (there.length < 2) return there[0];
  return there.find((speaker) => speaker.ways.some((way) => way.protocol === output.id && way.device.port !== undefined && String(way.device.port) === String(output.port ?? '')));
}

/** What the network search found, Sonn Clients left to their own side, and a way to look again. */
function Found(props: SetupProps & { found: FoundSpeaker[] | null | 'searching'; search: () => Promise<void>; met: FoundSpeaker | undefined; use: (next: RoomOutput) => Promise<void> }) {
  const { room, devices, use, found, search, met } = props;
  const t = useT();
  const { busy, said, run } = useChange();
  const output = outputOf(room);

  const sonnIds = new Set(devices.flatMap((device) => (device.config?.players ?? []).map((player) => player.clientId)));
  const here = hostOf(output);
  const speakers = Array.isArray(found)
    ? found.filter((speaker) => {
        // A Sonn Client is picked on its own side; the speaker this room plays through stands above.
        if (speaker.ways.every((way) => way.protocol === 'sendspin' && sonnIds.has(String(way.device.clientId ?? '')))) return false;
        if (speaker === met) return false;
        // What else answers at this room's address is the same speaker, unless it is another player
        // of the same kind: one machine can run several.
        return !(here && speaker.address === here) || speaker.ways.some((way) => way.protocol === output?.id);
      })
    : [];

  return (
    <>
      {found === 'searching' && <p className="cx-set-say cx-set-wait">{t('speaker.searching')}</p>}
      {found === null && <p className="cx-set-say">{t('speaker.perKindOnly')}</p>}
      {speakers.map((speaker) => (
        <FoundRow key={`${speaker.address}-${speaker.name}`} speaker={speaker} busy={busy === `${speaker.address}-${speaker.name}`} onUse={(way) => void run(`${speaker.address}-${speaker.name}`, () => use(outputFromWay(way, output)))} />
      ))}
      {Array.isArray(found) && speakers.length === 0 && <p className="cx-set-say">{t('speaker.noOtherPlayers')}</p>}
      <Said text={said?.text} />
      <div className="cx-set-more">
        <Act onClick={() => void search()} busy={found === 'searching'}>
          {t('speaker.searchAgain')}
        </Act>
      </div>
    </>
  );
}

/** A speaker the search found: the way the server would take, and the others it offers. */
function FoundRow({ speaker, busy, onUse }: { speaker: FoundSpeaker; busy: boolean; onUse: (way: FoundSpeaker['ways'][number]) => void }) {
  const t = useT();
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
              {ways ? t('speaker.close') : t('speaker.whichWay')}
            </Act>
          )}
          <Act onClick={() => onUse(suggested)} busy={busy}>
            {t('speaker.useHere')}
          </Act>
        </Acts>
      }
    >
      {ways && (
        <div className="cx-set-under">
          <p className="cx-set-say">{t('speaker.wouldTake', { protocol: protocolWord(suggested.protocol) })}</p>
          <Choose options={speaker.ways.map((way) => ({ value: way.protocol, label: protocolWord(way.protocol) }))} value={undefined} onPick={(protocol) => onUse(speaker.ways.find((way) => way.protocol === protocol)!)} />
        </div>
      )}
    </Row>
  );
}

/** The device at an address, asked of each kind that can say: for a speaker on another network. */
function ByAddress({ output, use }: { output: RoomOutput | null; use: (next: RoomOutput) => Promise<void> }) {
  const api = useApi();
  const t = useT();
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
        <input className="cx-sx-input" placeholder={t('speaker.addressPlaceholder')} value={address} spellCheck={false} autoCapitalize="none" autoCorrect="off" onChange={(event) => setAddress(event.target.value)} />
        <button className="cx-sx-btn" data-go type="submit" disabled={!address.trim() || busy === 'look'}>
          {busy === 'look' ? t('speaker.asking') : t('speaker.ask')}
        </button>
      </form>
      {found && found.length === 0 && <p className="cx-set-say">{t('speaker.nothingAt', { address: address.trim() })}</p>}
      {found?.map((way, index) => (
        <Row
          key={index}
          name={String(way.device.name ?? way.device.host ?? address)}
          note={protocolWord(way.protocol)}
          act={<Act onClick={() => void run(`at-${index}`, () => use(outputFromWay(way, output)))} busy={busy === `at-${index}`}>{t('speaker.useHereLower')}</Act>}
        />
      ))}
      <Said text={said?.text} />
    </div>
  );
}

/** Per kind of output, its own list: for what the network search does not find. */
function ByHand({ output, use }: { output: RoomOutput | null; use: (next: RoomOutput) => Promise<void> }) {
  const api = useApi();
  const t = useT();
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

  const label = (entry: Record<string, unknown>): string => String(entry.name ?? entry.label ?? entry.playerName ?? entry.clientId ?? entry.id ?? entry.host ?? '');
  const sub = (entry: Record<string, unknown>): string => [entry.model, entry.address ?? entry.host, entry.state].filter((part) => typeof part === 'string' && part).join(' · ');

  return (
    <div className="cx-set-under">
      <Choose options={kinds.map((entry) => ({ value: entry.id, label: entry.label }))} value={kind ?? undefined} onPick={(id) => void open(id)} />
      {kind === 'musicassistant' && !bridge && list && (
        <>
          {list.length === 0 && <p className="cx-set-say">{t('speaker.noBridge')}</p>}
          {list.map((entry) => (
            <Row key={String(entry.id)} name={label(entry)} note={[entry.host, entry.port].filter(Boolean).join(':')} act={<Act onClick={() => { setBridge(String(entry.id)); void open('musicassistant', String(entry.id)); }}>{t('speaker.itsPlayers')}</Act>} />
          ))}
        </>
      )}
      {list === null && kind && <p className="cx-set-say cx-set-wait">{t('speaker.looking')}</p>}
      {list && (kind !== 'musicassistant' || bridge) && (
        <>
          {list.length === 0 && <p className="cx-set-say">{t('speaker.noneFound')}</p>}
          {list.map((entry, index) => (
            <Row key={index} name={label(entry)} note={sub(entry)} act={<Act onClick={() => void run(`hand-${index}`, () => use(outputOfEntry(kind!, entry)))} busy={busy === `hand-${index}`}>{t('speaker.useHereLower')}</Act>} />
          ))}
        </>
      )}
      <Said text={said?.text} />
    </div>
  );
}

/** How a Raspberry Pi becomes a Sonn Client: one line over SSH, and it finds the server itself. */
function NewClient() {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="cx-set-under">
      <p className="cx-set-say">{t('speaker.runOnPi')}</p>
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
          {copied ? t('speaker.copied') : t('speaker.copy')}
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
