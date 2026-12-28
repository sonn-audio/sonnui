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
      {copied ? 'Copied' : 'Copy'}
    </Btn>
  );
}

export function SpotifyPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi();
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
        ? { text: 'Plays in your rooms', ok: true }
        : left > 0
          ? { text: `Not set up yet · ${left} ${left === 1 ? 'step' : 'steps'} to go`, ok: false }
          : { text: 'Not playing yet · sign an account in', ok: false };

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
      setSaid('Spotify did not come back. Add the account again.');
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
      <Group label="setup">
        <Item
          lead={<Lead done={appDone} n={1} />}
          name="Spotify app"
          desc="The app accounts sign in through"
          value={appDone ? `Client ID ${masked(clientId)}` : 'Not set'}
          onOpen={() => go('app')}
        />
        <Item
          lead={<Lead done={playerDone} n={2} />}
          name="Player"
          desc="Spotify Soloist, which every room plays through"
          value={!status ? '' : !hasKey ? 'No key' : !present ? 'No program' : expired ? 'Expired' : `${version} · ${days ?? 0} days`}
          onOpen={() => go('player')}
        />
      </Group>
      {expiringSoon && !selfUpdating && <Note text="The player stops working soon: download a newer build and upload it under Player." alert />}

      <Group label="accounts">
        {accounts.map((account) => {
          const at = byId.get(account.id);
          const waiting = signingIn === account.id;
          const ready = at?.paired === true;
          const failed = at?.pairing?.state === 'failed';
          const desc = waiting
            ? `Waiting — pick “${at?.pairing?.deviceName ?? 'this server'}” in Spotify's device list on your phone`
            : failed
              ? at?.pairing?.error === 'wrong_account'
                ? `Signed in as ${at.pairing.username ?? ''}, a different account. Sign in again from the right one.`
                : 'Nobody picked it in time. Try again.'
              : blocked === 'no-key'
                ? 'Cannot play until the player has its key'
                : blocked === 'no-program'
                  ? 'Cannot play until the player has its program'
                  : ready
                    ? 'Can play in your rooms'
                    : 'Can browse, not play yet — sign in once from your Spotify app';
          return (
            <Item
              key={account.id}
              name={account.label}
              desc={desc}
              control={
                <>
                  {waiting ? (
                    <Btn busy={busy === `sign:${account.id}`} onClick={() => void run(`sign:${account.id}`, () => api.soloistSignIn(account.id, true))}>
                      Stop waiting
                    </Btn>
                  ) : (
                    <Btn
                      go={!ready}
                      busy={busy === `sign:${account.id}`}
                      disabled={blocked !== null || signingIn !== null}
                      onClick={() => void run(`sign:${account.id}`, () => api.soloistSignIn(account.id))}
                    >
                      {ready ? 'Sign in again' : 'Sign in to play'}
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
                    Remove
                  </Btn>
                </>
              }
            />
          );
        })}
        <Item
          name={
            <button type="button" className="cx-sx-add" onClick={() => void addAccount()} disabled={!appDone || adding}>
              + Add an account
            </button>
          }
          desc={adding ? 'Sign in in the tab that opened, then come back here.' : appDone ? (accounts.length === 0 ? 'Each account then signs in once to play' : undefined) : 'Set up the Spotify app first'}
        />
      </Group>

      {status && (
        <Group label="playback">
          <Item
            name="Lossless"
            desc="Off plays Very high, 320 kbps. From the next track."
            control={<Toggle on={status.lossless !== false} busy={busy === 'lossless'} onChange={(next) => void run('lossless', () => api.soloistSettings({ lossless: next }))} />}
          />
          {status.takeOver !== undefined && (
            <Item
              name="Take over Spotify playing elsewhere"
              desc={status.takeOver ? 'A room takes the account from a phone or speaker' : 'A room waits while the account plays elsewhere'}
              control={<Toggle on={status.takeOver} busy={busy === 'takeOver'} onChange={(next) => void run('takeOver', () => api.soloistSettings({ takeOver: next }))} />}
            />
          )}
        </Group>
      )}

      {status && (selfUpdating || builds.length > 0) && (
        <Group label="updates">
          {selfUpdating && status.autoUpdate !== undefined && (
            <Item
              name="New versions automatically"
              desc={autoUpdate ? 'Put to use as soon as Spotify publishes one' : 'A new one waits here until you pick it'}
              control={<Toggle on={autoUpdate} busy={busy === 'auto'} onChange={(next) => void run('auto', () => api.soloistSettings({ autoUpdate: next }))} />}
            />
          )}
          {newer && (
            <Item
              name={`Version ${newer} is available`}
              control={
                <Btn go busy={busy === `use:${newer}`} onClick={() => void run(`use:${newer}`, () => api.useSoloistVersion(newer))}>
                  Use it
                </Btn>
              }
            />
          )}
          {builds.length > 0 && <Item name="Versions" value={`${active?.version ?? version} in use${builds.length > 1 ? ` · ${builds.length - 1} kept` : ''}`} onOpen={() => go('versions')} />}
        </Group>
      )}
      {pinnedExpiring && (
        <Note
          alert
          text={`${active?.version ?? version} expires ${pinnedDays === 1 ? 'tomorrow' : `in ${pinnedDays} days`} and can't be renewed. Then the newest version is put to use and automatic updates go back on.`}
        />
      )}
    </>
  );

  const app = (
    <SubPage
      back={() => go('main')}
      backTo="Spotify"
      title="Spotify app"
      lead="Spotify wants an app of your own. Create one in the dashboard with the details below, then paste its Client ID here. No client secret needed."
    >
      {appDone && (
        <Group label="in use">
          <Item name="Client ID" value={<span className="cx-sx-mono">{masked(clientId)}</span>} />
        </Group>
      )}
      <Group label="1 · create the app">
        <Item name="Spotify dashboard" desc="developer.spotify.com" control={<OutBtn href={DASHBOARD_URL}>Open</OutBtn>} />
        <Item name="App name" desc={<span className="cx-sx-mono">sonn-core</span>} control={<Copy text="sonn-core" />} />
        <Item name="Redirect URI" desc={<span className="cx-sx-mono">{REDIRECT_URI}</span>} control={<Copy text={REDIRECT_URI} />} />
        <Item name="APIs" desc="Web API and Web Playback SDK" />
      </Group>
      <Group label={`2 · paste its client id`}>
        <Item name={appDone ? 'New Client ID' : 'Client ID'} desc="32 characters, under the app's name in the dashboard">
          <Input value={typedId} onChange={setTypedId} placeholder="e.g. 26faeb2006ba44ed89ac34f9344670e2" onEnter={() => void saveClientId()} />
        </Item>
      </Group>
    </SubPage>
  );

  const keySaved = hasKey && !keying;
  const player = (
    <SubPage
      back={() => go('main')}
      backTo="Spotify"
      title="Player"
      lead="Spotify Soloist is Spotify's own player for systems without a screen, and every room plays through it. Spotify lets nobody ship its key or program, so both are yours to provide."
    >
      <Group label="your key">
        {keySaved ? (
          <Item name="Soloist API key" desc="Saved" control={<Btn onClick={() => setKeying(true)}>Replace</Btn>} />
        ) : (
          <>
            <Item name="Create a key" desc="In the Spotify dashboard, with your Premium account" control={<OutBtn href={KEY_URL}>Open</OutBtn>} />
            <Item
              name="Soloist API key"
              desc="Paste it here"
              control={
                <>
                  {hasKey && (
                    <Btn quiet onClick={() => setKeying(false)}>
                      Cancel
                    </Btn>
                  )}
                  <Btn go busy={busy === 'key'} disabled={!apiKey.trim()} onClick={() => void saveKey()}>
                    Save
                  </Btn>
                </>
              }
            >
              <Input value={apiKey} onChange={setApiKey} placeholder="Soloist API key" secret onEnter={() => void saveKey()} />
            </Item>
          </>
        )}
      </Group>
      <Group label="the program">
        <Item
          name="Soloist program"
          desc={
            present
              ? `${version}, built for ${status?.hostArch ?? '?'}${selfUpdating ? '' : expired ? ' · stopped working' : typeof days === 'number' ? ` · ${days} days left` : ''}`
              : selfUpdating
                ? 'Being fetched from Spotify, a moment the first time'
                : 'Not installed yet'
          }
          control={
            <Btn go={!present && !selfUpdating} busy={busy === 'program'} onClick={() => file.current?.click()}>
              {selfUpdating ? 'Upload one instead' : present ? 'Replace' : 'Upload'}
            </Btn>
          }
        />
        {selfUpdating ? (
          <Item
            name="Kept up to date"
            desc={`This server looks daily and installs a new build when Spotify publishes one.${status?.build?.checkedAt ? ` Last looked ${when(status.build.checkedAt)}.` : ''}`}
          />
        ) : (
          <Item
            name="Uploaded by hand"
            desc={`Spotify publishes no build for ${status?.hostArch ?? 'this machine'}. Upload the .tar.gz as downloaded, or the unpacked soloist file; a build works for 90 days.`}
            control={<OutBtn href={DOWNLOAD_URL}>Download</OutBtn>}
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
      title="Versions"
      lead="The version in use, the last one that played and the two newest others are kept. Spotify only publishes its latest, so an older one can't be renewed and stops when it expires."
    >
      <Group>
        {builds.map((build) => {
          const gone = typeof build.expiresInDays === 'number' && build.expiresInDays < 0;
          const desc = [
            build.active ? 'In use' : null,
            typeof build.expiresInDays === 'number' ? (gone ? 'Expired' : build.expiresInDays === 0 ? 'Expires today' : `${build.expiresInDays} days left`) : null,
            build.playedAt ? `played ${when(build.playedAt)}` : null,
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
                    Use
                  </Btn>
                )
              }
            />
          );
        })}
      </Group>
      <Note text="Picking a version switches automatic updates off." />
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
            <Btn onClick={() => go('main')}>Cancel</Btn>
            <Btn go busy={busy === 'clientId'} disabled={!typedId.trim()} onClick={() => void saveClientId()}>
              Save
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
