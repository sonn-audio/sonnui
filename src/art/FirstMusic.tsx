/**
 * Signing in to a source, in its settings panel (`SourcePanel`): what each asks for and the wait
 * while it is done elsewhere. With it, what more the setup shares: the ways in (`WAYS`), the sources
 * and how they stand in the configuration, why something did not work, and copying.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, type AccessWays, type ServerConfig } from '@/api/client';
import { useApi } from '@/state/ServerContext';

/** How often a sign-in elsewhere is asked after. */
const SIGN_IN_POLL_MS = 3000;
/** How long a sign-in elsewhere is waited for before the row gives up and can be tried again. */
const SIGN_IN_WAIT_MS = 5 * 60_000;

/** Why it did not work, in words for whoever tried. */
export function refused(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return 'The server is not answering. Try again in a moment.';
    if (err.status === 401 || err.status === 403) return 'Your admin rights ran out. Sign in again from the ring, top right.';
    if (err.message && err.message !== err.code) return err.message;
  }
  return 'That did not work. Try again.';
}

/**
 * Copies, also where the clipboard is not offered: a server on the network is opened over http,
 * and browsers keep `navigator.clipboard` to secure pages.
 */
export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

// --- the ways in -------------------------------------------------------------

export type Way = keyof AccessWays;

export const WAYS: { way: Way; name: string; say: string }[] = [
  { way: 'dlna', name: 'DLNA', say: 'For smart TVs, receivers and network players. They find Sonn on the network as a media library, streaming services included.' },
  { way: 'subsonic', name: 'Subsonic', say: 'For music apps like Symfonium, Amperfy or DSub. Give the app this address and sign in with your account.' },
  { way: 'jellyfin', name: 'Jellyfin', say: 'For Finamp and other apps made for Jellyfin. Give the app this address and sign in with your account.' },
  { way: 'webdav', name: 'Network drive', say: 'Your music folder in Finder or Explorer, over WebDAV. Drag albums in and Sonn picks them up by itself.' },
];

// --- the music ---------------------------------------------------------------

export type Source = 'spotify' | 'applemusic' | 'tidal' | 'amazonmusic' | 'share' | 'jellyfin' | 'subsonic';

/** Who a source is signed in as, once it is in: the account's name, or just that it is. */
export type Ins = Partial<Record<Source, string>>;

/** What the server has already, from its configuration: here, and in Music's sources (`SourcesSetup`). */
export function sourcesIn(config: ServerConfig): Ins {
  const found: Ins = {};
  const account = config.content?.spotify?.accounts?.[0];
  if (account) found.spotify = account.displayName || account.name || account.user || 'in';
  for (const service of config.content?.streamingServices ?? []) {
    if (service.provider === 'applemusic' || service.provider === 'tidal' || service.provider === 'amazonmusic' || service.provider === 'jellyfin' || service.provider === 'subsonic') {
      found[service.provider] ??= 'in';
    }
  }
  return found;
}

export const SERVICES: { id: Source; name: string; act: string }[] = [
  { id: 'spotify', name: 'Spotify', act: 'sign in ↗' },
  { id: 'applemusic', name: 'Apple Music', act: 'sign in ↗' },
  { id: 'tidal', name: 'Tidal', act: 'sign in' },
  { id: 'amazonmusic', name: 'Amazon Music', act: 'sign in ↗' },
];

export const OWN: { id: Source; name: string; act: string }[] = [
  { id: 'share', name: 'A share on your network', act: 'add' },
  { id: 'jellyfin', name: 'Jellyfin', act: 'add' },
  { id: 'subsonic', name: 'Subsonic', act: 'add' },
];

/** The latest of a callback, for an effect that must not start again each time it is new. */
function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/** A row's sign-in, under it: what each source asks for, and the wait while it is done elsewhere. */
export function SignIn({ id, name, onIn }: { id: Source; name: string; onIn: (as: string) => void }) {
  if (id === 'spotify') return <Spotify onIn={onIn} />;
  if (id === 'applemusic') return <AppleMusic onIn={onIn} />;
  if (id === 'tidal') return <Tidal onIn={onIn} />;
  if (id === 'amazonmusic') return <Amazon onIn={onIn} />;
  return <Server id={id} name={name} onIn={onIn} />;
}

