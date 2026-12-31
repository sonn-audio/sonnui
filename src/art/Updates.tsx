/**
 * Updates: whether there is anything newer, the one button for it, and what runs here.
 *
 * Opened from Server, in the settings panel, whose title is the verdict: what is ready, or that all is
 * up to date. Under it what taking it does, and beside that the button, which takes
 * all of it at once: one press, one restart. Under that what is new, part by part: from
 * which version to which and its first points, with all of them and a way to take it alone on its own
 * page; and then, quieter, what runs now.
 *
 * The server's components come with the server, so while a newer server is ready they are not
 * offered beside it. They go by what they are for (`Snapcast`), not by their package.
 *
 * Any published version of the core can be installed, newer or older, from a page of its own, which
 * asks first. The admin UI is left out: it is the old interface, kept only as a fallback, and Sonn UI
 * took its place.
 *
 * An update that restarts the server, or changes this UI, then starts the player again (`Updating`).
 *
 * How many there are is known to the whole player (`UpdatesProvider`), so an admin sees it at the
 * word Server from anywhere.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, type CoreVersions, type LatestVersions, type NotedPart, type ServerInfo } from '@/api/client';
import { bundleOffer, chooseDevBuilds, compareVersions, devBuildsChosen, isDevBuild, isPrerelease, isStepBack, lessSteady, readVersion, withoutDevBuilds } from '@/api/versions';
import { refused } from '@/art/FirstMusic';
import { Points, ReleaseNotesPage, type NotesAsked } from '@/art/settings/ReleaseNotes';
import { Btn, Item, Lead, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { Said, Toggle } from '@/art/setup/parts';
import { locale, t, useT } from '@/i18n';
import { useStartAgain } from '@/shell/Updating';
import { useApi } from '@/state/ServerContext';
import { useSession } from '@/state/SessionContext';

/** How many versions of the core the list shows before it is asked for all. */
const VERSIONS_SHOWN = 6;

/** How often the server is asked again while the page is open, so a new release shows by itself. */
const RECHECK_MS = 60_000;

// --- what stands where ---------------------------------------------------------

/** What the server's components are for, by the names those go by. */
const COMPONENT_NAMES: Record<string, string> = {
  'node-airplay': 'AirPlay',
  'node-beolink': 'BeoLink',
  'node-googlecast': 'Google Cast',
  'node-jellyfin': 'Jellyfin',
  'node-sendspin': 'Sendspin',
  'node-slimproto': 'Squeezelite',
  'node-snapcast': 'Snapcast',
  'node-sonos': 'Sonos',
  'node-upnp': 'DLNA',
};

/** A component by what it is for, else its package without who publishes it. */
function componentName(name: string): string {
  const bare = name.replace(/^@[^/]+\//, '');
  return COMPONENT_NAMES[bare] ?? bare;
}

/** A part with a newer version ready. `component` is its package, for one of the server's components. */
type ReadyPart = { id: string; kind: 'core' | 'sonnUi' | 'speakers' | 'component'; component?: string; next: string; now: string | null };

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
    .sort((a, b) => (a.behind === b.behind ? componentName(a.name).localeCompare(componentName(b.name)) : a.behind ? -1 : 1));
  const sonnUiBehind = sonnUi.behind && !sonnUi.needs && Boolean(latest?.sonnUi || latest?.sonnUiPrerelease);
  const ready: ReadyPart[] = [
    ...(coreBehind && coreTarget ? [{ id: 'core', kind: 'core' as const, next: coreTarget, now: core }] : []),
    ...(sonnUiBehind && sonnUi.latest ? [{ id: 'sonnUi', kind: 'sonnUi' as const, next: sonnUi.latest, now: info?.sonnUi?.installed ?? null }] : []),
    ...(speakersBehind && speakersTarget ? [{ id: 'speakers', kind: 'speakers' as const, next: speakersTarget, now: speakers }] : []),
    ...(coreBehind ? [] : components)
      .filter((c) => c.behind)
      .map((c) => ({ id: `component:${c.name}`, kind: 'component' as const, component: c.name, next: c.latest ?? '', now: c.installed })),
  ];
  return {
    core,
    channel: latest?.coreChannel ?? info?.buildChannel ?? null,
    coreBehind,
    sonnUi,
    speakers,
    components,
    ready,
    count: ready.length,
  };
}

