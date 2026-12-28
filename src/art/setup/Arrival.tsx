/**
 * A Miniserver's rooms coming in, shown by device: the wait, and the arrival.
 *
 * One way to wait for a Miniserver, wherever the player does: in configure (`Configure`) and in a
 * new server's first run (`FirstRun`). The AudioServer's row stands as it will, its outputs empty
 * where its rooms will be, with what to do in Loxone Config under it. When the rooms are all there
 * the wait is left in one movement: each output flies into the room that came to it (`--vt-out`,
 * `arrive` in `app.css`), and every device's row says how many it received.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { ApiZoneState } from '@/api/types';
import { swap } from '@/art/movement';
import { t as translate, useT } from '@/i18n';

/** How many rooms an AudioServer has outputs for, once its stereo outputs are separated, and an extension. */
export const SERVER_OUTPUTS = 4;
export const EXTENSION_OUTPUTS = 2;

/** How long a pairing may take before the page says why it may not come. */
const SLOW_PAIRING_S = 45;

/** A serial as Loxone Config shows it: the MAC address, in pairs. */
export function serialWords(serial: string): string {
  return serial.match(/.{2}/g)?.join(':') ?? serial;
}

export function roomCount(count: number): string {
  return translate('arrival.rooms', { count });
}

/** The AudioServer's output a room stands on, which the wait showed empty; none on an extension. */
export function outputSlot(extension: boolean, index: number): number | undefined {
  return !extension && index < SERVER_OUTPUTS ? index : undefined;
}

/**
 * The wait, held until the rooms are all there and then left in one movement. `received`: they came
 * in while this was open, which the page says for as long as it stays.
 */
export function useArrival(awaiting: boolean): { waiting: boolean; received: boolean } {
  const [held, setHeld] = useState(awaiting);
  const [received, setReceived] = useState(false);
  useEffect(() => {
    if (awaiting) setHeld(true);
    else if (held)
      swap(() => {
        setHeld(false);
        setReceived(true);
      }, 'arrive');
  }, [awaiting, held]);
  return { waiting: awaiting || held, received };
}

/** After a while without a pairing, the page says why it may not come. */
export function useSlowPairing(awaiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!awaiting) return undefined;
    const timer = window.setTimeout(() => setSlow(true), SLOW_PAIRING_S * 1000);
    return () => window.clearTimeout(timer);
  }, [awaiting]);
  return slow;
}

/** Waiting, or come in: the light before the words, breathing while it waits, still once it is done. */
function Listening({ done, children }: { done?: boolean; children: ReactNode }) {
  return (
    <span className="cx-home-lbl mono cx-cfg-listening" data-done={done || undefined} role="status">
      <i aria-hidden="true" />
      {children}
    </span>
  );
}

/**
 * A device's head, before its rooms: its name, what it is when the name does not say, and under it how
 * its rooms stand, with anything more to do with it after them. Its serial only while it is awaited, when it is
 * what to pick in Loxone Config.
 */
function DeviceHead({
  name,
  extension,
  serial,
  rooms,
  children,
}: {
  name: string;
  extension: boolean;
  serial?: string;
  /** How many it has, and whether they just came in; null while they are awaited. */
  rooms: { count: number; received: boolean } | null;
  children?: ReactNode;
}) {
  const t = useT();
  // Said once: a device called what it is does not need telling twice, in its words or in Loxone's.
  const kind = extension ? t('arrival.extension') : 'AudioServer';
  const named = [kind, extension ? 'Extension' : 'AudioServer'].some((word) => name.toLowerCase().includes(word.toLowerCase()));
  const sr = serial ? t('arrival.serial', { serial: serialWords(serial) }) : '';
  return (
    <div className="cx-cfg-dev-head">
      <span className="cx-cfg-dev-name">{name}</span>
      {!named && (
        <span className="cx-home-lbl mono" data-dim>
          {kind}
        </span>
      )}
      <span className="cx-cfg-dev-sr">
        {rooms === null || (rooms.received && rooms.count > 0) ? (
          <>
            {rooms === null ? <Listening>{t('arrival.awaiting')}</Listening> : <Listening done>{t('arrival.received', { count: rooms.count })}</Listening>}
            {sr && (
              <span className="cx-home-lbl mono" data-dim>
                {sr}
              </span>
            )}
          </>
        ) : (
          <span className="cx-home-lbl mono" data-dim>
            {[roomCount(rooms.count), sr].filter(Boolean).join(' · ')}
          </span>
        )}
        {children}
      </span>
    </div>
  );
}

/**
 * A device's row: its head, then its rooms (`children`, as `RoomSleeve`s) and the outputs still free.
 * `actions`: what more can be done with the device, after how many it has.
 */
