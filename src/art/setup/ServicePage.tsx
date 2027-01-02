/**
 * One account of a service, opened from its panel (`SourcePanel`): its name, what it signs in
 * with, Tidal's quality and client, Apple Music's lossless, and taking it out.
 *
 * The server keeps an account as it is last sent, so every change goes back with the whole account
 * under it (`saveService`). What it signs in with is the sign-in of the panel (`SignIn`), started
 * from what the account has.
 */
import { useEffect, useState } from 'react';
import type { StoredService, TidalQuality } from '@/api/client';
import { SignIn, type Source } from '@/art/FirstMusic';
import { Group } from '@/art/settings/Panel';
import { Act, Acts, ChoiceRow, Field, Row, Said, useChange } from '@/art/setup/parts';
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

export function ServicePage({
  stored,
  source,
  asks,
  trouble,
  reload,
  gone,
}: {
  stored: StoredService;
  source: Source;
  asks: string | undefined;
  /** What stands in the way of it playing, as the panel found it (`troubleOf`). */
  trouble: Trouble | null;
  reload: () => Promise<void>;
  gone: () => void;
}) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [signing, setSigning] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [ownClient, setOwnClient] = useState(false);
  const tidal = source === 'tidal';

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

  return (
    <>
      <Group>
        <Field name={t('servicePage.name')} note={t('servicePage.nameNote')} value={stored.label} onSave={(label) => void (label && change('label', { label }))} />
        {said?.what === 'label' && <Said text={said.text} />}
        {tidal && <Row name={t('servicePage.signedInAs')} note={stored.tidal ? stored.tidal.userName || t('servicePage.tidalAccount') : t('servicePage.nobody')} />}
        {source === 'amazonmusic' && stored.amazonMusic && (
          <Row
            name={t('servicePage.signedInAs')}
            note={
              [stored.amazonMusic.accountName, stored.amazonMusic.country, stored.amazonMusic.tier ? (stored.amazonMusic.tier === 'free' ? t('servicePage.tierFree') : TIERS[stored.amazonMusic.tier]) : null].filter(Boolean).join(' · ') ||
              t('servicePage.amazonAccount')
            }
          />
        )}
        {trouble?.signIn && <Said text={trouble.say} />}
      </Group>

      {tidal && (
        <Group label={t('servicePage.sound')}>
          <ChoiceRow
            name={t('servicePage.quality')}
            options={qualities}
            value={asked}
            busy={busy === 'quality'}
            onPick={(tidalQuality) => void change('quality', { tidalQuality })}
            lead={t('servicePage.qualityLead')}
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

      <Group label={t(elsewhere ? 'servicePage.signIn' : server ? 'servicePage.whereItIs' : 'servicePage.howItSignsIn')}>
        {tidal && stored.tidal && (
          <Row
            name={t('servicePage.signOut')}
            note={t('servicePage.signOutNote')}
            act={
              <Act
                onClick={() =>
                  void run('signout', async () => {
                    setSaved(null);
                    await api.tidalLogout({ serviceId: stored.id });
                    await reload();
                  })
                }
                busy={busy === 'signout'}
              >
                {t('servicePage.signOut')}
              </Act>
            }
          />
        )}
        {/* Tidal's sign-in asks for a code as soon as it is shown, so it waits for a press; the others have their own. */}
        {tidal && !signing ? (
          <Row
            name={t(!stored.tidal ? 'servicePage.signIn' : 'servicePage.signInAgain')}
            note={!stored.tidal ? asks : t('servicePage.signInAgainNote')}
            act={
              <Act
                onClick={() => {
                  setSaved(null);
                  setSigning(true);
                }}
              >
                {t('servicePage.signIn')}
              </Act>
            }
          />
        ) : (
          <Row name={t(elsewhere ? 'servicePage.signInAgain' : server ? 'servicePage.theServer' : 'servicePage.whatItSignsInWith')} note={elsewhere ? t('servicePage.signInAgainNote') : asks}>
            <SignIn
              key={JSON.stringify(stored)}
              id={source}
              name={stored.label}
              keep={stored}
              onIn={(as) => {
                setSigning(false);
                setSaved(as === 'in' ? t('servicePage.saved') : t('servicePage.signedInAsDot', { name: as }));
                void reload();
              }}
            />
          </Row>
        )}
        {said?.what === 'signout' && <Said text={said.text} />}
        {saved && (
          <p className="cx-sx-note" role="status">
            {saved}
          </p>
        )}
      </Group>

      <Group label={t('servicePage.remove')}>
        <Row
          name={t('servicePage.removeName', { name: stored.label })}
          note={t(asking ? 'servicePage.removeAsking' : 'servicePage.removeNote')}
          act={
            asking ? (
              <Acts>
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
                  {t('servicePage.remove')}
                </Act>
                <Act onClick={() => setAsking(false)}>{t('servicePage.keep')}</Act>
              </Acts>
            ) : (
              <Act onClick={() => setAsking(true)}>{t('servicePage.remove')}</Act>
            )
          }
        >
          {said?.what === 'remove' && <Said text={said.text} />}
        </Row>
      </Group>
    </>
  );
}
