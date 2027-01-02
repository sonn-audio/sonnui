/**
 * The server, as a place: an admin's, beside Home and Music.
 *
 * An overview, and nothing on it is worked: one line for each subject, the subject first and after it,
 * in the same columns and the same form, how each part of it stands. A press opens the subject in the
 * panel beside it, where it is changed. It reads as the rooms do where they are set up (`Configure`):
 * the server's upkeep, its smart home, the ways in for apps and devices, who can sign in, and how it
 * plays.
 *
 * The line calls it Setup. The rooms are set up on a page of its own behind it (`Configure`), and where the
 * music comes from on Music, where the sources are (`SourcesSetup`); there is a way to both from here.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { homeSupplies, type AccessWays, type Account, type HomeAssistantStatus, type MqttStatus, type RoomsConfig, type ServerConfig, type ServerInfo } from '@/api/client';
import { OWN, SERVICES, WAYS, copy, refused, sourcesIn, type Way } from '@/art/FirstMusic';
import { ForwardGlyph } from '@/art/glyphs';
import { HomeAssistantPanel } from '@/art/HomeAssistantPanel';
import { MqttPanel } from '@/art/Mqtt';
import { roomTrouble } from '@/art/setup/Configure';
import { homeAssistantRefusal, useHomeAssistantPlayers } from '@/art/setup/HomeAssistant';
import { homeAssistantReturn, homeAssistantReturned } from '@/state/homeAssistantReturn';
import { LogPanel } from '@/art/Log';
import { Btn, Group, SettingsPanel } from '@/art/settings/Panel';
import { Act, Acts, Field, Row, Said, Toggle, numberOf, useChange } from '@/art/setup/parts';
import { AlertsDialog, voiceWord } from '@/art/Alerts';
import { UpdatesDialog, readyNames, updatesWord, useServerUpdates, useUpdateCount, versionWords } from '@/art/Updates';
import { locale, t, useT } from '@/i18n';
import { useApi, useServer } from '@/state/ServerContext';
import { useSession } from '@/state/SessionContext';

/** How long the log is looked back over for how many warnings it has. */
const LOG_HOUR_MS = 60 * 60_000;

