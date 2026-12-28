/**
 * The server, as a place: an admin's, beside Home and Music.
 *
 * The head names the server, as apps and the network know it, with where it runs and for how long
 * above. Under it, on
 * one screen as Home is: the ways apps and devices reach Sonn, each turned on and off where it
 * stands; then, side by side, who can sign in, and this Sonn itself.
 *
 * The rooms are set up on Home, where they are (`Configure`), and where the music comes from on
 * Music, where the sources are (`SourcesSetup`).
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { AccessWays, Account, ServerInfo } from '@/api/client';
import { WAYS, refused, type Way } from '@/art/FirstMusic';
import { FolderGlyph, ScreenGlyph } from '@/art/glyphs';
import { Act, Acts, Row, Said, SetupRow, Toggle, brand } from '@/art/setup/parts';
import { UpdatesDialog, updatesWord, useUpdates } from '@/art/Updates';
import { useApi } from '@/state/ServerContext';
import { useSession } from '@/state/SessionContext';

/** How long the log is looked back over for the Log row. */
const LOG_HOUR_MS = 60 * 60_000;

/** A way in that is on, as its row says it: what to give an app, or what a television lists. */
function wayLine(state: NonNullable<AccessWays[Way]>): string {
  return 'url' in state ? state.url.replace(/^https?:\/\//, '') : `listed as ${state.name ?? 'Sonn'}`;
}

/** A way in that is off: what it would be for. */
const WAY_FOR: Record<Way, string> = {
  dlna: 'for TVs and receivers',
  subsonic: 'for music apps',
  jellyfin: 'for Finamp and Jellyfin apps',
  webdav: 'your music folder as a drive',
};

const WAY_MARK: Record<Way, ReactNode> = {
  dlna: <ScreenGlyph size={22} />,
  subsonic: brand('subsonic'),
  jellyfin: brand('jellyfin'),
  webdav: <FolderGlyph size={22} />,
};

/** How long it has run, in the largest unit that says it. */
function upFor(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `up ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `up ${hours} hour${hours === 1 ? '' : 's'}`;
  return `up ${Math.floor(hours / 24)} days`;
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
    void readInfo();
  }, [readInfo]);

  const where = [info?.host?.hostname, info?.uptime !== undefined ? upFor(info.uptime) : null].filter(Boolean).join(' · ');
  return (
    <div className="cx-home cx-server">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-home-lbl mono">Server{where ? ` · ${where}` : ''}</span>
          <h1 className="cx-home-greet" title="Its name, in apps and on the network">
            {info?.name ? `${info.name}.` : '\u00a0'}
          </h1>
        </div>
      </header>
      <WaysIn />
      <div className="cx-server-cols">
        <Accounts loxone={info?.paired === true || info?.loxoneEnabled === true} />
        <ThisServer info={info} readInfo={readInfo} />
      </div>
    </div>
  );
}

// --- the ways in -------------------------------------------------------------

/** The ways apps and devices reach Sonn, each switched where it stands; why not, in its row's line. */
function WaysIn() {
  const api = useApi();
  const [ways, setWays] = useState<AccessWays | null>(null);
  const [busy, setBusy] = useState<Way | null>(null);
  const [said, setSaid] = useState<{ way: Way; text: string } | null>(null);

  const read = useCallback((): void => {
    void api
      .accessWays()
      .then(setWays)
      .catch(() => undefined);
  }, [api]);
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
      <Head word="access" />
      <ol className="cx-setup-list">
        {offered.map(({ way, name }) => {
          const state = ways?.[way] ?? undefined;
          const on = state?.on === true;
          const line = said?.way === way ? said.text : on && state ? wayLine(state) : WAY_FOR[way];
          const toggle = <Toggle on={on} onChange={(next) => void flip(way, next)} busy={busy === way} disabled={!state || (busy !== null && busy !== way)} title={`${name}: ${on ? 'turn off' : 'turn on'}`} />;
          return <SetupRow key={way} mark={WAY_MARK[way]} name={name} line={line} on={on} act={toggle} />;
        })}
      </ol>
    </section>
  );
}

// --- who can sign in ---------------------------------------------------------

function Accounts({ loxone }: { loxone: boolean }) {
  const api = useApi();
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
        word="accounts"
        act={
          <button type="button" className="cx-home-lbl mono" data-act onClick={() => setAdding((was) => !was)} aria-expanded={adding}>
            {adding ? 'cancel' : 'add'}
          </button>
        }
      />
      {adding && (
        <div className="cx-set-under">
          <AddSomeone busy={busy === '+'} add={(username, password) => change('+', () => api.saveAccount({ username, password, admin: false }))} />
          <Said text={said?.who === '+' ? said.text : null} />
          <p className="cx-set-say">An admin changes what is here; the others listen, here and in the apps.</p>
        </div>
      )}
      {(accounts ?? []).map((account) => {
        const you = account.username === me;
        const opened = open === account.username;
        const role = [account.admin ? 'admin' : 'listens', account.source === 'loxone' ? 'from Loxone' : null, you ? 'you' : null].filter(Boolean).join(' · ');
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
                  {opened ? 'Cancel' : 'Password'}
                </Act>
                {!you && (
                  <>
                    <Act onClick={() => void change(account.username, () => api.saveAccount({ username: account.username, admin: !account.admin }))} disabled={busy !== null}>
                      {account.admin ? 'Listens only' : 'Make admin'}
                    </Act>
                    <Act onClick={() => void change(account.username, () => api.removeAccount(account.username))} disabled={busy !== null}>
                      Remove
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
      {loxone && <Row name="Loxone users" note="they sign in as themselves" on act={<Word>On</Word>} />}
      <Said text={said?.who === '' ? said.text : null} />
    </section>
  );
}

// --- the server itself -------------------------------------------------------

function ThisServer({ info, readInfo }: { info: ServerInfo | null; readInfo: () => Promise<ServerInfo | null> }) {
  const api = useApi();
  const session = useSession();
  const updates = useUpdates(info);
  const [updating, setUpdating] = useState(false);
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
        setRestored(`${chosen.name} is not a configuration Sonn exported.`);
        return;
      }
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        setRestored(`${chosen.name} is not a configuration Sonn exported.`);
        return;
      }
      const { dropped } = await api.importConfig(config as Record<string, unknown>);
      setRestored(
        dropped.length === 0
          ? `Restored from ${chosen.name}.`
          : `Restored from ${chosen.name}. ${dropped.join(', ')} did not come along: another server sealed ${dropped.length === 1 ? 'that password' : 'those passwords'}. Add ${dropped.length === 1 ? 'it' : 'them'} again under accounts.`,
      );
    } catch (err) {
      setRestored(refused(err));
    } finally {
      setRestoring(false);
      if (file.current) file.current.value = '';
    }
  };

  const version = info?.version ? [info.version, info.buildChannel].filter(Boolean).join(' · ') : undefined;
  const loxone = !info
    ? undefined
    : info.paired
      ? `paired${info.miniserverIp ? ` with ${info.miniserverIp}` : ''} · ${info.zones ?? 0} room${info.zones === 1 ? '' : 's'}`
      : info.loxoneEnabled
        ? 'waiting for a Miniserver to pair'
        : 'not used';

  return (
    <section className="cx-home-sec cx-setup-sec">
      <Head word="this sonn" />
      <Row
        name="Version"
        note={version}
        on
        act={
          <Act onClick={() => setUpdating(true)} busy={updates.checking && !updates.found} disabled={!info} expanded={updating}>
            {updatesWord(updates)}
          </Act>
        }
      />
      <UpdatesDialog open={updating} onClose={() => setUpdating(false)} info={info} updates={updates} readInfo={readInfo} />
      <Row name="Loxone" note={loxone} on={info?.paired === true} act={<Word>{info?.paired ? 'On' : info?.loxoneEnabled ? 'Waiting' : 'Off'}</Word>} />
      <Row name="Log" note={problems === null ? undefined : problems === 0 ? 'nothing went wrong in the last hour' : `${problems} warning${problems === 1 ? '' : 's'} in the last hour`} on />
      <Row
        name="Backup"
        note="rooms, services and accounts in one file"
        on
        act={
          <Acts>
            <Act onClick={() => void backup()}>Export</Act>
            <Act onClick={() => file.current?.click()} busy={restoring}>
              Restore
            </Act>
          </Acts>
        }
      >
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(event) => void restore(event.target.files?.[0])} />
        <Said text={kept} />
        {restored && <p className="cx-set-say">{restored}</p>}
      </Row>
      {session?.clearServer && (
        <Row
          name="Clear this server"
          note="start over, new"
          on={clearing}
          act={
            <Act onClick={() => setClearing((now) => !now)} expanded={clearing}>
              {clearing ? 'Keep it' : 'Clear'}
            </Act>
          }
        >
          {clearing && <Clear clear={session.clearServer} />}
        </Row>
      )}
    </section>
  );
}

/**
 * Starting the server over. Seldom wanted and not to be undone, so it asks twice: the row opens what
 * goes, and the account's password under it is the yes. Nothing is coloured for it; the words say
 * what it does. Cleared, the player starts again at a new server's welcome (`Root`).
 */
function Clear({ clear }: { clear: (password: string) => Promise<string | null> }) {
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
          Clearing. The server starts again new.
        </span>
      ) : (
        <span className="cx-set-say">Rooms, services, accounts and any pairing with Loxone go. There is no undo.</span>
      )}
      <input
        className="cx-sx-input"
        type="password"
        aria-label="Your password, to clear"
        placeholder="your password"
        autoComplete="current-password"
        autoFocus
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <button className="cx-sx-btn" data-go type="submit" disabled={!password || busy}>
        Clear
      </button>
      <Said text={said} />
    </form>
  );
}

function NewPassword({ busy, save }: { busy: boolean; save: (password: string) => void }) {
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
        aria-label="The new password"
        placeholder="new password"
        autoComplete="new-password"
        autoFocus
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <button className="cx-sx-btn" data-go type="submit" disabled={!password || busy}>
        Save
      </button>
    </form>
  );
}

function AddSomeone({ busy, add }: { busy: boolean; add: (username: string, password: string) => Promise<boolean> }) {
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
        aria-label="Name"
        placeholder="name"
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
        aria-label="Password"
        placeholder="password"
        autoComplete="new-password"
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <button className="cx-sx-btn" data-go type="submit" disabled={!ready}>
        {busy ? 'Adding' : 'Add'}
      </button>
    </form>
  );
}
