/**
 * A source other than Spotify, in the settings panel: how it is signed in or added, and the
 * accounts it has, each of which can be taken out again.
 *
 * The sign-in is each source's own (`SignIn`), in the panel's buttons and fields. A share, once
 * added, is part of the library and has nothing to show here.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { ServerConfig } from '@/api/client';
import { SignIn, refused, type Source } from '@/art/FirstMusic';
import { Btn, Item, Note, SettingsPanel } from '@/art/settings/Panel';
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

type Account = { id: string; label: string };

export function SourcePanel({
  open,
  source,
  name,
  mark,
  onClose,
}: {
  open: boolean;
  source: { id: Source; name: string } | null;
  name: string;
  mark: ReactNode;
  onClose: () => void;
}) {
  const api = useApi();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const id = source?.id ?? null;

  const read = useCallback(() => {
    if (!id) return;
    api
      .serverConfig()
      .then((config: ServerConfig) => setAccounts((config.content?.streamingServices ?? []).filter((service) => service.provider === id).map(({ id: key, label }) => ({ id: key, label }))))
      .catch(() => setAccounts([]));
  }, [api, id]);
  useEffect(() => {
    if (!open) return;
    setAccounts(null);
    setAdding(false);
    setSaid(null);
    setAdded(null);
    read();
  }, [open, read]);

  const remove = async (account: Account): Promise<void> => {
    setBusy(account.id);
    setSaid(null);
    try {
      await api.removeService(account.id);
      read();
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setBusy(null);
    }
  };

  const share = id === 'share';
  const any = (accounts?.length ?? 0) > 0;
  const signIn = id && (adding || (!any && !share) || (share && !added));
  const state = accounts === null ? null : any || added ? { text: share ? 'Added to your library' : 'In your music', ok: true } : { text: share ? 'Nothing added yet' : 'Not signed in', ok: false };

  return (
    <SettingsPanel open={open} onClose={onClose} label={name} mark={mark} title={name} state={state}>
      {any && (
        <>
          <span className="cx-sx-lbl">Accounts</span>
          {accounts?.map((account) => (
            <Item
              key={account.id}
              name={account.label}
              desc="Plays in your rooms"
              control={
                <Btn quiet onClick={() => void remove(account)} busy={busy === account.id} disabled={busy !== null}>
                  Remove
                </Btn>
              }
            />
          ))}
          <Note text={said} alert />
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
                  read();
                }}
              />
            </Item>
          ) : (
            <Item
              name={share ? 'Another share' : 'Add an account'}
              desc={share ? ASKS.share : 'For a second person in the house.'}
              control={
                <Btn onClick={() => (share ? setAdded(null) : setAdding(true))}>
                  {share ? 'Add' : 'Sign in'}
                </Btn>
              }
            />
          )}
        </>
      )}
    </SettingsPanel>
  );
}
