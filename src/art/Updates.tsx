/**
 * Updates: every part of the server, which version runs and what is newer, and the way to it.
 *
 * Opened from the Version row on Server, in the settings panel. The head says how it stands; under
 * it the core, since it is the product and its update restarts the house's music, with the page of
 * all its versions (any can be installed, newer or older); then its parts: this UI, the speakers,
 * and the add-ons on a page of their own. The admin UI is left out: it is the old interface, kept
 * only as a fallback, and Sonn UI took its place.
 *
 * Every update asks first, under its row, with what it does. A core that restarts itself is waited
 * for, and the page comes back on the new one.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CoreVersions, LatestVersions, ServerInfo } from '@/api/client';
import { bundleOffer, chooseDevBuilds, compareVersions, devBuildsChosen, isDevBuild, isPrerelease, isStepBack, lessSteady, withoutDevBuilds } from '@/api/versions';
import { refused } from '@/art/FirstMusic';
import { LoudspeakerGlyph, MonitorGlyph, PackageGlyph } from '@/art/glyphs';
import { Btn, Item, Lead, Note, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { Said, Toggle } from '@/art/setup/parts';
import { Mark } from '@/components/Mark';
import { useApi } from '@/state/ServerContext';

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

/**
 * The release feed as the server last read it, and the way to read it again. Shared by the Version
 * row, which says how many updates there are, and the dialog it opens.
 */
export function useUpdates(info: ServerInfo | null) {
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
    void check(false);
    const every = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check(false, true);
    }, RECHECK_MS);
    return () => window.clearInterval(every);
  }, [check]);

  const showDev = devBuilds ?? isDevBuild(info?.version);
  const stand = useMemo(() => standing(info, found, showDev), [info, found, showDev]);
  const chooseDev = (on: boolean): void => {
    chooseDevBuilds(on);
    setDevBuilds(on);
  };
  return { found, checkedAt, checking, failed, check, showDev, chooseDev, stand };
}

export type Updates = ReturnType<typeof useUpdates>;

/** What the Version row says: how many updates there are, once looked. */
export function updatesWord(updates: Updates): string {
  if (!updates.found) return updates.checking ? 'looking' : 'updates';
  const { count } = updates.stand;
  return count === 0 ? 'up to date' : `${count} update${count === 1 ? '' : 's'}`;
}

