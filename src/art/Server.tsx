/**
 * The server, as a place: an admin's, beside Home and Music.
 *
 * An overview, and nothing on it is worked: one line for each subject, the subject first and after it,
 * in the same columns and the same form, how each part of it stands. A press opens the subject in the
 * panel beside it, where it is changed. It reads as the rooms do where they are set up (`Configure`):
 * the server's upkeep, its smart home, the ways in for apps and devices, who can sign in, and how it
 * plays.
 *
 * The rooms are set up on Home, where they are (`Configure`), and where the music comes from on
 * Music, where the sources are (`SourcesSetup`).
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { homeSupplies, type AccessWays, type Account, type HomeAssistantStatus, type MqttStatus, type RoomsConfig, type ServerInfo } from '@/api/client';
import { WAYS, copy, refused, type Way } from '@/art/FirstMusic';
import { HomeAssistantPanel } from '@/art/HomeAssistantPanel';
import { MqttPanel } from '@/art/Mqtt';
import { homeAssistantRefusal, useHomeAssistantPlayers } from '@/art/setup/HomeAssistant';
import { homeAssistantReturn, homeAssistantReturned } from '@/state/homeAssistantReturn';
import { LogPanel } from '@/art/Log';
import { Btn, Group, SettingsPanel } from '@/art/settings/Panel';
import { Act, Acts, Field, Row, Said, Toggle, numberOf, useChange } from '@/art/setup/parts';
import { AlertsDialog, voiceWord } from '@/art/Alerts';
import { UpdatesDialog, readyNames, updatesWord, useServerUpdates, useUpdateCount, versionWords } from '@/art/Updates';
import { locale, t, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';
import { useSession } from '@/state/SessionContext';

/** How long the log is looked back over for how many warnings it has. */
const LOG_HOUR_MS = 60 * 60_000;