/** The one thing to press: the panel's filled button. */
function Go({ children, onClick, disabled, submit }: { children: ReactNode; onClick?: () => void; disabled?: boolean; submit?: boolean }) {
  return (
    <button type={submit ? 'submit' : 'button'} className="cx-sx-btn" data-go onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function Waiting({ children }: { children: ReactNode }) {
  return (
    <span className="cx-first-wait" role="status">
      <i aria-hidden="true" />
      {children}
    </span>
  );
}

export function Said({ text }: { text: string | null }) {
  return text ? (
    <p className="cx-sx-note" role="alert">
      {text}
    </p>
  ) : null;
}

/**
 * Opens a tab at once, while the press still counts as one, and points it where it should go once
 * the server has said: a tab opened after an answer is a pop-up, and Safari stops it.
 */
function tabNow(): Window | null {
  return window.open('', '_blank');
}

/** Spotify signs in in a tab of its own; the account shows up in the configuration after it. */
function Spotify({ onIn }: { onIn: (as: string) => void }) {
  const api = useApi();
  const landed = useLatest(onIn);
  const [waiting, setWaiting] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const before = useRef(0);

  const start = async (): Promise<void> => {
    const tab = tabNow();
    setSaid(null);
    try {
      before.current = (await api.serverConfig()).content?.spotify?.accounts?.length ?? 0;
      const link = await api.spotifyLink();
      if (tab) tab.location.href = link;
      else window.open(link, '_blank');
      setWaiting(true);
    } catch (err) {
      tab?.close();
      setSaid(refused(err));
    }
  };

  useEffect(() => {
    if (!waiting) return undefined;
    const until = Date.now() + SIGN_IN_WAIT_MS;
    const timer = window.setInterval(() => {
      if (Date.now() > until) {
        setWaiting(false);
        setSaid('Spotify did not come back. Sign in again.');
        return;
      }
      api
        .serverConfig()
        .then((config) => {
          const accounts = config.content?.spotify?.accounts ?? [];
          if (accounts.length <= before.current) return;
          const account = accounts[accounts.length - 1];
          landed.current(account?.displayName || account?.name || account?.user || 'in');
        })
        .catch(() => undefined);
    }, SIGN_IN_POLL_MS);
    return () => window.clearInterval(timer);
  }, [waiting, api, landed]);

  return (
    <div className="cx-sx-signin">
      {waiting ? (
        <>
          <span>Sign in in the tab that opened, then come back here.</span>
          <Waiting>Waiting for Spotify</Waiting>
        </>
      ) : (
        <Go onClick={() => void start()}>
          Sign in at Spotify
        </Go>
      )}
      <Said text={said} />
    </div>
  );
}

/** Apple's sign-in runs in a window of its own, from the server's page, which posts the token back. */
function AppleMusic({ onIn }: { onIn: (as: string) => void }) {
  const api = useApi();
  const landed = useLatest(onIn);
  const [waiting, setWaiting] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    if (!waiting) return undefined;
    const onMessage = (event: MessageEvent): void => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; token?: string } | null;
      if (data?.type === 'applemusic-auth-close') {
        setWaiting(false);
        return;
      }
      if (data?.type !== 'applemusic-token' || !data.token) return;
      setWaiting(false);
      api
        .addService({ provider: 'applemusic', label: 'Apple Music', userToken: data.token })
        .then(() => landed.current('in'))
        .catch((err: unknown) => setSaid(refused(err)));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [waiting, api, landed]);

  const start = (): void => {
    setSaid(null);
    const page = window.open(api.appleMusicSignIn(), 'sonn-applemusic', 'popup,width=520,height=420');
    if (!page) {
      setSaid('The browser stopped the sign-in window. Allow pop-ups for Sonn and try again.');
      return;
    }
    setWaiting(true);
  };

  return (
    <div className="cx-sx-signin">
      {waiting ? (
        <>
          <span>Sign in with your Apple ID in the window that opened.</span>
          <Waiting>Waiting for Apple Music</Waiting>
        </>
      ) : (
        <Go onClick={start}>
          Sign in with Apple
        </Go>
      )}
      <Said text={said} />
    </div>
  );
}

