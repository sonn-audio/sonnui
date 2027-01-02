/**
 * One account of a service, in its panel (`SourcePanel`): what it sounds like (Tidal's quality, Apple
 * Music's lossless), then the account itself: its name, and as words on one line what is seldom wanted:
 * signing in again, a second account, taking it out. What is pressed opens under that line.
 *
 * The server keeps an account as it is last sent, so every change goes back with the whole account
 * under it (`saveService`). What it signs in with is the sign-in of the panel (`SignIn`), started
 * from what the account has.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { StoredService, TidalQuality } from '@/api/client';
import { SignIn, type Source } from '@/art/FirstMusic';
import { Group } from '@/art/settings/Panel';
import { Act, ChoiceRow, Field, Row, Said, useChange } from '@/art/setup/parts';
import type { Trouble } from '@/art/setup/health';
import { Lossless } from '@/art/setup/Lossless';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/* Each in words under `servicePage.qualities`, and in short under `health.quality`. */
const QUALITIES: TidalQuality[] = ['LOW', 'HIGH', 'LOSSLESS', 'HI_RES_LOSSLESS'];

const TIERS = { unlimited: 'Music Unlimited', prime: 'Prime Music' } as const;

/** Signed in at the service itself: a sign-in again replaces who the account is. */
const ELSEWHERE: Partial<Record<Source, true>> = { applemusic: true, tidal: true, amazonmusic: true };

/** A server of one's own, found at its address. */
const SERVERS: Partial<Record<Source, true>> = { jellyfin: true, subsonic: true, musicassistant: true };

/** What opens under the account's line of words. */
type Fold = 'sign' | 'add' | 'out' | 'remove';