/** How long it has run, in the largest unit that says it. */
function upSpan(seconds: number): { unit: 'minutes' | 'hours' | 'days'; count: number } {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return { unit: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { unit: 'hours', count: hours };
  return { unit: 'days', count: Math.floor(hours / 24) };
}

/** A word written for inside a line, where it stands alone. */
function sentence(words: string): string {
  return words.charAt(0).toLocaleUpperCase(locale()) + words.slice(1);
}

/** What is open beside the page. */
type Open = 'listening' | 'updates' | 'log' | 'backup' | 'restart' | 'mqtt' | 'homeassistant' | Way | 'accounts' | 'between' | 'alerts';

/** A subject's line: its name, small, with what it is for, and its parts after it. */
function Subject({ name, say, children }: { name: string; say: string; children: ReactNode }) {
  return (
    <section className="cx-cfg-dev">
      <div className="cx-server-subject">
        <h2 className="cx-home-lbl mono">{name}</h2>
        <p>{say}</p>
      </div>
      <ul className="cx-cfg-dev-rooms cx-server-parts">{children}</ul>
    </section>
  );
}

/**
 * One part of a subject: its name, which is what is looked for, and how it stands. The arrow says it
 * opens, and it is lit while it is. One that asks for something (`asks`) has its standing lit too.
 */
function Part({ name, stands, off, asks, title, opened, onOpen }: { name: string; stands: string | null; off?: boolean; asks?: boolean; title?: string | undefined; opened?: boolean; onOpen: (() => void) | undefined }) {
  const inner = (
    <>
      <b>
        {name}
        {onOpen && <ForwardGlyph size={11} />}
      </b>
      <i>{stands ?? '\u00a0'}</i>
    </>
  );
  const marks = { className: 'cx-server-part', title, 'data-off': off || undefined, 'data-asks': asks || undefined, 'data-open': opened || undefined };
  return (
    <li>
      {onOpen ? (
        <button type="button" {...marks} onClick={onOpen}>
          {inner}
        </button>
      ) : (
        <div {...marks}>{inner}</div>
      )}
    </li>
  );
}

export function ServerPlace({ onHeard, onRooms, onSources }: { onHeard: () => void; /** To the rooms' setup, where Loxone is paired and left too; a phone has none. */ onRooms?: (() => void) | undefined; /** To the sources' setup, on Music. */ onSources: () => void }) {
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
  const { zones, synced } = useServer();
  const silent = zones.filter((zone) => roomTrouble(zone) !== null).length;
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
  const running = up && t('server.standing.running', { time: t(`server.up.${up.unit}`, { count: up.count }) });
  const loxone = info?.paired === true || info?.loxoneEnabled === true;
  const fade = config?.system?.audioserver?.crossfadeSec ?? 0;
  const gapless = config?.system?.audioserver?.gapless !== false;

  /* The same configuration, read here for its rooms and there for its sources. */
  const ins = config && sourcesIn(config as ServerConfig);
  const sources = ins && [...SERVICES, ...OWN].filter(({ id }) => ins[id] !== undefined).map(({ name }) => name);

  const facts = [info?.version ? versionWords(info.version) : null, info?.version ? runsAs(info) : null, config?.system?.audioserver?.ip].filter(Boolean).join(' · ');
  const list = (words: string[]): string => new Intl.ListFormat(locale()).format(words);

  return (
    <div className="cx-home cx-server">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <h1 className="cx-home-greet" title={t('server.nameTitle')}>
            {info?.name || '\u00a0'}
          </h1>
          <p className="cx-server-facts">{facts || '\u00a0'}</p>
          {waiting > 0 && <p className="cx-cfg-lead">{t('server.ready', { count: waiting, what: new Intl.ListFormat(locale()).format(readyNames(updates)) })}</p>}
        </div>
        {waiting > 0 && (
          <Btn go onClick={() => setOpen('updates')}>
            {t('server.seeUpdates', { count: waiting })}
          </Btn>
        )}
      </header>

      <div className="cx-cfg-house">
        <Subject name={t('server.subjects.upkeep')} say={t('server.subjects.say.upkeep')}>
          <Part name={t('updates.title')} stands={!info ? null : updates.found || updates.checking ? sentence(updatesWord(updates)) : t('updates.notChecked')} asks={waiting > 0} {...opens('updates')} />
          <Part name={t('log.title')} stands={problems === null ? null : problems === 0 ? t('server.standing.fine') : t('server.standing.warnings', { count: problems })} asks={problems !== null && problems > 0} {...opens('log')} />
          <Part name={t('server.restart.name')} stands={running} {...opens('restart')} />
          <Part name={t('server.backup.name')} stands={t('server.backup.stands')} {...opens('backup')} />
        </Subject>

        <Subject name={t('server.subjects.home')} say={t('server.subjects.say.home')}>
          <Part
            name="Loxone"
            stands={
              !info
                ? null
                : info.paired
                  ? `${t('server.standing.paired')} · ${t('server.standing.rooms', { count: info.zones ?? 0 })}`
                  : t(info.loxoneEnabled ? 'server.standing.waiting' : 'server.standing.notUsed')
            }
            off={info !== null && !loxone}
            asks={info?.loxoneEnabled === true && info.paired !== true}
            title={info?.miniserverIp || undefined}
            onOpen={onRooms}
          />
          {home && (
            <Part
              name="Home Assistant"
              stands={
                !home.enabled
                  ? t('server.off')
                  : homeWaits && home.connected
                    ? sentence(t(`homeAssistant.players.waiting.${homeWaits}`))
                    : [t(home.connected ? 'server.mqtt.connected' : 'server.mqtt.notConnected'), home.name].filter(Boolean).join(' · ')
              }
              off={!home.enabled}
              asks={home.enabled && (!home.connected || homeWaits !== null)}
              title={home.url?.replace(/^https?:\/\//, '')}
              {...opens('homeassistant')}
            />
          )}
          {mqtt && (
            <Part
              name="MQTT"
              stands={!mqtt.enabled ? t('server.off') : mqtt.connected ? t('server.mqtt.connected') : (mqtt.lastError ?? t('server.mqtt.notConnected'))}
              off={!mqtt.enabled}
              asks={mqtt.enabled && !mqtt.connected}
              title={mqtt.enabled ? (mqtt.host ?? undefined) : undefined}
              {...opens('mqtt')}
            />
          )}
        </Subject>

        <Subject name={t('server.subjects.playing')} say={t('server.subjects.say.playing')}>
          {onRooms && (
            <Part
              name={t('server.roomConfig')}
              stands={
                !synced
                  ? null
                  : zones.length === 0
                    ? t('server.standing.noRooms')
                    : [t('server.standing.rooms', { count: zones.length }), silent > 0 ? t('server.standing.silent', { count: silent }) : null].filter(Boolean).join(' · ')
              }
              asks={silent > 0}
              onOpen={onRooms}
            />
          )}
          <Part name={t('server.sources')} stands={sources && (sources.length > 0 ? list(sources) : t('server.standing.noSources'))} onOpen={onSources} />
          <Part name={t('server.playing.title')} stands={!config ? null : fade > 0 ? t('server.playing.fades', { seconds: fade }) : t(gapless ? 'server.on' : 'server.off')} off={config !== null && fade === 0 && !gapless} {...opens('between')} />
          <Part name={t('alerts.title')} stands={config && voiceWord(config.content?.tts)} {...opens('alerts')} />
          {kept !== null && <Part name={t('server.listening.title')} stands={t(kept ? 'server.listening.kept' : 'server.listening.notKept')} off={!kept} {...opens('listening')} />}
        </Subject>

        {/* Each by its own name: who has the app or the television looks for that name. */}
        <Subject name={t('server.subjects.ways')} say={t('server.subjects.say.ways')}>
          {WAYS.filter(({ way }) => !ways || ways[way]).map(({ way, name }) => {
            const on = ways?.[way]?.on === true;
            return <Part key={way} name={name} stands={ways && `${t(on ? 'server.on' : 'server.off')} · ${t(`server.ways.for.${way}`)}`} off={ways !== null && !on} {...opens(way)} />;
          })}
        </Subject>

        <Subject name={t('server.subjects.people')} say={t('server.subjects.say.people')}>
          <Part
            name={t('server.subjects.accounts')}
            stands={accounts && list([...accounts.map((account) => account.username), ...(loxone ? [t('server.accounts.loxoneUsers')] : [])])}
            {...opens('accounts')}
          />
        </Subject>
      </div>

      <UpdatesDialog open={open === 'updates'} onClose={close} info={info} updates={updates} readInfo={readInfo} />
      <LogPanel open={open === 'log'} onClose={close} foot={<BugReport info={info} config={config} />} />
      <SettingsPanel open={open === 'restart'} onClose={close} label={t('server.restart.name')} title={t('server.restart.name')} sub={running ?? undefined}>
        <Restart readInfo={readInfo} />
      </SettingsPanel>
      <SettingsPanel open={open === 'backup'} onClose={close} label={t('server.backup.name')} title={t('server.backup.name')} sub={t('server.backup.note')}>
        <Backup />
      </SettingsPanel>
      <HomeAssistantPanel open={open === 'homeassistant'} onClose={close} refused={back?.code ? homeAssistantRefusal(back.code) : null} changed={setHome} />
      <MqttPanel open={open === 'mqtt'} onClose={close} changed={setMqtt} />
      {WAYS.map(({ way, name, say }) => (
        <SettingsPanel key={way} open={open === way} onClose={close} label={name} title={name}>
          <WayIn way={way} name={name} say={say} ways={ways} setWays={setWays} />
        </SettingsPanel>
      ))}
      <SettingsPanel open={open === 'accounts'} onClose={close} label={t('server.subjects.accounts')} title={t('server.subjects.accounts')} sub={t('server.accounts.sub')}>
        <Accounts loxone={loxone} accounts={accounts} load={readAccounts} />
      </SettingsPanel>
      <SettingsPanel open={open === 'between'} onClose={close} label={t('server.playing.title')} title={t('server.playing.title')} sub={t('server.playing.sub')}>
        <Playing config={config} readConfig={readConfig} />
      </SettingsPanel>
      <SettingsPanel open={open === 'listening'} onClose={close} label={t('server.listening.title')} title={t('server.listening.title')} sub={t('server.listening.sub')}>
        <Listening kept={kept} setKept={setKept} onHeard={onHeard} />
      </SettingsPanel>
      <AlertsDialog open={open === 'alerts'} onClose={close} tts={config?.content?.tts} saved={readConfig} />
    </div>
  );
}

// --- the ways in -------------------------------------------------------------

/** One way apps or devices reach Sonn: what it is for, its switch, and what to give them. */
function WayIn({ way, name, say, ways, setWays }: { way: Way; name: string; say: string; ways: AccessWays | null; setWays: (ways: AccessWays) => void }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [copied, setCopied] = useState<boolean | null>(null);
  const state = ways?.[way] ?? undefined;
  const on = state?.on === true;
  const flip = (next: boolean): Promise<boolean> =>
    run(way, async () => {
      await api.setAccess(way, next);
      setWays(await api.accessWays());
    });
  const take = async (url: string): Promise<void> => {
    setCopied(await copy(url));
    window.setTimeout(() => setCopied(null), 2000);
  };
  return (
    <>
      <p className="cx-set-say">{say}</p>
      <Group>
        <Row name={t(on ? 'server.on' : 'server.off')} on={on} act={<Toggle on={on} onChange={(next) => void flip(next)} busy={busy !== null} disabled={!state} title={t(on ? 'server.turnOff' : 'server.turnOn', { name })} />}>
          <Said text={said?.text} />
        </Row>
        {on && state && ('url' in state ? (
          <Row name={t('server.ways.address')} note={<code className="cx-server-address">{state.url.replace(/^https?:\/\//, '')}</code>} act={<Act onClick={() => void take(state.url)}>{t(copied ? 'server.diagnostics.copied' : 'server.diagnostics.copy')}</Act>}>
            {copied === false && <Said text={t('server.diagnostics.notCopied')} />}
          </Row>
        ) : (
          <Row name={t('server.ways.listed')} value={state.name ?? 'Sonn'} />
        ))}
      </Group>
    </>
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
      <Row
        name={t('server.playing.gaplessName')}
        note={t(fade > 0 ? 'server.playing.gaplessFade' : 'server.playing.gaplessNote')}
        act={<Toggle on={gapless} busy={busy === 'gapless'} disabled={!config || busy !== null} onChange={(next) => void change('gapless', () => api.setPlayback({ gapless: next }))} title={t(gapless ? 'server.turnOff' : 'server.turnOn', { name: t('server.playing.gaplessName') })} />}
      />
      <Field name={t('server.playing.fade')} type="number" value={String(fade)} placeholder="0" note={t('server.playing.fadeNote')} onSave={saveFade} />
      <Said text={wrong ?? said?.text} />
      {/* How a fade works and what it does to the sound: it is the one choice here that changes the samples. */}
      {(['fadeHow', 'fadeCost', 'fadeAdvice'] as const).map((part) => (
        <p className="cx-sx-note" key={part}>
          {t(`server.playing.${part}`)}
        </p>
      ))}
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

/** Starting the engine again. What it does stands over the button, since what plays stops for a moment. */
function Restart({ readInfo }: { readInfo: () => Promise<ServerInfo | null> }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [done, setDone] = useState(false);
  const go = async (): Promise<void> => {
    setDone(false);
    if (await run('restart', () => api.reinitialize())) {
      setDone(true);
      await readInfo();
    }
  };
  return (
    <div className="cx-sx-ask" role="status">
      <p className="cx-set-say">{t(busy ? 'server.restart.restarting' : done ? 'server.restart.restarted' : 'server.restart.ask')}</p>
      {!done && (
        <Btn go onClick={() => void go()} busy={busy === 'restart'}>
          {t('server.restart.now')}
        </Btn>
      )}
      <Said text={said?.text} />
    </div>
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

/** What goes with a bug report besides the log it stands under. */
function BugReport({ info, config }: { info: ServerInfo | null; config: RoomsConfig | null }) {
  const t = useT();
  const [copied, setCopied] = useState<boolean | null>(null);
  const take = async (): Promise<void> => {
    setCopied(await copy(diagnostics(info, config)));
    window.setTimeout(() => setCopied(null), 2000);
  };
  return (
    <Row
      name={t('server.diagnostics.name')}
      note={t(copied === false ? 'server.diagnostics.notCopied' : 'server.diagnostics.note')}
      act={
        <Act onClick={() => void take()} disabled={!info}>
          {t(copied ? 'server.diagnostics.copied' : 'server.diagnostics.copy')}
        </Act>
      }
    />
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
