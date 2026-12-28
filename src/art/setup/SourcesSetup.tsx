/**
 * Where the music comes from, as an admin sets it up: on Music, where the sources are.
 *
 * Music's line of sources (`Catalogue`) has a `configure` at its right for an admin; it opens this
 * in the catalogue's place. Every source there is, in Home's own rows (`SetupRow`): the ones that
 * are in at the top, each where its word stood in the line, and the ones that are not under them,
 * dim, with the word that brings each in. A source opens in the settings panel: Spotify's whole
 * setup (`SpotifyPanel`), another's sign-in and accounts (`SourcePanel`), the library its folder
 * and its shares (`LibraryPanel`). The library is always there, as the radio is: a share is added
 * in it, not as a source of its own.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FolderGlyph, LineInGlyph, RadioGlyph } from '@/art/glyphs';
import { OWN, SERVICES, sourcesIn, type Ins, type Source } from '@/art/FirstMusic';
import { SetupRow, brand } from '@/art/setup/parts';
import { LibraryPanel, holds } from '@/art/setup/LibraryPanel';
import { LineInPanel } from '@/art/setup/LineInPanel';
import { RadioPanel } from '@/art/setup/RadioPanel';
import { SourcePanel } from '@/art/setup/SourcePanel';
import { SpotifyPanel } from '@/art/setup/SpotifySource';
import { readHealth, troubleAmong } from '@/art/setup/health';
import { t as translate, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

const SOURCE_MARK: Record<Source, ReactNode> = {
  spotify: brand('spotify-mono'),
  applemusic: brand('apple-music-mono'),
  tidal: brand('tidal'),
  amazonmusic: brand('amazon-music-mono'),
  ytmusic: brand('youtube-music-mono'),
  youtube: brand('youtube-mono'),
  deezer: brand('deezer-mono'),
  soundcloud: brand('soundcloud-mono'),
  share: <FolderGlyph size={22} />,
  jellyfin: brand('jellyfin'),
  subsonic: brand('subsonic'),
  musicassistant: brand('music-assistant-mono'),
};

/**
 * A source's mark by the catalogue's name for it, for Music's line of sources: the same as its row
 * here, so the one flies into the other. The library and the radio have the glyphs of their kind.
 */
export function sourceMark(service: string): ReactNode | null {
  if (service in SOURCE_MARK) return SOURCE_MARK[service as Source];
  if (service === 'radio') return <RadioGlyph size={22} />;
  if (service === 'library') return <FolderGlyph size={22} />;
  return null;
}

/* A source that is not in yet: what it would be, by its id under `sourcesSetup.sourceFor`. */

/**
 * Where a source stands in Music's line and here, so it flies from the one to the other (`swap`
 * 'rooms'): by the catalogue's name for it, which is the server's.
 */
export function flies(source: string): CSSProperties {
  return { '--vt-src': `cx-src-${source}` } as CSSProperties;
}

/* A share is part of the library, added in its panel. */
const ALL = [...SERVICES, ...OWN].filter(({ id }) => id !== 'share');

function named(id: Source, name: string): string {
  return id === 'share' ? translate('sourcesSetup.networkShare') : name;
}

