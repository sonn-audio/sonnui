/**
 * Spotify, as an admin sets it up, in the settings panel (`SettingsPanel`).
 *
 * Under its name, whether it plays. Then its setup, two rows that each open a page: the Spotify app
 * accounts sign in through (its Client ID) and the player every room plays through (Spotify Soloist:
 * a key and a program, both the admin's to provide, since Spotify lets nobody ship them). Then the
 * accounts, each signed in once more to play; then how it plays, and its updates.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SoloistStatus } from '@/api/client';
import { Btn, Group, Input, Item, Lead, Note, OutBtn, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { Toggle, brand, refused } from '@/art/setup/parts';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

const DASHBOARD_URL = 'https://developer.spotify.com/dashboard';
const REDIRECT_URI = 'https://sonn-audio.github.io/callbacks/spotify/';
/** Where a Soloist key is made: per person, with a Premium account. */
const KEY_URL = 'https://developer.spotify.com/dashboard/soloist';
/** Where the program comes from: linked, never fetched, since Spotify lets nobody pass it on. */
const DOWNLOAD_URL = 'https://developer.spotify.com/documentation/soloist/reference/downloads-and-updates';

/** Days left on a build uploaded by hand at which the panel starts saying so. */
const EXPIRY_WARN_DAYS = 21;
/** Days left on a version held back from updates at which it warns; the server moves on by itself. */
const PINNED_WARN_DAYS = 14;
/** While an account is being signed in, the answer comes from a phone: asked again this often. */
const SIGNING_POLL_MS = 2_000;
/** Otherwise only the program changes by itself. */
const IDLE_POLL_MS = 4_000;
/** How long an account being added is waited for, and how often the server is asked. */
const ADD_WAIT_MS = 5 * 60_000;
const ADD_POLL_MS = 2_000;

type Account = { id: string; label: string };
type Page = 'main' | 'app' | 'player' | 'versions';

/** A clock time today, a date before. */
function when(at: number): string {
  const date = new Date(at);
  return new Date().toDateString() === date.toDateString()
    ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString();
}

function masked(id: string): string {
  return id.length > 5 ? `••${id.slice(-5)}` : id;
}

/** Copies a value, and says so for a moment. */
function Copy({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <Btn
      quiet
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        setCopied(true);
      }}
    >
      {t(copied ? 'spotifySource.copied' : 'spotifySource.copy')}
    </Btn>
  );
}

