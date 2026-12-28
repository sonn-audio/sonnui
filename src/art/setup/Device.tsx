/**
 * The Sonn Client playing a room, as a device: opened from the room's Speaker tab, where everything
 * it does for the room is set.
 *
 * What is the box's own and not the room's: its name, what it says about itself (model, system,
 * address, version, how long it has been up), the software on it, its log on request, and letting
 * it go. As the admin UI had it, a Sonn Client is reached through the room it plays, not a list.
 */
import { useEffect, useState } from 'react';
import { ApiError, type SonnDevice, type SonnLog } from '@/api/client';
import { copy, refused } from '@/art/FirstMusic';
import { Act, Acts, Field, Lbl, PageHead, Row, Said, useChange } from '@/art/setup/parts';
import type { SetupProps } from '@/art/setup/RoomSetup';
import { controllerFor, deviceLabel, deviceOfPlayer, outputOf, roomsOfDevice, sendspinClientOf } from '@/art/setup/room';
import { useApi } from '@/state/ServerContext';
import { t as translate, useT } from '@/i18n';

/** The log is asked for on one poll of the device and comes on a later one: read it again until then. */
const LOG_WAIT_MS = 1500;
const LOG_WAIT_TRIES = 12;

function when(at: string | null | undefined): string | null {
  if (!at) return null;
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}

function upFor(seconds: number | undefined): string | null {
  if (typeof seconds !== 'number') return null;
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return translate('device.days', { count: Math.round(hours / 24) });
}

/** Most systems name their architecture already; only added when it is not. */
function systemOf(device: SonnDevice): string | null {
  const os = device.registration?.os;
  const arch = device.registration?.arch;
  return [os, arch && !os?.includes(arch) ? arch : null].filter(Boolean).join(' · ') || null;
}

export function DevicePage(props: SetupProps & { back: () => void }) {
  const { room, devices, back } = props;
  const t = useT();
  const device = deviceOfPlayer(devices, sendspinClientOf(outputOf(room)));
  if (!device) {
    return (
      <div className="cx-set">
        <PageHead title="Sonn Client" back={back} lead={t('device.none', { room: room.name })} />
      </div>
    );
  }
  return <Device {...props} device={device} />;
}

function Device(props: SetupProps & { back: () => void; device: SonnDevice }) {
  const { device, room, back, reloadDevices } = props;
  const api = useApi();
  const t = useT();
  const { said, run } = useChange();
  const registration = device.registration;
  const software = device.status?.components ?? registration?.components ?? [];
  const facts: Array<['model' | 'system' | 'address' | 'version' | 'upFor' | 'lastHeard', string | null | undefined]> = [
    ['model', registration?.model ?? device.config?.model],
    ['system', systemOf(device)],
    ['address', [registration?.ip, registration?.mac].filter(Boolean).join(' · ') || null],
    ['version', device.status?.version ?? registration?.version ?? device.config?.version],
    ['upFor', device.online ? upFor(device.status?.uptime_s) : null],
    ['lastHeard', when(device.statusReceivedAt) ?? (device.online ? null : t('device.never'))],
  ];

  return (
    <div className="cx-set">
      <PageHead title={deviceLabel(device)} back={back} backTo={room.name} lead={t('device.lead')} />
      <Field
        name={t('device.name')}
        note={t('device.nameNote')}
        value={device.config?.name ?? ''}
        placeholder={registration?.hostname ?? ''}
        onSave={(name) => void run('name', async () => {
          await api.saveSonnClient(device.deviceId, { name });
          await reloadDevices();
        })}
      />
      <Said text={said?.text} />
      <Lbl>{device.online ? t('device.online') : t('device.offline')}</Lbl>
      {facts.map(([fact, value]) => (value ? <Row key={fact} name={t(`device.facts.${fact}`)} note={value} on /> : null))}
      <IdRow id={device.deviceId} />
      {software.length > 0 && (
        <>
          <Lbl>{t('device.software')}</Lbl>
          {software.map((part) => (
            <Row key={part.name} name={part.name ?? '—'} note={[part.version, part.state].filter(Boolean).join(' · ')} on={part.state === 'running' || part.state === 'installed'} />
          ))}
        </>
      )}
      <Log device={device} />
      <Forget {...props} />
    </div>
  );
}