/** A way in that is on, as its row says it: what to give an app, or what a television lists. */
function wayLine(state: NonNullable<AccessWays[Way]>): string {
  return 'url' in state ? state.url.replace(/^https?:\/\//, '') : t('server.ways.listedAs', { name: state.name ?? 'Sonn' });
}

/** How long it has run, in the largest unit that says it. */
function upSpan(seconds: number): { unit: 'minutes' | 'hours' | 'days'; count: number } {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return { unit: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { unit: 'hours', count: hours };
  return { unit: 'days', count: Math.floor(hours / 24) };
}

/** What is open beside the page. */
type Open = 'listening' | 'updates' | 'log' | 'backup' | 'self' | 'mqtt' | 'homeassistant' | 'access' | 'accounts' | 'between' | 'alerts';

/** A subject's line: its name, then how its parts stand. */
function Subject({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="cx-cfg-dev">
      <div className="cx-cfg-dev-head">
        <h2 className="cx-cfg-dev-name">{name}</h2>
      </div>
      <ul className="cx-cfg-dev-rooms cx-server-parts">{children}</ul>
    </section>
  );
}

/** One part of a subject: what it is, how it stands, and a word on it. Pressed, it opens; lit while it is. */
function Part({ label, stands, line, off, opened, onOpen }: { label: string; stands: string | null; line?: string | null | undefined; off?: boolean; opened?: boolean; onOpen?: (() => void) | undefined }) {
  const inner = (
    <>
      <span className="cx-home-lbl mono">{label}</span>
      <b>{stands ?? '\u00a0'}</b>
      <i title={line ?? undefined}>{line ?? '\u00a0'}</i>
    </>
  );
  const marks = { 'data-off': off || undefined, 'data-open': opened || undefined };
  return (
    <li>
      {onOpen ? (
        <button type="button" className="cx-server-part" {...marks} onClick={onOpen}>
          {inner}
        </button>
      ) : (
        <div className="cx-server-part" {...marks}>
          {inner}
        </div>
      )}
    </li>
  );
}

export function ServerPlace({ onHeard }: { onHeard: () => void }) {
  const api = useApi();
  const t = useT();
  /* Back from the sign-in at Home Assistant begun here: its panel is open again, with why when it did not work. */
  const [back] = useState(() => (homeAssistantReturn()?.server ? homeAssistantReturn() : null));
  useEffect(() => {
    if (back) homeAssistantReturned();
  }, [back]);
  const [open, setOpen] = useState<Open | null>(back ? 'homeassistant' : null);
  const [home, setHome] = useState<HomeAssistantStatus | null>(null);
  const { players } = useHomeAssistantPlayers(home?.enabled === true && home.connected && open !== 'homeassistant');
  /* What the rooms there still wait for. */
  const homeWaits = players && !players.working && players.step && players.step !== 'added' && players.step !== 'restarting' ? players.step : null;
  const [config, setConfig] = useState<RoomsConfig | null>(null);
  const [problems, setProblems] = useState<number | null>(null);
  const [ways, setWays] = useState<AccessWays | null>(null);
  const [mqtt, setMqtt] = useState<MqttStatus | null>(null);
  const [kept, setKept] = useState<boolean | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const { info, readInfo, updates } = useServerUpdates();
  const waiting = useUpdateCount();
  const rights = useSession()?.rights;

  const readConfig = useCallback(async (): Promise<void> => {
    try {
      setConfig(await api.roomsConfig());
    } catch {
      // The parts that read it say nothing until it comes.
    }
  }, [api]);
  const readAccounts = useCallback(async (): Promise<void> => setAccounts(await api.accounts()), [api]);
  /* Each part says how it stands once it is known; one that cannot be read stays empty, until the rights to are back. */
  useEffect(() => {
    void readInfo();
    void readConfig();
    readAccounts().catch(() => undefined);
    api.problemCount(LOG_HOUR_MS).then(setProblems, () => undefined);
    api.accessWays().then(setWays, () => undefined);
    api.mqtt().then(setMqtt, () => undefined);
    api.homeAssistant().then(setHome, () => undefined);
    api.listeningKept().then((next) => setKept(next.enabled), () => undefined);
  }, [api, readInfo, readConfig, readAccounts, rights]);

  const close = (): void => setOpen(null);
  const opens = (what: Open): { opened: boolean; onOpen: () => void } => ({ opened: open === what, onOpen: () => setOpen(what) });

  const up = info?.uptime === undefined ? null : upSpan(info.uptime);
  const loxone = info?.paired === true || info?.loxoneEnabled === true;
  /* The ways of a kind that are on, by name. */
  const through = (kind: Way[]): { stands: string | null; off: boolean } => {
    const on = WAYS.filter(({ way }) => kind.includes(way) && ways?.[way]?.on).map(({ name }) => name);
    return { stands: ways && (on.length > 0 ? on.join(', ') : t('server.off')), off: ways !== null && on.length === 0 };
  };
  const fade = config?.system?.audioserver?.crossfadeSec ?? 0;
  const gapless = config?.system?.audioserver?.gapless !== false;

  return (
    <div className="cx-home cx-server">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <h1 className="cx-home-greet" title={t('server.nameTitle')}>
            {info?.name || '\u00a0'}
          </h1>
          {waiting > 0 && <p className="cx-cfg-lead">{t('server.ready', { count: waiting, what: new Intl.ListFormat(locale()).format(readyNames(updates)) })}</p>}
        </div>
        {waiting > 0 && (
          <Btn go onClick={() => setOpen('updates')}>
            {t('server.seeUpdates', { count: waiting })}
          </Btn>
        )}
      </header>

      <div className="cx-cfg-house">
        <Subject name={t('server.subjects.upkeep')}>
          <Part label={t('server.standing.version')} stands={info ? updatesWord(updates) : null} line={info?.version ? versionWords(info.version) : undefined} {...opens('updates')} />
          <Part label={t('server.standing.log')} stands={problems === null ? null : problems === 0 ? t('server.standing.fine') : t('server.standing.warnings', { count: problems })} line={t('server.standing.lastHour')} {...opens('log')} />
          <Part label={t('server.standing.running')} stands={up && t(`server.up.${up.unit}`, { count: up.count })} line={[runsAs(info), config?.system?.audioserver?.ip].filter(Boolean).join(' · ') || undefined} {...opens('self')} />
          <Part label={t('server.backup.name')} stands={t('server.backup.stands')} line={t('server.backup.note')} {...opens('backup')} />
        </Subject>

        <Subject name={t('server.subjects.home')}>
          <Part
            label="Loxone"
            stands={!info ? null : t(info.paired ? 'server.standing.paired' : info.loxoneEnabled ? 'server.standing.waiting' : 'server.standing.notUsed')}
            off={info !== null && !loxone}
            line={
              !info
                ? undefined
                : info.paired
                  ? [t('server.standing.rooms', { count: info.zones ?? 0 }), info.miniserverIp].filter(Boolean).join(' · ')
                  : t(info.loxoneEnabled ? 'server.standing.waitingLine' : 'server.standing.notUsedLine')
            }
          />
          {home && (
            <Part
              label="Home Assistant"
              stands={t(!home.enabled ? 'server.off' : home.connected ? 'server.mqtt.connected' : 'server.mqtt.notConnected')}
              off={!home.enabled}
              line={homeWaits && home.connected ? t(`homeAssistant.players.waiting.${homeWaits}`) : home.enabled ? [home.name, home.url?.replace(/^https?:\/\//, '')].filter(Boolean).join(' · ') : t('server.standing.homeFor')}
              {...opens('homeassistant')}
            />
          )}
          {mqtt && (
            <Part
              label="MQTT"
              stands={t(!mqtt.enabled ? 'server.off' : mqtt.connected ? 'server.mqtt.connected' : 'server.mqtt.notConnected')}
              off={!mqtt.enabled}
              line={!mqtt.enabled ? t('server.mqtt.for') : mqtt.connected ? mqtt.host : (mqtt.lastError ?? mqtt.host)}
              {...opens('mqtt')}
            />
          )}
        </Subject>

        <Subject name={t('server.subjects.playing')}>
          <Part
            label={t('server.playing.between')}
            stands={!config ? null : fade > 0 ? t('server.playing.fades', { seconds: fade }) : t(gapless ? 'server.playing.gapless' : 'server.playing.shortGap')}
            line={t('server.playing.betweenFor')}
            {...opens('between')}
          />
          <Part label={t('server.playing.alerts')} stands={config && voiceWord(config.content?.tts)} line={t('server.playing.alertsFor')} {...opens('alerts')} />
          {kept !== null && <Part label={t('server.listening.name')} stands={t(kept ? 'server.listening.kept' : 'server.listening.notKept')} off={!kept} line={t('server.listening.for')} {...opens('listening')} />}
        </Subject>

        {/* Who gets in, and by what: the protocols are the answer, not four names with a switch's word each. */}
        <Subject name={t('server.subjects.access')}>
          <Part label={t('server.subjects.accounts')} stands={accounts && String(accounts.length)} line={accounts?.map((account) => account.username).join(', ')} {...opens('accounts')} />
          {loxone && <Part label={t('server.accounts.loxoneUsers')} stands={t('server.on')} line={t('server.accounts.loxoneUsersNote')} {...opens('accounts')} />}
          <Part label={t('server.ways.apps')} {...through(['subsonic', 'jellyfin'])} line={t('server.ways.appsFor')} {...opens('access')} />
          <Part label={t('server.ways.network')} {...through(['dlna', 'webdav'])} line={t('server.ways.networkFor')} {...opens('access')} />
        </Subject>
      </div>

      <UpdatesDialog open={open === 'updates'} onClose={close} info={info} updates={updates} readInfo={readInfo} />
      <LogPanel open={open === 'log'} onClose={close} />
      <SettingsPanel open={open === 'self'} onClose={close} label={t('server.self.title')} title={t('server.self.title')} sub={[runsAs(info), config?.system?.audioserver?.ip].filter(Boolean).join(' · ')}>
        <Self info={info} config={config} readInfo={readInfo} />
      </SettingsPanel>
      <SettingsPanel open={open === 'backup'} onClose={close} label={t('server.backup.name')} title={t('server.backup.name')} sub={t('server.backup.note')}>
        <Backup />
      </SettingsPanel>
      <HomeAssistantPanel open={open === 'homeassistant'} onClose={close} refused={back?.code ? homeAssistantRefusal(back.code) : null} changed={setHome} />
      <MqttPanel open={open === 'mqtt'} onClose={close} changed={setMqtt} />
      <SettingsPanel open={open === 'access'} onClose={close} label={t('server.subjects.access')} title={t('server.subjects.access')} sub={t('server.ways.sub')}>
        <Access ways={ways} setWays={setWays} />
      </SettingsPanel>
      <SettingsPanel open={open === 'accounts'} onClose={close} label={t('server.subjects.accounts')} title={t('server.subjects.accounts')} sub={t('server.accounts.sub')}>
        <Accounts loxone={loxone} accounts={accounts} load={readAccounts} />
      </SettingsPanel>
      <SettingsPanel open={open === 'between'} onClose={close} label={t('server.subjects.playing')} title={t('server.subjects.playing')} sub={t('server.playing.sub')}>
        <Playing config={config} readConfig={readConfig} />
      </SettingsPanel>
      <SettingsPanel open={open === 'listening'} onClose={close} label={t('server.listening.name')} title={t('server.listening.title')} sub={t('server.listening.sub')}>
        <Listening kept={kept} setKept={setKept} onHeard={onHeard} />
      </SettingsPanel>
      <AlertsDialog open={open === 'alerts'} onClose={close} tts={config?.content?.tts} saved={readConfig} />
    </div>
  );
}

// --- the ways in -------------------------------------------------------------

/** The ways apps and devices reach Sonn, each with what it is for, its address and its switch. */
function Access({ ways, setWays }: { ways: AccessWays | null; setWays: (ways: AccessWays) => void }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const flip = (way: Way, on: boolean): Promise<boolean> =>
    run(way, async () => {
      await api.setAccess(way, on);
      setWays(await api.accessWays());
    });
  return (
    <Group>
      {WAYS.filter(({ way }) => !ways || ways[way]).map(({ way, name, say }) => {
        const state = ways?.[way] ?? undefined;
        const on = state?.on === true;
        return (
          <Row
            key={way}
            name={name}
            note={say}
            on={on}
            act={<Toggle on={on} onChange={(next) => void flip(way, next)} busy={busy === way} disabled={!state || (busy !== null && busy !== way)} title={t(on ? 'server.turnOff' : 'server.turnOn', { name })} />}
          >
            {on && state && 'url' in state && <code className="cx-server-address">{wayLine(state)}</code>}
            {said?.what === way && <Said text={said.text} />}
          </Row>
        );
      })}
    </Group>
  );
}

// --- who can sign in ---------------------------------------------------------

function Accounts({ loxone, accounts, load }: { loxone: boolean; accounts: Account[] | null; load: () => Promise<void> }) {
  const api = useApi();
  const t = useT();
  const session = useSession();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ who: string; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    load().catch((err: unknown) => live && setSaid({ who: '', text: refused(err) }));
    return () => {
      live = false;
    };
  }, [load]);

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
    <Group>
      {(accounts ?? []).map((account) => {
        const you = account.username === me;
        const opened = open === account.username;
        const role = [t(account.admin ? 'server.accounts.admin' : 'server.accounts.listens'), account.source === 'loxone' ? t('server.accounts.fromLoxone') : null, you ? t('server.accounts.you') : null].filter(Boolean).join(' · ');
        return (
          <Row
            key={account.username}
            lead={
              <i className="cx-server-who" aria-hidden="true">
                {account.username.slice(0, 1).toUpperCase()}
              </i>
            }
            name={account.username}
            note={role}
            onOpen={() => setOpen(opened ? null : account.username)}
            expanded={opened}
          >
            {opened && (
              <OneAccount
                account={account}
                you={you}
                busy={busy !== null}
                save={(password) => void change(account.username, () => api.saveAccount({ username: account.username, password }))}
                setAdmin={(admin) => void change(account.username, () => api.saveAccount({ username: account.username, admin }))}
                remove={() => void change(account.username, () => api.removeAccount(account.username))}
              />
            )}
            <Said text={said?.who === account.username ? said.text : null} />
          </Row>
        );
      })}
      {loxone && <Row name={t('server.accounts.loxoneUsers')} note={t('server.accounts.loxoneUsersNote')} value={t('server.on')} />}
      <Row name={t('server.accounts.someone')} note={t('server.accounts.adminNote')} onOpen={() => setAdding((was) => !was)} expanded={adding}>
        {adding && <AddSomeone busy={busy === '+'} add={(username, password) => change('+', () => api.saveAccount({ username, password, admin: false }))} />}
        <Said text={said?.who === '+' ? said.text : null} />
      </Row>
      <Said text={said?.who === '' ? said.text : null} />
    </Group>
  );
}

// --- the server itself -------------------------------------------------------

/** Where the server runs, in a word: a container, a working copy and its branch, or installed. */
function runsAs(info: ServerInfo | null, installed: string = t('server.installed')): string | null {
  if (!info) return null;
  if (info.containerized) return 'Docker';
  return info.gitBranch ? `git ${info.gitBranch}` : installed;
}

/** Its configuration: kept as a file, put back from one, and cleared, under the file that would bring it back. */
function Backup() {
  const api = useApi();
  const t = useT();
  const session = useSession();
  const [clearing, setClearing] = useState(false);
  const [kept, setKept] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restored, setRestored] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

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

  return (
    <Group>
      <Row name={t('server.backup.export')} note={t('server.backup.exportNote')} act={<Act onClick={() => void backup()}>{t('server.backup.export')}</Act>}>
        {kept && <Said text={kept} />}
      </Row>
      <Row
        name={t('server.backup.restore')}
        note={t('server.backup.restoreNote')}
        act={
          <Act onClick={() => file.current?.click()} busy={restoring}>
            {t('server.backup.restore')}
          </Act>
        }
      >
        {restored && <p className="cx-set-say">{restored}</p>}
      </Row>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(event) => void restore(event.target.files?.[0])} />
      {session?.clearServer && (
        <Row
          name={t('server.clear.name')}
          note={t('server.clear.note')}
          act={
            <Act onClick={() => setClearing((now) => !now)} expanded={clearing}>
              {t(clearing ? 'server.clear.keep' : 'server.clear.clear')}
            </Act>
          }
        >
          {clearing && <Clear clear={session.clearServer} />}
        </Row>
      )}
    </Group>
  );
}

