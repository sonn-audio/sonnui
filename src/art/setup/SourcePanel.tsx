/**
 * A source other than Spotify, in the settings panel: how it is signed in or added, and the
 * accounts it has (`ServicePage`). One account is the panel itself; only of more there is a list to
 * open them from.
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

  const only = accounts?.length === 1 ? accounts[0]! : null;
  const account = only ?? accounts?.find((entry) => entry.id === opened) ?? null;
  const share = id === 'share';
  const any = (accounts?.length ?? 0) > 0;
  const signIn = (!any && !share) || (share && !added);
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

  const landed = (as: string): void => {
    setAdded(as);
    setAdding(false);
    void read();
  };
  const youtube = any && (id === 'ytmusic' || id === 'youtube') && <YouTubeHealth music={id === 'ytmusic'} accounts={(accounts ?? []).map((entry) => entry.id)} />;
  const second = any && id && (
    <>
      <p className="cx-set-say">{t('sourcePanel.secondPerson')}</p>
      <SignIn id={id} name={source?.name ?? name} onIn={landed} />
    </>
  );
  const page = account && id && (
    <ServicePage
      key={account.id}
      stored={account}
      source={id}
      asks={asksOf(id)}
      trouble={troubleOf(account, health)}
      where={describe(account)}
      another={only ? second : null}
      reload={read}
      gone={() => setOpened(null)}
    />
  );

  return (
    <SettingsPanel open={open} onClose={onClose} label={name} mark={mark} title={name} state={state}>
      <div className="cx-sx-turn" key={account ? account.id : 'list'}>
        {account && !only ? (
          <SubPage back={() => setOpened(null)} backTo={name} title={account.label}>
            {page}
          </SubPage>
        ) : (
          <>
            {page}
            {any && !only && (
              <>
                <span className="cx-sx-lbl">{t('sourcePanel.accounts')}</span>
                {accounts?.map((entry) => (
                  <Item key={entry.id} name={entry.label} desc={troubleOf(entry, health)?.line ?? describe(entry)} onOpen={() => setOpened(entry.id)} />
                ))}
                <Item name={t('sourcePanel.addAccount')} onOpen={() => setAdding((was) => !was)} expanded={adding}>
                  {adding && second}
                </Item>
              </>
            )}
            {youtube}
            {added && <Note text={share ? t('sourcePanel.shareAdded', { share: added }) : added === 'in' ? t('sourcePanel.signedInDot') : t('sourcePanel.signedInAsDot', { name: added })} />}
            {accounts && id && !any && (
              <>
                <span className="cx-sx-lbl">{t(share ? 'sourcePanel.addShare' : 'sourcePanel.signIn')}</span>
                {signIn ? (
                  <Item name={t(share || id === 'jellyfin' || id === 'subsonic' || id === 'musicassistant' ? 'sourcePanel.whereItIs' : 'sourcePanel.yourAccount')} desc={asksOf(id)}>
                    <SignIn id={id} name={source?.name ?? name} onIn={landed} />
                  </Item>
                ) : (
                  <Item name={t('sourcePanel.anotherShare')} desc={asksOf('share')} control={<Btn onClick={() => setAdded(null)}>{t('sourcePanel.add')}</Btn>} />
                )}
              </>
            )}
          </>
        )}
      </div>
    </SettingsPanel>
  );
}