export function ServicePage({
  stored,
  source,
  asks,
  trouble,
  where,
  another,
  reload,
  gone,
}: {
  stored: StoredService;
  source: Source;
  asks: string | undefined;
  /** What stands in the way of it playing, as the panel found it (`troubleOf`). */
  trouble: Trouble | null;
  /** Of a server of one's own, who signs in at what address. */
  where: string;
  /** The sign-in of a second account, where this page is the whole panel. */
  another: ReactNode;
  reload: () => Promise<void>;
  gone: () => void;
}) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  /* One thing open at a time. A sign-in that mends it stands open, but for Tidal's, which starts at once. */
  const [open, setOpen] = useState<Fold | null>(null);
  const fold = (what: Fold): void => {
    setSaved(null);
    setOpen((was) => (was === what ? null : what));
  };
  const [saved, setSaved] = useState<string | null>(null);
  const [ownClient, setOwnClient] = useState(false);
  const tidal = source === 'tidal';
  const mend = trouble?.signIn === true && !tidal;
  useEffect(() => {
    if (mend) setOpen('sign');
  }, [mend]);

  /* Whether this server brings Tidal's client; when not, the account needs one of its own. */
  useEffect(() => {
    if (!tidal) return;
    let live = true;
    api
      .tidalClient()
      .then(({ provided }) => live && setOwnClient(!provided))
      .catch(() => live && setOwnClient(true));
    return () => {
      live = false;
    };
  }, [api, tidal]);

  const change = (what: string, patch: Record<string, unknown>): Promise<boolean> =>
    run(what, async () => {
      setSaved(null);
      await api.saveService(stored, patch);
      await reload();
    });

  const asked = stored.tidalQuality ?? 'LOSSLESS';
  const delivered = stored.tidal?.deliveredQuality;
  const rank = (quality: TidalQuality): number => QUALITIES.indexOf(quality);
  const less = delivered && rank(delivered) < rank(asked) ? t(`health.quality.${delivered}`) : null;
  const qualities = QUALITIES.map((value) => ({ value, label: t(`servicePage.qualities.${value}`) }));
  const elsewhere = ELSEWHERE[source] === true;
  const server = SERVERS[source] === true;

  const who = tidal
    ? stored.tidal && (stored.tidal.userName || t('servicePage.tidalAccount'))
    : source === 'amazonmusic' && stored.amazonMusic
      ? [stored.amazonMusic.accountName, stored.amazonMusic.country, stored.amazonMusic.tier ? (stored.amazonMusic.tier === 'free' ? t('servicePage.tierFree') : TIERS[stored.amazonMusic.tier]) : null].filter(Boolean).join(' · ') ||
        t('servicePage.amazonAccount')
      : null;

  const signIn = open === 'sign' && (
    <>
      <p className="cx-set-say">{elsewhere && !(tidal && !stored.tidal) ? t('servicePage.signInAgainNote') : asks}</p>
      <SignIn
        key={JSON.stringify(stored)}
        id={source}
        name={stored.label}
        keep={stored}
        onIn={(as) => {
          setOpen(null);
          setSaved(as === 'in' ? t('servicePage.saved') : t('servicePage.signedInAsDot', { name: as }));
          void reload();
        }}
      />
    </>
  );
  const word = (what: Fold, label: string): ReactNode => (
    <Act quiet onClick={() => fold(what)} expanded={open === what}>
      {label}
    </Act>
  );

  return (
    <div className="cx-acc">
      {trouble?.signIn && <Said text={trouble.say} />}

      {/* What it sounds like first: it is what one comes back for. */}
      {tidal && (
        <Group label={t('servicePage.sound')}>
          <ChoiceRow
            name={t('servicePage.quality')}
            options={qualities}
            value={asked}
            busy={busy === 'quality'}
            onPick={(tidalQuality) => void change('quality', { tidalQuality })}
            lead={t('servicePage.qualityLead')}
            big
          />
          {less && <Said text={t('servicePage.sendsLess', { quality: less })} />}
          {said?.what === 'quality' && <Said text={said.text} />}
        </Group>
      )}

      {source === 'applemusic' && <Lossless />}

      {tidal && ownClient && (
        <Group label={t('servicePage.ownClient')}>
          <Field
            name={t('servicePage.clientId')}
            note={t('servicePage.clientIdNote')}
            value={stored.tidalClientId ?? ''}
            wide
            onSave={(tidalClientId) => void change('client', { tidalClientId })}
          />
          <Field name={t('servicePage.clientSecret')} value={stored.tidalClientSecret ?? ''} type="password" wide onSave={(tidalClientSecret) => void change('client', { tidalClientSecret })} />
          {said?.what === 'client' && <Said text={said.text} />}
        </Group>
      )}

      <Group label={t('servicePage.account')}>
        <Field name={t('servicePage.name')} note={t('servicePage.nameNote')} value={stored.label} onSave={(label) => void (label && change('label', { label }))} />
        {said?.what === 'label' && <Said text={said.text} />}
        {who && <Row name={t('servicePage.signedInAs')} value={who} />}
        {server && (
          <Row name={t('servicePage.theServer')} value={where} onOpen={() => fold('sign')} expanded={open === 'sign'}>
            {signIn}
          </Row>
        )}
        <div className="cx-acc-words">
          {!server && word('sign', t(tidal && !stored.tidal ? 'servicePage.signIn' : elsewhere ? 'servicePage.signInAgain' : 'servicePage.whatItSignsInWith'))}
          {another && word('add', t('sourcePanel.addAccount'))}
          {tidal && stored.tidal && word('out', t('servicePage.signOut'))}
          {word('remove', t('servicePage.remove'))}
        </div>
        {/* Tidal's sign-in asks for a code as soon as it is shown. */}
        {open && !(server && open === 'sign') && (
          <div className="cx-acc-under" key={open}>
            {signIn}
            {open === 'add' && another}
            {open === 'out' && (
              <div className="cx-sx-ask">
                <p className="cx-set-say">{t('servicePage.signOutNote')}</p>
                <Act
                  onClick={() =>
                    void run('signout', async () => {
                      await api.tidalLogout({ serviceId: stored.id });
                      setOpen(null);
                      await reload();
                    })
                  }
                  busy={busy === 'signout'}
                >
                  {t('servicePage.signOut')}
                </Act>
              </div>
            )}
            {open === 'remove' && (
              <div className="cx-sx-ask">
                <p className="cx-set-say">{t('servicePage.removeNote')}</p>
                <Act
                  onClick={() =>
                    void run('remove', async () => {
                      await api.removeService(stored.id);
                      await reload();
                      gone();
                    })
                  }
                  busy={busy === 'remove'}
                >
                  {t('servicePage.removeName', { name: stored.label })}
                </Act>
              </div>
            )}
            {(said?.what === 'signout' || said?.what === 'remove') && <Said text={said.text} />}
          </div>
        )}
        {saved && (
          <p className="cx-sx-note" role="status">
            {saved}
          </p>
        )}
      </Group>
    </div>
  );
}
