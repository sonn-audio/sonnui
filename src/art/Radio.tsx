/**
 * The radio: every station there is, found by its name or by where it is filed, and those of the house.
 *
 * The page held what was set up under `configure` and nothing else, so a house without a TuneIn account
 * had Radio Paradise. Now it opens on the way in: a name to type, and TuneIn's own folders under it.
 * Then what is on the air in the house, the stations that were given a heart, and what this country
 * listens to. While there are no hearts yet, the presets of a TuneIn account can be brought over. What
 * TuneIn does not have is added by its address: at the stations of the house, or pasted in the field.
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

/** How many pieces stand on top when the house has not that many stations on. */
const PIECES = 2;
const FOUND = 48;

export function Radio({
  zone,
  zones,
  admin,
  onOpen,
  onPlay,
  onDone,
}: {
  zone: ApiZoneState | null;
  zones: ApiZoneState[];
  /** May add a stream by its address, and bring over the presets of a TuneIn account. */
  admin: boolean;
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
  const address = admin && isAddress(query);
  const found = useStations(address ? '' : query);
  const [adding, setAdding] = useState(false);

  const all = useMemo(
    () => new Map(shelvesOf(radio).reverse().flatMap(({ name, items }) => items.map((item) => [stationKey(item.name), { item, source: name }] as const))),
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
  const was = lately
    .map((late) => ({ late, ...all.get(stationKey(late.title)) }))
    .filter((one): one is { late: (typeof lately)[number]; item: ContentItem; source: string } => one.item !== undefined && !on.has(stationKey(one.item.name)))
    .slice(0, Math.max(0, PIECES - on.size));

  const put = (item: ContentItem): void => {
    onPlay(item);
    onDone();
  };
  const grid = (items: ContentItem[], rows?: number, source?: string): ReactNode => (
    <StationGrid items={items} rows={rows} source={source} zone={zone} zones={zones} onPlay={onPlay} onDone={onDone} />
  );

  return (
    <div className="cx-radio">
      <div className="cx-radio-find">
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
        {!query && radio && <Ways items={radio.browse} onOpen={onOpen} large />}
      </div>

      {address ? (
        <AddStream address={query} onAdded={() => setQuery('')} />
      ) : query ? (
        <section className="cx-radio-shelf" aria-live="polite">
          {found.items.length > 0
            ? grid(found.items)
            : found.done && <p className="cx-radio-say">{t('browse.radio.notFound', { query: query.trim() })}</p>}
        </section>
      ) : (
        <>
          {on.size + was.length > 0 && (
            <div className="cx-wired cx-radio-on">
              {[...on.entries()].map(([name, rooms]) => {
                const room = rooms[0]!;
                const item = all.get(name)?.item;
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
              {was.map(({ late, item, source }) => (
                <Piece
                  key={item.id}
                  label={t('browse.radio.wasIn', { room: late.room })}
                  name={called(item.name, source)}
                  line={source}
                  cover={itemCoverCss(item.coverUrl)}
                  glyph={<EmptyArtGlyph size={96} />}
                  room={zone?.name}
                  disabled={!zone}
                  onPress={() => put(item)}
                />
              ))}
            </div>
          )}

          {radio && (
            <Shelf
              name={t('browse.radio.favorites')}
              act={
                admin && (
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
                grid(seen)
              ) : adding ? null : (
                <>
                  <p className="cx-radio-say">{t('browse.radio.noFavorites')}</p>
                  {admin && (
                    <div className="cx-radio-import">
                      <p className="cx-radio-say">{t('browse.radio.orImport')}</p>
                      <TuneInImport />
                    </div>
                  )}
                </>
              )}
            </Shelf>
          )}
          {radio?.popular && (
            <Shelf
              name={t('browse.radio.popular', { country: radio.popular.folder.name })}
              onOpen={() => onOpen({ ...radio.popular!.folder, name: t('browse.radio.popular', { country: radio.popular!.folder.name }) })}
            >
              {grid(radio.popular.items, 2)}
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

function Shelf({ name, onOpen, act, children }: { name: string; onOpen?: (() => void) | undefined; act?: ReactNode; children: ReactNode }) {
  return (
    <section className="cx-radio-shelf">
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
