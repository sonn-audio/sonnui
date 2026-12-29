/**
 * Configure: the house's rooms as an admin sets them up.
 *
 * The same rooms as Home's row, the same sleeves, put in order by where they are: with Loxone, the
 * AudioServer and each extension a row, the device first and its rooms after it; set up here, the
 * rooms alone. Beside each sleeve what the room plays through and what may play to it; a press opens its setup beside them (`RoomDialog`). A room that cannot play says so
 * there.
 *
 * Under the rooms what is seldom asked: the Miniserver, how its link is in its row and the rest of it
 * opened from there, and the words that add an extension or change how rooms are set up.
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
import { LoudspeakerGlyph, LoxoneGlyph, NoneGlyph } from '@/art/glyphs';
import { Mark } from '@/components/Mark';
import { RoomDialog } from '@/art/setup/RoomDialog';
import { deviceLabel, deviceOfPlayer, outputName, outputOf, protocolWord, satellitesOf, sendspinClientOf } from '@/art/setup/room';
import { AwaitingRow, DeviceRow, RoomSleeve, WaitSteps, outputSlot, serialWords, useArrival, useSlowPairing } from '@/art/setup/Arrival';
import { Arrow } from '@/art/FirstRun';
import { Modal } from '@/art/Modal';
import { Act, Acts, Row, SetupRow } from '@/art/setup/parts';
import { locale, t as translate, useT } from '@/i18n';

/** As many extensions as one AudioServer takes. */
const MAX_EXTENSIONS = 10;
/** Rooms set up here, as many as Loxone's AudioServer can have. */
const MAX_ROOMS = 24;

/** Who says which rooms there are: nobody, the admin here, or the Miniserver. */
type Mode = 'none' | 'manual' | 'loxone';

const MODES: Mode[] = ['none', 'manual', 'loxone'];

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
    found.set(serial, { serial, name: name || translate('configure.extensionName', { index }), index, announced });
  };
  (audioserver?.extensions ?? []).forEach((extension) => add(hex(extension.mac), false, extension.name?.trim()));
  (audioserver?.announcedExtensions ?? []).forEach((serial) => add(hex(serial), true));
  return [...found.values()].sort((a, b) => a.index - b.index);
}

/** What keeps a room from playing, in a few words; null when nothing does. */
export function roomTrouble(zone: ApiZoneState): string | null {
  if (!zone.output) return translate('configure.noSpeaker');
  // Only a Sonn Client's link says the speaker is gone: other protocols connect when they play.
  if (zone.output.protocol === 'sendspin' && zone.output.device && !zone.output.device.connected) return translate('configure.notConnected');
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
    room?.state?.controller === 'beolink' || inputs.beolink?.enabled ? 'BeoLink' : null,
    inputs.airplay?.enabled ? 'AirPlay' : null,
    soloist || inputs.spotify?.enabled ? 'Spotify' : null,
    inputs.dlna?.enabled ? 'DLNA' : null,
    inputs.bluetooth?.enabled ? 'Bluetooth' : null,
  ].filter((word): word is string => word !== null);
}

