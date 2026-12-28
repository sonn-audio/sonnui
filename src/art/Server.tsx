/**
 * The server, as a place: an admin's, beside Home and Music.
 *
 * The head names the server, as apps and the network know it, with where it runs and for how long
 * above. Under it, on
 * one screen as Home is: the ways apps and devices reach Sonn, each turned on and off where it
 * stands; then, side by side, who can sign in, and this Sonn itself: its version, how its engine
 * plays, its log, a backup, a restart and what to send with a bug report.
 *
 * The rooms are set up on Home, where they are (`Configure`), and where the music comes from on
 * Music, where the sources are (`SourcesSetup`).
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { AccessWays, Account, MqttStatus, RoomsConfig, ServerInfo } from '@/api/client';
import { WAYS, copy, refused, type Way } from '@/art/FirstMusic';
import { FolderGlyph, MqttGlyph, ScreenGlyph } from '@/art/glyphs';
import { MqttPanel, mqttWord } from '@/art/Mqtt';
import { LogPanel } from '@/art/Log';
import { LanguageRow } from '@/art/Language';
import { Btn } from '@/art/settings/Panel';
import { Act, Acts, Field, Row, Said, SetupRow, Toggle, brand, numberOf, useChange } from '@/art/setup/parts';
import { AlertsDialog, voiceWord } from '@/art/Alerts';
import { UpdatesDialog, updatesWord, useUpdates } from '@/art/Updates';
import { t, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';
import { useSession } from '@/state/SessionContext';

/** How long the log is looked back over for the Log row. */
const LOG_HOUR_MS = 60 * 60_000;