export function SpotifyPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi();
  const t = useT();
  const [page, setPage] = useState<Page>('main');
  const [clientId, setClientId] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [status, setStatus] = useState<SoloistStatus | null>(null);
  const [read, setRead] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /* The Client ID being typed, saved from the foot of its page. */
  const [typedId, setTypedId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [keying, setKeying] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  /** Bumped by every change, so a read already on its way cannot undo what one just did. */
  const generation = useRef(0);

  const readConfig = useCallback(async (): Promise<Account[]> => {
    const config = await api.serverConfig();
    const spotify = config.content?.spotify;
    setClientId(spotify?.clientId?.trim() ?? '');
    const found = (spotify?.accounts ?? []).flatMap((account) => {
      const id = account.id ?? account.user ?? account.email ?? account.displayName ?? account.name ?? '';
      return id ? [{ id, label: account.displayName ?? account.name ?? account.user ?? account.email ?? id }] : [];
    });
    setAccounts(found);
    setRead(true);
    return found;
  }, [api]);

  const readStatus = useCallback(async (): Promise<void> => {
    const at = generation.current;
    const next = await api.soloist().catch(() => null);
    // A read that failed leaves the last answer standing.
    if (next && generation.current === at) setStatus(next);
  }, [api]);

  useEffect(() => {
    if (!open) return;
    setPage('main');
    setSaid(null);
    void readConfig().catch((err) => setSaid(refused(err)));
    void readStatus();
  }, [open, readConfig, readStatus]);

  const signing = (status?.accounts ?? []).some((account) => account.pairing?.state === 'pairing');
  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setInterval(() => void readStatus(), signing ? SIGNING_POLL_MS : IDLE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [open, signing, readStatus]);

  /** Runs a change; the answer, when it is the player's, is the player as it is after it. */
  const run = async (what: string, does: () => Promise<SoloistStatus | void>): Promise<boolean> => {
    generation.current += 1;
    setBusy(what);
    setSaid(null);
    try {
      const next = await does();
      if (next) setStatus(next);
      else await readStatus();
      return true;
    } catch (err) {
      setSaid(refused(err));
      return false;
    } finally {
      generation.current += 1;
      setBusy(null);
    }
  };

  const go = (next: Page): void => {
    setSaid(null);
    setPage(next);
  };

  // --- where it stands ------------------------------------------------------------------

  const hasKey = status?.hasApiKey === true;
  const present = status?.binary.present === true && status.binary.executable;
  const days = status?.binary.expiresInDays ?? status?.expiry?.daysAtCheck;
  const expired = typeof days === 'number' && days <= 0;
  const expiringSoon = typeof days === 'number' && !expired && days <= EXPIRY_WARN_DAYS;
  const selfUpdating = status?.autoUpdates === true;
  const autoUpdate = status?.autoUpdate !== false;
  const builds = status?.builds ?? [];
  const active = builds.find((build) => build.active);
  const version = status?.binary.version ?? '?';
  const newer = autoUpdate ? null : (status?.newerAvailable ?? null);
  const pinnedDays = active?.expiresInDays ?? days;
  const pinnedExpiring = selfUpdating && !autoUpdate && typeof pinnedDays === 'number' && pinnedDays >= 0 && pinnedDays <= PINNED_WARN_DAYS;

  const appDone = clientId !== '';
  const playerDone = status !== null && hasKey && present && !expired;
  const byId = new Map((status?.accounts ?? []).map((account) => [account.id, account]));
  const anyPlays = accounts.some((account) => byId.get(account.id)?.paired === true);
  const left = [appDone, playerDone, accounts.length > 0].filter((done) => !done).length;
  const state =
    !read || !status
      ? null
      : appDone && playerDone && anyPlays
        ? { text: t('spotifySource.playsInRooms'), ok: true }
        : left > 0
          ? { text: t('spotifySource.notSetUp', { count: left }), ok: false }
          : { text: t('spotifySource.notPlaying'), ok: false };

  /* Signing in runs the player, so without a key or a program it cannot be offered. */
  const blocked = !status ? null : !hasKey ? 'no-key' : !present ? 'no-program' : null;
  /* One at a time: the player offers one device, and two picking at once would each get the other's. */
  const signingIn = (status?.accounts ?? []).find((account) => account.pairing?.state === 'pairing')?.id ?? null;

  // --- what it does ---------------------------------------------------------------------

  /* An account is linked in a tab of Spotify's own; it shows up in the configuration after it. */
  const addAccount = async (): Promise<void> => {
    const tab = window.open('', '_blank');
    setSaid(null);
    try {
      const before = accounts.length;
      const link = await api.spotifyLink();
      if (tab) tab.location.href = link;
      else window.open(link, '_blank');
      setAdding(true);
      const until = Date.now() + ADD_WAIT_MS;
      while (Date.now() < until) {
        await new Promise((done) => window.setTimeout(done, ADD_POLL_MS));
        const now = await readConfig().catch(() => null);
        if (now && now.length > before) {
          void readStatus();
          return;
        }
      }
      setSaid(t('spotifySource.noReturn'));
    } catch (err) {
      tab?.close();
      setSaid(refused(err));
    } finally {
      setAdding(false);
    }
  };

  const saveClientId = async (): Promise<void> => {
    const went = await run('clientId', async () => {
      await api.setSpotifyClientId(typedId);
      await readConfig();
    });
    if (went) {
      setTypedId('');
      go('main');
    }
  };

  const saveKey = async (): Promise<void> => {
    const went = await run('key', () => api.soloistSettings({ apiKey: apiKey.trim() }));
    if (went) {
      setApiKey('');
      setKeying(false);
    }
  };

  // --- the pages ------------------------------------------------------------------------

  const main = (
    <>
      <Group label={t('spotifySource.setup')}>
        <Item
          lead={<Lead done={appDone} n={1} />}
          name={t('spotifySource.spotifyApp')}
          desc={t('spotifySource.appDesc')}
          value={appDone ? t('spotifySource.clientIdValue', { id: masked(clientId) }) : t('spotifySource.notSet')}
          onOpen={() => go('app')}
        />
        <Item
          lead={<Lead done={playerDone} n={2} />}
          name={t('spotifySource.player')}
          desc={t('spotifySource.playerDesc')}
          value={!status ? '' : !hasKey ? t('spotifySource.noKey') : !present ? t('spotifySource.noProgram') : expired ? t('spotifySource.expired') : t('spotifySource.versionDays', { version, count: days ?? 0 })}
          onOpen={() => go('player')}
        />
      </Group>
      {expiringSoon && !selfUpdating && <Note text={t('spotifySource.expiringSoon')} alert />}

      <Group label={t('spotifySource.accounts')}>
        {accounts.map((account) => {
          const at = byId.get(account.id);
          const waiting = signingIn === account.id;
          const ready = at?.paired === true;
          const failed = at?.pairing?.state === 'failed';
          const desc = waiting
            ? t('spotifySource.waitingPick', { device: at?.pairing?.deviceName ?? t('spotifySource.thisServer') })
            : failed
              ? at?.pairing?.error === 'wrong_account'
                ? t('spotifySource.wrongAccount', { name: at.pairing.username ?? '' })
                : t('spotifySource.notPicked')
              : blocked === 'no-key'
                ? t('spotifySource.needsKey')
                : blocked === 'no-program'
                  ? t('spotifySource.needsProgram')
                  : ready
                    ? t('spotifySource.canPlay')
                    : t('spotifySource.canBrowse');
          return (
            <Item
              key={account.id}
              name={account.label}
              desc={desc}
              control={
                <>
                  {waiting ? (
                    <Btn busy={busy === `sign:${account.id}`} onClick={() => void run(`sign:${account.id}`, () => api.soloistSignIn(account.id, true))}>
                      {t('spotifySource.stopWaiting')}
                    </Btn>
                  ) : (
                    <Btn
                      go={!ready}
                      busy={busy === `sign:${account.id}`}
                      disabled={blocked !== null || signingIn !== null}
                      onClick={() => void run(`sign:${account.id}`, () => api.soloistSignIn(account.id))}
                    >
                      {t(ready ? 'spotifySource.signInAgain' : 'spotifySource.signInToPlay')}
                    </Btn>
                  )}
                  <Btn
                    quiet
                    busy={busy === `remove:${account.id}`}
                    onClick={() =>
                      void run(`remove:${account.id}`, async () => {
                        await api.removeSpotifyAccount(account.id);
                        await readConfig();
                      })
                    }
                  >
                    {t('spotifySource.remove')}
                  </Btn>
                </>
              }
            />
          );
        })}
        <Item
          name={
            <button type="button" className="cx-sx-add" onClick={() => void addAccount()} disabled={!appDone || adding}>
              {t('spotifySource.addAccount')}
            </button>
          }
          desc={adding ? t('spotifySource.inTab') : appDone ? (accounts.length === 0 ? t('spotifySource.eachSignsIn') : undefined) : t('spotifySource.appFirst')}
        />
      </Group>

      {status && (
        <Group label={t('spotifySource.playback')}>
          <Item
            name={t('spotifySource.lossless')}
            desc={t('spotifySource.losslessDesc')}
            control={<Toggle on={status.lossless !== false} busy={busy === 'lossless'} onChange={(next) => void run('lossless', () => api.soloistSettings({ lossless: next }))} />}
          />
          {status.takeOver !== undefined && (
            <Item
              name={t('spotifySource.takeOver')}
              desc={t(status.takeOver ? 'spotifySource.takeOverOn' : 'spotifySource.takeOverOff')}
              control={<Toggle on={status.takeOver} busy={busy === 'takeOver'} onChange={(next) => void run('takeOver', () => api.soloistSettings({ takeOver: next }))} />}
            />
          )}
        </Group>
      )}

      {status && (selfUpdating || builds.length > 0) && (
        <Group label={t('spotifySource.updates')}>
          {selfUpdating && status.autoUpdate !== undefined && (
            <Item
              name={t('spotifySource.autoNew')}
              desc={t(autoUpdate ? 'spotifySource.autoOn' : 'spotifySource.autoOff')}
              control={<Toggle on={autoUpdate} busy={busy === 'auto'} onChange={(next) => void run('auto', () => api.soloistSettings({ autoUpdate: next }))} />}
            />
          )}
          {newer && (
            <Item
              name={t('spotifySource.versionAvailable', { version: newer })}
              control={
                <Btn go busy={busy === `use:${newer}`} onClick={() => void run(`use:${newer}`, () => api.useSoloistVersion(newer))}>
                  {t('spotifySource.useIt')}
                </Btn>
              }
            />
          )}
          {builds.length > 0 && (
            <Item
              name={t('spotifySource.versions')}
              value={builds.length > 1 ? t('spotifySource.inUseKept', { version: active?.version ?? version, kept: builds.length - 1 }) : t('spotifySource.inUse', { version: active?.version ?? version })}
              onOpen={() => go('versions')}
            />
          )}
        </Group>
      )}
      {pinnedExpiring && (
        <Note
          alert
          text={pinnedDays === 1 ? t('spotifySource.pinnedTomorrow', { version: active?.version ?? version }) : t('spotifySource.pinnedIn', { version: active?.version ?? version, count: pinnedDays })}
        />
      )}
    </>
  );

  const app = (
    <SubPage
      back={() => go('main')}
      backTo="Spotify"
      title={t('spotifySource.spotifyApp')}
      lead={t('spotifySource.appLead')}
    >
      {appDone && (
        <Group label={t('spotifySource.inUseGroup')}>
          <Item name={t('spotifySource.clientId')} value={<span className="cx-sx-mono">{masked(clientId)}</span>} />
        </Group>
      )}
      <Group label={t('spotifySource.createApp')}>
        <Item name={t('spotifySource.dashboard')} desc="developer.spotify.com" control={<OutBtn href={DASHBOARD_URL}>{t('spotifySource.open')}</OutBtn>} />
        <Item name={t('spotifySource.appName')} desc={<span className="cx-sx-mono">sonn-core</span>} control={<Copy text="sonn-core" />} />
        <Item name={t('spotifySource.redirectUri')} desc={<span className="cx-sx-mono">{REDIRECT_URI}</span>} control={<Copy text={REDIRECT_URI} />} />
        <Item name={t('spotifySource.apis')} desc={t('spotifySource.apisDesc')} />
      </Group>
      <Group label={t('spotifySource.pasteId')}>
        <Item name={t(appDone ? 'spotifySource.newClientId' : 'spotifySource.clientId')} desc={t('spotifySource.clientIdDesc')}>
          <Input value={typedId} onChange={setTypedId} placeholder={t('spotifySource.clientIdPlaceholder')} onEnter={() => void saveClientId()} />
        </Item>
      </Group>
    </SubPage>
  );

  const keySaved = hasKey && !keying;
  const player = (
    <SubPage
      back={() => go('main')}
      backTo="Spotify"
      title={t('spotifySource.player')}
      lead={t('spotifySource.playerLead')}
    >
      <Group label={t('spotifySource.yourKey')}>
        {keySaved ? (
          <Item name={t('spotifySource.apiKey')} desc={t('spotifySource.saved')} control={<Btn onClick={() => setKeying(true)}>{t('spotifySource.replace')}</Btn>} />
        ) : (
          <>
            <Item name={t('spotifySource.createKey')} desc={t('spotifySource.createKeyDesc')} control={<OutBtn href={KEY_URL}>{t('spotifySource.open')}</OutBtn>} />
            <Item
              name={t('spotifySource.apiKey')}
              desc={t('spotifySource.pasteIt')}
              control={
                <>
                  {hasKey && (
                    <Btn quiet onClick={() => setKeying(false)}>
                      {t('spotifySource.cancel')}
                    </Btn>
                  )}
                  <Btn go busy={busy === 'key'} disabled={!apiKey.trim()} onClick={() => void saveKey()}>
                    {t('spotifySource.save')}
                  </Btn>
                </>
              }
            >
              <Input value={apiKey} onChange={setApiKey} placeholder={t('spotifySource.apiKey')} secret onEnter={() => void saveKey()} />
            </Item>
          </>
        )}
      </Group>
      <Group label={t('spotifySource.theProgram')}>
        <Item
          name={t('spotifySource.program')}
          desc={
            present
              ? selfUpdating
                ? t('spotifySource.builtFor', { version, arch: status?.hostArch ?? '?' })
                : expired
                  ? t('spotifySource.builtForStopped', { version, arch: status?.hostArch ?? '?' })
                  : typeof days === 'number'
                    ? t('spotifySource.builtForDays', { version, arch: status?.hostArch ?? '?', count: days })
                    : t('spotifySource.builtFor', { version, arch: status?.hostArch ?? '?' })
              : t(selfUpdating ? 'spotifySource.fetching' : 'spotifySource.notInstalled')
          }
          control={
            <Btn go={!present && !selfUpdating} busy={busy === 'program'} onClick={() => file.current?.click()}>
              {t(selfUpdating ? 'spotifySource.uploadInstead' : present ? 'spotifySource.replace' : 'spotifySource.upload')}
            </Btn>
          }
        />
        {selfUpdating ? (
          <Item
            name={t('spotifySource.keptUpToDate')}
            desc={status?.build?.checkedAt ? t('spotifySource.looksDailyLast', { when: when(status.build.checkedAt) }) : t('spotifySource.looksDaily')}
          />
        ) : (
          <Item
            name={t('spotifySource.byHand')}
            desc={t('spotifySource.byHandDesc', { arch: status?.hostArch ?? t('spotifySource.thisMachine') })}
            control={<OutBtn href={DOWNLOAD_URL}>{t('spotifySource.download')}</OutBtn>}
          />
        )}
      </Group>
      {/* No accept filter: the unpacked program has no extension, which a filter would grey out. */}
      <input
        ref={file}
        type="file"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = '';
          if (chosen) void run('program', () => api.uploadSoloist(chosen));
        }}
      />
    </SubPage>
  );

  const versions = (
    <SubPage
      back={() => go('main')}
      backTo="Spotify"
      title={t('spotifySource.versions')}
      lead={t('spotifySource.versionsLead')}
    >
      <Group>
        {builds.map((build) => {
          const gone = typeof build.expiresInDays === 'number' && build.expiresInDays < 0;
          const desc = [
            build.active ? t('spotifySource.inUseWord') : null,
            typeof build.expiresInDays === 'number' ? (gone ? t('spotifySource.expired') : build.expiresInDays === 0 ? t('spotifySource.expiresToday') : t('spotifySource.daysLeft', { count: build.expiresInDays })) : null,
            build.playedAt ? t('spotifySource.played', { when: when(build.playedAt) }) : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <Item
              key={build.version}
              lead={build.active ? <Lead done /> : undefined}
              name={build.version}
              desc={desc}
              control={
                build.active || gone ? undefined : (
                  <Btn busy={busy === `use:${build.version}`} onClick={() => void run(`use:${build.version}`, () => api.useSoloistVersion(build.version))}>
                    {t('spotifySource.use')}
                  </Btn>
                )
              }
            />
          );
        })}
      </Group>
      <Note text={t('spotifySource.pickSwitchesOff')} />
    </SubPage>
  );

  return (
    <SettingsPanel
      open={open}
      onClose={onClose}
      label="Spotify"
      mark={brand('spotify-mono')}
      title="Spotify"
      state={state}
      foot={
        page === 'app' ? (
          <>
            <Btn onClick={() => go('main')}>{t('spotifySource.cancel')}</Btn>
            <Btn go busy={busy === 'clientId'} disabled={!typedId.trim()} onClick={() => void saveClientId()}>
              {t('spotifySource.save')}
            </Btn>
          </>
        ) : undefined
      }
    >
      <div className="cx-sx-turn" key={page}>
        {page === 'app' ? app : page === 'player' ? player : page === 'versions' ? versions : main}
        <Note text={said} alert />
      </div>
    </SettingsPanel>
  );
}
