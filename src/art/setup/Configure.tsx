/**
 * Configure: the house's rooms as an admin sets them up.
 *
 * The same rooms as Home's row, the same sleeves, put in order by where they are: with Loxone, the
 * AudioServer and each extension, which have room for four and two; set up here, one row. Over
 * each sleeve what the room is set up with — what may play to it, what it plays through — and a
 * press opens its setup in a dialog over them (`RoomDialog`). A room that cannot play says so on its sleeve.
 *
 * Coming here from Home is one movement: what the house played lately goes, and the rooms move to
 * where they stand here (`--vt-*`, under `html[data-swap='rooms']` in `app.css`). Done goes back.
 *
 * Everything is the admin API's, as the admin UI's rooms were.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { LoxoneLink, RoomConfig, RoomsConfig, SonnDevice } from '@/api/client';
import type { ApiZoneState } from '@/api/types';
import { useApi } from '@/state/ServerContext';
import { zoneSleeveCss } from '@/art/cover';
import { AirPlayGlyph, CastGlyph, ChevronGlyph, GearGlyph, LoudspeakerGlyph, LoxoneGlyph, NoneGlyph, ScreenGlyph, SendspinGlyph, SpeakerGlyph } from '@/art/glyphs';
import { Mark } from '@/components/Mark';
import { RoomDialog } from '@/art/setup/RoomDialog';
import { deviceLabel, deviceOfPlayer, outputName, outputOf, protocolWord, satellitesOf, sendspinClientOf } from '@/art/setup/room';
import { AwaitingRow, DeviceRow, RoomSleeve, WaitSteps, outputSlot, roomCount, serialWords, useArrival, useSlowPairing } from '@/art/setup/Arrival';
import { Arrow } from '@/art/FirstRun';
import { Modal } from '@/art/Modal';
import { SetupRow } from '@/art/setup/parts';

/** As many extensions as one AudioServer takes. */
const MAX_EXTENSIONS = 10;
/** Rooms set up here, as many as Loxone's AudioServer can have. */
const MAX_ROOMS = 24;

/** Who says which rooms there are: nobody, the admin here, or the Miniserver. */
type Mode = 'none' | 'manual' | 'loxone';

const MODES: { mode: Mode; label: string; say: string }[] = [
  { mode: 'none', label: 'Disabled', say: 'No rooms: your own apps fetch the music' },
  { mode: 'manual', label: 'Set up here', say: 'You add the rooms and give each a speaker' },
  { mode: 'loxone', label: 'Loxone integrated', say: 'Your Miniserver supplies the rooms' },
];

const MODE_MARK: Record<Mode, ReactNode> = {
  none: <NoneGlyph size={24} />,
  manual: <LoudspeakerGlyph size={24} />,
  loxone: <LoxoneGlyph size={24} />,
};

/** A question configure asks before it changes something: in place, under the choice. */
type Ask = { kind: 'switch'; to: 'none' | 'manual' } | { kind: 'connect' } | { kind: 'add' } | { kind: 'remove'; serial: string; name: string };

type Device = {
  serial: string;
  name: string;
  /** 0 for the AudioServer, then each extension's place after it. */
  index: number;
  /** Added here, and not in the Loxone project yet: the only kind removed here. */
  announced: boolean;
};