/** The speaker, and what it is. */
function speakerWords(room: RoomConfig | undefined, devices: SonnDevice[]): { name: string; kind: string } | null {
  const output = room ? outputOf(room) : null;
  if (!output) return null;
  /*
   * Sendspin is how Sonn reaches its own speakers and anyone else's: a Sonn Client is one that
   * registered as one, or whose player says so by its `sonn-` id; any other is Sendspin's.
   */
  const clientId = typeof output.clientId === 'string' ? output.clientId : undefined;
  const device = output.id === 'sendspin' ? deviceOfPlayer(devices, clientId) : undefined;
  const sonn = output.id === 'sendspin' && (device !== undefined || clientId?.startsWith('sonn-') === true);
  const kind = sonn ? 'Sonn Client' : output.id === 'sendspin' ? 'Sendspin' : protocolWord(output.id);
  const name = outputName(output, devices);
  return { name: name === output.id ? kind : name, kind };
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
 * Beside a room's sleeve, under its name: what it plays through, or what keeps it from
 * playing, and then what may play to it.
 */
export function RoomWords({ zone, setup, devices, soloist }: { zone: ApiZoneState; setup: RoomConfig | undefined; devices: SonnDevice[]; soloist: boolean }) {
  const t = useT();
  const trouble = roomTrouble(zone);
  const speaker = speakerWords(setup, devices);
  const inputs = inputWords(setup, soloist);
  /*
   * The speaker's name only where it is not the room's own: a room on a speaker named after another
   * is worth seeing, the room's name twice is not.
   */
  const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  const elsewhere = speaker && !same(speaker.name, zone.name) && speaker.name !== speaker.kind ? speaker.name : null;
  return (
    <>
      <span className="cx-home-room-title">{trouble ?? speaker?.kind ?? t('configure.noSpeaker')}</span>
      {elsewhere && <span className="cx-home-room-artist">{elsewhere}</span>}
      {inputs.length > 0 && <span className="cx-home-room-artist cx-cfg-ins">{inputs.join(' · ')}</span>}
    </>
  );
}

/** A moment as a clock says it today, and with its day before today. */
function moment(at: number | string | undefined): string | null {
  if (at === undefined) return null;
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return null;
  const time = when.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return when.toDateString() === new Date().toDateString() ? time : translate('configure.dayAndTime', { day: when.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }), time });
}

/**
 * The Miniserver, a row under the rooms: how its link is, and opened, what is seldom needed of it:
 * its address, what it last pushed and what became of it, the Loxone apps beside it, and the serials
 * Loxone Config knows everything by.
 */
