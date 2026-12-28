/**
 * Updates: what is newer, the way to it, and what runs here.
 *
 * Opened from Server, in the settings panel. First what is ready, each large by its new version, with
 * the one it takes the place of and its button; nothing ready, the version that runs, as large. Under
 * it every part with its version, and the page of all the core's versions (any can be installed,
 * newer or older). The admin UI is left out: it is the old interface, kept only as a fallback, and
 * Sonn UI took its place.
 *
 * Every update asks first, under its row, with what it does. A core that restarts itself is waited
 * for, and the page comes back on the new one.
 *
 * How many there are is known to the whole player (`UpdatesProvider`), so an admin sees it at the
 * word Server from anywhere.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CoreVersions, LatestVersions, ServerInfo } from '@/api/client';
import { bundleOffer, chooseDevBuilds, compareVersions, devBuildsChosen, isDevBuild, isPrerelease, isStepBack, lessSteady, readVersion, withoutDevBuilds } from '@/api/versions';
import { refused } from '@/art/FirstMusic';
import { Btn, Item, Lead, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { Said, Toggle } from '@/art/setup/parts';
import { locale, t, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';
import { useSession } from '@/state/SessionContext';

/** How many versions of the core the list shows before it is asked for all. */
const VERSIONS_SHOWN = 6;

/** How often the server is asked again while the page is open, so a new release shows by itself. */
const RECHECK_MS = 60_000;

/** Where each part's releases are published, for its notes. */
const REPOS = { core: 'sonn-audio/core', sonnUi: 'sonn-audio/sonnui', speakers: 'sonn-audio/sonn-client' } as const;

/** A release's notes on GitHub; a dev build is no release and has none. */
function notesOf(repo: string, version: string | null | undefined): string | null {
  if (!version || isDevBuild(version)) return null;
  return `https://github.com/${repo}/releases/tag/v${version.replace(/^v/i, '')}`;
}

/** How long a restarting core is waited for before the page leaves it to the reader. */
const RESTART_WAIT_MS = 3 * 60_000;

// --- what stands where ---------------------------------------------------------

type Component = { name: string; installed: string | null; latest: string | null; behind: boolean };

/** Every part, as the server and its release feed say it stands. */
function standing(info: ServerInfo | null, found: LatestVersions | null, devBuilds: boolean) {
  const core = info?.version ?? info?.apiVersion ?? '';
  const latest = found && (devBuilds ? found : withoutDevBuilds(found, core));
  const offered = latest?.coreOffered ?? null;
  const coreTarget = offered ?? (isPrerelease(core) ? (latest?.corePrerelease ?? null) : (latest?.core ?? null));
  const coreBehind = Boolean(core && coreTarget && compareVersions(core, coreTarget) < 0);
  const anyCore = info?.buildChannel === 'dev';
  const sonnUi = bundleOffer({
    installed: info?.sonnUi?.installed ?? null,
    core,
    release: latest?.sonnUi ?? null,
    releaseNeeds: latest?.sonnUiMinCore ?? null,
    pre: latest?.sonnUiPrerelease ?? null,
    preNeeds: latest?.sonnUiPrereleaseMinCore ?? null,
    anyCore,
  });
  const speakers = info?.sonnClient?.installed ?? null;
  const speakersTarget = latest?.sonnClient ?? null;
  const speakersBehind = Boolean(speakers && speakersTarget && compareVersions(speakers, speakersTarget) < 0);
  const names = [...new Set([...Object.keys(info?.packages ?? {}), ...Object.keys(latest?.components ?? {})])];
  const components: Component[] = names
    .map((name) => {
      const installed = info?.packages?.[name]?.installed ?? null;
      const newest = latest?.components[name] ?? null;
      return { name, installed, latest: newest, behind: Boolean(installed && newest && compareVersions(installed, newest) < 0) };
    })
    .sort((a, b) => (a.behind === b.behind ? a.name.localeCompare(b.name) : a.behind ? -1 : 1));
  const sonnUiBehind = sonnUi.behind && !sonnUi.needs && Boolean(latest?.sonnUi || latest?.sonnUiPrerelease);
  const count =
    (coreBehind ? 1 : 0) + (sonnUiBehind ? 1 : 0) + (speakersBehind ? 1 : 0) + components.filter((c) => c.behind).length;
  return {
    core,
    channel: latest?.coreChannel ?? info?.buildChannel ?? null,
    coreTarget,
    coreBehind,
    sonnUi: { ...sonnUi, behind: sonnUiBehind },
    speakers,
    speakersTarget,
    speakersBehind,
    components,
    count,
  };
}