function hex(serial: string | undefined): string {
  return (serial ?? '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
}

/** An extension's place after the AudioServer, read from the two serials; null when it is not one. */
function placeOf(base: string, serial: string): number | null {
  const index = parseInt(serial, 16) - parseInt(base, 16);
  return Number.isFinite(index) && index > 0 && index <= MAX_EXTENSIONS ? index : null;
}

function serialAt(base: string, index: number): string {
  return (parseInt(base, 16) + index).toString(16).toUpperCase().padStart(base.length, '0');
}

/**
 * The AudioServer and its extensions, in their order: the Loxone project's, by the name it gives
 * them, and those added here.
 */
function devicesOf(config: RoomsConfig): Device[] {
  const audioserver = config.system?.audioserver;
  const base = hex(audioserver?.macId);
  if (!base) return [];
  const found = new Map<string, Device>();
  found.set(base, { serial: base, name: 'AudioServer', index: 0, announced: false });
  const add = (serial: string, announced: boolean, name?: string): void => {
    const index = placeOf(base, serial);
    if (index === null || found.has(serial)) return;
    found.set(serial, { serial, name: name || `Extension ${index}`, index, announced });
  };
  (audioserver?.extensions ?? []).forEach((extension) => add(hex(extension.mac), false, extension.name?.trim()));
  (audioserver?.announcedExtensions ?? []).forEach((serial) => add(hex(serial), true));
  return [...found.values()].sort((a, b) => a.index - b.index);
}

/** What keeps a room from playing, in a few words; null when nothing does. */
export function roomTrouble(zone: ApiZoneState): string | null {
  if (!zone.output) return 'No speaker yet';
  // Only a Sonn Client's link says the speaker is gone: other protocols connect when they play.
  if (zone.output.protocol === 'sendspin' && zone.output.device && !zone.output.device.connected) return 'The speaker is not connected';
  return null;
}

/** Whether any room of the house cannot play: the mark on `configure`. */
export function houseTrouble(zones: ApiZoneState[]): boolean {
  return zones.some((zone) => roomTrouble(zone) !== null);
}

/**
 * What may play to a room, as the words over its sleeve. While Soloist plays Spotify every room is a
 * Connect target, whatever its own switch says, and the sleeve says what is true.
 */
function inputWords(room: RoomConfig | undefined, soloist: boolean): string[] {
  const inputs = room?.inputs ?? {};
  return [
    room?.state?.controller === 'beolink' ? 'BeoLink' : null,
    inputs.airplay?.enabled ? 'AirPlay' : null,
    soloist || inputs.spotify?.enabled ? 'Spotify' : null,
    inputs.dlna?.enabled ? 'DLNA' : null,
    inputs.bluetooth?.enabled ? 'Bluetooth' : null,
  ].filter((word): word is string => word !== null);
}

/** The mark of the way a room reaches its speaker: Sonn's own for a Sonn Client. */
function speakerMark(protocol: string, sonn: boolean): ReactNode {
  if (sonn) return <Mark className="cx-cfg-sonn" />;
  if (protocol === 'sendspin') return <SendspinGlyph size={17} />;
  if (protocol === 'airplay') return <AirPlayGlyph size={15} />;
  if (protocol === 'googleCast' || protocol.endsWith('-cast')) return <CastGlyph size={15} />;
  if (protocol === 'dlna') return <ScreenGlyph size={15} />;
  return <SpeakerGlyph size={15} />;
}

/** The speaker, what it is, a Sonn Client's model, and its mark. */
function speakerWords(room: RoomConfig | undefined, devices: SonnDevice[]): { name: string; kind: string; model: string | null; mark: ReactNode } | null {
  const output = room ? outputOf(room) : null;
  if (!output) return null;
  /*
   * Sendspin is how Sonn reaches its own speakers and anyone else's: a Sonn Client is one that
   * registered as one, or whose player says so by its `sonn-` id; any other is Sendspin's.
   */
  const clientId = typeof output.clientId === 'string' ? output.clientId : undefined;
  const device = output.id === 'sendspin' ? deviceOfPlayer(devices, clientId) : undefined;
  const sonn = output.id === 'sendspin' && (device !== undefined || clientId?.startsWith('sonn-') === true);
  const model = device?.registration?.model || device?.config?.model || null;
  const kind = sonn ? 'Sonn Client' : output.id === 'sendspin' ? 'Sendspin' : protocolWord(output.id);
  const name = outputName(output, devices);
  return { name: name === output.id ? kind : name, kind, model, mark: speakerMark(output.id, sonn) };
}

/**
 * What a room's sleeve says it is set up with needs to know: the Sonn Clients by name, and whether
 * Soloist plays Spotify. Read once, here.
 */
export function useRoomWords(): { devices: SonnDevice[]; soloist: boolean } {
  const api = useApi();
  const [devices, setDevices] = useState<SonnDevice[]>([]);
  const [soloist, setSoloist] = useState(false);
  useEffect(() => {
    void api
      .sonnClients()
      .then(setDevices)
      .catch(() => undefined);
    void api.soloistInUse().then(setSoloist);
  }, [api]);
  return { devices, soloist };
}

/**
 * Over a room's sleeve: what may play to it, what it plays through, and what keeps it from playing.
 */
export function RoomOver({ zone, setup, devices, soloist }: { zone: ApiZoneState; setup: RoomConfig | undefined; devices: SonnDevice[]; soloist: boolean }) {
  const trouble = roomTrouble(zone);
  const speaker = speakerWords(setup, devices);
  const inputs = inputWords(setup, soloist);
  /*
   * As a room's card says it: what may play to it, then under a line its speaker, by its mark and
   * what it is. Its name only where it is not the room's own: a room on a speaker named after another
   * is worth seeing, the room's name twice is not.
   */
  const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  const elsewhere = speaker && !same(speaker.name, zone.name) && speaker.name !== speaker.kind ? speaker.name : null;
  /* Under the protocol: the speaker's name where it is another's, and a Sonn Client's model. */
  const under = speaker ? [elsewhere, speaker.model].filter(Boolean).join(' · ') : '';
  return (
    <span className="cx-cfg-over">
      <GearGlyph size={15} className="cx-cfg-gear" />
      {inputs.length > 0 && (
        <span className="cx-cfg-ins">
          {inputs.map((word) => (
            <i key={word}>{word}</i>
          ))}
        </span>
      )}
      <span className="cx-cfg-out">
        <i className="cx-cfg-out-mark">{speaker ? speaker.mark : <SpeakerGlyph size={15} />}</i>
        <span>
          <b>{trouble ?? speaker?.kind ?? 'No speaker yet'}</b>
          {speaker && (trouble || under) && <em>{trouble ? speaker.kind : under}</em>}
        </span>
      </span>
    </span>
  );
}

/** A moment as a clock says it today, and with its day before today. */
function moment(at: number | string | undefined): string | null {
  if (at === undefined) return null;
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return null;
  const time = when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return when.toDateString() === new Date().toDateString() ? time : `${when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}

const OUTCOME: Record<NonNullable<LoxoneLink['lastConfig']>['outcome'], string> = {
  applied: 'applied',
  unchanged: 'unchanged',
  rejected: 'refused',
};

/**
 * The Miniserver, as the first device of the chain: headed as the AudioServer and its extensions
 * are, its address and serial where theirs are, and under it one line of how the link is — since
 * when it is connected, what it last pushed and what became of it, the Loxone apps beside it. In
 * the place the choice of how rooms are set up took, once that is answered.
 */
function LoxoneFacts({ config, link }: { config: RoomsConfig; link: LoxoneLink | null }) {
  const miniserver = config.system?.miniserver;
  const last = link?.lastConfig;
  const address = link?.miniserver?.address || miniserver?.ip;
  const serial = miniserver?.serial ? serialWords(hex(miniserver.serial)) : '';
  const connected = link?.miniserver != null;
  const facts: { label: string; value: string | null; figure?: boolean }[] = [
    { label: 'connected', value: link === null ? null : link.miniserver ? `since ${moment(link.miniserver.since)}` : 'no' },
    // A server that keeps what the Miniserver last pushed says what became of it; any other, when its rooms last changed.
    last ? { label: 'last config', value: `${moment(last.at)}, ${OUTCOME[last.outcome]}` } : { label: 'config changed', value: moment(config.updatedAt) },
    { label: 'crc', value: config.rawAudioConfig?.crc32 ?? null, figure: true },
    { label: 'loxone apps', value: link === null ? null : String(link.apps), figure: true },
  ];
  return (
    <section className="cx-cfg-loxone">
      <div className="cx-cfg-dev-head">
        <span className="cx-home-lbl mono">
          {link !== null && <i className="cx-cfg-link" data-on={connected || undefined} aria-hidden="true" />}
          Miniserver
        </span>
        <span className="cx-cfg-dev-sr">
          <span className="cx-home-lbl mono" data-dim>
            {[address, serial && `sr ${serial}`].filter(Boolean).join(' · ')}
          </span>
        </span>
      </div>
      <dl className="cx-cfg-facts">
        {facts
          .filter((fact) => fact.value !== null)
          .map((fact) => (
            <div key={fact.label}>
              <dt className="mono">{fact.label}</dt>
              <dd data-figure={fact.figure || undefined}>{fact.value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

export function Configure({
  zones,
  config,
  currentId,
  onConfig,
  onDone,
}: {
  zones: ApiZoneState[];
  /** Read before coming here, so the rooms stand where they belong from the first frame. */
  config: RoomsConfig;
  currentId: number | null;
  onConfig: (config: RoomsConfig) => void;
  onDone: () => void;
}) {
  const api = useApi();
  const { devices, soloist } = useRoomWords();
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [name, setName] = useState('');
  /* The question of how rooms are set up, opened again from its chip once it is answered. */
  const [choosing, setChoosing] = useState(false);
  const [link, setLink] = useState<LoxoneLink | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    onConfig(await api.roomsConfig());
  }, [api, onConfig]);

  /* A change, then the configuration as it now is; a question that led to it is answered. */
  const change = async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    setSaid(null);
    try {
      await work();
      setAsk(null);
      await reload();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : 'That did not go through.');
    } finally {
      setBusy(false);
    }
  };

  const rooms = config.zones ?? [];
  const loxone = config.system?.audioserver?.loxoneEnabled === true;
  /* Connected, and the Miniserver's rooms not here yet: its pairing, then its rooms, are waited for. */
  const awaiting = loxone && (config.system?.audioserver?.paired !== true || zones.length === 0);

  /* The wait is left in one movement, not a cut, once the rooms are all there (`useArrival`). */
  const { waiting, received } = useArrival(awaiting);
  const slow = useSlowPairing(awaiting);

  /* Asked after every few seconds while it waits, so the rooms come in by themselves. */
  useEffect(() => {
    if (!awaiting) return undefined;
    const poll = window.setInterval(() => void reload().catch(() => undefined), 3000);
    return () => window.clearInterval(poll);
  }, [awaiting, reload]);
  const listed = (zone: ApiZoneState): RoomConfig | undefined => rooms.find((room) => room.id === zone.id);
  /*
   * A Sonn Client that reported in and does nothing here yet: not in a room, playing none, feeding no
   * line-in, or offered to more than one server. A speaker is picked on the room it plays, so this is
   * the one place it is said that one came.
   */
  /* Playing along with another room's speaker counts as playing. */
  const playing = new Set(rooms.flatMap((entry) => [sendspinClientOf(outputOf(entry)), ...satellitesOf(outputOf(entry)).map((s) => s.clientId)]).filter(Boolean));
  const newcomers = devices.filter((device) => {
    if (device.claimed === false) return true;
    if (typeof device.config?.zoneId === 'number') return false;
    if ((device.config?.sources ?? []).length > 0) return false;
    return !(device.config?.players ?? []).some((player) => playing.has(player.clientId));
  });
  const ordered = [...zones].sort((a, b) => a.id - b.id);
  const count = zones.length;

  /* A room's setup opens over the rooms, in a dialog; closed, the rooms are read again. */
  const openRoom = (id: number | null): void => {
    setOpen(id);
    if (id === null) void reload();
  };
  const room = open === null ? null : (zones.find((zone) => zone.id === open) ?? null);

  /* `slot`: the AudioServer's output a room is on, which the wait showed empty. */
  const tile = (zone: ApiZoneState, slot?: number) => {
    return (
      <RoomSleeve
        key={zone.id}
        zone={zone}
        slot={slot}
        cover={zone.track?.coverUrl ? zoneSleeveCss(api, zone, 640) : undefined}
        current={zone.id === currentId}
        trouble={roomTrouble(zone) !== null}
        onClick={() => openRoom(zone.id)}
        title={`Set up ${zone.name}`}
      >
        <RoomOver zone={zone} setup={listed(zone)} devices={devices} soloist={soloist} />
      </RoomSleeve>
    );
  };

  /* With Loxone, the rooms by where they are; the rooms of no known device at the end. */
  const audioserver = config.system?.audioserver;
  const paired = audioserver?.paired === true;
  // Said or not: rooms that are there were set up here, so an older server that never said keeps them.
  const managed = audioserver?.managedPlayers ?? rooms.length > 0;
  const mode: Mode = loxone ? 'loxone' : managed ? 'manual' : 'none';
  const machines = loxone ? devicesOf(config) : [];
  const serialOf = (zone: ApiZoneState): string => hex(listed(zone)?.sourceSerial);
  const placed = new Set(machines.map((device) => device.serial));
  const elsewhere = ordered.filter((zone) => !placed.has(serialOf(zone)));
  const extensions = machines.filter((device) => device.index > 0).length;
  const base = hex(audioserver?.macId);
  const nextIndex = Math.max(0, ...machines.map((device) => device.index)) + 1;
  const announced = audioserver?.announcedExtensions ?? [];
  /*
   * Answered: rooms set up here, or the Miniserver's arrived. Then the question is a chip beside
   * done, as the admin has it, and opens again from there; nothing answered, or still waiting, it
   * stays asked in full.
   */
  const settled = !busy && ask === null && (mode === 'manual' || (mode === 'loxone' && paired && !waiting));
  const choice = !settled || choosing;

  /* The Miniserver's link, read on coming here and every little while after: since when moves on. */
  const linked = mode === 'loxone' && paired;
  useEffect(() => {
    if (!linked) return undefined;
    let current = true;
    const read = (): void =>
      void api
        .loxoneLink()
        .then((next) => current && setLink(next))
        .catch(() => undefined);
    read();
    const every = window.setInterval(read, 20_000);
    return () => {
      current = false;
      window.clearInterval(every);
    };
  }, [api, linked, config]);

  /*
   * A press is the choice. It asks first only where something goes: leaving Loxone disconnects it,
   * and connecting it sets the rooms set up here aside. What to do in Loxone Config comes after, on
   * the page, while it waits for the Miniserver.
   */
  const pick = (next: Mode): void => {
    if (next === mode) {
      setAsk(null);
    } else if (next === 'loxone') {
      if (mode === 'manual' && count > 0) setAsk({ kind: 'connect' });
      else void change(() => api.setLoxone(true));
    } else if (mode === 'loxone') {
      setAsk({ kind: 'switch', to: next });
    } else {
      void change(() => api.setManagedPlayers(next === 'manual'));
    }
  };
  const leaveLoxone = (to: 'none' | 'manual'): void => {
    void change(async () => {
      // Said first, so the rooms that come after Loxone are the ones asked for.
      await api.setManagedPlayers(to === 'manual');
      await api.setLoxone(false);
    });
  };
  const addExtension = (): void => {
    if (extensions >= MAX_EXTENSIONS) {
      setSaid(`Maximum of ${MAX_EXTENSIONS} extensions reached.`);
      return;
    }
    void change(() => api.announceExtensions([...announced, serialAt(base, nextIndex)]));
  };
  const addRoom = (): void => {
    const named = name.trim();
    if (named) void change(() => api.addRoom(named)).then(() => setName(''));
  };

  const asking = (() => {
    if (!ask) return null;
    let title: string;
    let text: string;
    let body: React.ReactNode = null;
    let act: { label: string; run: () => void; ok?: boolean } | null = null;
    const cancel = 'cancel';
    if (ask.kind === 'switch') {
      title = ask.to === 'manual' ? 'Set up rooms here instead?' : 'Turn rooms off?';
      text =
        ask.to === 'manual'
          ? 'This disconnects the Loxone integration. The Miniserver stops supplying rooms and you manage them here.'
          : 'This disconnects the Loxone integration and leaves the server sharing content only.';
      act = { label: 'switch', run: () => leaveLoxone(ask.to) };
    } else if (ask.kind === 'connect') {
      title = 'Connect Loxone?';
      text = `${count === 1 ? 'The room' : `The ${count} rooms`} set up here ${count === 1 ? 'is' : 'are'} set aside while Loxone is connected. Your Miniserver then says which rooms there are.`;
      act = { label: 'connect', run: () => void change(() => api.setLoxone(true)) };
    } else if (ask.kind === 'add') {
      title = 'Add a room';
      text = 'Give the room a name. You choose its speaker next.';
      body = (
        <form
          className="cx-cfg-name"
          onSubmit={(event) => {
            event.preventDefault();
            addRoom();
          }}
        >
          <input
            data-autofocus
            type="text"
            value={name}
            maxLength={64}
            placeholder="Room name (e.g. Kitchen)"
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
          />
        </form>
      );
      act = { label: busy ? 'creating…' : 'create', run: addRoom, ok: name.trim().length > 0 };
    } else {
      const serial = ask.serial;
      title = `Remove "${ask.name}"?`;
      text = 'Loxone Config will no longer find this extension when searching.';
      act = { label: 'remove extension', run: () => void change(() => api.announceExtensions(announced.filter((entry) => hex(entry) !== serial))) };
    }
    return (
      <section className="cx-cfg-ask">
        <h2>{title}</h2>
        <p className="cx-cfg-lead">{text}</p>
        {body}
        <span className="cx-cfg-ask-acts">
          <button type="button" className="cx-modal-btn" onClick={() => setAsk(null)} disabled={busy}>
            {cancel}
          </button>
          {act && (
            <button type="button" className="cx-modal-btn" data-go onClick={act.run} disabled={busy || act.ok === false}>
              {act.label}
              <Arrow size={14} />
            </button>
          )}
        </span>
      </section>
    );
  })();

  const device = (machine: Device) => {
    const here = ordered.filter((zone) => serialOf(zone) === machine.serial);
    const extension = machine.index > 0;
    return (
      <DeviceRow
        key={machine.serial}
        serial={machine.serial}
        name={machine.name}
        extension={extension}
        count={here.length}
        received={received}
        actions={
          machine.announced && (
            <button
              type="button"
              className="cx-home-lbl mono"
              data-act
              onClick={() => setAsk({ kind: 'remove', serial: machine.serial, name: machine.name })}
              disabled={busy}
            >
              remove
            </button>
          )
        }
      >
        {here.map((zone, index) => tile(zone, outputSlot(extension, index)))}
      </DeviceRow>
    );
  };

  const empty = (title: string, sub: string) => (
    <section className="cx-cfg-dev">
      <div className="cx-cfg-empty">
        <b>{title}</b>
        <p className="cx-cfg-lead">{sub}</p>
      </div>
    </section>
  );

  const full = count >= MAX_ROOMS;
  /* What the one that is on says of itself: for Loxone, how far it is. */
  const status = (option: Mode): string => {
    if (option !== 'loxone' || !loxone) return MODES.find((entry) => entry.mode === option)!.say;
    return paired ? 'Connected · your Miniserver supplies the rooms' : 'Connected · waiting for its rooms';
  };
  return (
    <div className="cx-home cx-cfg">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-home-lbl mono">rooms · configure</span>
          <h1 className="cx-home-greet">
            {waiting
              ? 'Waiting for your Miniserver.'
              : mode === 'none'
                ? 'No rooms.'
                : received
                  ? `${roomCount(count)} received from your Miniserver.`
                  : `${count === 0 ? 'No rooms yet' : roomCount(count)}, ${mode === 'loxone' ? 'from your Miniserver.' : 'set up here.'}`}
          </h1>
          {/* Waiting, the steps below say what to do, and the serial that it waits. */}
          {!waiting && (
            <p className="cx-cfg-lead">
              {mode === 'none'
                ? 'Your own apps fetch the music from this server.'
                : 'Give each room a speaker, and choose what may play to it from a phone: AirPlay, Spotify Connect or DLNA.'}
            </p>
          )}
        </div>
        <span className="cx-cfg-side">
          {said && (
            <span className="cx-home-lbl mono" role="alert">
              {said}
            </span>
          )}
          {settled && (
            <span className="cx-home-lbl mono" data-dim>
              current mode
            </span>
          )}
          {settled && (
            <button
              type="button"
              className="cx-home-lbl mono cx-cfg-chip"
              data-open={choosing || undefined}
              aria-expanded={choosing}
              onClick={() => setChoosing((open) => !open)}
              title={choosing ? undefined : 'Change how rooms are set up'}
            >
              <i aria-hidden="true">{MODE_MARK[mode]}</i>
              {MODES.find((entry) => entry.mode === mode)!.label}
              <ChevronGlyph size={11} />
            </button>
          )}
          {settled && <i className="cx-cfg-side-sep" aria-hidden="true" />}
          <button type="button" className="cx-home-lbl mono cx-cfg-done" onClick={onDone}>
            done
          </button>
        </span>
      </header>

      {/*
        * How are rooms set up? Three, side by side, as the setup's rows: the one in use lit, with
        * `in use` at its right; the others dim, with the word that asks to switch to them.
        */}
      {choice && (
      <section className="cx-home-sec cx-setup-sec cx-cfg-mode">
        <div className="cx-home-sec-head">
          <span className="cx-home-lbl mono">how are rooms set up?</span>
        </div>
        <ol className="cx-setup-list" aria-label="How are rooms set up?">
          {MODES.map((option) => {
            const on = option.mode === mode;
            const asked = (ask?.kind === 'connect' && option.mode === 'loxone') || (ask?.kind === 'switch' && ask.to === option.mode);
            return (
              <SetupRow
                key={option.mode}
                mark={MODE_MARK[option.mode]}
                name={option.label}
                line={status(option.mode)}
                on={on}
                {...(on ? {} : { onClick: () => !busy && pick(option.mode), title: `Use ${option.label.toLowerCase()}` })}
                act={
                  on ? (
                    <span className="cx-first-act" data-on>
                      in use
                    </span>
                  ) : (
                    <button type="button" className="cx-first-act" data-on={asked || undefined} onClick={() => pick(option.mode)} disabled={busy}>
                      <span data-rest>use this</span>
                    </button>
                  )
                }
              />
            );
          })}
        </ol>
      </section>
      )}

      {linked && !waiting && <LoxoneFacts config={config} link={link} />}

      <RoomDialog zone={room} onClose={() => openRoom(null)} />

      <Modal open={asking !== null} label="Rooms" onClose={() => !busy && setAsk(null)}>
        {asking}
      </Modal>

      {mode === 'loxone' || mode === 'manual' ? (
        newcomers.length > 0 && !waiting && (
          <section className="cx-home-sec cx-setup-sec">
            <div className="cx-home-sec-head">
              <span className="cx-home-lbl mono">{newcomers.length === 1 ? 'a new speaker' : `${newcomers.length} new speakers`}</span>
              <span className="cx-home-lbl mono" data-dim>
                open a room, and choose it under speaker
              </span>
            </div>
            <ol className="cx-setup-list" aria-label="New speakers">
              {newcomers.map((device) => (
                <SetupRow
                  key={device.deviceId}
                  mark={<Mark className="cx-cfg-sonn" />}
                  name={deviceLabel(device)}
                  line={[device.registration?.model, device.online ? null : 'offline', 'plays no room yet'].filter(Boolean).join(' · ')}
                  on={device.online}
                />
              ))}
            </ol>
          </section>
        )
      ) : null}

      <div className="cx-cfg-house" data-busy={busy || undefined}>
        {waiting ? (
          <>
            <AwaitingRow serial={base} />
            <WaitSteps serial={base} slow={slow} />
          </>
        ) : mode === 'loxone' ? (
          <>
            {machines.map(device)}
            {base && extensions < MAX_EXTENSIONS && (
              <section className="cx-cfg-dev">
                <div className="cx-cfg-dev-head">
                  <button type="button" className="cx-home-lbl mono" data-act onClick={addExtension} disabled={busy}>
                    + add extension
                  </button>
                </div>
              </section>
            )}
            {elsewhere.length > 0 && (
              <section className="cx-cfg-dev">
                <div className="cx-cfg-dev-head">
                  <span className="cx-home-lbl mono">on no extension the server knows</span>
                </div>
                {elsewhere.map((zone) => tile(zone))}
              </section>
            )}
          </>
        ) : mode === 'manual' ? (
          <>
            {count === 0 && empty('No rooms yet', 'Add your first room, then choose its speaker.')}
            <section className="cx-cfg-dev">
              {ordered.map((zone) => tile(zone))}
              <button
                type="button"
                className="cx-cfg-free cx-cfg-add"
                onClick={() => setAsk({ kind: 'add' })}
                disabled={busy || full}
                title={full ? `Maximum of ${MAX_ROOMS} rooms reached.` : undefined}
              >
                <span>+ add room</span>
              </button>
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