/** `known`: which sources are in, as asked before it opened, so it opens with each in its place. */
export function SourcesSetup({ known }: { known?: Ins | undefined }) {
  const api = useApi();
  const t = useT();
  const [ins, setIns] = useState<Ins>(known ?? {});
  const [opened, setOpened] = useState<Source | 'library' | 'linein' | 'radio' | null>(null);
  const [library, setLibrary] = useState<string | null>(null);
  const [lineIns, setLineIns] = useState<string[] | null>(null);
  const [radio, setRadio] = useState<string | null>(null);
  /* What stands in the way of a source playing, in the words its row says instead of its line. */
  const [wrong, setWrong] = useState<Partial<Record<Source | 'library', string>>>({});

  const read = useCallback(() => {
    const config = api.serverConfig();
    config.then((found) => setIns(sourcesIn(found))).catch(() => undefined);
    void config
      .then(async (found) => {
        const services = found.content?.streamingServices ?? [];
        const health = await readHealth(api, services);
        const said: Partial<Record<Source | 'library', string>> = {};
        for (const { id } of ALL) {
          const trouble = troubleAmong(services.filter((service) => service.provider === id), health);
          if (trouble) said[id] = trouble.line;
        }
        if ((found.content?.spotify?.accounts ?? []).some((account) => account.id && health.refused.has(account.id))) said.spotify = t('sourcesSetup.signInAgain');
        if (health.conditions.some((entry) => entry.kind === 'share')) said.library = t('sourcesSetup.shareUnreachable');
        else if (health.conditions.some((entry) => entry.kind === 'library-scan')) said.library = t('sourcesSetup.scanUnfinished');
        setWrong(said);
      })
      .catch(() => undefined);
    void Promise.all([api.libraryStatus().catch(() => null), api.libraryShares().catch(() => [])]).then(([status, shares]) => {
      const share = shares.length === 0 ? null : t('sourcesSetup.shares', { count: shares.length });
      setLibrary([holds(status) ?? t('sourcesSetup.yourMusicFolder'), share].filter(Boolean).join(' · '));
    });
    api
      .roomsConfig()
      .then((config) => {
        setLineIns((config.inputs?.lineIn?.inputs ?? []).map((entry) => entry.name));
        const kept = config.content?.radio;
        const on = [kept?.radioParadise?.enabled !== false && 'Radio Paradise', kept?.somaFm?.enabled === true && 'SomaFM', kept?.tuneInUsername?.trim() && 'TuneIn'].filter(Boolean);
        setRadio(on.length ? on.join(' · ') : t('sourcesSetup.ownStations'));
      })
      .catch(() => undefined);
  }, [api, t]);
  useEffect(read, [read]);

  /* `at`: its place down the page, so the rows come up one after the other as the page opens. */
  const tile = ({ id, name, act }: (typeof ALL)[number], at: number) => {
    const isIn = ins[id] !== undefined;
    const word = isIn ? undefined : (
      <button type="button" className="cx-first-act" onClick={() => setOpened(id)}>
        <span data-rest>{t(act === 'add' ? 'sourcesSetup.act.add' : 'sourcesSetup.act.signIn')}</span>
      </button>
    );
    const line = (isIn ? wrong[id] : undefined) ?? (ins[id] === 'in' ? t('sourcesSetup.signedIn') : (ins[id] ?? t(`sourcesSetup.sourceFor.${id}`)));
    return (
      <SetupRow
        key={id}
        mark={SOURCE_MARK[id]}
        name={named(id, name)}
        line={line}
        on={isIn}
        act={word}
        onClick={isIn ? () => setOpened(id) : undefined}
        style={{ ...flies(id), '--i': at } as CSSProperties}
      />
    );
  };
  const configured = ALL.filter(({ id }) => ins[id] !== undefined);
  const available = ALL.filter(({ id }) => ins[id] === undefined);
  /* The source last opened stays drawn while its panel leaves. */
  const asked = ALL.find(({ id }) => id === opened && id !== 'spotify');
  const kept = useRef(asked);
  if (asked) kept.current = asked;
  const other = kept.current;

  return (
    <div className="cx-setup-cfg">
      <section className="cx-home-sec cx-setup-sec">
        <div className="cx-home-sec-head">
          <span className="cx-home-lbl mono">{t('sourcesSetup.configured')}</span>
        </div>
        <ol className="cx-setup-list">
          {configured.map((entry, at) => tile(entry, at))}
          {/* The library and the radio are always there: nothing to sign in to. */}
          <SetupRow
            mark={<FolderGlyph size={22} />}
            name={t('sourcesSetup.library')}
            line={wrong.library ?? library ?? t('sourcesSetup.yourMusicFolder')}
            on
            onClick={() => setOpened('library')}
            title={t('sourcesSetup.openLibrary')}
            style={{ ...flies('library'), '--i': configured.length } as CSSProperties}
          />
          <SetupRow
            mark={<RadioGlyph size={22} />}
            name={t('sourcesSetup.radio')}
            line={radio ?? t('sourcesSetup.radioMore')}
            on
            onClick={() => setOpened('radio')}
            title={t('sourcesSetup.openRadio')}
            style={{ ...flies('radio'), '--i': configured.length + 1 } as CSSProperties}
          />
          {lineIns && lineIns.length > 0 && (
            <SetupRow
              mark={<LineInGlyph size={22} />}
              name={t('sourcesSetup.lineIn')}
              line={lineIns.join(' · ')}
              on
              onClick={() => setOpened('linein')}
              title={t('sourcesSetup.openLineIns')}
              style={{ ...flies('linein'), '--i': configured.length + 2 } as CSSProperties}
            />
          )}
        </ol>
      </section>
      {(available.length > 0 || lineIns?.length === 0) && (
        <section className="cx-home-sec cx-setup-sec">
          <div className="cx-home-sec-head">
            <span className="cx-home-lbl mono">{t('sourcesSetup.available')}</span>
          </div>
          <ol className="cx-setup-list">{available.map((entry, at) => tile(entry, configured.length + 3 + at))}
            {lineIns && lineIns.length === 0 && (
              <SetupRow
                mark={<LineInGlyph size={22} />}
                name={t('sourcesSetup.lineIn')}
                line={t('sourcesSetup.lineInFor')}
                on={false}
                act={
                  <button type="button" className="cx-first-act" onClick={() => setOpened('linein')}>
                    <span data-rest>{t('sourcesSetup.act.add')}</span>
                  </button>
                }
              />
            )}
          </ol>
        </section>
      )}
      <RadioPanel
        open={opened === 'radio'}
        onClose={() => {
          setOpened(null);
          read();
        }}
      />
      <LineInPanel
        open={opened === 'linein'}
        onClose={() => {
          setOpened(null);
          read();
        }}
      />
      <LibraryPanel
        open={opened === 'library'}
        onClose={() => {
          setOpened(null);
          read();
        }}
      />
      <SpotifyPanel
        open={opened === 'spotify'}
        onClose={() => {
          setOpened(null);
          read();
        }}
      />
      <SourcePanel
        open={asked !== undefined}
        source={other ?? null}
        name={other ? named(other.id, other.name) : ''}
        mark={other ? SOURCE_MARK[other.id] : null}
        onClose={() => {
          setOpened(null);
          read();
        }}
      />
    </div>
  );
}

/**
 * One source's panel opened from elsewhere, the same panel its row here opens: from Music, where a
 * service refused an account or nothing is wired in yet. `source` is the panel open, null for none.
 */
export function SourceDoor({ source, onClose }: { source: Source | 'linein' | null; onClose: () => void }) {
  useT();
  /* The source last opened stays drawn while its panel leaves. */
  const kept = useRef(source);
  if (source) kept.current = source;
  const entry = ALL.find(({ id }) => id === kept.current && id !== 'spotify');
  return (
    <>
      <LineInPanel open={source === 'linein'} onClose={onClose} />
      <SpotifyPanel open={source === 'spotify'} onClose={onClose} />
      <SourcePanel
        open={source !== null && source !== 'linein' && source !== 'spotify'}
        source={entry ?? null}
        name={entry ? named(entry.id, entry.name) : ''}
        mark={entry ? SOURCE_MARK[entry.id] : null}
        onClose={onClose}
      />
    </>
  );
}
