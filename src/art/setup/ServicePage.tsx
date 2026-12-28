/**
 * One account of a service, opened from its panel (`SourcePanel`): its name, what it signs in
 * with, Tidal's quality and client, and taking it out.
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
import { useApi } from '@/state/ServerContext';

const QUALITIES: { value: TidalQuality; label: string; said: string }[] = [
  { value: 'LOW', label: 'Low, 96 kbps', said: '96 kbps' },
  { value: 'HIGH', label: 'High, 320 kbps', said: '320 kbps' },
  { value: 'LOSSLESS', label: 'Lossless, CD quality', said: 'CD quality' },
  { value: 'HI_RES_LOSSLESS', label: 'Hi-res, up to 24-bit 192 kHz', said: 'hi-res' },
];

const TIERS = { unlimited: 'Music Unlimited', prime: 'Prime Music', free: 'free' } as const;

/** Signed in elsewhere and waited for: a sign-in again replaces who the account is. */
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
  const rank = (quality: TidalQuality): number => QUALITIES.findIndex((option) => option.value === quality);
  const less = delivered && rank(delivered) < rank(asked) ? QUALITIES[rank(delivered)]?.said : null;
  const elsewhere = ELSEWHERE[source] === true;
  const server = SERVERS[source] === true;

  return (
    <>
      <Group>
        <Field name="Name" note="as the rooms and the apps show it" value={stored.label} prose onSave={(label) => void (label && change('label', { label }))} />
        {said?.what === 'label' && <Said text={said.text} />}
        {tidal && <Row name="Signed in as" note={stored.tidal ? stored.tidal.userName || 'a Tidal account' : 'nobody: sign in below'} />}
        {source === 'amazonmusic' && stored.amazonMusic && (
          <Row
            name="Signed in as"
            note={[stored.amazonMusic.accountName, stored.amazonMusic.country, stored.amazonMusic.tier ? TIERS[stored.amazonMusic.tier] : null].filter(Boolean).join(' · ') || 'an Amazon account'}
          />
        )}
        {trouble?.signIn && <Said text={trouble.say} />}
      </Group>

      {tidal && (
        <Group label="Sound">
          <ChoiceRow
            name="Quality"
            options={QUALITIES}
            value={asked}
            busy={busy === 'quality'}
            onPick={(tidalQuality) => void change('quality', { tidalQuality })}
            lead="What the rooms ask Tidal for. Tidal sends less when the account's plan does not go as high."
          />
          {less && <Said text={`Tidal sends this account ${less}: its plan goes no higher.`} />}
          {said?.what === 'quality' && <Said text={said.text} />}
        </Group>
      )}

      {tidal && ownClient && (
        <Group label="Your own Tidal client">
          <Field
            name="Client ID"
            note="from developer.tidal.com, as this server brings none"
            value={stored.tidalClientId ?? ''}
            wide
            onSave={(tidalClientId) => void change('client', { tidalClientId })}
          />
          <Field name="Client secret" value={stored.tidalClientSecret ?? ''} type="password" wide onSave={(tidalClientSecret) => void change('client', { tidalClientSecret })} />
          {said?.what === 'client' && <Said text={said.text} />}
        </Group>
      )}

      <Group label={elsewhere ? 'Sign in' : server ? 'Where it is' : 'How it signs in'}>
        {tidal && stored.tidal && (
          <Row
            name="Sign out"
            note="Tidal ends the session at once; the account stays, to sign in again"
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
                Sign out
              </Act>
            }
          />
        )}
        {elsewhere && !signing ? (
          <Row
            name={tidal && !stored.tidal ? 'Sign in' : 'Sign in again'}
            note={tidal && !stored.tidal ? asks : 'as the same account when it has run out, or as someone else'}
            act={
              <Act
                onClick={() => {
                  setSaved(null);
                  setSigning(true);
                }}
              >
                Sign in
              </Act>
            }
          />
        ) : (
          <Row name={elsewhere ? 'Sign in again' : server ? 'The server' : 'What it signs in with'} note={asks}>
            <SignIn
              key={JSON.stringify(stored)}
              id={source}
              name={stored.label}
              keep={stored}
              onIn={(as) => {
                setSigning(false);
                setSaved(as === 'in' ? 'Saved.' : `Signed in as ${as}.`);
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

      <Group label="Remove">
        <Row
          name={`Remove ${stored.label}`}
          note={asking ? 'its music leaves every room' : 'the account leaves this server'}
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
                  Remove
                </Act>
                <Act onClick={() => setAsking(false)}>keep</Act>
              </Acts>
            ) : (
              <Act onClick={() => setAsking(true)}>Remove</Act>
            )
          }
        >
          {said?.what === 'remove' && <Said text={said.text} />}
        </Row>
      </Group>
    </>
  );
}