function ago(iso: string | null): string {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return 'checked just now';
  if (minutes < 60) return `checked ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `checked ${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `checked ${Math.round(hours / 24)} days ago`;
}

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
        setDone((was) => ({ ...was, core: { text: 'The server is taking long to come back. Reload this page once it is.', reload: true } }));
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
  }, [restarting, api, info?.version]);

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
        return { text: 'Installed. The server is restarting; this page comes back on the new version.' };
      }
      return { text: 'Installed. Restart the Sonn service to load it.' };
    });

  const updateComponent = (name: string, version: string): Promise<void> =>
    run(`component:${name}`, async () => {
      const result = await api.updateComponent(name, version);
      const now = v(result.installed ?? version);
      if (result.willRestart) {
        setRestarting(name);
        return { text: `${name} is now ${now}. The server is restarting to load it.` };
      }
      return { text: result.restartRequired === false ? `${name} is now ${now}.` : `${name} is now ${now}. Restart the Sonn service to load it.` };
    });

  const restartWords = supervised ? 'Sonn restarts into it, and the music stops for a moment.' : 'Restart the Sonn service afterwards to load it.';
  const pending = restarting !== null;
  const ask = (part: string): void => {
    setSaid(null);
    setAsking((was) => (was === part ? null : part));
  };
  /* The word at a part's right: what it waits for, what can be done, or what was. */
  const offer = (part: string, label = 'Update'): ReactNode =>
    done[part]?.reload ? (
      <Btn go onClick={() => window.location.reload()}>
        Reload
      </Btn>
    ) : done[part] ? (
      <Word>Done</Word>
    ) : asking === part ? (
      <Btn quiet onClick={() => ask(part)} disabled={busy === part}>
        Cancel
      </Btn>
    ) : (
      <Btn onClick={() => ask(part)} busy={busy === part} disabled={(busy !== null && busy !== part) || pending}>
        {label}
      </Btn>
    );

  const behindComponents = stand.components.filter((c) => c.behind).length;
  const installedComponents = stand.components.filter((c) => c.installed).length;
  const headline = !found
    ? { text: updates.failed ? 'The release feed did not answer' : 'Looking for updates', ok: false }
    : stand.count === 0
      ? { text: `Everything is up to date · ${ago(updates.checkedAt)}`, ok: true }
      : { text: `${stand.count} update${stand.count === 1 ? '' : 's'} · ${ago(updates.checkedAt)}`, ok: false };

  return (
    <SettingsPanel
      open={open}
      onClose={onClose}
      label="Updates"
      mark={<Mark />}
      title="Updates"
      state={headline}
      acts={
        <Btn quiet onClick={() => void updates.check(true)} busy={updates.checking}>
          Check now
        </Btn>
      }
    >
      <div className="cx-sx-turn" key={page}>
        {page === 'versions' ? (
          <SubPage back={() => setPage('main')} backTo="Updates" title="Server versions" lead="Any published version can be installed, newer or older. An older one may not understand settings a newer one saved.">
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
          <SubPage back={() => setPage('main')} backTo="Updates" title="Components" lead="Add-ons the server runs on, each updated on its own.">
            {stand.components.map((c) => {
              const part = `component:${c.name}`;
              return (
                <Item key={c.name} name={c.name} desc={<Version now={v(c.installed)} next={c.behind && !done[part] ? v(c.latest) : null} />} control={c.behind || done[part] ? offer(part) : null}>
                  {asking === part && c.latest && (
                    <Ask text={`This installs ${c.name} ${v(c.latest)} on the server. ${restartWords}`} go="Update" busy={busy === part} onGo={() => void updateComponent(c.name, c.latest as string)} />
                  )}
                  {done[part] && <p className="cx-set-say">{done[part].text}</p>}
                  <Said text={said?.part === part ? said.text : null} />
                </Item>
              );
            })}
          </SubPage>
        ) : (
          <>
            <span className="cx-sx-lbl">This server</span>
            <Item
              lead={<Icon><Mark className="cx-upd-sonn" /></Icon>}
              name="Server core"
              desc={<Version now={v(stand.core)} nowNotes={notesOf(REPOS.core, stand.core)} channel={stand.channel} next={stand.coreBehind && !done.core ? v(stand.coreTarget) : null} nextNotes={notesOf(REPOS.core, stand.coreTarget)} />}
              control={stand.coreBehind || done.core ? offer('core') : updates.found && stand.coreTarget ? <Word>Up to date</Word> : null}
            >
              {info?.coreUpdateFailed && <p className="cx-set-say">{`${v(info.coreUpdateFailed)} was installed but did not start, so the server runs ${v(stand.core)} again.`}</p>}
              {asking === 'core' && <Ask text={`This installs ${v(stand.coreTarget)}. ${restartWords}`} go="Update" busy={busy === 'core'} onGo={() => void updateCore(stand.coreTarget)} />}
              {done.core && <p className="cx-set-say">{done.core.text}</p>}
              {restarting && <Waiting />}
              <Said text={said?.part === 'core' ? said.text : null} />
            </Item>
            <Item name="Other versions" desc="Install any published version, newer or older" onOpen={pending ? undefined : () => setPage('versions')} />

            <span className="cx-sx-lbl">Its parts</span>
            <Item
              lead={<Icon><MonitorGlyph size={18} /></Icon>}
              name="Sonn UI"
              desc={<Version now={v(info?.sonnUi?.installed)} nowNotes={notesOf(REPOS.sonnUi, info?.sonnUi?.installed)} next={stand.sonnUi.behind && !done.sonnUi ? v(stand.sonnUi.latest) : null} nextNotes={notesOf(REPOS.sonnUi, stand.sonnUi.latest)} />}
              control={
                stand.sonnUi.needs ? (
                  <Word title={`A newer one needs server ${stand.sonnUi.needs} or later. Update the core first.`}>{`Needs server ${stand.sonnUi.needs}`}</Word>
                ) : stand.sonnUi.behind || done.sonnUi ? (
                  offer('sonnUi')
                ) : updates.found && info?.sonnUi?.installed ? (
                  <Word>Up to date</Word>
                ) : null
              }
            >
              <Fit installed={info?.sonnUi?.installed ?? null} wants={info?.requires?.sonnUi ?? null} minCore={info?.sonnUi?.minCore ?? null} core={stand.core} name="Sonn UI" />
              {asking === 'sonnUi' && (
                <Ask
                  text={`This puts Sonn UI ${v(stand.sonnUi.latest)} on the server. Reload this page afterwards to use it.`}
                  go="Update"
                  busy={busy === 'sonnUi'}
                  onGo={() => void run('sonnUi', async () => (await api.updateSonnUi(v(stand.sonnUi.latest)), { text: 'The new Sonn UI is served. Reload to use it.', reload: true }))}
                />
              )}
              {done.sonnUi && <p className="cx-set-say">{done.sonnUi.text}</p>}
              <Said text={said?.part === 'sonnUi' ? said.text : null} />
            </Item>
            {stand.speakers && (
              <Item
                lead={<Icon><LoudspeakerGlyph size={18} /></Icon>}
                name="Speakers · Sonn Client"
                desc={<Version now={v(stand.speakers)} nowNotes={notesOf(REPOS.speakers, stand.speakers)} next={stand.speakersBehind ? v(stand.speakersTarget) : null} nextNotes={notesOf(REPOS.speakers, stand.speakersTarget)} />}
                control={stand.speakersBehind ? done.speakers ? <Word>Updating once idle</Word> : offer('speakers', 'Update all') : updates.found && stand.speakersTarget ? <Word>Up to date</Word> : null}
              >
                {asking === 'speakers' && stand.speakersTarget && (
                  <Ask
                    text={`Each speaker takes Sonn Client ${v(stand.speakersTarget)} when it is not playing.`}
                    go="Update speakers"
                    busy={busy === 'speakers'}
                    onGo={() => void run('speakers', async () => (await api.setSpeakersVersion(stand.speakersTarget as string), { text: '' }))}
                  />
                )}
                <Said text={said?.part === 'speakers' ? said.text : null} />
              </Item>
            )}
            <Item
              lead={<Icon><PackageGlyph size={18} /></Icon>}
              name="Components"
              desc="Add-ons the server runs on"
              value={behindComponents > 0 ? `${behindComponents} update${behindComponents === 1 ? '' : 's'}` : installedComponents > 0 ? `${installedComponents} package${installedComponents === 1 ? '' : 's'}` : 'None'}
              onOpen={stand.components.length > 0 ? () => setPage('components') : undefined}
            />
            <Note text={supervised ? 'The server restarts itself after an update of the core.' : 'After an update of the core, restart the Sonn service.'} />
          </>
        )}
      </div>
    </SettingsPanel>
  );
}