/** Tidal hands out a code to enter at its own page; the row waits for it to be entered. */
function Tidal({ onIn }: { onIn: (as: string) => void }) {
  const api = useApi();
  const landed = useLatest(onIn);
  const [login, setLogin] = useState<{ loginId: string; userCode: string; verificationUri: string; verificationUriComplete: string; interval: number } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .tidalLogin()
      .then((started) => live && setLogin(started))
      .catch((err: unknown) => live && setSaid(refused(err)));
    return () => {
      live = false;
    };
  }, [api]);

  useEffect(() => {
    if (!login || adding) return undefined;
    const timer = window.setInterval(
      () => {
        api
          .tidalLoginStatus(login.loginId)
          .then((status) => {
            if (status.state === 'pending') return;
            if (status.state === 'error') {
              setLogin(null);
              setSaid(status.message || 'Tidal did not accept the sign-in.');
              return;
            }
            setAdding(true);
            api
              .addService({ provider: 'tidal', label: 'Tidal', tidalLoginId: login.loginId, tidalQuality: 'LOSSLESS' })
              .then(() => landed.current(status.userName || 'in'))
              .catch((err: unknown) => {
                setAdding(false);
                setLogin(null);
                setSaid(refused(err));
              });
          })
          .catch(() => undefined);
      },
      Math.max(2, login.interval || 3) * 1000,
    );
    return () => window.clearInterval(timer);
  }, [login, adding, api, landed]);

  const host = login ? login.verificationUri.replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
  return (
    <div className="cx-sx-signin">
      {login ? (
        <>
          <span>
            At{' '}
            <a href={login.verificationUriComplete} target="_blank" rel="noreferrer">
              {host}
            </a>
            , enter
          </span>
          <code className="cx-first-code">{login.userCode}</code>
          <Waiting>{adding ? 'Adding Tidal' : 'Waiting for Tidal'}</Waiting>
        </>
      ) : (
        !said && <Waiting>Asking Tidal for a code</Waiting>
      )}
      <Said text={said} />
    </div>
  );
}

/** The storefront a browser's language points at, when Amazon has one there. */
function guessCountry(storefronts: { country: string }[]): string {
  const region = (navigator.language.split('-')[1] ?? '').toUpperCase();
  return storefronts.find((s) => s.country.toUpperCase() === region)?.country ?? storefronts.find((s) => s.country.toUpperCase() === 'US')?.country ?? storefronts[0]?.country ?? '';
}

/**
 * Amazon's sign-in cannot come back to a server on a home network: it ends on a page of Amazon's
 * that shows nothing, and that page's address is what finishes it here.
 */