/** The release feed as the server last read it, and the way to read it again; `active`: for an admin. */
function useUpdates(info: ServerInfo | null, active: boolean) {
  const api = useApi();
  const [found, setFound] = useState<LatestVersions | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [devBuilds, setDevBuilds] = useState<boolean | null>(devBuildsChosen);

  const check = useCallback(
    async (fresh: boolean, quiet = false): Promise<void> => {
      if (!quiet) setChecking(true);
      if (!quiet) setFailed(false);
      try {
        const answer = await api.latestVersions(fresh);
        setFound(answer.latest);
        setCheckedAt(answer.checkedAt ?? new Date().toISOString());
      } catch {
        // A quiet ask that fails keeps what was found; only one asked for says so.
        if (!quiet) setFailed(true);
      } finally {
        if (!quiet) setChecking(false);
      }
    },
    [api],
  );
  /* Asked on coming, then quietly every minute: the server keeps the release feed, so this is cheap. */
  useEffect(() => {
    if (!active) return undefined;
    void check(false);
    const every = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check(false, true);
    }, RECHECK_MS);
    return () => window.clearInterval(every);
  }, [active, check]);

  const showDev = devBuilds ?? isDevBuild(info?.version);
  const stand = useMemo(() => standing(info, found, showDev), [info, found, showDev]);
  const chooseDev = (on: boolean): void => {
    chooseDevBuilds(on);
    setDevBuilds(on);
  };
  return { found, checkedAt, checking, failed, check, showDev, chooseDev, stand };
}

type Updates = ReturnType<typeof useUpdates>;

type ServerUpdates = {
  info: ServerInfo | null;
  /** Reads the server about itself again. */
  readInfo: () => Promise<ServerInfo | null>;
  updates: Updates;
};

const UpdatesContext = createContext<ServerUpdates | null>(null);

/** What the server says of itself and what is newer, for an admin, read once for the whole player. */
export function UpdatesProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const admin = useSession()?.admin === true;
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const readInfo = useCallback(async (): Promise<ServerInfo | null> => {
    try {
      const found = await api.serverInfo();
      setInfo(found);
      return found;
    } catch {
      return null;
    }
  }, [api]);
  useEffect(() => {
    if (admin) void readInfo();
  }, [admin, readInfo]);
  const updates = useUpdates(info, admin);
  return <UpdatesContext.Provider value={{ info, readInfo, updates }}>{children}</UpdatesContext.Provider>;
}

export function useServerUpdates(): ServerUpdates {
  const found = useContext(UpdatesContext);
  if (!found) throw new Error('useServerUpdates outside UpdatesProvider');
  return found;
}

/** How many updates are ready; none until the server is known, so a part not read yet is not one. */
export function useUpdateCount(): number {
  const { info, updates } = useServerUpdates();
  return info && updates.found ? updates.stand.count : 0;
}

/** The figure at the way to the server, wherever that stands; nothing when nothing is ready. */
export function UpdateFigure() {
  const t = useT();
  const count = useUpdateCount();
  return count > 0 ? (
    <i className="cx-upd-figure mono" title={t('updates.ready', { count })}>
      {count}
    </i>
  ) : null;
}