// --- its parts -------------------------------------------------------------------

/** A part's mark, before its name. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <span className="cx-sx-icon" aria-hidden="true">
      {children}
    </span>
  );
}

/** The version that runs, its channel, and the newer one after an arrow; each opens its release notes. */
function Version({
  now,
  nowNotes = null,
  channel = null,
  next,
  nextNotes = null,
}: {
  now: string;
  nowNotes?: string | null;
  channel?: string | null;
  next: string | null;
  nextNotes?: string | null;
}) {
  return (
    <span className="cx-upd-ver">
      <Notes href={nowNotes}>{now}</Notes>
      {channel && channel !== 'stable' && <span className="cx-upd-chan">{channel}</span>}
      {next && (
        <span className="cx-upd-next">
          → <Notes href={nextNotes}>{next}</Notes>
        </span>
      )}
    </span>
  );
}

/** A version that links to what changed in it, when it is a release. */
function Notes({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a className="cx-upd-notes" href={href} target="_blank" rel="noreferrer" title="What changed in this version">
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
  return (
    <div className="cx-sx-ask">
      <p className="cx-set-say">{busy ? 'Updating. This takes a moment.' : text}</p>
      <Btn go onClick={onGo} busy={busy}>
        {go}
      </Btn>
    </div>
  );
}

/** A web app that does not suit this core, either way round. */
function Fit({ installed, wants, minCore, core, name }: { installed: string | null; wants: string | null; minCore: string | null; core: string; name: string }) {
  const tooOld = Boolean(installed && wants && compareVersions(installed, wants) < 0);
  const ahead = Boolean(minCore && core && compareVersions(core, minCore) < 0);
  if (tooOld) return <p className="cx-set-say">{`This server works best with ${name} ${v(wants)} or later. Update to get everything it offers.`}</p>;
  if (ahead) return <p className="cx-set-say">{`Built for server ${v(minCore)} or later, so parts of it may not work until the core is updated.`}</p>;
  return null;
}

/** The server restarting: a breathing dot while it is away. */
function Waiting() {
  return (
    <span className="cx-first-say cx-first-wait" role="status">
      <i aria-hidden="true" />
      Waiting for the server to come back.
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
        name="Dev builds"
        desc="Builds of every change, for testing a fix when asked to. Not for every day."
        control={<Toggle on={showDev} onChange={chooseDev} title={showDev ? 'Hide dev builds' : 'Show dev builds'} />}
      />
      <span className="cx-sx-lbl">Published</span>
      {failed ? (
        <p className="cx-set-say">
          The list of versions could not be loaded.{' '}
          <Btn quiet onClick={load}>
            Try again
          </Btn>
        </p>
      ) : !list ? (
        <span className="cx-first-say cx-first-wait" role="status">
          <i aria-hidden="true" />
          Loading the versions.
        </span>
      ) : (
        shown.map((entry) => {
          const isRunning = entry.version === runningNow;
          const back = isStepBack(entry, runningNow, listed);
          const risk = lessSteady(entry.channel, channel ?? list.channel);
          const when = entry.publishedAt ? new Date(entry.publishedAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : null;
          const meta = [entry.channel, when, entry.version === list.base ? 'built in' : null].filter(Boolean).join(' · ');
          const warn =
            risk === 'dev'
              ? `${v(entry.version)} is a dev build: rebuilt on every change, and it can break at any time. Install one only when asked to test a fix. `
              : risk === 'beta'
                ? `${v(entry.version)} is a beta, for trying what is new. For every day we recommend stable. `
                : '';
          const what = back
            ? `${v(entry.version)} is older than the running ${v(runningNow)}. Settings the newer one saved may not be understood. ${restartWords}`
            : `This installs ${v(entry.version)}. ${restartWords}`;
          const opened = asking === entry.version;
          return (
            <Item
              key={entry.version}
              lead={isRunning ? <Lead done /> : undefined}
              name={v(entry.version)}
              desc={meta}
              control={
                isRunning ? (
                  <Word>Running</Word>
                ) : opened ? (
                  <Btn quiet onClick={() => setAsking(null)}>
                    Cancel
                  </Btn>
                ) : (
                  <Btn onClick={() => setAsking(entry.version)} disabled={busy || pending}>
                    {back ? 'Go back' : 'Install'}
                  </Btn>
                )
              }
            >
              {opened && <Ask text={warn + what} go={back ? 'Go back' : 'Install'} busy={busy} onGo={() => void install(entry.version)} />}
            </Item>
          );
        })
      )}
      {list && !all && listed.length > VERSIONS_SHOWN && (
        <div className="cx-set-more">
          <Btn quiet onClick={() => setAll(true)}>
            Show all {listed.length} versions
          </Btn>
        </div>
      )}
    </>
  );
}
