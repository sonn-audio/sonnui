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
import { t, useT } from '@/i18n';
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
  const offer = (part: string, label = t('updates.update')): ReactNode =>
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
      <Btn onClick={() => ask(part)} busy={busy === part} disabled={(busy !== null && busy !== part) || pending}>
        {label}
      </Btn>
    );

  const behindComponents = stand.components.filter((c) => c.behind).length;
  const installedComponents = stand.components.filter((c) => c.installed).length;
  const headline = !found
    ? { text: t(updates.failed ? 'updates.feedSilent' : 'updates.lookingHead'), ok: false }
    : stand.count === 0
      ? { text: t('updates.allUpToDate', { ago: ago(updates.checkedAt) }), ok: true }
      : { text: t('updates.countAgo', { count: stand.count, ago: ago(updates.checkedAt) }), ok: false };

  return (
    <SettingsPanel
      open={open}
      onClose={onClose}
      label={t('updates.title')}
      mark={<Mark />}
      title={t('updates.title')}
      state={headline}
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
            {stand.components.map((c) => {
              const part = `component:${c.name}`;
              return (
                <Item key={c.name} name={c.name} desc={<Version now={v(c.installed)} next={c.behind && !done[part] ? v(c.latest) : null} />} control={c.behind || done[part] ? offer(part) : null}>
                  {asking === part && c.latest && (
                    <Ask text={t('updates.installsComponent', { name: c.name, version: v(c.latest), restart: restartWords })} go={t('updates.update')} busy={busy === part} onGo={() => void updateComponent(c.name, c.latest as string)} />
                  )}
                  {done[part] && <p className="cx-set-say">{done[part].text}</p>}
                  <Said text={said?.part === part ? said.text : null} />
                </Item>
              );
            })}
          </SubPage>
        ) : (
          <>
            <span className="cx-sx-lbl">{t('updates.thisServer')}</span>
            <Item
              lead={<Icon><Mark className="cx-upd-sonn" /></Icon>}
              name={t('updates.serverCore')}
              desc={<Version now={v(stand.core)} nowNotes={notesOf(REPOS.core, stand.core)} channel={stand.channel} next={stand.coreBehind && !done.core ? v(stand.coreTarget) : null} nextNotes={notesOf(REPOS.core, stand.coreTarget)} />}
              control={stand.coreBehind || done.core ? offer('core') : updates.found && stand.coreTarget ? <Word>{t('updates.upToDate')}</Word> : null}
            >
              {info?.coreUpdateFailed && <p className="cx-set-say">{t('updates.coreFailed', { failed: v(info.coreUpdateFailed), running: v(stand.core) })}</p>}
              {asking === 'core' && <Ask text={t('updates.installs', { version: v(stand.coreTarget), restart: restartWords })} go={t('updates.update')} busy={busy === 'core'} onGo={() => void updateCore(stand.coreTarget)} />}
              {done.core && <p className="cx-set-say">{done.core.text}</p>}
              {restarting && <Waiting />}
              <Said text={said?.part === 'core' ? said.text : null} />
            </Item>
            <Item name={t('updates.otherVersions')} desc={t('updates.otherVersionsDesc')} onOpen={pending ? undefined : () => setPage('versions')} />

            <span className="cx-sx-lbl">{t('updates.itsParts')}</span>
            <Item
              lead={<Icon><MonitorGlyph size={18} /></Icon>}
              name="Sonn UI"
              desc={<Version now={v(info?.sonnUi?.installed)} nowNotes={notesOf(REPOS.sonnUi, info?.sonnUi?.installed)} next={stand.sonnUi.behind && !done.sonnUi ? v(stand.sonnUi.latest) : null} nextNotes={notesOf(REPOS.sonnUi, stand.sonnUi.latest)} />}
              control={
                stand.sonnUi.needs ? (
                  <Word title={t('updates.needsTitle', { version: stand.sonnUi.needs })}>{t('updates.needs', { version: stand.sonnUi.needs })}</Word>
                ) : stand.sonnUi.behind || done.sonnUi ? (
                  offer('sonnUi')
                ) : updates.found && info?.sonnUi?.installed ? (
                  <Word>{t('updates.upToDate')}</Word>
                ) : null
              }
            >
              <Fit installed={info?.sonnUi?.installed ?? null} wants={info?.requires?.sonnUi ?? null} minCore={info?.sonnUi?.minCore ?? null} core={stand.core} name="Sonn UI" />
              {asking === 'sonnUi' && (
                <Ask
                  text={t('updates.sonnUiAsk', { version: v(stand.sonnUi.latest) })}
                  go={t('updates.update')}
                  busy={busy === 'sonnUi'}
                  onGo={() => void run('sonnUi', async () => (await api.updateSonnUi(v(stand.sonnUi.latest)), { text: t('updates.sonnUiDone'), reload: true }))}
                />
              )}
              {done.sonnUi && <p className="cx-set-say">{done.sonnUi.text}</p>}
              <Said text={said?.part === 'sonnUi' ? said.text : null} />
            </Item>
            {stand.speakers && (
              <Item
                lead={<Icon><LoudspeakerGlyph size={18} /></Icon>}
                name={t('updates.speakers')}
                desc={<Version now={v(stand.speakers)} nowNotes={notesOf(REPOS.speakers, stand.speakers)} next={stand.speakersBehind ? v(stand.speakersTarget) : null} nextNotes={notesOf(REPOS.speakers, stand.speakersTarget)} />}
                control={stand.speakersBehind ? done.speakers ? <Word>{t('updates.updatingIdle')}</Word> : offer('speakers', t('updates.updateAll')) : updates.found && stand.speakersTarget ? <Word>{t('updates.upToDate')}</Word> : null}
              >
                {asking === 'speakers' && stand.speakersTarget && (
                  <Ask
                    text={t('updates.speakersAsk', { version: v(stand.speakersTarget) })}
                    go={t('updates.updateSpeakers')}
                    busy={busy === 'speakers'}
                    onGo={() => void run('speakers', async () => (await api.setSpeakersVersion(stand.speakersTarget as string), { text: '' }))}
                  />
                )}
                <Said text={said?.part === 'speakers' ? said.text : null} />
              </Item>
            )}
            <Item
              lead={<Icon><PackageGlyph size={18} /></Icon>}
              name={t('updates.componentsTitle')}
              desc={t('updates.componentsDesc')}
              value={behindComponents > 0 ? t('updates.count', { count: behindComponents }) : installedComponents > 0 ? t('updates.packages', { count: installedComponents }) : t('updates.none')}
              onOpen={stand.components.length > 0 ? () => setPage('components') : undefined}
            />
            <Note text={t(supervised ? 'updates.noteSupervised' : 'updates.noteManual')} />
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