/**
 * How it plays, in every room: from one track into the next. Each saved as it is changed.
 */
function Playing({ config, readConfig }: { config: RoomsConfig | null; readConfig: () => Promise<void> }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [wrong, setWrong] = useState<string | null>(null);
  const fade = config?.system?.audioserver?.crossfadeSec ?? 0;
  const gapless = config?.system?.audioserver?.gapless !== false;

  const change = async (what: string, does: () => Promise<void>): Promise<void> => {
    if (await run(what, does)) await readConfig();
  };
  const saveFade = async (text: string): Promise<void> => {
    const seconds = text === '' ? 0 : numberOf(text);
    if (seconds === undefined || seconds < 0 || seconds > 20) {
      setWrong(t('server.playing.fadeRange'));
      return;
    }
    setWrong(null);
    await change('fade', () => api.setPlayback({ crossfadeSec: seconds }));
  };

  return (
    <Group>
      <Field name={t('server.playing.fade')} type="number" value={String(fade)} placeholder="0" note={t('server.playing.fadeNote')} onSave={saveFade} />
      <Row
        name={t('server.playing.gaplessName')}
        note={t(fade > 0 ? 'server.playing.gaplessFade' : 'server.playing.gaplessNote')}
        act={<Toggle on={gapless} busy={busy === 'gapless'} disabled={!config || busy !== null} onChange={(next) => void change('gapless', () => api.setPlayback({ gapless: next }))} title={t(gapless ? 'server.turnOff' : 'server.turnOn', { name: t('server.playing.gaplessName') })} />}
      >
        <Said text={wrong ?? said?.text} />
      </Row>
    </Group>
  );
}

