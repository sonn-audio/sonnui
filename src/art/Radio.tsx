/**
 * The radio: every station there is, found by its name or by where it is filed, and those of the house.
 *
 * The page held what was set up under `configure` and nothing else, so a house without a TuneIn account
 * had Radio Paradise. Now it opens on the way in: a name to type, and TuneIn's own folders under it.
 * Then the stations that were given a heart, with what they play, for that is what most come here for;
 * only a station that is on the air in the house stands over them. Under them what this country listens
 * to and the genres. While there are no hearts yet, what was on lately stands there, and the presets of
 * a TuneIn account can be brought over. What TuneIn does not have is added by its address: at the stations of the house,
 * or pasted in the field.
 *
 * On a desk it has Music's head (`RadioWords`): the stations of the house and TuneIn's folders are the words there,
 * each over its own page. Looking for one by name is the search in the top line, which has the stations first when it
 * is asked here, and a stream by its address is under `configure`. On a phone the field and the folders head the page.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ApiZoneState } from '@/api/types';
import type { ContentItem } from '@/api/content';
import { itemCoverCss, zoneSleeveCss } from '@/art/cover';
import { AddStream, isAddress } from '@/art/AddStream';
import { CloseGlyph, EmptyArtGlyph, ForwardGlyph, PlusGlyph, SearchGlyph } from '@/art/glyphs';
import { Piece } from '@/art/Inputs';
import { onAir, StationGrid, Ways } from '@/art/StationGrid';
import { TuneInImport } from '@/art/TuneInImport';
import { useHouseLately } from '@/art/useHouseLately';
import { useT } from '@/i18n';
import { mainTitle } from '@/lib/title';
import { called, shelvesOf, stationKey, useRadio } from '@/art/stations';
import { useServer, useApi } from '@/state/ServerContext';

const FOUND = 48;
/** One letter finds everything: until the second the page stays as it is. */
const ASK_FROM = 2;