function Amazon({ onIn }: { onIn: (as: string) => void }) {
  const api = useApi();
  const [storefronts, setStorefronts] = useState<{ country: string; name: string }[]>([]);
  const [country, setCountry] = useState('');
  const [login, setLogin] = useState<{ loginId: string } | null>(null);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .amazonStorefronts()
      .then((found) => {
        if (!live) return;
        setStorefronts(found);
        setCountry(guessCountry(found));
      })
      .catch((err: unknown) => live && setSaid(refused(err)));
    return () => {
      live = false;
    };
  }, [api]);

  const start = async (): Promise<void> => {
    const tab = tabNow();
    setSaid(null);
    try {
      const started = await api.amazonLogin(country);
      if (tab) tab.location.href = started.url;
      else window.open(started.url, '_blank');
      setLogin({ loginId: started.loginId });
    } catch (err) {
      tab?.close();
      setSaid(refused(err));
    }
  };

  const finish = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!login || !address.trim() || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      const signed = await api.amazonLoginFinish(login.loginId, address.trim());
      await api.addService({ provider: 'amazonmusic', label: 'Amazon Music', amazonMusicLoginId: signed.loginId });
      onIn(signed.accountName || 'in');
    } catch (err) {
      setSaid(refused(err));
      setBusy(false);
    }
  };

  return (
    <div className="cx-sx-signin">
      {login ? (
        <form className="cx-sx-signin cx-sx-form" onSubmit={(event) => void finish(event)}>
          <span className="cx-first-say">Signed in, Amazon shows an empty page. Copy its address from the address bar into here.</span>
          <input
            className="cx-sx-input"
            aria-label="The address the sign-in ended on"
            placeholder="https://www.amazon…"
            autoFocus
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={address}
            disabled={busy}
            onChange={(event) => setAddress(event.target.value)}
          />
          <Go submit disabled={!address.trim() || busy}>
            {busy ? 'Adding' : 'Add'}
          </Go>
        </form>
      ) : (
        <>
          <label className="cx-first-country">
            <span className="cx-home-lbl mono">store</span>
            <select value={country} onChange={(event) => setCountry(event.target.value)} disabled={storefronts.length === 0}>
              {storefronts.map((s) => (
                <option key={s.country} value={s.country}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <Go onClick={() => void start()} disabled={!country}>
            Sign in at Amazon
          </Go>
        </>
      )}
      <Said text={said} />
    </div>
  );
}

/** `smb://nas/music`, `//nas/music` or `\\nas\music`, as the server and the folder on it. */
function readShare(address: string): { server: string; folder: string } | null {
  const plain = address.trim().replace(/^smb:/i, '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  const at = plain.indexOf('/');
  if (at <= 0 || at === plain.length - 1) return null;
  return { server: plain.slice(0, at), folder: plain.slice(at + 1) };
}

/** An address, a name and a password: a share, or a server of one's own, tried before it is kept. */
function Server({ id, name, onIn }: { id: Source; name: string; onIn: (as: string) => void }) {
  const api = useApi();
  const [address, setAddress] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const share = id === 'share';
  // A share may let guests in; a server signs somebody in.
  const ready = address.trim() !== '' && (share || (username.trim() !== '' && (id === 'jellyfin' || password !== ''))) && !busy;

  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready) return;
    setSaid(null);
    let found: { server: string; folder: string } | null = null;
    if (share) {
      found = readShare(address);
      if (!found) {
        setSaid('Give the share as the computer and the folder on it, like //nas/music.');
        return;
      }
    }
    setBusy(true);
    try {
      if (found) {
        const guest = username.trim() === '';
        await api.addShare({ name: found.folder.split('/').pop() || found.folder, ...found, guest, ...(guest ? {} : { username: username.trim(), password }) });
        onIn(`//${found.server}/${found.folder}`);
      } else {
        const url = address.trim();
        const who = username.trim();
        await api.addService(
          id === 'jellyfin'
            ? { provider: 'jellyfin', label: name, jellyfinUrl: url, jellyfinUsername: who, jellyfinPassword: password }
            : { provider: 'subsonic', label: name, subsonicUrl: url, subsonicUsername: who, subsonicPassword: password },
        );
        onIn(who);
      }
    } catch (err) {
      setSaid(refused(err));
      setBusy(false);
    }
  };

  return (
    <form className="cx-sx-signin cx-sx-form" onSubmit={(event) => void send(event)} data-busy={busy || undefined}>
      <input
        className="cx-sx-input"
        data-wide
        aria-label={share ? 'The share' : 'Address'}
        placeholder={share ? '//nas/music' : id === 'jellyfin' ? 'http://jellyfin:8096' : 'http://navidrome:4533'}
        autoFocus
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        value={address}
        disabled={busy}
        onChange={(event) => setAddress(event.target.value)}
      />
      <input
        className="cx-sx-input"
        aria-label="Name"
        placeholder={share ? 'name, if it asks' : 'name'}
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
        autoComplete="off"
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Go submit disabled={!ready}>
        {busy ? 'Trying' : 'Add'}
      </Go>
      <Said text={said} />
    </form>
  );
}
