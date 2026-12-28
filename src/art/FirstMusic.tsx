/**
 * Signing in to a source, in its settings panel (`SourcePanel`): what each asks for and the wait
 * while it is done elsewhere. With it, what more the setup shares: the ways in (`WAYS`), the sources
 * and how they stand in the configuration, why something did not work, and copying.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, type AccessWays, type ServerConfig, type StoredService } from '@/api/client';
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

export type Source = 'spotify' | 'applemusic' | 'tidal' | 'amazonmusic' | 'ytmusic' | 'youtube' | 'deezer' | 'soundcloud' | 'share' | 'jellyfin' | 'subsonic' | 'musicassistant';

/** The sources that are a service the server signs in to, by the server's name for each. */
const PROVIDERS: Source[] = ['applemusic', 'tidal', 'amazonmusic', 'ytmusic', 'youtube', 'deezer', 'soundcloud', 'jellyfin', 'subsonic', 'musicassistant'];

/** Who a source is signed in as, once it is in: the account's name, or just that it is. */
export type Ins = Partial<Record<Source, string>>;

/** What the server has already, from its configuration: here, and in Music's sources (`SourcesSetup`). */
export function sourcesIn(config: ServerConfig): Ins {
  const found: Ins = {};
  const account = config.content?.spotify?.accounts?.[0];
  if (account) found.spotify = account.displayName || account.name || account.user || 'in';
  for (const service of config.content?.streamingServices ?? []) {
    if (PROVIDERS.includes(service.provider as Source)) found[service.provider as Source] ??= 'in';
  }
  return found;
}

export const SERVICES: { id: Source; name: string; act: string }[] = [
  { id: 'spotify', name: 'Spotify', act: 'sign in ↗' },
  { id: 'applemusic', name: 'Apple Music', act: 'sign in ↗' },
  { id: 'tidal', name: 'Tidal', act: 'sign in' },
  { id: 'amazonmusic', name: 'Amazon Music', act: 'sign in ↗' },
  { id: 'ytmusic', name: 'YouTube Music', act: 'sign in' },
  { id: 'youtube', name: 'YouTube', act: 'add' },
  { id: 'deezer', name: 'Deezer', act: 'add' },
  { id: 'soundcloud', name: 'SoundCloud', act: 'sign in' },
];

export const OWN: { id: Source; name: string; act: string }[] = [
  { id: 'share', name: 'A share on your network', act: 'add' },
  { id: 'jellyfin', name: 'Jellyfin', act: 'add' },
  { id: 'subsonic', name: 'Subsonic', act: 'add' },
  { id: 'musicassistant', name: 'Music Assistant', act: 'add' },
];

/** The latest of a callback, for an effect that must not start again each time it is new. */
function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/**
 * A row's sign-in, under it: what each source asks for, and the wait while it is done elsewhere.
 * With `keep`, an account there already: the form starts from what it has and changes that
 * account, its name and the rest kept.
 */
export function SignIn({ id, name, onIn, keep }: { id: Source; name: string; onIn: (as: string) => void; keep?: StoredService | undefined }) {
  if (id === 'spotify') return <Spotify onIn={onIn} />;
  if (id === 'applemusic') return <AppleMusic onIn={onIn} keep={keep} />;
  if (id === 'tidal') return <Tidal onIn={onIn} keep={keep} />;
  if (id === 'amazonmusic') return <Amazon onIn={onIn} keep={keep} />;
  if (id === 'ytmusic' || id === 'youtube' || id === 'deezer' || id === 'soundcloud') return <Token id={id} name={name} onIn={onIn} keep={keep} />;
  if (id === 'musicassistant') return <Assistant name={name} onIn={onIn} keep={keep} />;
  return <Server id={id} name={name} onIn={onIn} keep={keep} />;
}