export function Radio({
  zone,
  zones,
  admin,
  headed = false,
  onOpen,
  onPlay,
  onDone,
}: {
  zone: ApiZoneState | null;
  zones: ApiZoneState[];
  /** May add a stream by its address, and bring over the presets of a TuneIn account. */
  admin: boolean;
  /** The words at the head of the page say already what this is and lead to the folders. */
  headed?: boolean;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  /** To the player, where what was put on stands. */
  onDone: () => void;
}) {
  const api = useApi();
  const t = useT();
  const radio = useRadio();
  const lately = useHouseLately(zones, true);
  const [query, setQuery] = useState('');
  const asked = query.trim().toLowerCase();
  const address = admin && isAddress(query);
  const found = useStations(address ? '' : query);
  const [adding, setAdding] = useState(false);
  const [bringing, setBringing] = useState(false);

  const all = useMemo(
    () => new Map(shelvesOf(radio).reverse().flatMap(({ items }) => items.map((item) => [stationKey(item.name), item] as const))),
    [radio],
  );

  const lines = useMemo(
    () => new Map([...(radio?.popular?.items ?? []), ...(radio?.shelves ?? []).flatMap(({ items }) => items)].flatMap((item) => (item.subtitle ? [[stationKey(item.name), item.subtitle] as const] : []))),
    [radio],
  );

  /* A station let go stays where it stands until the page is left, its heart open: to take it back. */
  const [seen, setSeen] = useState<ContentItem[]>([]);
  const favorites = radio?.favorites;
  useEffect(() => {
    if (favorites) {
      setSeen((was) => [...was, ...favorites.filter((one) => !was.some((old) => old.id === one.id))]);
    }
  }, [favorites]);

  if (radio === undefined) {
    return null;
  }

  const on = onAir(zones, zone, (key) => all.has(key));
  /* What was on lately, each with the room it was on in. */
  const was = [
    ...new Map(
      lately.flatMap((late) => {
        const key = stationKey(late.title);
        const item = all.get(key);
        return item && !on.has(key) ? [[item.id, { ...item, subtitle: late.room }] as const] : [];
      }),
    ).values(),
  ];
  /* The server keeps a station's name and logo; what plays there is known of those that stand elsewhere on the page too. */
  const heard = seen.map((item) => {
    const line = item.subtitle ?? lines.get(stationKey(item.name));
    return line ? { ...item, subtitle: line } : item;
  });
  const genres = radio?.genres?.items ?? [];
  const ways = waysOf(radio);
  const meant = genres.filter((genre) => ` ${genre.name.toLowerCase()}`.includes(` ${asked}`));

  const put = (item: ContentItem): void => {
    onPlay(item);
    onDone();
  };
  const grid = (items: ContentItem[], rows?: number, source?: string): ReactNode => (
    <StationGrid items={items} rows={rows} source={source} zone={zone} zones={zones} onPlay={onPlay} onDone={onDone} />
  );

  return (
    <div className="cx-radio">
      {!headed && <div className="cx-radio-find">
        <label className="cx-radio-ask">
          <SearchGlyph size={22} />
          <input
            type="search"
            className="disp"
            value={query}
            placeholder={t('browse.radio.find')}
            aria-label={t('browse.radio.find')}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
              }
            }}
          />
        </label>
        {asked.length < ASK_FROM && ways.length > 0 && <Ways items={ways} onOpen={onOpen} large strip={1} />}
      </div>}

      {address ? (
        <AddStream address={query} onAdded={() => setQuery('')} />
      ) : asked.length >= ASK_FROM ? (
        <section className="cx-radio-shelf" aria-live="polite">
          {meant.length > 0 && (
            <div className="cx-wired-lbl mono cx-radio-meant">
              {meant.map((genre) => (
                <button key={genre.id} type="button" onClick={() => onOpen(genre)}>
                  {t('browse.radio.genre', { name: genre.name })}
                  <ForwardGlyph size={10} />
                </button>
              ))}
            </div>
          )}
          {found.items.length > 0
            ? grid(found.items)
            : found.done && meant.length === 0 && <p className="cx-radio-say">{t('browse.radio.notFound', { query: query.trim() })}</p>}
        </section>
      ) : (
        <>
          {on.size > 0 && (
            <div className="cx-wired cx-radio-on">
              {[...on.entries()].map(([name, rooms]) => {
                const room = rooms[0]!;
                const item = all.get(name);
                const here = rooms.some((one) => one.id === zone?.id);
                const logo = room.source?.station?.logoUrl ?? item?.coverUrl;
                const song = room.track?.title && stationKey(room.track.title) !== name ? room.track : null;
                return (
                  <Piece
                    key={name}
                    playing
                    label={t('browse.radio.onIn', { rooms: rooms.map((one) => one.name).join(' + ') })}
                    name={called(item?.name ?? room.source?.name ?? '')}
                    mark={itemCoverCss(logo)}
                    line={song ? [mainTitle(song.title), song.artist].filter(Boolean).join(' — ') : ''}
                    cover={(room.track?.coverUrl ? zoneSleeveCss(api, room) : undefined) ?? itemCoverCss(item?.coverUrl)}
                    glyph={<EmptyArtGlyph size={96} />}
                    room={zone?.name}
                    here={here}
                    disabled={!here && !item}
                    onPress={() => (here || !item ? onDone() : put(item))}
                  />
                );
              })}
            </div>
          )}

          {radio && (
            <Shelf
              name={headed ? undefined : t('browse.radio.favorites')}
              act={
                admin && !headed && (
                  <button
                    type="button"
                    className="cx-radio-plus"
                    aria-expanded={adding}
                    aria-label={t('browse.radio.addStream')}
                    title={t('browse.radio.addStream')}
                    onClick={() => setAdding((was) => !was)}
                  >
                    {adding ? <CloseGlyph size={14} /> : <PlusGlyph size={14} />}
                  </button>
                )
              }
            >
              {adding && <AddStream onAdded={() => setAdding(false)} />}
              {seen.length > 0 ? (
                <StationGrid items={heard} mine letting={adding || !admin} zone={zone} zones={zones} onPlay={onPlay} onDone={onDone} />
              ) : adding ? null : (
                <>
                  <p className="cx-radio-say">
                    {t('browse.radio.noFavorites')}{' '}
                    {admin && !bringing && (
                      <button type="button" onClick={() => setBringing(true)}>
                        {t('browse.radio.orImport')}
                      </button>
                    )}
                  </p>
                  {bringing && (
                    <div className="cx-radio-import">
                      <TuneInImport />
                    </div>
                  )}
                </>
              )}
            </Shelf>
          )}
          {seen.length === 0 && was.length > 0 && <Shelf name={t('browse.radio.lately')}>{grid(was, 1)}</Shelf>}
          {radio?.popular && (
            <Shelf
              name={t('browse.radio.popular', { country: radio.popular.folder.name })}
              onOpen={() => onOpen({ ...radio.popular!.folder, name: t('browse.radio.popular', { country: radio.popular!.folder.name }) })}
            >
              {grid(radio.popular.items, 2)}
            </Shelf>
          )}
          {radio?.genres && genres.length > 0 && (
            <Shelf name={t('browse.radio.genres')} onOpen={() => onOpen(radio.genres!.folder)}>
              <Ways items={genres} onOpen={onOpen} large strip={3} />
            </Shelf>
          )}
          {radio?.shelves.map(({ folder, items }) => (
            <Shelf key={folder.id} name={folder.name} onOpen={() => onOpen(folder)}>
              {grid(items, 1, folder.name)}
            </Shelf>
          ))}
          {!radio && <p className="cx-browse-empty mono">{t('browse.radio.none')}</p>}
        </>
      )}
    </div>
  );
}