/** Whether the house's listening is kept, and clearing it: asked under the row first, since it does not come back. */
function Listening({ kept, setKept, onHeard }: { kept: boolean | null; setKept: (kept: boolean) => void; onHeard: () => void }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [asking, setAsking] = useState(false);
  const [cleared, setCleared] = useState(false);
  const clear = async (): Promise<void> => {
    if (await run('clear', async () => void (await api.clearListening()))) {
      setAsking(false);
      setCleared(true);
    }
  };
  return (
    <Group>
      <Row
        name={t('server.listening.keep')}
        note={t('server.listening.keepNote')}
        act={
          <Toggle
            on={kept === true}
            busy={busy === 'keep'}
            disabled={kept === null || busy !== null}
            onChange={(next) => void run('keep', async () => setKept((await api.setListeningKept(next)).enabled))}
            title={t(kept ? 'server.turnOff' : 'server.turnOn', { name: t('server.listening.keep') })}
          />
        }
      >
        {said?.what === 'keep' && <Said text={said.text} />}
      </Row>
      <Row name={t('server.listening.see')} note={t('server.listening.seeNote')} onOpen={onHeard} />
      <Row
        name={t('server.listening.clear')}
        note={t(cleared ? 'server.listening.cleared' : 'server.listening.clearNote')}
        act={
          <Act
            onClick={() => {
              setCleared(false);
              setAsking((was) => !was);
            }}
            disabled={busy !== null}
            expanded={asking}
          >
            {t(asking ? 'server.listening.leave' : 'server.listening.clearIt')}
          </Act>
        }
      >
        {asking || said?.what === 'clear' ? (
          <>
            {asking && (
              <div className="cx-sx-ask">
                <p className="cx-set-say">{t('server.listening.ask')}</p>
                <Btn go onClick={() => void clear()} busy={busy === 'clear'}>
                  {t('server.listening.clearNow')}
                </Btn>
              </div>
            )}
            {said?.what === 'clear' && <Said text={said.text} />}
          </>
        ) : null}
      </Row>
    </Group>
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
    ['mode', info ? (info.loxoneEnabled ? 'loxone' : homeSupplies(config) ? 'home assistant' : 'standalone') : null],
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

/** The server itself: starting it again, and what to send with a bug report. */
function Self({ info, config, readInfo }: { info: ServerInfo | null; config: RoomsConfig | null; readInfo: () => Promise<ServerInfo | null> }) {
  const t = useT();
  const [copied, setCopied] = useState<boolean | null>(null);
  const take = async (): Promise<void> => {
    setCopied(await copy(diagnostics(info, config)));
    window.setTimeout(() => setCopied(null), 2000);
  };
  return (
    <Group>
      <Restart readInfo={readInfo} />
      <Row
        name={t('server.diagnostics.name')}
        note={t('server.diagnostics.note')}
        act={
          <Act onClick={() => void take()} disabled={!info}>
            {t(copied ? 'server.diagnostics.copied' : 'server.diagnostics.copy')}
          </Act>
        }
      >
        {copied === false && <Said text={t('server.diagnostics.notCopied')} />}
      </Row>
    </Group>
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

/** An account opened: a new password, and for another's what it may do and taking it out, asked once more. */
function OneAccount({ account, you, busy, save, setAdmin, remove }: { account: Account; you: boolean; busy: boolean; save: (password: string) => void; setAdmin: (admin: boolean) => void; remove: () => void }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  return (
    <div className="cx-set-under">
      <NewPassword busy={busy} save={save} />
      {!you && (
        <Acts>
          {asking ? (
            <>
              <Act onClick={remove} disabled={busy}>
                {t('server.accounts.removeNow', { name: account.username })}
              </Act>
              <Act quiet onClick={() => setAsking(false)} disabled={busy}>
                {t('server.accounts.keep')}
              </Act>
            </>
          ) : (
            <>
              <Act quiet onClick={() => setAdmin(!account.admin)} disabled={busy}>
                {t(account.admin ? 'server.accounts.listensOnly' : 'server.accounts.makeAdmin')}
              </Act>
              <Act quiet onClick={() => setAsking(true)} disabled={busy}>
                {t('server.accounts.remove')}
              </Act>
            </>
          )}
        </Acts>
      )}
    </div>
  );
}

function NewPassword({ busy, save }: { busy: boolean; save: (password: string) => void }) {
  const t = useT();
  const [password, setPassword] = useState('');
  return (
    <form
      className="cx-sx-inline"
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