/** What a sign-in sends: a new account as it is, or the account kept with the sign-in over it. */
function over(keep: StoredService | undefined, service: Record<string, unknown> & { provider: string; label: string }): Record<string, unknown> & { provider: string; label: string } {
  return keep ? { ...keep, ...service, label: keep.label } : service;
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
function AppleMusic({ onIn, keep }: { onIn: (as: string) => void; keep?: StoredService | undefined }) {
  const api = useApi();
  const landed = useLatest(onIn);
  const [waiting, setWaiting] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  /* The token a sign-in fetches, pasted by hand: folded away until asked for. */
  const [pasting, setPasting] = useState(false);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  const paste = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!token.trim() || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      await api.addService(over(keep, { provider: 'applemusic', label: 'Apple Music', userToken: token.trim() }));
      landed.current('in');
    } catch (err) {
      setSaid(refused(err));
      setBusy(false);
    }
  };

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
        .addService(over(keep, { provider: 'applemusic', label: 'Apple Music', userToken: data.token }))
        .then(() => landed.current('in'))
        .catch((err: unknown) => setSaid(refused(err)));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [waiting, api, landed, keep]);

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
      ) : pasting ? (
        <form className="cx-sx-signin cx-sx-form" onSubmit={(event) => void paste(event)} data-busy={busy || undefined}>
          <span className="cx-first-say">The Music User Token a sign-in gives, copied from where it was fetched.</span>
          <textarea className="cx-sx-input cx-sx-area" aria-label="Music User Token" rows={3} spellCheck={false} autoCapitalize="none" autoCorrect="off" value={token} disabled={busy} onChange={(event) => setToken(event.target.value)} />
          <span className="cx-sx-pair">
            <Go submit disabled={!token.trim() || busy}>
              {busy ? 'Trying' : keep ? 'Save' : 'Add'}
            </Go>
            <button type="button" className="cx-sx-btn" data-quiet onClick={() => setPasting(false)} disabled={busy}>
              Sign in with Apple instead
            </button>
          </span>
        </form>
      ) : (
        <>
          <Go onClick={start}>Sign in with Apple</Go>
          <button type="button" className="cx-sx-btn" data-quiet onClick={() => setPasting(true)}>
            Paste a token instead
          </button>
        </>
      )}
      <Said text={said} />
    </div>
  );
}

/** Tidal hands out a code to enter at its own page; the row waits for it to be entered. */
function Tidal({ onIn, keep }: { onIn: (as: string) => void; keep?: StoredService | undefined }) {
  const api = useApi();
  const landed = useLatest(onIn);
  const [login, setLogin] = useState<{ loginId: string; userCode: string; verificationUri: string; verificationUriComplete: string; interval: number } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState(true);
  const [copied, setCopied] = useState(false);
  /* The sign-in waiting now, dropped at Tidal when the row goes or it is cancelled. */
  const waiting = useRef<string | null>(null);

  const start = useCallback((): (() => void) => {
    let live = true;
    setSaid(null);
    setCopied(false);
    setAsking(true);
    api
      .tidalLogin(keep?.id)
      .then((started) => {
        if (!live) return;
        waiting.current = started.loginId;
        setLogin(started);
      })
      .catch((err: unknown) => live && setSaid(refused(err)))
      .finally(() => live && setAsking(false));
    return () => {
      live = false;
    };
  }, [api, keep?.id]);
  useEffect(() => start(), [start]);
  useEffect(
    () => () => {
      if (waiting.current) void api.tidalLogout({ loginId: waiting.current }).catch(() => undefined);
    },
    [api],
  );

  const cancel = (): void => {
    if (login) void api.tidalLogout({ loginId: login.loginId }).catch(() => undefined);
    waiting.current = null;
    setLogin(null);
  };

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
            waiting.current = null;
            api
              // A token once pasted by hand gives way to the session.
              .addService(over(keep, { provider: 'tidal', label: 'Tidal', tidalLoginId: login.loginId, tidalQuality: keep?.tidalQuality ?? 'LOSSLESS', tidalAccessToken: '' }))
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
  }, [login, adding, api, landed, keep]);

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
          {!adding && (
            <button type="button" className="cx-sx-btn" data-quiet onClick={() => void copy(login.userCode).then(setCopied)}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
          <Waiting>{adding ? 'Adding Tidal' : 'Waiting for Tidal'}</Waiting>
          {!adding && (
            <button type="button" className="cx-sx-btn" data-quiet onClick={cancel}>
              Cancel
            </button>
          )}
        </>
      ) : asking ? (
        <Waiting>Asking Tidal for a code</Waiting>
      ) : (
        <Go onClick={() => void start()}>Ask Tidal for a code</Go>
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
function Amazon({ onIn, keep }: { onIn: (as: string) => void; keep?: StoredService | undefined }) {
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
        const kept = keep?.amazonMusic?.country;
        setCountry(kept && found.some((s) => s.country === kept) ? kept : guessCountry(found));
      })
      .catch((err: unknown) => live && setSaid(refused(err)));
    return () => {
      live = false;
    };
  }, [api, keep?.amazonMusic?.country]);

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
      await api.addService(over(keep, { provider: 'amazonmusic', label: 'Amazon Music', amazonMusicLoginId: signed.loginId }));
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
            {busy ? (keep ? 'Saving' : 'Adding') : keep ? 'Save' : 'Add'}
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
function Server({ id, name, onIn, keep }: { id: Source; name: string; onIn: (as: string) => void; keep?: StoredService | undefined }) {
  const api = useApi();
  const [address, setAddress] = useState((id === 'jellyfin' ? keep?.jellyfinUrl : keep?.subsonicUrl) ?? '');
  const [username, setUsername] = useState((id === 'jellyfin' ? keep?.jellyfinUsername : keep?.subsonicUsername) ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const share = id === 'share';
  // A share may let guests in; a server signs somebody in. An account kept keeps its password.
  const ready = address.trim() !== '' && (share || (username.trim() !== '' && (id === 'jellyfin' || keep !== undefined || password !== ''))) && !busy;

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
          over(
            keep,
            id === 'jellyfin'
              ? { provider: 'jellyfin', label: name, jellyfinUrl: url, jellyfinUsername: who, ...(password || !keep ? { jellyfinPassword: password } : {}) }
              : { provider: 'subsonic', label: name, subsonicUrl: url, subsonicUsername: who, ...(password || !keep ? { subsonicPassword: password } : {}) },
          ),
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
        autoFocus={!keep}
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
        placeholder={keep ? 'password, if it changed' : 'password'}
        autoComplete="off"
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Go submit disabled={!ready}>
        {busy ? 'Trying' : keep ? 'Save' : 'Add'}
      </Go>
      <Said text={said} />
    </form>
  );
}