export function DeviceRow({
  name,
  extension,
  count,
  received,
  actions,
  children,
}: {
  name: string;
  extension: boolean;
  count: number;
  received: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const slots = extension ? EXTENSION_OUTPUTS : SERVER_OUTPUTS;
  return (
    <section className="cx-cfg-dev">
      <DeviceHead name={name} extension={extension} rooms={{ count, received }}>
        {actions}
      </DeviceHead>
      {count === 0 ? (
        <p className="cx-cfg-none">{t('arrival.noRooms')}</p>
      ) : (
        <div className="cx-cfg-dev-rooms">
          {children}
          {Array.from({ length: Math.max(0, slots - count) }, (_, index) => (
            <span className="cx-cfg-free" key={`free-${index}`} aria-hidden="true">
              <span>{t('arrival.free')}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * A room in a device's row: Home's sleeve, and beside it its name and its words (`children`). With
 * `onClick` it opens its setup; `slot` is the AudioServer's output it came to, for the movement in.
 */
export function RoomSleeve({
  zone,
  slot,
  cover,
  title,
  current,
  trouble,
  onClick,
  children,
}: {
  zone: ApiZoneState;
  slot?: number | undefined;
  cover?: string | undefined;
  title?: string;
  current?: boolean;
  trouble?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const style = {
    '--vt-cov': `cx-room-${zone.id}`,
    '--vt-name': `cx-room-name-${zone.id}`,
    ...(slot === undefined ? null : { '--vt-out': `cx-out-${slot}` }),
  } as CSSProperties;
  const inner = (
    <>
      <span className="cx-home-room-cov" style={cover ? { backgroundImage: cover } : undefined} aria-hidden="true" />
      <span className="cx-cfg-words">
        <span className="cx-home-room-name mono">
          <span>{zone.name}</span>
        </span>
        {children}
      </span>
    </>
  );
  const marks = { 'data-current': current || undefined, 'data-trouble': trouble || undefined };
  return onClick ? (
    <button type="button" className="cx-home-room cx-cfg-room" {...marks} onClick={onClick} title={title} style={style}>
      {inner}
    </button>
  ) : (
    <span className="cx-home-room cx-cfg-room" {...marks} style={style}>
      {inner}
    </span>
  );
}

/**
 * The AudioServer waiting: its row as it will be, the outputs empty where its rooms will stand. Two
 * it always has; three and four only once they are separated in Loxone Config.
 */
export function AwaitingRow({ serial }: { serial: string }) {
  const t = useT();
  return (
    <section className="cx-cfg-dev">
      <DeviceHead name="AudioServer" extension={false} serial={serial} rooms={null} />
      <div className="cx-cfg-dev-rooms" data-await>
        {Array.from({ length: SERVER_OUTPUTS }, (_, index) => (
          <span className="cx-cfg-await" key={index} data-maybe={index >= 2 || undefined} aria-hidden="true">
            <i style={{ '--vt-out': `cx-out-${index}` } as CSSProperties} />
            <span className="cx-home-room-name mono">
              <span>{t('arrival.output', { n: index + 1 })}</span>
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}

/** What to do in Loxone Config to pair the server, the serial to pick said in its step. */
export function PairSteps({ serial }: { serial: string }) {
  const t = useT();
  const pair = <em>{t('arrival.steps.pairDevice')}</em>;
  return (
    <ol className="cx-first-steps">
      <li>
        <span>{t.rich('arrival.steps.search', { audio: <em>{t('arrival.steps.audio')}</em>, search: <em>{t('arrival.steps.audioserverSearch')}</em> })}</span>
      </li>
      <li>
        <span>{serial ? t.rich('arrival.steps.pickSerial', { serial: <em>{serialWords(serial)}</em>, pair }) : t.rich('arrival.steps.pickServer', { pair })}</span>
      </li>
      <li>
        <span>{t.rich('arrival.steps.separate', { separate: <em>{t('arrival.steps.separateStereo')}</em> })}</span>
      </li>
      <li>
        <span>{t('arrival.steps.save')}</span>
      </li>
    </ol>
  );
}

/** The steps under the AudioServer's row in configure, and after a while why it may not come. */
export function WaitSteps({ serial, slow }: { serial: string; slow: boolean }) {
  const t = useT();
  return (
    <section className="cx-cfg-dev cx-cfg-wait">
      <div className="cx-cfg-wait-steps">
        <PairSteps serial={serial} />
        {slow && <p className="cx-first-foot">{t('arrival.notFound')}</p>}
      </div>
    </section>
  );
}
