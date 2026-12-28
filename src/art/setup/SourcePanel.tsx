/**
 * A source other than Spotify, in the settings panel: how it is signed in or added, and the
 * accounts it has, each opened to change it or take it out (`ServicePage`).
 *
 * The sign-in is each source's own (`SignIn`), in the panel's buttons and fields. A share, once
 * added, is part of the library and has nothing to show here.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { ServerConfig, StoredService } from '@/api/client';
import { SignIn, type Source } from '@/art/FirstMusic';
import { Btn, Item, Note, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { ServicePage } from '@/art/setup/ServicePage';
import { HEALTHY, readHealth, troubleOf, type Health } from '@/art/setup/health';
import { YouTubeHealth } from '@/art/setup/YouTubeHealth';
import { useApi } from '@/state/ServerContext';

/** What each source asks before it is in, in a line. */
const ASKS: Partial<Record<Source, string>> = {
  applemusic: 'Sign in with your Apple ID, in a window of Apple’s own.',
  tidal: 'Tidal gives a code to enter on its site; this panel waits while you do.',
  amazonmusic: 'Pick your store and sign in at Amazon. It ends on an empty page whose address you paste here.',
  share: 'A folder shared on your network, like //nas/music. Its music joins your library.',
  jellyfin: 'The address of your Jellyfin server and an account on it.',
  subsonic: 'The address of your Subsonic or Navidrome server and an account on it.',
  ytmusic: 'YouTube Music signs in with the cookie of a browser that is signed in. A private window makes it last.',
  youtube: 'Works without anything: search and public playlists. A key of your own gives better search and the charts.',
  deezer: 'Works without anything for its catalogue. Your ARL adds your own playlists and recommendations.',
  soundcloud: 'SoundCloud signs in with the token of a browser that is signed in. A few tracks are protected and do not play.',
  musicassistant: 'Your Music Assistant server (2.7 or later), its address and a token.',
};

/** A row's line as the first word of a sentence. */
function capital(line: string | undefined): string | undefined {
  return line ? line[0]?.toUpperCase() + line.slice(1) : undefined;
}

/** What stands under an account's name: who it is, or where. */
function describe(account: StoredService): string {
  if (account.provider === 'tidal') return account.tidal ? `Signed in${account.tidal.userName ? ` as ${account.tidal.userName}` : ''}` : 'Signed out';
  if (account.provider === 'amazonmusic') return account.amazonMusic?.accountName ? `Signed in as ${account.amazonMusic.accountName}` : 'Plays in your rooms';
  if (account.provider === 'jellyfin') return [account.jellyfinUsername, account.jellyfinUrl?.replace(/^https?:\/\//, '')].filter(Boolean).join(' at ');
  if (account.provider === 'subsonic') return [account.subsonicUsername, account.subsonicUrl?.replace(/^https?:\/\//, '')].filter(Boolean).join(' at ');
  if (account.provider === 'musicassistant')
    return `${account.host ?? ''}${account.port ? `:${account.port}` : ''} · ${account.mode === 'sink' ? 'the rooms play through its players' : 'plays into the rooms'}`;
  return 'Plays in your rooms';
}

export function SourcePanel({ open, source, name, mark, onClose }: { open: boolean; source: { id: Source; name: string } | null; name: string; mark: ReactNode; onClose: () => void }) {
  const api = useApi();
  const [accounts, setAccounts] = useState<StoredService[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [health, setHealth] = useState<Health>(HEALTHY);
  const id = source?.id ?? null;

  const read = useCallback(
    (): Promise<void> =>
      id
        ? api
            .serverConfig()
            .then(async (config: ServerConfig) => {
              const mine = (config.content?.streamingServices ?? []).filter((service) => service.provider === id);
              setAccounts(mine);
              setHealth(await readHealth(api, mine));
            })
            .catch(() => setAccounts((now) => now ?? []))
        : Promise.resolve(),
    [api, id],
  );
  useEffect(() => {
    if (!open) return;
    setAccounts(null);
    setAdding(false);
    setAdded(null);
    setOpened(null);
    void read();
  }, [open, read]);

  const account = accounts?.find((entry) => entry.id === opened) ?? null;
  const share = id === 'share';
  const any = (accounts?.length ?? 0) > 0;
  const signIn = id && (adding || (!any && !share) || (share && !added));
  /* Green only when it plays: an account to sign in again says so in the head. */
  const stuck = (accounts ?? []).filter((entry) => troubleOf(entry, health)?.signIn).length;
  const state =
    accounts === null
      ? null
      : stuck > 0
        ? { text: stuck === accounts.length ? 'Sign in again' : `${stuck} of ${accounts.length} accounts to sign in again`, ok: false }
        : any || added
          ? { text: share ? 'Added to your library' : 'In your music', ok: true }
          : { text: share ? 'Nothing added yet' : 'Not signed in', ok: false };

  return (
    <SettingsPanel open={open} onClose={onClose} label={name} mark={mark} title={name} state={state}>
      <div className="cx-sx-turn" key={account ? account.id : 'list'}>
        {account && id ? (
          <SubPage back={() => setOpened(null)} backTo={name} title={account.label}>
            <ServicePage stored={account} source={id} asks={ASKS[id]} trouble={troubleOf(account, health)} reload={read} gone={() => setOpened(null)} />
          </SubPage>
        ) : (
          <>
            {any && (
              <>
                <span className="cx-sx-lbl">Accounts</span>
                {accounts?.map((entry) => (
                  <Item key={entry.id} name={entry.label} desc={capital(troubleOf(entry, health)?.line) ?? describe(entry)} onOpen={() => setOpened(entry.id)} />
                ))}
              </>
            )}
            {any && (id === 'ytmusic' || id === 'youtube') && <YouTubeHealth music={id === 'ytmusic'} accounts={(accounts ?? []).map((account) => account.id)} />}
            {added && <Note text={share ? `${added} is in your library. It is read in the background.` : added === 'in' ? 'Signed in.' : `Signed in as ${added}.`} />}
            {id && (
              <>
                <span className="cx-sx-lbl">{share ? 'Add a share' : any ? 'Another account' : 'Sign in'}</span>
                {signIn ? (
                  <Item name={share || id === 'jellyfin' || id === 'subsonic' || id === 'musicassistant' ? 'Where it is' : 'Your account'} desc={ASKS[id]}>
                    <SignIn
                      id={id}
                      name={source?.name ?? name}
                      onIn={(as) => {
                        setAdded(as);
                        setAdding(false);
                        void read();
                      }}
                    />
                  </Item>
                ) : (
                  <Item
                    name={share ? 'Another share' : 'Add an account'}
                    desc={share ? ASKS.share : 'For a second person in the house.'}
                    control={<Btn onClick={() => (share ? setAdded(null) : setAdding(true))}>{share ? 'Add' : 'Sign in'}</Btn>}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </SettingsPanel>
  );
}