/** The release feed as the server last read it, and the way to read it again; `active`: for an admin. */
function useUpdates(info: ServerInfo | null, active: boolean, rights: number) {
  const api = useApi();
  const [found, setFound] = useState<LatestVersions | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  /* `rights`: the server wanted the admin's password first. */
  const [failed, setFailed] = useState<'feed' | 'rights' | null>(null);
  const [devBuilds, setDevBuilds] = useState<boolean | null>(devBuildsChosen);

  const check = useCallback(
    async (fresh: boolean, quiet = false): Promise<void> => {
      if (!quiet) setChecking(true);
      if (!quiet) setFailed(null);
      try {
        const answer = await api.latestVersions(fresh, fresh);
        setFound(answer.latest);
        setCheckedAt(answer.checkedAt ?? new Date().toISOString());
      } catch (err) {
        // A quiet ask that fails keeps what was found; only one asked for says so.
        if (!quiet) setFailed(err instanceof ApiError && err.status === 401 ? 'rights' : 'feed');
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
  }, [active, check, rights]);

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
  const session = useSession();
  const admin = session?.admin === true;
  const rights = session?.rights ?? 0;
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const readInfo = useCallback(async (): Promise<ServerInfo | null> => {
    try {
      const found = await api.serverInfo();
      // Without the rights to manage, the server only says whether it is set up: that is not how it stands.
      if (!found.version && !found.apiVersion) return null;
      setInfo(found);
      return found;
    } catch {
      return null;
    }
  }, [api]);
  useEffect(() => {
    if (admin) void readInfo();
  }, [admin, readInfo, rights]);
  const updates = useUpdates(info, admin, rights);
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
  const components = stand.ready.filter((part) => part.kind === 'component');
  const named = components.length > NAMED ? [t('updates.forComponents', { count: components.length })] : components.map((part) => componentName(part.component ?? ''));
  const words = { core: t('updates.forServer'), sonnUi: 'Sonn UI', speakers: t('updates.forSpeakers') };
  return [...stand.ready.flatMap((part) => (part.kind === 'component' ? [] : [words[part.kind]])), ...named];
}

/** Up to how many components a sentence names; more are counted. */
const NAMED = 2;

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

const v = (version: string | null | undefined): string => (version ? `v${version.replace(/^v/i, '')}` : '—');

// --- the dialog ----------------------------------------------------------------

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
  const [busy, setBusy] = useState<string | null>(null);
  /* Installed, and waiting for a restart nobody here can give: what to do about it. */
  const [waits, setWaits] = useState<string | null>(null);
  /* The speakers were told; each takes it once it is quiet. */
  const [told, setTold] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [page, setPage] = useState<'main' | 'versions' | 'components' | 'notes'>('main');
  /* Whose notes are read, and from which version to which. */
  const [notes, setNotes] = useState<NotesAsked | null>(null);
  const read = (asked: NotesAsked): void => {
    setNotes(asked);
    go('notes');
  };
  const startAgain = useStartAgain();

  /* A page opens at its top, and the list is where it was left on the way back. */
  const turn = useRef<HTMLDivElement>(null);
  const leftAt = useRef(0);
  const body = (): Element | null => turn.current?.closest('.cx-sx-body') ?? null;
  const go = (to: typeof page): void => {
    if (page === 'main') leftAt.current = body()?.scrollTop ?? 0;
    setPage(to);
  };
  useLayoutEffect(() => {
    const box = body();
    if (box) box.scrollTop = page === 'main' ? leftAt.current : 0;
  }, [page]);

  /**
   * Takes these parts, all in one go: what starts nothing again first, the server last, so that
   * there is one restart and it comes after everything else is in.
   */
  const take = async (parts: ReadyPart[], as: string): Promise<void> => {
    const of = (kind: ReadyPart['kind']): ReadyPart | undefined => parts.find((part) => part.kind === kind);
    const components = parts.flatMap((part) => (part.component ? [{ name: part.component, version: part.next }] : []));
    setBusy(as);
    setSaid(null);
    try {
      const speakers = of('speakers');
      if (speakers) {
        await api.setSpeakersVersion(speakers.next);
        setTold(true);
      }
      const sonnUi = of('sonnUi');
      if (sonnUi) await api.updateSonnUi(v(sonnUi.next));
      const core = of('core');
      const result = core ? await api.updateCore(core.next) : components.length > 0 ? await api.updateComponents(components) : null;
      if (result?.willRestart) {
        startAgain({ ...(core ? { version: ('release' in result && result.release) || core.next } : { part: partsWord(components.map((c) => c.name)) }), restarts: true });
        return;
      }
      if (result && result.restartRequired !== false) setWaits(t('updates.installedRestart'));
      if (sonnUi) {
        startAgain({ part: 'Sonn UI', restarts: false });
        return;
      }
      await readInfo();
    } catch (err) {
      setSaid(refused(err));
      await readInfo();
    } finally {
      setBusy(null);
    }
  };

  const restartWords = t(supervised ? 'updates.restartSupervised' : 'updates.restartManual');
  const ready = waits ? [] : stand.ready.filter((part) => !(part.kind === 'speakers' && told));
  const readyOf = (id: string): ReadyPart | undefined => ready.find((part) => part.id === id);
  /* What taking them does: a restart of the server says all there is to say, but for the speakers. */
  const does = [
    ready.some((part) => part.kind === 'core' || part.kind === 'component') ? restartWords : ready.some((part) => part.kind === 'sonnUi') ? t('updates.sonnUiAsk') : null,
    ready.some((part) => part.kind === 'speakers') ? t('updates.speakersAsk') : null,
  ]
    .filter(Boolean)
    .join(' ');
  const nameOf = (part: ReadyPart): string =>
    part.kind === 'core' ? 'Sonn' : part.kind === 'sonnUi' ? 'Sonn UI' : part.kind === 'speakers' ? t('updates.speakers') : componentName(part.component ?? '');
  const only = ready.length === 1 ? ready[0] : undefined;
  const verdict = waits
    ? t('updates.restartToFinish')
    : only
      ? isDevBuild(only.next)
        ? t('updates.readyDev')
        : t('updates.readyOne', { name: nameOf(only), version: readVersion(only.next).number })
      : ready.length > 1
        ? t('updates.ready', { count: ready.length })
        : found
          ? t('updates.upToDate')
          : t(updates.failed === 'rights' ? 'updates.notChecked' : updates.failed ? 'updates.feedSilent' : 'updates.lookingHead');

  /** A way to take one part and leave the rest, while there is a rest. */
  const alone = (part: ReadyPart | undefined, words: string): ReactNode =>
    part && ready.length > 1 ? (
      <Btn onClick={() => void take([part], part.id)} busy={busy === part.id} disabled={busy !== null}>
        {words}
      </Btn>
    ) : undefined;
  /** What a ready part is: its name, from which version to which, and what that brings. Pressed, all of it. */
  const news = (part: ReadyPart, noted: NotedPart): ReactNode => (
    <News key={part.id} name={noted === 'core' ? t('updates.serverCore') : nameOf(part)} from={part.now} to={part.next} onOpen={() => read({ part: noted, from: part.now, to: part.next })}>
      <Points part={noted} from={part.now} to={part.next} />
    </News>
  );
  /* A part that runs opens what was written with its version; a dev build has nothing of its own. */
  const opens = (noted: NotedPart, runs: string | null | undefined): (() => void) | undefined => (runs && !isDevBuild(runs) ? () => read({ part: noted, from: null, to: runs }) : undefined);
  const newComponents = ready.filter((part) => part.kind === 'component');
  const reading = notes && readyOf(notes.part);

  const behind = stand.components.filter((c) => c.behind);
  const installedComponents = stand.components.filter((c) => c.installed).length;
  const failed = info?.coreUpdateFailed && <p className="cx-set-say">{t('updates.coreFailed', { failed: versionWords(info.coreUpdateFailed), running: versionWords(stand.core) })}</p>;
  return (
    <SettingsPanel
      open={open}
      onClose={onClose}
      label={t('updates.title')}
      title={page === 'main' ? verdict : t('updates.title')}
      sub={ago(updates.checkedAt)}
      acts={
        <Btn quiet onClick={() => void updates.check(true)} busy={updates.checking}>
          {t('updates.checkNow')}
        </Btn>
      }
    >
      <div className="cx-sx-turn" key={page} ref={turn}>
        {page === 'versions' ? (
          <SubPage back={() => go('main')} backTo={t('updates.title')} title={t('updates.versionsTitle')} lead={t('updates.versionsLead')}>
            <OtherVersions
              running={stand.core}
              channel={stand.channel}
              showDev={updates.showDev}
              chooseDev={updates.chooseDev}
              restartWords={restartWords}
              install={(chosen) => take([{ id: 'core', kind: 'core', next: chosen, now: stand.core }], 'core')}
              busy={busy === 'core'}
            />
            {waits && <p className="cx-set-say">{waits}</p>}
            <Said text={said} />
          </SubPage>
        ) : page === 'notes' && notes ? (
          <SubPage back={() => go('main')} backTo={t('updates.title')} title={notes.part === 'core' ? t('updates.serverCore') : notes.part === 'sonnUi' ? 'Sonn UI' : t('updates.speakers')}>
            {/* The part's own way to be taken, for who does not want the rest with it. */}
            {alone(reading ?? undefined, t('updates.onlyThis'))}
            <Said text={said} />
            <ReleaseNotesPage {...notes} />
          </SubPage>
        ) : page === 'components' ? (
          <SubPage back={() => go('main')} backTo={t('updates.title')} title={t('updates.componentsTitle')} lead={t('updates.componentsLead')}>
            {stand.components.map((c) => {
              const part = readyOf(`component:${c.name}`);
              return (
                <Item
                  key={c.name}
                  name={componentName(c.name)}
                  desc={part?.now ? t('updates.instead', { version: versionWords(part.now) }) : undefined}
                  value={part ? <b className="cx-upd-next">{part.next}</b> : (c.installed ?? t('updates.none'))}
                  control={alone(part, t('updates.update'))}
                  title={c.name}
                />
              );
            })}
            <Said text={said} />
          </SubPage>
        ) : (
          <>
            {/* For as long as the server runs a dev build or is offered one, also when it is up to date. */}
            {[stand.core, readyOf('core')?.next].some((version) => version && isDevBuild(version)) && (
              <p className="cx-upd-dev">
                <b>{t('updates.devNotDaily')}</b> {t('updates.devBreaks')}
              </p>
            )}
            {(waits || ready.length > 0) && (
              <div className="cx-upd-does">
                <p>{waits ?? (busy ? t('updates.updating') : does)}</p>
                {ready.length > 0 && (
                  <Btn go onClick={() => void take(ready, 'all')} busy={busy === 'all'} disabled={busy !== null}>
                    {t(only ? 'updates.update' : 'updates.updateAll')}
                  </Btn>
                )}
              </div>
            )}
            {failed}
            <Said text={said} />

            {ready.length > 0 && (
              <>
                <span className="cx-sx-lbl">{t('updates.isNew')}</span>
                {ready.flatMap((part) => (part.kind === 'component' ? [] : [news(part, part.kind)]))}
                {newComponents.length > 0 && (
                  <News name={t('updates.componentsTitle')} onOpen={() => go('components')}>
                    <span className="cx-upd-points">
                      {newComponents.map((part) => (
                        <span key={part.id} className="cx-upd-point">
                          {componentName(part.component ?? '')} {part.next}
                        </span>
                      ))}
                    </span>
                  </News>
                )}
              </>
            )}

            <span className="cx-sx-lbl">{t('updates.runsNow')}</span>
            {!readyOf('core') && <Item name={t('updates.serverCore')} value={versionWords(stand.core)} onOpen={opens('core', stand.core)} />}
            {!readyOf('sonnUi') && (
              <Item
                name="Sonn UI"
                desc={stand.sonnUi.needs ? t('updates.needsTitle', { version: versionWords(stand.sonnUi.needs) }) : undefined}
                value={versionWords(info?.sonnUi?.installed)}
                onOpen={opens('sonnUi', info?.sonnUi?.installed)}
              >
                <Fit installed={info?.sonnUi?.installed ?? null} wants={info?.requires?.sonnUi ?? null} minCore={info?.sonnUi?.minCore ?? null} core={stand.core} name="Sonn UI" />
              </Item>
            )}
            {stand.speakers && !readyOf('speakers') && (
              <Item name={t('updates.speakers')} desc={told ? t('updates.updatingIdle') : undefined} value={versionWords(stand.speakers)} onOpen={opens('speakers', stand.speakers)} />
            )}
            {newComponents.length === 0 && (
              <Item
                name={t('updates.componentsTitle')}
                desc={behind.length > 0 && stand.coreBehind ? t('updates.componentsWithCore') : undefined}
                value={installedComponents === 0 ? t('updates.none') : t('updates.packages', { count: installedComponents })}
                onOpen={stand.components.length > 0 ? () => go('components') : undefined}
              />
            )}
            <Item name={t('updates.otherVersions')} desc={t('updates.otherVersionsDesc')} onOpen={() => go('versions')} />
          </>
        )}
      </div>
    </SettingsPanel>
  );
}