function IdRow({ id }: { id: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Row
      name={t('device.id')}
      note={id}
      on
      act={
        <Act onClick={() => void copy(id).then((ok) => setCopied(ok))}>{copied ? t('device.copied') : t('device.copy')}</Act>
      }
    />
  );
}

/**
 * The device's own last words, on request. Asking rides its next poll and the lines come on the one
 * after, so the page asks, then reads until something newer comes; a device that does not poll has
 * nothing to say, and the page says so rather than waiting on.
 */
function Log({ device }: { device: SonnDevice }) {
  const api = useApi();
  const t = useT();
  const [log, setLog] = useState<SonnLog | null>(null);
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  /* What it already sent, so a log asked for a minute ago is there without asking again. */
  useEffect(() => {
    let live = true;
    void api
      .sonnClientLog(device.deviceId)
      .then((next) => {
        if (live) setLog(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, device.deviceId]);

  const ask = async (): Promise<void> => {
    setAsking(true);
    setSaid(null);
    setCopied(false);
    const before = log?.receivedAt ?? null;
    try {
      await api.sonnCommand(device.deviceId, 'send_logs');
      for (let tried = 0; tried < LOG_WAIT_TRIES; tried += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, LOG_WAIT_MS));
        const next = await api.sonnClientLog(device.deviceId);
        if (next.receivedAt && next.receivedAt !== before) {
          setLog(next);
          return;
        }
      }
      setSaid(device.online ? t('device.logNotSent') : t('device.logOffline'));
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setAsking(false);
    }
  };

  const lines = log?.lines ?? [];
  return (
    <>
      <Lbl>{t('device.log')}</Lbl>
      <Row
        name={t('device.itsLog')}
        note={log?.receivedAt ? t('device.taken', { when: String(when(log.receivedAt)) }) : t('device.notAsked')}
        on
        act={
          <Acts>
            {lines.length > 0 && <Act onClick={() => void copy(lines.join('\n')).then((ok) => setCopied(ok))}>{copied ? t('device.copied') : t('device.copy')}</Act>}
            <Act onClick={() => void ask()} busy={asking}>
              {log?.receivedAt ? t('device.again') : t('device.askForIt')}
            </Act>
          </Acts>
        }
      >
        {said ? <Said text={said} /> : null}
      </Row>
      {lines.length > 0 && <pre className="cx-sx-log">{lines.join('\n')}</pre>}
    </>
  );
}

/**
 * Letting the box go: the server forgets it, and it comes back as new when it reports in again.
 * The room loses its speaker first; the server refuses while another room or a line-in still
 * plays through it.
 */
function Forget(props: SetupProps & { back: () => void; device: SonnDevice }) {
  const { device, room, config, save, reload, reloadDevices, back } = props;
  const api = useApi();
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [going, setGoing] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const others = roomsOfDevice(device, config.zones ?? [], room.id);

  const forget = async (): Promise<void> => {
    setGoing(true);
    setSaid(null);
    try {
      await save({ output: null, state: { ...(room.state ?? {}), controller: controllerFor(null, room.state?.controller ?? 'internal') } });
      await api.forgetSonnClient(device.deviceId);
      await reloadDevices();
      await reload();
      back();
    } catch (err) {
      setSaid(err instanceof ApiError && err.code === 'device-in-use' ? t('device.inUse') : refused(err));
      setGoing(false);
    }
  };

  return (
    <>
      <Lbl>{t('device.forgetLabel')}</Lbl>
      <Row
        name={t('device.forgetName')}
        note={asking ? t('device.forgetAsk', { room: room.name }) : t('device.forgetNote')}
        act={
          asking ? (
            <Acts>
              <Act onClick={() => void forget()} busy={going} disabled={others.length > 0}>
                {t('device.forget')}
              </Act>
              <Act onClick={() => setAsking(false)}>{t('device.keep')}</Act>
            </Acts>
          ) : (
            <Act onClick={() => setAsking(true)}>{t('device.forget')}</Act>
          )
        }
      >
        {others.length > 0 && asking ? <Said text={t('device.alsoPlays', { rooms: others.map((other) => other.name).join(', ') })} /> : said ? <Said text={said} /> : null}
      </Row>
    </>
  );
}
