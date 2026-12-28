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
import { t, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/** What each source asks before it is in, in a line. */
function asksOf(id: Source): string | undefined {
  return id === 'spotify' ? undefined : t(`sourcePanel.asks.${id}`);
}

/** A row's line as the first word of a sentence. */
function capital(line: string | undefined): string | undefined {
  return line ? line[0]?.toUpperCase() + line.slice(1) : undefined;
}

/** Who at where, or the one of the two there is. */
function userAt(user: string | undefined, where: string | undefined): string {
  return user && where ? t('sourcePanel.userAt', { user, where }) : (user || where || '');
}

/** What stands under an account's name: who it is, or where. */
function describe(account: StoredService): string {
  if (account.provider === 'tidal') return account.tidal ? (account.tidal.userName ? t('sourcePanel.signedInAs', { name: account.tidal.userName }) : t('sourcePanel.signedIn')) : t('sourcePanel.signedOut');
  if (account.provider === 'amazonmusic') return account.amazonMusic?.accountName ? t('sourcePanel.signedInAs', { name: account.amazonMusic.accountName }) : t('sourcePanel.playsInRooms');
  if (account.provider === 'jellyfin') return userAt(account.jellyfinUsername, account.jellyfinUrl?.replace(/^https?:\/\//, ''));
  if (account.provider === 'subsonic') return userAt(account.subsonicUsername, account.subsonicUrl?.replace(/^https?:\/\//, ''));
  if (account.provider === 'musicassistant')
    return `${account.host ?? ''}${account.port ? `:${account.port}` : ''} · ${t(account.mode === 'sink' ? 'sourcePanel.modeSink' : 'sourcePanel.modeSource')}`;
  return t('sourcePanel.playsInRooms');
}

export function SourcePanel({ open, source, name, mark, onClose }: { open: boolean; source: { id: Source; name: string } | null; name: string; mark: ReactNode; onClose: () => void }) {
  const api = useApi();
  const t = useT();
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
        ? { text: stuck === accounts.length ? t('sourcePanel.signInAgain') : t('sourcePanel.someToSignIn', { stuck, count: accounts.length }), ok: false }
        : any || added
          ? { text: t(share ? 'sourcePanel.addedToLibrary' : 'sourcePanel.inYourMusic'), ok: true }
          : { text: t(share ? 'sourcePanel.nothingAdded' : 'sourcePanel.notSignedIn'), ok: false };

  return (
    <SettingsPanel open={open} onClose={onClose} label={name} mark={mark} title={name} state={state}>
      <div className="cx-sx-turn" key={account ? account.id : 'list'}>
        {account && id ? (
          <SubPage back={() => setOpened(null)} backTo={name} title={account.label}>
            <ServicePage stored={account} source={id} asks={asksOf(id)} trouble={troubleOf(account, health)} reload={read} gone={() => setOpened(null)} />
          </SubPage>
        ) : (
          <>
            {any && (
              <>
                <span className="cx-sx-lbl">{t('sourcePanel.accounts')}</span>
                {accounts?.map((entry) => (
                  <Item key={entry.id} name={entry.label} desc={capital(troubleOf(entry, health)?.line) ?? describe(entry)} onOpen={() => setOpened(entry.id)} />
                ))}
              </>
            )}
            {any && (id === 'ytmusic' || id === 'youtube') && <YouTubeHealth music={id === 'ytmusic'} accounts={(accounts ?? []).map((account) => account.id)} />}
            {added && <Note text={share ? t('sourcePanel.shareAdded', { share: added }) : added === 'in' ? t('sourcePanel.signedInDot') : t('sourcePanel.signedInAsDot', { name: added })} />}
            {id && (
              <>
                <span className="cx-sx-lbl">{t(share ? 'sourcePanel.addShare' : any ? 'sourcePanel.anotherAccount' : 'sourcePanel.signIn')}</span>
                {signIn ? (
                  <Item name={t(share || id === 'jellyfin' || id === 'subsonic' || id === 'musicassistant' ? 'sourcePanel.whereItIs' : 'sourcePanel.yourAccount')} desc={asksOf(id)}>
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
                    name={t(share ? 'sourcePanel.anotherShare' : 'sourcePanel.addAccount')}
                    desc={share ? asksOf('share') : t('sourcePanel.secondPerson')}
                    control={<Btn onClick={() => (share ? setAdded(null) : setAdding(true))}>{t(share ? 'sourcePanel.add' : 'sourcePanel.signIn')}</Btn>}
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