/** What there are updates for, for the sentence that says so. */
export function readyNames({ stand }: Updates): string[] {
  const components = stand.components.filter((c) => c.behind).length;
  return [
    ...(stand.coreBehind ? [t('updates.forServer')] : []),
    ...(stand.sonnUi.behind ? ['Sonn UI'] : []),
    ...(stand.speakersBehind ? [t('updates.forSpeakers')] : []),
    ...(components > 0 ? [t('updates.forComponents', { count: components })] : []),
  ];
}

/** When a dev build was made, as it is told apart from another. */
function builtWords(built: Date): string {
  return built.toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** A version in words: its number, and for a dev build when it was made. */
export function versionWords(version: string | null | undefined): string {
  if (!version) return '—';
  const { number, built } = readVersion(version);
  return built ? `${number} · ${builtWords(built)}` : number;
}

/** What the Version row says: how many updates there are, once looked. */
export function updatesWord(updates: Updates): string {
  if (!updates.found) return t(updates.checking ? 'updates.looking' : 'updates.updates');
  const { count } = updates.stand;
  return count === 0 ? t('updates.upToDateWord') : t('updates.count', { count });
}

function ago(iso: string | null): string {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return t('updates.checked.justNow');
  if (minutes < 60) return t('updates.checked.minutes', { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 48) return t('updates.checked.hours', { count: hours });
  return t('updates.checked.days', { count: Math.round(hours / 24) });
}

/** A component without who publishes it: `node-airplay`, not `@sonn-audio/node-airplay`. */
const bareName = (name: string): string => name.replace(/^@[^/]+\//, '');

const v = (version: string | null | undefined): string => (version ? `v${version.replace(/^v/i, '')}` : '—');

// --- the dialog ----------------------------------------------------------------

/** What was done to a part: what it says, and whether the page should come back for it. */
type Done = { text: string; reload?: boolean };

export function UpdatesDialog({
  open,
  onClose,
  info,
  updates,
  readInfo,
}: {
  open: boolean;
  onClose: () => void;
  info: ServerInfo | null;
  updates: Updates;
  /** Reads the server about itself again, after a part changed. */
  readInfo: () => Promise<ServerInfo | null>;
}) {
  const api = useApi();
  const t = useT();
  const { stand, found } = updates;
  const supervised = info?.restartSupervised === true;
  /* The part whose update is being asked about, under its row; and the one being done. */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, Done>>({});
  const [said, setSaid] = useState<{ part: string; text: string } | null>(null);
  const [page, setPage] = useState<'main' | 'versions' | 'components'>('main');
  const [restarting, setRestarting] = useState<string | null>(null);

  /* A core that restarts itself: waited for, and the page comes back on it. */
  useEffect(() => {
    if (!restarting) return;
    const before = info?.version;
    const started = Date.now();
    let live = true;
    const look = async (): Promise<void> => {
      if (!live) return;
      if (Date.now() - started > RESTART_WAIT_MS) {
        setDone((was) => ({ ...was, core: { text: t('updates.takingLong'), reload: true } }));
        setRestarting(null);
        return;
      }
      try {
        const now = await api.serverInfo();
        if (now.version && now.version !== before) {
          window.location.reload();
          return;
        }
      } catch {
        /* Still away. */
      }
      window.setTimeout(() => void look(), 2000);
    };
    const first = window.setTimeout(() => void look(), 4000);
    return () => {
      live = false;
      window.clearTimeout(first);
    };
  }, [restarting, api, info?.version, t]);

  const run = async (part: string, does: () => Promise<Done>): Promise<void> => {
    setBusy(part);
    setSaid(null);
    try {
      const result = await does();
      setDone((was) => ({ ...was, [part]: result }));
      setAsking(null);
      await readInfo();
    } catch (err) {
      setSaid({ part, text: refused(err) });
    } finally {
      setBusy(null);
    }
  };

  const updateCore = (release: string | null): Promise<void> =>
    run('core', async () => {
      const result = await api.updateCore(release ?? undefined);
      if (result.willRestart) {
        setRestarting(result.release ?? release ?? 'new');
        return { text: t('updates.installedRestarting') };
      }
      return { text: t('updates.installedRestart') };
    });

  const updateComponent = (name: string, version: string): Promise<void> =>
    run(`component:${name}`, async () => {
      const result = await api.updateComponent(name, version);
      const now = v(result.installed ?? version);
      if (result.willRestart) {
        setRestarting(name);
        return { text: t('updates.componentRestarting', { name, version: now }) };
      }
      return { text: t(result.restartRequired === false ? 'updates.componentNow' : 'updates.componentRestart', { name, version: now }) };
    });

  const restartWords = t(supervised ? 'updates.restartSupervised' : 'updates.restartManual');
  const pending = restarting !== null;
  const ask = (part: string): void => {
    setSaid(null);
    setAsking((was) => (was === part ? null : part));
  };
  /* The word at a part's right: what it waits for, what can be done, or what was. */
  const offer = (part: string): ReactNode =>
    done[part]?.reload ? (
      <Btn go onClick={() => window.location.reload()}>
        {t('updates.reload')}
      </Btn>
    ) : done[part] ? (
      <Word>{t('updates.done')}</Word>
    ) : asking === part ? (
      <Btn quiet onClick={() => ask(part)} disabled={busy === part}>
        {t('updates.cancel')}
      </Btn>
    ) : (
      <Btn go onClick={() => ask(part)} busy={busy === part} disabled={(busy !== null && busy !== part) || pending}>
        {t('updates.update')}
      </Btn>
    );

  const installedComponents = stand.components.filter((c) => c.installed).length;
  const headline = !found ? t(updates.failed ? 'updates.feedSilent' : 'updates.lookingHead') : ago(updates.checkedAt);
  /* A part just updated stays where it was pressed, with what became of it. */
  const ready = {
    core: stand.coreBehind || done.core !== undefined,
    sonnUi: stand.sonnUi.behind || done.sonnUi !== undefined,
    speakers: stand.speakersBehind || done.speakers !== undefined,
  };
  const readyComponents = stand.components.filter((c) => c.behind || done[`component:${c.name}`]);
  const failed = info?.coreUpdateFailed && <p className="cx-set-say">{t('updates.coreFailed', { failed: versionWords(info.coreUpdateFailed), running: versionWords(stand.core) })}</p>;
  const any = ready.core || ready.sonnUi || ready.speakers || readyComponents.length > 0;
  return (
    <SettingsPanel
      open={open}
      onClose={onClose}
      label={t('updates.title')}
      title={t('updates.title')}
      sub={headline}
      acts={
        <Btn quiet onClick={() => void updates.check(true)} busy={updates.checking}>
          {t('updates.checkNow')}
        </Btn>
      }
    >
      <div className="cx-sx-turn" key={page}>
        {page === 'versions' ? (
          <SubPage back={() => setPage('main')} backTo={t('updates.title')} title={t('updates.versionsTitle')} lead={t('updates.versionsLead')}>
            <OtherVersions
              running={stand.core}
              channel={stand.channel}
              showDev={updates.showDev}
              chooseDev={updates.chooseDev}
              restartWords={restartWords}
              install={(version) => updateCore(version)}
              busy={busy === 'core'}
              pending={pending}
            />
            {restarting && <Waiting />}
            {done.core && <p className="cx-set-say">{done.core.text}</p>}
            <Said text={said?.part === 'core' ? said.text : null} />
          </SubPage>
        ) : page === 'components' ? (
          <SubPage back={() => setPage('main')} backTo={t('updates.title')} title={t('updates.componentsTitle')} lead={t('updates.componentsLead')}>
            {stand.components.map((c) => (
              <Item key={c.name} name={bareName(c.name)} value={c.installed ? versionWords(c.installed) : t('updates.none')} />
            ))}
          </SubPage>
        ) : (
          <>
            {any ? (
              <>
                {ready.core && (
                  <Ready name={t('updates.serverCore')} next={stand.coreTarget} now={stand.core} repo={REPOS.core} done={done.core !== undefined} act={offer('core')}>
                    {failed}
                    {asking === 'core' && <Ask text={restartWords} go={t('updates.updateNow')} busy={busy === 'core'} onGo={() => void updateCore(stand.coreTarget)} />}
                    {done.core && <p className="cx-set-say">{done.core.text}</p>}
                    {restarting && <Waiting />}
                    <Said text={said?.part === 'core' ? said.text : null} />
                  </Ready>
                )}
                {ready.sonnUi && (
                  <Ready name="Sonn UI" next={stand.sonnUi.latest} now={info?.sonnUi?.installed ?? null} repo={REPOS.sonnUi} done={done.sonnUi !== undefined} act={offer('sonnUi')}>
                    {asking === 'sonnUi' && (
                      <Ask
                        text={t('updates.sonnUiAsk')}
                        go={t('updates.updateNow')}
                        busy={busy === 'sonnUi'}
                        onGo={() => void run('sonnUi', async () => (await api.updateSonnUi(v(stand.sonnUi.latest)), { text: t('updates.sonnUiDone'), reload: true }))}
                      />
                    )}
                    {done.sonnUi && <p className="cx-set-say">{done.sonnUi.text}</p>}
                    <Said text={said?.part === 'sonnUi' ? said.text : null} />
                  </Ready>
                )}
                {ready.speakers && (
                  <Ready
                    name={t('updates.speakers')}
                    next={stand.speakersTarget}
                    now={stand.speakers}
                    repo={REPOS.speakers}
                    done={done.speakers !== undefined}
                    act={done.speakers ? <Word>{t('updates.updatingIdle')}</Word> : offer('speakers')}
                  >
                    {asking === 'speakers' && stand.speakersTarget && (
                      <Ask
                        text={t('updates.speakersAsk')}
                        go={t('updates.updateSpeakers')}
                        busy={busy === 'speakers'}
                        onGo={() => void run('speakers', async () => (await api.setSpeakersVersion(stand.speakersTarget as string), { text: '' }))}
                      />
                    )}
                    <Said text={said?.part === 'speakers' ? said.text : null} />
                  </Ready>
                )}
                {readyComponents.map((c) => {
                  const part = `component:${c.name}`;
                  return (
                    <Ready key={c.name} name={bareName(c.name)} next={c.latest} now={c.installed} done={done[part] !== undefined} act={offer(part)}>
                      {asking === part && c.latest && <Ask text={restartWords} go={t('updates.updateNow')} busy={busy === part} onGo={() => void updateComponent(c.name, c.latest as string)} />}
                      {done[part] && <p className="cx-set-say">{done[part].text}</p>}
                      <Said text={said?.part === part ? said.text : null} />
                    </Ready>
                  );
                })}
              </>
            ) : (
              found && (
                <div className="cx-upd-ready">
                  <span className="cx-home-lbl mono">{t('updates.serverCore')}</span>
                  <VersionLarge version={stand.core} />
                  <span className="cx-upd-from">{t('updates.newest')}</span>
                  {failed}
                </div>
              )
            )}

            <span className="cx-sx-lbl">{t('updates.runsNow')}</span>
            {/* What stands large above is not said again. */}
            {(any || !found) && !ready.core && (
              <Item name={t('updates.serverCore')} value={<Notes href={notesOf(REPOS.core, stand.core)}>{versionWords(stand.core)}</Notes>}>
                {failed}
              </Item>
            )}
            {!ready.sonnUi && (
              <Item
                name="Sonn UI"
                desc={stand.sonnUi.needs ? t('updates.needsTitle', { version: versionWords(stand.sonnUi.needs) }) : undefined}
                value={<Notes href={notesOf(REPOS.sonnUi, info?.sonnUi?.installed)}>{versionWords(info?.sonnUi?.installed)}</Notes>}
              >
                <Fit installed={info?.sonnUi?.installed ?? null} wants={info?.requires?.sonnUi ?? null} minCore={info?.sonnUi?.minCore ?? null} core={stand.core} name="Sonn UI" />
              </Item>
            )}
            {stand.speakers && !ready.speakers && <Item name={t('updates.speakers')} value={<Notes href={notesOf(REPOS.speakers, stand.speakers)}>{versionWords(stand.speakers)}</Notes>} />}
            <Item
              name={t('updates.componentsTitle')}
              value={installedComponents > 0 ? t('updates.packages', { count: installedComponents }) : t('updates.none')}
              onOpen={stand.components.length > 0 ? () => setPage('components') : undefined}
            />
            <Item name={t('updates.otherVersions')} desc={t('updates.otherVersionsDesc')} onOpen={pending ? undefined : () => setPage('versions')} />
          </>
        )}
      </div>
    </SettingsPanel>
  );
}

// --- its parts -------------------------------------------------------------------

/** A version, large: its number, and when a dev build was made, quieter. */
function VersionLarge({ version }: { version: string }) {
  const { number, built } = readVersion(version);
  return (
    <b className="cx-upd-large" title={version}>
      {number}
      {built && <i>{builtWords(built)}</i>}
    </b>
  );
}

/** A part with a newer version ready: that version, large, the one it takes the place of, and its button. */
function Ready({ name, next, now, repo, done, act, children }: { name: string; next: string | null; now: string | null; repo?: string; done: boolean; act: ReactNode; children?: ReactNode }) {
  const t = useT();
  const notes = repo ? notesOf(repo, next) : null;
  return (
    <section className="cx-upd-ready">
      <div className="cx-upd-ready-line">
        <div>
          <span className="cx-home-lbl mono">{name}</span>
          <VersionLarge version={next ?? now ?? ''} />
          {!done && (
            <span className="cx-upd-from">
              {t('updates.instead', { version: versionWords(now) })}
              {notes && (
                <>
                  {' · '}
                  <Notes href={notes}>{t('updates.whatChanged')}</Notes>
                </>
              )}
            </span>
          )}
        </div>
        {act}
      </div>
      {children}
    </section>
  );
}

/** A version that links to what changed in it, when it is a release. */
function Notes({ href, children }: { href: string | null; children: ReactNode }) {
  const t = useT();
  if (!href) return <>{children}</>;
  return (
    <a className="cx-upd-notes" href={href} target="_blank" rel="noreferrer" title={t('updates.notesTitle')}>
      {children}
    </a>
  );
}

/** A word at a row's right that says how a thing stands, and does nothing. */
function Word({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span className="cx-sx-v" title={title}>
      {children}
    </span>
  );
}

/** The question before an update: what it does, and the yes. */
function Ask({ text, go, busy, onGo }: { text: string; go: string; busy: boolean; onGo: () => void }) {
  const t = useT();
  return (
    <div className="cx-sx-ask">
      <p className="cx-set-say">{busy ? t('updates.updating') : text}</p>
      <Btn go onClick={onGo} busy={busy}>
        {go}
      </Btn>
    </div>
  );
}

/** A web app that does not suit this core, either way round. */
function Fit({ installed, wants, minCore, core, name }: { installed: string | null; wants: string | null; minCore: string | null; core: string; name: string }) {
  const t = useT();
  const tooOld = Boolean(installed && wants && compareVersions(installed, wants) < 0);
  const ahead = Boolean(minCore && core && compareVersions(core, minCore) < 0);
  if (tooOld) return <p className="cx-set-say">{t('updates.fitTooOld', { name, version: v(wants) })}</p>;
  if (ahead) return <p className="cx-set-say">{t('updates.fitAhead', { version: v(minCore) })}</p>;
  return null;
}

/** The server restarting: a breathing dot while it is away. */
function Waiting() {
  const t = useT();
  return (
    <span className="cx-first-say cx-first-wait" role="status">
      <i aria-hidden="true" />
      {t('updates.waiting')}
    </span>
  );
}

/**
 * Every published core, newest first: any can be installed, newer or older. A step back says what
 * it may cost, and a less steady channel says so, before it is done.
 */
function OtherVersions({
  running,
  channel,
  showDev,
  chooseDev,
  restartWords,
  install,
  busy,
  pending,
}: {
  running: string;
  channel: string | null;
  showDev: boolean;
  chooseDev: (on: boolean) => void;
  restartWords: string;
  install: (version: string) => Promise<void>;
  busy: boolean;
  /** The server is restarting: nothing is installed meanwhile. */
  pending: boolean;
}) {
  const api = useApi();
  const t = useT();
  const [list, setList] = useState<CoreVersions | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);

  const load = useCallback((): void => {
    setFailed(false);
    api
      .coreVersions()
      .then(setList)
      .catch(() => setFailed(true));
  }, [api]);
  useEffect(load, [load]);

  const listed = useMemo(() => {
    if (!list) return [];
    if (!showDev) return list.versions.filter((entry) => entry.channel !== 'dev' || entry.version === list.running);
    const dev = list.tags?.dev;
    if (!dev || list.versions.some((entry) => entry.version === dev)) return list.versions;
    return [...list.versions, { version: dev, channel: 'dev' as const, publishedAt: null }].sort((a, b) => compareVersions(b.version, a.version));
  }, [list, showDev]);

  const shown = all ? listed : listed.slice(0, VERSIONS_SHOWN);
  const runningNow = list?.running ?? running;
  return (
    <>
      <Item
        name={t('updates.devBuilds')}
        desc={t('updates.devBuildsDesc')}
        control={<Toggle on={showDev} onChange={chooseDev} title={t(showDev ? 'updates.hideDev' : 'updates.showDev')} />}
      />
      <span className="cx-sx-lbl">{t('updates.published')}</span>
      {failed ? (
        <p className="cx-set-say">
          {t('updates.listFailed')}{' '}
          <Btn quiet onClick={load}>
            {t('updates.tryAgain')}
          </Btn>
        </p>
      ) : !list ? (
        <span className="cx-first-say cx-first-wait" role="status">
          <i aria-hidden="true" />
          {t('updates.loadingVersions')}
        </span>
      ) : (
        shown.map((entry) => {
          const isRunning = entry.version === runningNow;
          const back = isStepBack(entry, runningNow, listed);
          const risk = lessSteady(entry.channel, channel ?? list.channel);
          const when = entry.publishedAt ? new Date(entry.publishedAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : null;
          const meta = [entry.channel, when, entry.version === list.base ? t('updates.builtIn') : null].filter(Boolean).join(' · ');
          const warn =
            risk === 'dev'
              ? t('updates.warnDev', { version: v(entry.version) })
              : risk === 'beta'
                ? t('updates.warnBeta', { version: v(entry.version) })
                : '';
          const what = back
            ? t('updates.older', { version: v(entry.version), running: v(runningNow), restart: restartWords })
            : t('updates.installs', { version: v(entry.version), restart: restartWords });
          const opened = asking === entry.version;
          return (
            <Item
              key={entry.version}
              lead={isRunning ? <Lead done /> : undefined}
              name={v(entry.version)}
              desc={meta}
              control={
                isRunning ? (
                  <Word>{t('updates.running')}</Word>
                ) : opened ? (
                  <Btn quiet onClick={() => setAsking(null)}>
                    {t('updates.cancel')}
                  </Btn>
                ) : (
                  <Btn onClick={() => setAsking(entry.version)} disabled={busy || pending}>
                    {t(back ? 'updates.goBack' : 'updates.install')}
                  </Btn>
                )
              }
            >
              {opened && <Ask text={warn ? `${warn} ${what}` : what} go={t(back ? 'updates.goBack' : 'updates.install')} busy={busy} onGo={() => void install(entry.version)} />}
            </Item>
          );
        })
      )}
      {list && !all && listed.length > VERSIONS_SHOWN && (
        <div className="cx-set-more">
          <Btn quiet onClick={() => setAll(true)}>
            {t('updates.showAll', { count: listed.length })}
          </Btn>
        </div>
      )}
    </>
  );
}