// --- its parts -------------------------------------------------------------------

/** Components in a sentence: by name while they are few, else how many. */
function partsWord(names: string[]): string {
  return names.length > NAMED ? t('updates.forComponents', { count: names.length }) : new Intl.ListFormat(locale()).format(names.map(componentName));
}

/** A part with something new: larger than what only runs, since this is what the screen is for. */
function News({ name, from, to, onOpen, children }: { name: string; from?: string | null; to?: string; onOpen: () => void; children: ReactNode }) {
  /* From one dev build to another only the moment differs, and that is all there is to say. */
  const dev = Boolean(from && to && isDevBuild(from) && isDevBuild(to));
  const words = (version: string): string => {
    const { built } = readVersion(version);
    return dev && built ? builtWords(built) : versionWords(version);
  };
  return (
    <button type="button" className="cx-upd-news" onClick={onOpen}>
      <span className="cx-upd-news-head">
        <b>{name}</b>
        {to && (
          <span className="cx-upd-step">
            {from && (
              <>
                {words(from)}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12h18M15 6l6 6-6 6" />
                </svg>
              </>
            )}
            <i>{words(to)}</i>
          </span>
        )}
        <svg className="cx-sx-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </span>
      {children}
    </button>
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
}: {
  running: string;
  channel: string | null;
  showDev: boolean;
  chooseDev: (on: boolean) => void;
  restartWords: string;
  install: (version: string) => Promise<void>;
  busy: boolean;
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
                  <Btn onClick={() => setAsking(entry.version)} disabled={busy}>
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