/** TuneIn's folders but the genres, which stand on the page itself. */
const waysOf = (radio: ReturnType<typeof useRadio>): ContentItem[] => (radio?.browse ?? []).filter((way) => way.id !== radio?.genres?.folder.id);

/** The head of the radio on a desk, in the type and the places of Music's kinds: the house's own stations, and the folders. */
export function RadioWords({ at, onTune }: { /** The folder that is open. */ at: string | undefined; onTune: (way: ContentItem | null, dir: 1 | -1) => void }) {
  const t = useT();
  const words = [null, ...waysOf(useRadio())];
  const open = Math.max(0, words.findIndex((way) => way !== null && way.id === at));
  return (
    <nav className="cx-kinds" aria-label={t('catalogue.radio')}>
      {words.map((way, index) => (
        <button
          type="button"
          className="cx-kind"
          key={way?.id ?? 'own'}
          data-on={index === open || undefined}
          aria-current={index === open ? 'page' : undefined}
          onClick={() => index !== open && onTune(way, index > open ? 1 : -1)}
        >
          <span className="cx-kind-name disp">{way ? way.name : t('browse.radio.favorites')}</span>
        </button>
      ))}
    </nav>
  );
}

function Shelf({ name, onOpen, act, children }: { /** None where the page's head says it. */ name: string | undefined; onOpen?: (() => void) | undefined; act?: ReactNode; children: ReactNode }) {
  return (
    <section className="cx-radio-shelf">
      {name && (
        <h2 className="cx-wired-lbl mono">
          {onOpen ? (
            <button type="button" onClick={onOpen}>
              {name}
              <ForwardGlyph size={10} />
            </button>
          ) : (
            name
          )}
          {act}
        </h2>
      )}
      {children}
    </section>
  );
}

/** Stations by name, in the house and in TuneIn. What was found stays until the next answer is in. */
function useStations(query: string): { items: ContentItem[]; done: boolean } {
  const { content } = useServer();
  const [found, setFound] = useState<{ items: ContentItem[]; done: boolean }>({ items: [], done: false });
  useEffect(() => {
    const asked = query.trim();
    if (asked.length < 2) {
      setFound({ items: [], done: false });
      return undefined;
    }
    setFound((was) => ({ ...was, done: false }));
    let current = true;
    const timer = window.setTimeout(() => {
      void content.search(asked, { kinds: ['radio'], services: ['radio'], limit: FOUND }).then((answer) => {
        if (current) setFound({ items: answer.items.radio ?? [], done: true });
      });
    }, 260);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [content, query]);
  return found;
}