// --- a service signed in to with something copied from it ---------------------------------

/**
 * What each service asks, copied from the service itself: YouTube Music's cookie, SoundCloud's
 * token; YouTube's key and Deezer's ARL only add to what works without them.
 */
const TOKENS: Record<'ytmusic' | 'youtube' | 'deezer' | 'soundcloud', { field: string; label: string; placeholder: string; needed: boolean; steps?: string[]; long?: boolean }> = {
  ytmusic: {
    field: 'ytmusicCookie',
    label: 'The cookie',
    placeholder: 'SID=…; HSID=…; SAPISID=…; __Secure-3PAPISID=…',
    needed: true,
    long: true,
    steps: [
      'Open a private window and sign in to music.youtube.com.',
      'Open the developer tools (F12), then Network, and click any request to music.youtube.com.',
      'Under Request Headers, copy everything after “cookie:” and paste it here.',
      'Close the private window without signing out: that keeps YouTube from replacing the cookie.',
    ],
  },
  youtube: { field: 'youtubeApiKey', label: 'API key, if you have one', placeholder: 'AIza… (not needed)', needed: false },
  deezer: { field: 'deezerArl', label: 'ARL, if you have one', placeholder: 'ARL (not needed)', needed: false },
  soundcloud: {
    field: 'soundcloudOauthToken',
    label: 'The token',
    placeholder: 'the value after “OAuth ”',
    needed: true,
    steps: ['Sign in at soundcloud.com.', 'Open the developer tools (F12), then Network, and click a request to api-v2.soundcloud.com.', 'Copy the value after “OAuth ” in its Authorization header and paste it here.'],
  },
};