function LoxoneFacts({ config, link, machines }: { config: RoomsConfig; link: LoxoneLink | null; machines: Device[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const miniserver = config.system?.miniserver;
  const last = link?.lastConfig;
  const facts: { id: string; label: string; value: string | null | undefined; figure?: boolean }[] = [
    { id: 'address', label: t('configure.facts.address'), value: link?.miniserver?.address || miniserver?.ip, figure: true },
    { id: 'changed', label: t('configure.facts.configChanged'), value: moment(config.rawAudioConfig?.changedAt) },
    // One it pushed and the server refused is not a change, and is worth knowing.
    {
      id: 'last',
      label: t('configure.facts.lastConfig'),
      value: last?.outcome === 'rejected' ? t('configure.facts.outcome', { moment: String(moment(last.at)), outcome: t('configure.outcomes.rejected') }) : null,
    },
    { id: 'crc', label: t('configure.facts.checksum'), value: config.rawAudioConfig?.crc32, figure: true },
    { id: 'apps', label: t('configure.facts.apps'), value: link === null ? null : String(link.apps), figure: true },
    { id: 'serial', label: t('configure.facts.serial', { name: 'Miniserver' }), value: miniserver?.serial ? serialWords(hex(miniserver.serial)) : null, figure: true },
    ...machines.map((machine) => ({ id: machine.serial, label: t('configure.facts.serial', { name: machine.name }), value: serialWords(machine.serial), figure: true })),
  ];
  return (
    <Row
      name="Miniserver"
      value={link === null ? undefined : link.miniserver ? t('configure.facts.connected', { moment: String(moment(link.miniserver.since)) }) : t('configure.facts.notConnected')}
      onOpen={() => setOpen((was) => !was)}
      expanded={open}
    >
      {open && (
        <dl className="cx-cfg-facts">
          {facts
            .filter((fact) => fact.value)
            .map((fact) => (
              <div key={fact.id}>
                <dt className="mono">{fact.label}</dt>
                <dd data-figure={fact.figure || undefined}>{fact.value}</dd>
              </div>
            ))}
        </dl>
      )}
    </Row>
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
  const t = useT();
  const { devices, soloist } = useRoomWords();
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [name, setName] = useState('');
  /* The question of how rooms are set up, opened again from its word once it is answered. */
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
      setSaid(err instanceof Error ? err.message : t('configure.failed'));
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
        title={t('configure.setUpRoom', { room: zone.name })}
      >
        <RoomWords zone={zone} setup={listed(zone)} devices={devices} soloist={soloist} />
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
   * Answered: rooms set up here, or the Miniserver's arrived. Then the question is a word at the
   * foot, and opens again from there; nothing answered, or still waiting, it stays asked in full.
   */
  const settled = !busy && ask === null && (mode === 'manual' || (mode === 'loxone' && paired && !waiting));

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
      setSaid(t('configure.maxExtensions', { max: MAX_EXTENSIONS }));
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
    const cancel = t('configure.ask.cancel');
    if (ask.kind === 'switch') {
      title = ask.to === 'manual' ? t('configure.ask.manualTitle') : t('configure.ask.offTitle');
      text =
        ask.to === 'manual'
          ? t('configure.ask.manualText')
          : t('configure.ask.offText');
      act = { label: t('configure.ask.switch'), run: () => leaveLoxone(ask.to) };
    } else if (ask.kind === 'connect') {
      title = t('configure.ask.connectTitle');
      text = t('configure.ask.connectText', { count });
      act = { label: t('configure.ask.connect'), run: () => void change(() => api.setLoxone(true)) };
    } else if (ask.kind === 'add') {
      title = t('configure.ask.addTitle');
      text = t('configure.ask.addText');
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
            placeholder={t('configure.ask.addPlaceholder')}
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
          />
        </form>
      );
      act = { label: busy ? t('configure.ask.creating') : t('configure.ask.create'), run: addRoom, ok: name.trim().length > 0 };
    } else {
      const serial = ask.serial;
      title = t('configure.ask.removeTitle', { name: ask.name });
      text = t('configure.ask.removeText');
      act = { label: t('configure.ask.removeExtension'), run: () => void change(() => api.announceExtensions(announced.filter((entry) => hex(entry) !== serial))) };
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
              {t('configure.remove')}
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
    if (option !== 'loxone' || !loxone) return t(`configure.modes.${option}.say`);
    return paired ? t('configure.connectedSupplies') : t('configure.connectedWaiting');
  };
  /*
   * How are rooms set up? Three, side by side, as the setup's rows: the one in use lit, with `in use`
   * at its right; the others dim, with the word that asks to switch to them. Under the head while it
   * is still to be answered; after that, at the foot, opened from the word there.
   */
  const question = (
    <section className="cx-home-sec cx-setup-sec cx-cfg-mode">
      <div className="cx-home-sec-head">
        <span className="cx-home-lbl mono">{t('configure.question')}</span>
      </div>
      <ol className="cx-setup-list" aria-label={t('configure.questionLabel')}>
        {MODES.map((option) => {
          const on = option === mode;
          const asked = (ask?.kind === 'connect' && option === 'loxone') || (ask?.kind === 'switch' && ask.to === option);
          return (
            <SetupRow
              key={option}
              mark={MODE_MARK[option]}
              name={t(`configure.modes.${option}.label`)}
              line={status(option)}
              on={on}
              {...(on ? {} : { onClick: () => !busy && pick(option), title: t(`configure.modes.${option}.use`) })}
              act={
                on ? (
                  <span className="cx-first-act" data-on>
                    {t('configure.inUse')}
                  </span>
                ) : (
                  <button type="button" className="cx-first-act" data-on={asked || undefined} onClick={() => pick(option)} disabled={busy}>
                    <span data-rest>{t('configure.useThis')}</span>
                  </button>
                )
              }
            />
          );
        })}
      </ol>
    </section>
  );
  return (
    <div className="cx-home cx-cfg">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-home-lbl mono">{t('configure.label')}</span>
          <h1 className="cx-home-greet">
            {waiting
              ? t('configure.head.waiting')
              : mode === 'none'
                ? t('configure.head.none')
                : received
                  ? t('configure.head.received', { count })
                  : count === 0
                    ? t(mode === 'loxone' ? 'configure.head.noneFromMiniserver' : 'configure.head.noneHere')
                    : t(mode === 'loxone' ? 'configure.head.fromMiniserver' : 'configure.head.here', { count })}
          </h1>
          {/* Waiting, the steps below say what to do, and the serial that it waits. */}
          {!waiting && (
            <p className="cx-cfg-lead">
              {mode === 'none'
                ? t('configure.lead.none')
                : t('configure.lead.rooms')}
            </p>
          )}
        </div>
        <span className="cx-cfg-side">
          {said && (
            <span className="cx-home-lbl mono" role="alert">
              {said}
            </span>
          )}
          <button type="button" className="cx-home-lbl mono cx-cfg-done" onClick={onDone}>
            {t('configure.done')}
          </button>
        </span>
      </header>

      {!settled && question}

      <RoomDialog zone={room} onClose={() => openRoom(null)} />

      <Modal open={asking !== null} label={t('configure.modalLabel')} onClose={() => !busy && setAsk(null)}>
        {asking}
      </Modal>

      {mode === 'loxone' || mode === 'manual' ? (
        newcomers.length > 0 && !waiting && (
          <section className="cx-home-sec cx-setup-sec">
            <div className="cx-home-sec-head">
              <span className="cx-home-lbl mono">{t('configure.newcomers', { count: newcomers.length })}</span>
              <span className="cx-home-lbl mono" data-dim>
                {t('configure.newcomersHint')}
              </span>
            </div>
            <ol className="cx-setup-list" aria-label={t('configure.newcomersLabel')}>
              {newcomers.map((device) => (
                <SetupRow
                  key={device.deviceId}
                  mark={<Mark className="cx-cfg-sonn" />}
                  name={deviceLabel(device)}
                  line={[device.registration?.model, device.online ? null : t('configure.offline'), t('configure.playsNoRoom')].filter(Boolean).join(' · ')}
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
            {elsewhere.length > 0 && (
              <section className="cx-cfg-dev">
                <div className="cx-cfg-dev-head">
                  <span className="cx-cfg-dev-name">{t('configure.elsewhere')}</span>
                </div>
                <div className="cx-cfg-dev-rooms">{elsewhere.map((zone) => tile(zone))}</div>
              </section>
            )}
          </>
        ) : mode === 'manual' ? (
          <>
            {count === 0 && empty(t('configure.empty.title'), t('configure.empty.sub'))}
            <section className="cx-cfg-dev">
              <div className="cx-cfg-dev-rooms" data-alone>
                {ordered.map((zone) => tile(zone))}
                <button
                  type="button"
                  className="cx-cfg-free cx-cfg-add"
                  onClick={() => setAsk({ kind: 'add' })}
                  disabled={busy || full}
                  title={full ? t('configure.maxRooms', { max: MAX_ROOMS }) : undefined}
                >
                  <span>{t('configure.addRoom')}</span>
                </button>
              </div>
            </section>
          </>
        ) : null}
      </div>

      {settled && (
        <footer className="cx-cfg-foot">
          {linked && <LoxoneFacts config={config} link={link} machines={machines} />}
          <Acts>
            {mode === 'loxone' && base && extensions < MAX_EXTENSIONS && (
              <Act quiet onClick={addExtension} disabled={busy}>
                {t('configure.addExtension')}
              </Act>
            )}
            <Act quiet onClick={() => setChoosing((open) => !open)} expanded={choosing}>
              {t(choosing ? 'configure.keepMode' : 'configure.changeMode')}
            </Act>
          </Acts>
          {choosing && question}
        </footer>
      )}
    </div>
  );
}