/** A way in that is on, as its row says it: what to give an app, or what a television lists. */
function wayLine(state: NonNullable<AccessWays[Way]>): string {
  return 'url' in state ? state.url.replace(/^https?:\/\//, '') : t('server.ways.listedAs', { name: state.name ?? 'Sonn' });
}

const WAY_MARK: Record<Way, ReactNode> = {
  dlna: <ScreenGlyph size={22} />,
  subsonic: brand('subsonic'),
  jellyfin: brand('jellyfin'),
  webdav: <FolderGlyph size={22} />,
};

/** How long it has run, in the largest unit that says it. */
function upSpan(seconds: number): { unit: 'minutes' | 'hours' | 'days'; count: number } {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return { unit: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { unit: 'hours', count: hours };
  return { unit: 'days', count: Math.floor(hours / 24) };
}

/** How long it has run, as the head says it. */
function upFor(seconds: number): string {
  const { unit, count } = upSpan(seconds);
  return t(`server.up.${unit}`, { count });
}

/** A word at a row's right that says how a thing stands, and does nothing. */
function Word({ children }: { children: ReactNode }) {
  return <span className="cx-sx-v">{children}</span>;
}

/** A part's head: its word, and at the right the one thing to do about it. */
function Head({ word, act }: { word: string; act?: ReactNode }) {
  return (
    <div className="cx-home-sec-head">
      <span className="cx-home-lbl mono">{word}</span>
      {act}
    </div>
  );
}

export function ServerPlace() {
  const api = useApi();
  const t = useT();
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [config, setConfig] = useState<RoomsConfig | null>(null);

  const readInfo = useCallback(async (): Promise<ServerInfo | null> => {
    try {
      const found = await api.serverInfo();
      setInfo(found);
      return found;
    } catch {
      return null;
    }
  }, [api]);
  const readConfig = useCallback(async (): Promise<void> => {
    try {
      setConfig(await api.roomsConfig());
    } catch {
      // The rows that read it say nothing until it comes.
    }
  }, [api]);
  useEffect(() => {
    void readInfo();
    void readConfig();
  }, [readInfo, readConfig]);

  const where = [info?.host?.hostname, config?.system?.audioserver?.ip, info?.uptime !== undefined ? upFor(info.uptime) : null].filter(Boolean).join(' · ');
  return (
    <div className="cx-home cx-server">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-home-lbl mono">{where ? t('server.labelWhere', { where }) : t('server.label')}</span>
          <h1 className="cx-home-greet" title={t('server.nameTitle')}>
            {info?.name ? `${info.name}.` : '\u00a0'}
          </h1>
        </div>
      </header>
      <WaysIn />
      <div className="cx-server-cols">
        <Accounts loxone={info?.paired === true || info?.loxoneEnabled === true} />
        <ThisServer info={info} readInfo={readInfo} config={config} readConfig={readConfig} />
      </div>
    </div>
  );
}

// --- the ways in -------------------------------------------------------------

/** The ways apps and devices reach Sonn, each switched where it stands; why not, in its row's line. */
function WaysIn() {
  const api = useApi();
  const t = useT();
  const [ways, setWays] = useState<AccessWays | null>(null);
  const [busy, setBusy] = useState<Way | null>(null);
  const [said, setSaid] = useState<{ way: Way; text: string } | null>(null);
  const [mqtt, setMqtt] = useState<MqttStatus | null>(null);
  const [mqttOpen, setMqttOpen] = useState(false);
  const [mqttBusy, setMqttBusy] = useState(false);
  const [mqttSaid, setMqttSaid] = useState<string | null>(null);

  const read = useCallback((): void => {
    void api
      .accessWays()
      .then(setWays)
      .catch(() => undefined);
    void api
      .mqtt()
      .then(setMqtt)
      .catch(() => undefined);
  }, [api]);

  /* Switched on without a broker it could never connect: the panel opens to say where. */
  const flipMqtt = async (on: boolean): Promise<void> => {
    if (on && !mqtt?.host) {
      setMqttOpen(true);
      return;
    }
    setMqttBusy(true);
    setMqttSaid(null);
    try {
      setMqtt(await api.saveMqtt({ enabled: on }));
    } catch (err) {
      setMqttSaid(refused(err));
    } finally {
      setMqttBusy(false);
    }
  };
  useEffect(read, [read]);

  const flip = async (way: Way, on: boolean): Promise<void> => {
    setBusy(way);
    setSaid(null);
    try {
      await api.setAccess(way, on);
      setWays(await api.accessWays());
    } catch (err) {
      setSaid({ way, text: refused(err) });
    } finally {
      setBusy(null);
    }
  };

  const offered = WAYS.filter(({ way }) => !ways || ways[way]);
  return (
    <section className="cx-home-sec cx-setup-sec">
      <Head word={t('server.ways.head')} />
      <ol className="cx-setup-list">
        {offered.map(({ way, name }) => {
          const state = ways?.[way] ?? undefined;
          const on = state?.on === true;
          const line = said?.way === way ? said.text : on && state ? wayLine(state) : t(`server.ways.for.${way}`);
          const toggle = <Toggle on={on} onChange={(next) => void flip(way, next)} busy={busy === way} disabled={!state || (busy !== null && busy !== way)} title={t(on ? 'server.turnOff' : 'server.turnOn', { name })} />;
          return <SetupRow key={way} mark={WAY_MARK[way]} name={name} line={line} on={on} act={toggle} />;
        })}
        {mqtt && (
          <SetupRow
            mark={<MqttGlyph size={22} />}
            name="MQTT"
            line={mqttSaid ?? mqttWord(mqtt)}
            on={mqtt.enabled}
            onClick={() => setMqttOpen(true)}
            title={t('server.ways.setUpMqtt')}
            act={<Toggle on={mqtt.enabled} onChange={(next) => void flipMqtt(next)} busy={mqttBusy} title={t(mqtt.enabled ? 'server.turnOff' : 'server.turnOn', { name: 'MQTT' })} />}
          />
        )}
      </ol>
      <MqttPanel open={mqttOpen} onClose={() => setMqttOpen(false)} changed={setMqtt} />
    </section>
  );
}

// --- who can sign in ---------------------------------------------------------

function Accounts({ loxone }: { loxone: boolean }) {
  const api = useApi();
  const t = useT();
  const session = useSession();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ who: string; text: string } | null>(null);

  const load = (): Promise<void> => api.accounts().then(setAccounts);
  useEffect(() => {
    let live = true;
    api
      .accounts()
      .then((found) => live && setAccounts(found))
      .catch((err: unknown) => live && setSaid({ who: '', text: refused(err) }));
    return () => {
      live = false;
    };
  }, [api]);

  /* Answers whether it went, so a form empties only then. */
  const change = async (who: string, does: () => Promise<void>): Promise<boolean> => {
    setBusy(who);
    setSaid(null);
    try {
      await does();
      await load();
      setOpen(null);
      return true;
    } catch (err) {
      setSaid({ who, text: refused(err) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const me = session?.username;
  return (
    <section className="cx-home-sec cx-setup-sec" aria-busy={accounts === null || undefined}>
      <Head
        word={t('server.accounts.head')}
        act={
          <button type="button" className="cx-home-lbl mono" data-act onClick={() => setAdding((was) => !was)} aria-expanded={adding}>
            {t(adding ? 'server.accounts.cancel' : 'server.accounts.add')}
          </button>
        }
      />
      {adding && (
        <div className="cx-set-under">
          <AddSomeone busy={busy === '+'} add={(username, password) => change('+', () => api.saveAccount({ username, password, admin: false }))} />
          <Said text={said?.who === '+' ? said.text : null} />
          <p className="cx-set-say">{t('server.accounts.adminNote')}</p>
        </div>
      )}
      {(accounts ?? []).map((account) => {
        const you = account.username === me;
        const opened = open === account.username;
        const role = [t(account.admin ? 'server.accounts.admin' : 'server.accounts.listens'), account.source === 'loxone' ? t('server.accounts.fromLoxone') : null, you ? t('server.accounts.you') : null].filter(Boolean).join(' · ');
        return (
          <Row
            key={account.username}
            name={
              <>
                <i className="cx-server-who" aria-hidden="true">
                  {account.username.slice(0, 1).toUpperCase()}
                </i>
                {account.username}
              </>
            }
            note={role}
            on
            act={
              <Acts>
                <Act onClick={() => setOpen(opened ? null : account.username)} disabled={busy !== null} busy={busy === account.username} expanded={opened}>
                  {t(opened ? 'server.accounts.cancelPassword' : 'server.accounts.password')}
                </Act>
                {!you && (
                  <>
                    <Act onClick={() => void change(account.username, () => api.saveAccount({ username: account.username, admin: !account.admin }))} disabled={busy !== null}>
                      {t(account.admin ? 'server.accounts.listensOnly' : 'server.accounts.makeAdmin')}
                    </Act>
                    <Act onClick={() => void change(account.username, () => api.removeAccount(account.username))} disabled={busy !== null}>
                      {t('server.accounts.remove')}
                    </Act>
                  </>
                )}
              </Acts>
            }
          >
            {opened && <NewPassword busy={busy === account.username} save={(password) => void change(account.username, () => api.saveAccount({ username: account.username, password }))} />}
            <Said text={said?.who === account.username ? said.text : null} />
          </Row>
        );
      })}
      {loxone && <Row name={t('server.accounts.loxoneUsers')} note={t('server.accounts.loxoneUsersNote')} on act={<Word>{t('server.on')}</Word>} />}
      <Said text={said?.who === '' ? said.text : null} />
    </section>
  );
}

// --- the server itself -------------------------------------------------------

/** Where the server runs, in a word: a container, a working copy and its branch, or installed. */
function runsAs(info: ServerInfo | null, installed: string = t('server.self.installed')): string | null {
  if (!info) return null;
  if (info.containerized) return 'Docker';
  return info.gitBranch ? `git ${info.gitBranch}` : installed;
}

function ThisServer({
  info,
  readInfo,
  config,
  readConfig,
}: {
  info: ServerInfo | null;
  readInfo: () => Promise<ServerInfo | null>;
  config: RoomsConfig | null;
  readConfig: () => Promise<void>;
}) {
  const api = useApi();
  const t = useT();
  const session = useSession();
  const updates = useUpdates(info);
  const [updating, setUpdating] = useState(false);
  const [alerting, setAlerting] = useState(false);
  const [logging, setLogging] = useState(false);
  const [problems, setProblems] = useState<number | null>(null);
  const [kept, setKept] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restored, setRestored] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    api
      .problemCount(LOG_HOUR_MS)
      .then((count) => live && setProblems(count))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);

  /* The whole configuration as a file, as the admin UI has always exported it. */
  const backup = async (): Promise<void> => {
    setKept(null);
    try {
      const config = await api.serverConfig();
      const url = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `sonn-config-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setKept(refused(err));
    }
  };

  const restore = async (chosen: File | undefined): Promise<void> => {
    if (!chosen) return;
    setRestoring(true);
    setRestored(null);
    try {
      let config: unknown;
      try {
        config = JSON.parse(await chosen.text());
      } catch {
        setRestored(t('server.backup.notExported', { file: chosen.name }));
        return;
      }
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        setRestored(t('server.backup.notExported', { file: chosen.name }));
        return;
      }
      const { dropped } = await api.importConfig(config as Record<string, unknown>);
      setRestored(
        dropped.length === 0
          ? t('server.backup.restored', { file: chosen.name })
          : t('server.backup.restoredDropped', { file: chosen.name, names: dropped.join(', '), count: dropped.length }),
      );
    } catch (err) {
      setRestored(refused(err));
    } finally {
      setRestoring(false);
      if (file.current) file.current.value = '';
    }
  };

  const version = info?.version ? [info.version, info.buildChannel, runsAs(info)].filter(Boolean).join(' · ') : undefined;
  const loxone = !info
    ? undefined
    : info.paired
      ? info.miniserverIp
        ? t('server.self.loxonePairedWith', { ip: info.miniserverIp, count: info.zones ?? 0 })
        : t('server.self.loxonePaired', { count: info.zones ?? 0 })
      : info.loxoneEnabled
        ? t('server.self.loxoneWaiting')
        : t('server.self.loxoneNotUsed');

  return (
    <section className="cx-home-sec cx-setup-sec">
      <Head word={t('server.self.head')} />
      <Row
        name={t('server.self.version')}
        note={version}
        on
        act={
          <Act onClick={() => setUpdating(true)} busy={updates.checking && !updates.found} disabled={!info} expanded={updating}>
            {updatesWord(updates)}
          </Act>
        }
      />
      <UpdatesDialog open={updating} onClose={() => setUpdating(false)} info={info} updates={updates} readInfo={readInfo} />
      <LanguageRow />
      <Engine config={config} readConfig={readConfig} />
      <Row
        name={t('server.self.alerts')}
        note={config ? (config.content?.tts?.provider?.type === 'internal' || !config.content?.tts?.provider ? t('server.self.alertsBuiltIn') : t('server.self.alertsThrough', { voice: voiceWord(config.content?.tts) })) : undefined}
        on
        act={
          <Act onClick={() => setAlerting(true)} expanded={alerting} disabled={!config}>
            {t('server.open')}
          </Act>
        }
      />
      <AlertsDialog open={alerting} onClose={() => setAlerting(false)} tts={config?.content?.tts} saved={readConfig} />
      <Row name="Loxone" note={loxone} on={info?.paired === true} act={<Word>{t(info?.paired ? 'server.on' : info?.loxoneEnabled ? 'server.self.waiting' : 'server.off')}</Word>} />
      <Row
        name={t('server.self.log')}
        note={problems === null ? undefined : problems === 0 ? t('server.self.logFine') : t('server.self.logWarnings', { count: problems })}
        on
        act={<Act onClick={() => setLogging(true)}>{t('server.open')}</Act>}
      />
      <LogPanel open={logging} onClose={() => setLogging(false)} />
      <Row
        name={t('server.backup.name')}
        note={t('server.backup.note')}
        on
        act={
          <Acts>
            <Act onClick={() => void backup()}>{t('server.backup.export')}</Act>
            <Act onClick={() => file.current?.click()} busy={restoring}>
              {t('server.backup.restore')}
            </Act>
          </Acts>
        }
      >
        {kept || restored ? (
          <>
            <Said text={kept} />
            {restored && <p className="cx-set-say">{restored}</p>}
          </>
        ) : null}
      </Row>
      <Restart readInfo={readInfo} />
      <Diagnostics info={info} config={config} />
      {session?.clearServer && (
        <Row
          name={t('server.clear.name')}
          note={t('server.clear.note')}
          on={clearing}
          act={
            <Act onClick={() => setClearing((now) => !now)} expanded={clearing}>
              {t(clearing ? 'server.clear.keep' : 'server.clear.clear')}
            </Act>
          }
        >
          {clearing && <Clear clear={session.clearServer} />}
        </Row>
      )}
      {/* Last, so the rows stand together as one group. */}
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(event) => void restore(event.target.files?.[0])} />
    </section>
  );
}

/**
 * How the engine plays one track into the next, for every room, and whether rooms on different
 * speaker systems may share a group. The row says how it stands; Change opens the three under it,
 * each saved as it is changed.
 */
function Engine({ config, readConfig }: { config: RoomsConfig | null; readConfig: () => Promise<void> }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const fade = config?.system?.audioserver?.crossfadeSec ?? 0;
  const gapless = config?.system?.audioserver?.gapless !== false;
  const mixed = config?.groups?.mixedGroupEnabled === true;

  const change = async (what: string, does: () => Promise<void>): Promise<void> => {
    if (await run(what, does)) await readConfig();
  };
  const saveFade = async (text: string): Promise<void> => {
    const seconds = text === '' ? 0 : numberOf(text);
    if (seconds === undefined || seconds < 0 || seconds > 20) {
      setWrong(t('server.engine.fadeRange'));
      return;
    }
    setWrong(null);
    await change('fade', () => api.setPlayback({ crossfadeSec: seconds }));
  };

  const note = !config
    ? undefined
    : [fade > 0 ? t('server.engine.fades', { seconds: fade }) : t(gapless ? 'server.engine.gapless' : 'server.engine.shortGap'), mixed ? t('server.engine.mixed') : null].filter(Boolean).join(' · ');
  return (
    <Row
      name={t('server.engine.name')}
      note={note}
      on
      act={
        <Act onClick={() => setOpen((was) => !was)} disabled={!config} expanded={open}>
          {t(open ? 'server.engine.done' : 'server.engine.change')}
        </Act>
      }
    >
      {open && (
        <>
          <Field name={t('server.engine.fade')} type="number" value={String(fade)} placeholder="0" note={t('server.engine.fadeNote')} onSave={saveFade} />
          <Row
            name={t('server.engine.gaplessName')}
            note={t(fade > 0 ? 'server.engine.gaplessFade' : 'server.engine.gaplessNote')}
            on={gapless}
            act={<Toggle on={gapless} busy={busy === 'gapless'} disabled={busy !== null} onChange={(next) => void change('gapless', () => api.setPlayback({ gapless: next }))} title={t(gapless ? 'server.turnOff' : 'server.turnOn', { name: t('server.engine.gaplessName') })} />}
          />
          <Row
            name={t('server.engine.mixedName')}
            note={t('server.engine.mixedNote')}
            on={mixed}
            act={<Toggle on={mixed} busy={busy === 'mixed'} disabled={busy !== null} onChange={(next) => void change('mixed', () => api.setMixedGroups(next))} title={t(mixed ? 'server.turnOff' : 'server.turnOn', { name: t('server.engine.mixedName') })} />}
          />
          <Said text={wrong ?? said?.text} />
        </>
      )}
    </Row>
  );
}

/** Starting the engine again: asked under the row first, since what plays stops for a moment. */
function Restart({ readInfo }: { readInfo: () => Promise<ServerInfo | null> }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const go = async (): Promise<void> => {
    setDone(false);
    if (await run('restart', () => api.reinitialize())) {
      setAsking(false);
      setDone(true);
      await readInfo();
    }
  };
  return (
    <Row
      name={t('server.restart.name')}
      note={t(done ? 'server.restart.restarted' : 'server.restart.note')}
      on
      act={
        <Act onClick={() => setAsking((was) => !was)} disabled={busy !== null} expanded={asking}>
          {t(asking ? 'server.restart.keep' : 'server.restart.restart')}
        </Act>
      }
    >
      {asking || said ? (
        <>
          {asking && (
            <div className="cx-sx-ask">
              <p className="cx-set-say">{t(busy ? 'server.restart.restarting' : 'server.restart.ask')}</p>
              <Btn go onClick={() => void go()} busy={busy === 'restart'}>
                {t('server.restart.now')}
              </Btn>
            </div>
          )}
          <Said text={said?.text} />
        </>
      ) : null}
    </Row>
  );
}

/** How long it has run, for a bug report: in English, as the rest of the report. */
function uptimeOf(seconds: number): string {
  const { unit, count } = upSpan(seconds);
  return unit === 'minutes' ? `${count} min` : unit === 'hours' ? `${count} hour${count === 1 ? '' : 's'}` : `${count} days`;
}

/** What to send with a bug report: versions, where it runs and who it is, as text; in English, for whoever reads the report. */
function diagnostics(info: ServerInfo | null, config: RoomsConfig | null): string {
  const audioserver = config?.system?.audioserver;
  const host = info?.host;
  const lines: Array<[string, string | null | undefined]> = [
    ['mode', info ? (info.loxoneEnabled ? 'loxone' : 'standalone') : null],
    ['server', info?.name],
    ['core', info?.version ? [info.version, info.buildChannel].filter(Boolean).join(' · ') : null],
    ['sonn ui', info?.sonnUi?.installed ?? __APP_VERSION__],
    ['admin ui', info?.adminUi?.installed],
    ['speakers', info?.sonnClient?.installed],
    ['runs as', runsAs(info, 'installed')],
    ['uptime', info?.uptime !== undefined ? uptimeOf(info.uptime) : null],
    ['system', host ? [host.platform, host.arch, host.release].filter(Boolean).join(' ') + (host.node ? ` · node ${host.node}` : '') : null],
    ['host', [host?.hostname, audioserver?.ip].filter(Boolean).join(' · ')],
    ['serial', info?.serial ?? audioserver?.macId],
    ['rooms', info?.zones !== undefined ? String(info.zones) : null],
  ];
  if (info?.loxoneEnabled) {
    lines.push(['paired', info.paired ? 'yes' : 'no']);
    lines.push(['miniserver', [info.miniserverIp, info.miniserverSerial].filter(Boolean).join(' · ')]);
    lines.push(['config crc', config?.rawAudioConfig?.crc32]);
  }
  return lines
    .filter(([, value]) => value)
    .map(([key, value]) => `${`${key}:`.padEnd(12)}${value}`)
    .join('\n');
}

function Diagnostics({ info, config }: { info: ServerInfo | null; config: RoomsConfig | null }) {
  const t = useT();
  const [copied, setCopied] = useState<boolean | null>(null);
  const take = async (): Promise<void> => {
    setCopied(await copy(diagnostics(info, config)));
    window.setTimeout(() => setCopied(null), 2000);
  };
  return (
    <Row
      name={t('server.diagnostics.name')}
      note={t('server.diagnostics.note')}
      on
      act={
        <Act onClick={() => void take()} disabled={!info}>
          {t(copied ? 'server.diagnostics.copied' : 'server.diagnostics.copy')}
        </Act>
      }
    >
      {copied === false ? <Said text={t('server.diagnostics.notCopied')} /> : null}
    </Row>
  );
}

/**
 * Starting the server over. Seldom wanted and not to be undone, so it asks twice: the row opens what
 * goes, and the account's password under it is the yes. Nothing is coloured for it; the words say
 * what it does. Cleared, the player starts again at a new server's welcome (`Root`).
 */
function Clear({ clear }: { clear: (password: string) => Promise<string | null> }) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setSaid(null);
    const no = await clear(password);
    // Cleared, the player starts again and this goes with it.
    if (no) {
      setSaid(no);
      setBusy(false);
      setPassword('');
    }
  };
  return (
    <form className="cx-sx-form" onSubmit={(event) => void send(event)} data-busy={busy || undefined}>
      {busy ? (
        <span className="cx-first-say cx-first-wait" role="status">
          <i aria-hidden="true" />
          {t('server.clear.clearing')}
        </span>
      ) : (
        <span className="cx-set-say">{t('server.clear.what')}</span>
      )}
      <input
        className="cx-sx-input"
        type="password"
        aria-label={t('server.clear.passwordLabel')}
        placeholder={t('server.clear.passwordPlaceholder')}
        autoComplete="current-password"
        autoFocus
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <button className="cx-sx-btn" data-go type="submit" disabled={!password || busy}>
        {t('server.clear.clear')}
      </button>
      <Said text={said} />
    </form>
  );
}

function NewPassword({ busy, save }: { busy: boolean; save: (password: string) => void }) {
  const t = useT();
  const [password, setPassword] = useState('');
  return (
    <form
      className="cx-sx-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (password) save(password);
      }}
    >
      <input
        className="cx-sx-input"
        type="password"
        aria-label={t('server.accounts.newPassword')}
        placeholder={t('server.accounts.newPasswordPlaceholder')}
        autoComplete="new-password"
        autoFocus
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <button className="cx-sx-btn" data-go type="submit" disabled={!password || busy}>
        {t('server.accounts.save')}
      </button>
    </form>
  );
}

function AddSomeone({ busy, add }: { busy: boolean; add: (username: string, password: string) => Promise<boolean> }) {
  const t = useT();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const ready = username.trim() !== '' && password !== '' && !busy;
  return (
    <form
      className="cx-sx-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void add(username.trim(), password).then((went) => {
          if (!went) return;
          setUsername('');
          setPassword('');
        });
      }}
    >
      <input
        className="cx-sx-input"
        aria-label={t('server.accounts.name')}
        placeholder={t('server.accounts.namePlaceholder')}
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        value={username}
        disabled={busy}
        onChange={(event) => setUsername(event.target.value)}
      />
      <input
        className="cx-sx-input"
        type="password"
        aria-label={t('server.accounts.passwordLabel')}
        placeholder={t('server.accounts.passwordPlaceholder')}
        autoComplete="new-password"
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <button className="cx-sx-btn" data-go type="submit" disabled={!ready}>
        {t(busy ? 'server.accounts.adding' : 'server.accounts.addButton')}
      </button>
    </form>
  );
}