function Token({ id, name, onIn, keep }: { id: 'ytmusic' | 'youtube' | 'deezer' | 'soundcloud'; name: string; onIn: (as: string) => void; keep?: StoredService | undefined }) {
  const api = useApi();
  const ask = TOKENS[id];
  const kept = keep?.[ask.field];
  const [value, setValue] = useState(typeof kept === 'string' ? kept : '');
  const [potUrl, setPotUrl] = useState(keep?.ytmusicPoTokenUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const ready = (!ask.needed || value.trim() !== '') && !busy;

  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setSaid(null);
    try {
      await api.addService(
        over(keep, {
          provider: id,
          label: name,
          // On an account kept, empty takes away a key that only added.
          ...(value.trim() || keep ? { [ask.field]: value.trim() } : {}),
          ...(id === 'ytmusic' ? { ytmusicPoTokenUrl: potUrl.trim() } : {}),
        }),
      );
      onIn('in');
    } catch (err) {
      setSaid(refused(err));
      setBusy(false);
    }
  };

  return (
    <form className="cx-sx-signin cx-sx-form" onSubmit={(event) => void send(event)} data-busy={busy || undefined}>
      {ask.steps && (
        <ol className="cx-sx-steps">
          {ask.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      {ask.long ? (
        <textarea className="cx-sx-input cx-sx-area" aria-label={ask.label} placeholder={ask.placeholder} rows={4} spellCheck={false} autoCapitalize="none" autoCorrect="off" value={value} disabled={busy} onChange={(event) => setValue(event.target.value)} />
      ) : (
        <input className="cx-sx-input" data-wide aria-label={ask.label} placeholder={ask.placeholder} autoComplete="off" spellCheck={false} autoCapitalize="none" autoCorrect="off" value={value} disabled={busy} onChange={(event) => setValue(event.target.value)} />
      )}
      {id === 'ytmusic' && (
        <>
          <span className="cx-first-say">For 256 kbps streams, the address of your own PO Token helper (bgutil, port 4416). Empty plays at standard quality.</span>
          <input className="cx-sx-input" data-wide aria-label="PO Token helper" placeholder="http://127.0.0.1:4416 (not needed)" autoComplete="off" spellCheck={false} autoCapitalize="none" value={potUrl} disabled={busy} onChange={(event) => setPotUrl(event.target.value)} />
        </>
      )}
      <Go submit disabled={!ready}>
        {busy ? 'Trying' : keep ? 'Save' : ask.needed ? 'Sign in' : 'Add'}
      </Go>
      <Said text={said} />
    </form>
  );
}

// --- Music Assistant -------------------------------------------------------------

/** Music Assistant: where it is, its key, and whether it plays into the rooms or the rooms play through it. */
function Assistant({ name, onIn, keep }: { name: string; onIn: (as: string) => void; keep?: StoredService | undefined }) {
  const api = useApi();
  const [address, setAddress] = useState(keep?.host ? `${keep.host}:${keep.port ?? 8095}` : '');
  const [key, setKey] = useState(keep?.apiKey ?? '');
  const [mode, setMode] = useState<'source' | 'sink'>(keep?.mode === 'sink' ? 'sink' : 'source');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const ready = address.trim() !== '' && key.trim() !== '' && !busy;

  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready) return;
    const [host = '', portText] = address.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').split(':');
    const port = Number(portText);
    setBusy(true);
    setSaid(null);
    try {
      await api.addService(over(keep, { provider: 'musicassistant', label: name, host: host || '127.0.0.1', port: Number.isInteger(port) && port > 0 ? port : 8095, apiKey: key.trim(), mode }));
      onIn('in');
    } catch (err) {
      setSaid(refused(err));
      setBusy(false);
    }
  };

  return (
    <form className="cx-sx-signin cx-sx-form" onSubmit={(event) => void send(event)} data-busy={busy || undefined}>
      <input className="cx-sx-input" data-wide aria-label="Address" placeholder="homeassistant.local:8095" autoFocus={!keep} spellCheck={false} autoCapitalize="none" autoCorrect="off" value={address} disabled={busy} onChange={(event) => setAddress(event.target.value)} />
      <input className="cx-sx-input" data-wide type="password" aria-label="Token" placeholder="a long-lived token from your Music Assistant account" autoComplete="off" value={key} disabled={busy} onChange={(event) => setKey(event.target.value)} />
      <div className="cx-sx-choose" role="radiogroup" aria-label="How it works with the rooms">
        {(
          [
            ['source', 'It plays into the rooms'],
            ['sink', 'The rooms play through its players'],
          ] as const
        ).map(([value, label]) => (
          <button key={value} type="button" role="radio" className="cx-sx-opt" aria-checked={mode === value} data-on={mode === value || undefined} onClick={() => setMode(value)} disabled={busy}>
            {label}
          </button>
        ))}
      </div>
      <span className="cx-first-say">
        {mode === 'source'
          ? 'Music Assistant streams into this server, and each room plays it through its own speaker, beside every other source.'
          : 'Music Assistant’s own players (Sonos, Chromecast and the like) become the rooms’ speakers; no sound passes through this server.'}
      </span>
      <Go submit disabled={!ready}>
        {busy ? 'Trying' : keep ? 'Save' : 'Add'}
      </Go>
      <Said text={said} />
    </form>
  );
}
