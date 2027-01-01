/**
 * The catalogue: everything the house can play, as one collection.
 *
 * It opens on what is *not* the house's: `Discover`, the services' own fronts as one page — see
 * `Discover`. The kinds stand beside it, and the rest of this is about those.
 *
 * The front of Music used to be a strip of services — Library, Radio, Spotify, Apple Music — and
 * "where is that album" began with remembering which of them it was saved in. That is the
 * service's question, not the listener's. The listener's is *what kind of thing* they are after,
 * so the page is headed by the kinds: albums, artists, playlists, songs, stations, and what is
 * wired in, the open one with how many there are. A record that sits in two services stands here once.
 *
 * The services are still there, at the other end of that line, as what they are for a collection:
 * a way to narrow it. Narrowed to one, its word there is also the door to the service's own front — its
 * new releases, its genres, the library's folders — which is everything a service has that is
 * not yours.
 *
 * A long list is drawn as an index, like every long listing in this face (see `Index`): a
 * divider card over each letter and a rail of the letters beside the page. The letters are the
 * server's, so the rail is whole from the first page and W is one press away with A to V unread.
 *
 * Nothing is merged, sorted, filed or counted here; see `useCatalogue`.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CatalogueItem, ContentItem, ContentService } from '@/api/content';
import { Tile, TrackRow } from '@/art/Browse';
import { Files } from '@/art/Files';
import { CollectionHead, CollectionRows, type HeldRecord } from '@/art/Collection';
import { DiscoverSheet } from '@/art/Discover';
import { Lists } from '@/art/Lists';
import { Rack } from '@/art/Rack';
import { IndexSheet, NameWall, fileKey, letterAnchor } from '@/art/Index';
import { itemCoverCss } from '@/art/cover';
import { captureCoverFrom } from '@/shell/coverMorph';
import { sourcesIn, type Ins } from '@/art/FirstMusic';
import { ForwardGlyph } from '@/art/glyphs';
import { swap } from '@/art/movement';
import { SourcesSetup, flies, sourceMark } from '@/art/setup/SourcesSetup';
import type { CatalogueSort, CatalogueState } from '@/art/useCatalogue';
import { useApi } from '@/state/ServerContext';
import { locale, useT } from '@/i18n';

/** A count, set the way the house sets figures: thin spaces, not commas. */
/**
 * The orders a list of records goes through, one press each: by title, by artist, newest first.
 * The word is the order it is in now, as `a – z` always was (`catalogue.sort.*`).
 */
const SORTS: Record<CatalogueSort, { next: CatalogueSort }> = {
  name: { next: 'artist' },
  artist: { next: 'added' },
  added: { next: 'name' },
};

function figure(value: number): string {
  return value.toLocaleString(locale()).replace(/,/g, ' ');
}

/**
 * The services a row is held in, said only where there are several.
 *
 * It was said under every row, and nine sleeves in ten carried the same two capitals: a mark
 * that is on everything marks nothing. What is worth a mark is the record that sits in two
 * services at once.
 */
function marksOf(item: CatalogueItem): string[] | undefined {
  return item.versions ? [...new Set(item.versions.map((version) => version.service))] : undefined;
}

/** Which side of the open one a word stands on, in the row it stands in. */
function side<T>(row: T[], open: T, to: T): 1 | -1 {
  return row.indexOf(to) > row.indexOf(open) ? 1 : -1;
}

/**
 * The kinds, as the head of the page.
 *
 * The page was headed `Music` over a ruled table of six cells, which is a title and then a form.
 * The kinds *are* what the page is called — it is the albums, or the artists — so together they are
 * its heading, one size, the open one lit. The open one was larger, and every turn moved the rest.
 */
export function CatalogueKinds({ cat }: { cat: CatalogueState }) {
  const t = useT();
  const row = useRef<HTMLElement>(null);
  /* Where they do not all fit, the open one is in sight, also when a door elsewhere opened it. */
  useLayoutEffect(() => {
    const box = row.current;
    const open = box?.querySelector<HTMLElement>('[data-on]');
    if (box && open && box.scrollWidth > box.clientWidth) {
      const [frame, word] = [box.getBoundingClientRect(), open.getBoundingClientRect()];
      if (word.left < frame.left || word.right > frame.right) {
        box.scrollLeft += word.left - frame.left - (frame.width - word.width) / 2;
      }
    }
  }, [cat.tab, cat.tabs.length]);
  return (
    <nav className="cx-kinds" aria-label={t('catalogue.music')} ref={row}>
      {cat.tabs.map(({ tab }) => {
        const count = cat.count(tab);
        return (
          <button
            type="button"
            className="cx-kind"
            key={tab}
            data-on={cat.tab === tab || undefined}
            aria-current={cat.tab === tab ? 'page' : undefined}
            onClick={() => cat.tab !== tab && swap(() => cat.setTab(tab), 'inner', side(cat.tabs.map((entry) => entry.tab), cat.tab, tab))}
          >
            <span className="cx-kind-name disp">{t(`catalogue.tabs.${tab}`)}</span>
            <span className="cx-kind-fig">{count === null ? '\u00a0' : figure(count)}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function Catalogue({
  cat,
  side: place,
  services,
  scroller,
  returning,
  nowPlaying,
  paused,
  inputs,
  radio,
  onOpen,
  onPlay,
  onOpenRecord,
  onOpenService,
  onOpenFolder,
  onSetUpLibrary,
  setUps,
  configuring = false,
  known: knownBefore,
  onConfigure,
  phone = false,
}: {
  cat: CatalogueState;
  /** The other end of the kinds' line, where the sources and the order stand. */
  side: HTMLElement | null;
  /** For the door to a service's own front: its root is the server's to name. */
  services: ContentService[];
  /** The scroll container, as the frame the ends of the list are watched in. */
  scroller: React.RefObject<HTMLDivElement>;
  /** The record just come back from: its sleeve lands on its tile. */
  returning: string | null;
  /** The title this room is playing, lower-cased, to light its row among the songs. */
  nowPlaying: string;
  paused: boolean;
  /** What is wired in, drawn by whoever knows the rooms. */
  inputs: React.ReactNode;
  /** The stations, by the same hand. */
  radio: React.ReactNode;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenRecord: (held: HeldRecord) => void;
  onOpenService: (service: ContentService) => void;
  /** A shelf's own folder, opened under the shelf's name. */
  onOpenFolder: (id: string, label: string) => void;
  /** To the house's folders, from what it owns; an admin's. */
  onSetUpLibrary?: (() => void) | undefined;
  /** Goes up when something was set up in a panel over this page. */
  setUps: number;
  /** The sources set up in the catalogue's place (`SourcesSetup`), from the line of sources. */
  configuring?: boolean;
  /** Which sources are in, when it opens on their setup. */
  known?: Ins | undefined;
  /** An admin's way there and back; none for anyone else. */
  onConfigure?: ((on: boolean) => void) | undefined;
  /** Records two abreast, their sleeves out: a rack is thumbed with a pointer, not with a thumb. */
  phone?: boolean;
}) {
  const api = useApi();
  const t = useT();
  const [known, setKnown] = useState<Ins | undefined>(knownBefore);
  /* The artist pointed at, whose face stands under its letter. */
  const [face, setFace] = useState<ContentItem | null>(null);
  const foot = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const { grow, growUp, more, before } = cat;

  /* Paging by looking, as every listing in this face does: the next page is asked for while the
     end of this one is still well outside the window. Here there are two ends. */
  useEffect(() => {
    const marks: Array<[HTMLElement | null, boolean, () => void]> = [
      [foot.current, more, grow],
      [head.current, before, growUp],
    ];
    const watches = marks.map(([mark, wanted, ask]) => {
      if (!mark || !wanted) {
        return undefined;
      }
      const watch = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            ask();
          }
        },
        { root: scroller.current, rootMargin: '800px 0px' },
      );
      watch.observe(mark);
      return watch;
    });
    return () => watches.forEach((watch) => watch?.disconnect());
  }, [more, before, grow, growUp, scroller]);

  /*
   * Rows that arrive above the page must not move it.
   *
   * A letter read in above what is showing pushes everything down by its height, and the sleeve
   * under the pointer would become a different sleeve. So where the stretch's first card stood is
   * kept, and when the stretch has grown upwards the page is scrolled by exactly as far as that
   * card went. Done by hand, with the browser's own anchoring off for this page (see
   * `.cx-browse[data-front]`): the engines do not agree on whether they do it, and two of
   * them doing it at once is a jump twice the size.
   */
  const lead = useRef<{ list: string; from: number; letter: string; top: number } | null>(null);
  const first = cat.indexed ? cat.letters.find((entry) => entry.start + entry.count > cat.from)?.letter : undefined;
  useLayoutEffect(() => {
    const box = scroller.current;
    const place = (letter: string): number | null => {
      const card = document.getElementById(letterAnchor(letter));
      return box && card ? card.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop : null;
    };
    const was = lead.current;
    if (box && was && was.list === cat.list && cat.from < was.from) {
      const now = place(was.letter);
      if (now !== null) {
        box.scrollTop += now - was.top;
      }
    }
    const top = first === undefined ? null : place(first);
    lead.current = first === undefined || top === null ? null : { list: cat.list, from: cat.from, letter: first, top };
    if (!box || first === undefined) {
      return undefined;
    }
    /* A window resized lays the page out again, and where the card stood with it. */
    const resized = new ResizeObserver(() => {
      const again = place(first);
      if (lead.current && again !== null) {
        lead.current.top = again;
      }
    });
    resized.observe(box);
    return () => resized.disconnect();
  }, [cat.list, cat.from, cat.items, first, scroller]);

  /* The rail's letter, once its rows are on the page. Straight there: half the time the rows were
     only just read, and there is no page in between to glide across. */
  const { sought, arrived } = cat;
  useLayoutEffect(() => {
    if (sought) {
      document.getElementById(letterAnchor(sought.letter))?.scrollIntoView({ block: 'start' });
      arrived();
    }
  }, [sought, arrived]);

  const listing = cat.tab !== 'inputs' && cat.tab !== 'radio';
  /* What the house owns is a list as the others, but not one to choose a service in. */
  const owns = cat.tab === 'collection';
  /* The one service in effect, chosen or simply the only one that holds this kind. */
  const sole = cat.source ?? (cat.holders.length === 1 ? cat.holders[0]!.service : null);
  const door = sole ? services.find((service) => service.id === sole) : undefined;
  const unanswered =
    cat.tab === 'discover'
      ? cat.discover.unanswered
      : (cat.summary?.services ?? []).filter((entry) => entry.failed).map((entry) => entry.name);

  const sleeves = (items: CatalogueItem[], at: number): React.ReactNode =>
    items.map((item, index) => (
      <Tile
        key={`${at + index}:${item.id}`}
        item={item}
        // The rise is for a page arriving, not for the thousandth sleeve scrolled to.
        index={Math.min(index, 23)}
        anchor={item.id === returning}
        badge={marksOf(item)}
        onOpen={() => onOpen(item)}
        onPlay={() => onPlay(item)}
      />
    ));

  /* A stretch of rows, drawn as what they are. `at` is where the first of them stands in the
     whole list, which is what keeps a row's key its own when rows arrive above it. */
  const rows = (items: CatalogueItem[], at: number): React.ReactNode =>
    cat.tab === 'artist' && cat.indexed ? (
      <NameWall
        items={items}
        at={at}
        onFace={setFace}
        onOpen={(item, from) => {
          if (from) {
            captureCoverFrom(from);
          }
          onOpen(item);
        }}
      />
    ) : owns ? (
      <CollectionRows state={cat.collection} items={items} onOpen={onOpenRecord} onOpenItem={onOpen} />
    ) : cat.tab === 'track' ? (
      <div className="cx-trows cx-cat-songs">
        {items.map((item, index) => (
          <TrackRow
            key={`${at + index}:${item.id}`}
            item={item}
            index={at + index}
            thumb
            badge={marksOf(item)}
            playing={nowPlaying !== '' && item.name.trim().toLowerCase() === nowPlaying}
            paused={paused}
            onPlay={() => onPlay(item)}
          />
        ))}
      </div>
    ) : cat.tab === 'album' && !phone ? (
      <Rack items={items} at={at} returning={returning} onOpen={onOpen} onPlay={onPlay} />
    ) : cat.tab === 'playlist' ? (
      <Lists items={items}>{sleeves(items, at)}</Lists>
    ) : (
      <div className="cx-grid">{sleeves(items, at)}</div>
    );

  const reached = cat.from + cat.items.length;

  /* To the sources' setup and back, one movement: each source's word flies to its row there. */
  /*
   * Which sources are in is asked before the setup opens, not after: opened first, every source
   * would come up under available and jump to its place a moment later, under the marks flying
   * to it. A server that does not answer opens it as it can.
   */
  const configure =
    onConfigure &&
    ((on: boolean) => {
      if (!on) {
        swap(() => onConfigure(false), 'rooms');
        return;
      }
      void api
        .serverConfig()
        .then(sourcesIn, () => undefined)
        .then((ins) =>
          swap(() => {
            setKnown(ins);
            onConfigure(true);
          }, 'rooms'),
        );
    });
  /* A house with no source of its own yet: the radio is there from the start, an empty library is not one. */
  const bare =
    cat.summary !== undefined &&
    (cat.summary?.services ?? []).every((entry) => entry.service === 'radio' || Object.values(entry.kinds).every((n) => n === 0));

  /* A source as the line says it: its mark, as the sources' setup has it, then its name. */
  const named = (holder: { service: string; name: string }, on: boolean): React.ReactNode => {
    const mark = sourceMark(holder.service);
    return (
      <>
        {mark && (
          <i className="cx-narrow-mark" aria-hidden="true">
            {mark}
          </i>
        )}
        {holder.name}
        {on && <ForwardGlyph size={9} className="cx-narrow-door" />}
      </>
    );
  };

  if (configuring && configure) {
    return (
      <>
        {/* Headed as the rooms' setup is, in the place of Music's own head: the way in, lit, over its name. */}
        <header className="cx-home-head cx-setup-head">
          <div className="cx-home-head-words">
            <div className="cx-narrow mono">
              <span className="cx-narrow-cfg" data-on style={flies('cfg')}>
                {t('catalogue.musicConfigure')}
              </span>
            </div>
            <h1 className="cx-home-greet">{t('catalogue.sourcesHead')}</h1>
            <p className="cx-cfg-lead">{t('catalogue.sourcesLead')}</p>
          </div>
          <span className="cx-cfg-side">
            <button type="button" className="cx-home-lbl mono cx-cfg-done" onClick={() => configure(false)}>
              {t('catalogue.done')}
            </button>
          </span>
        </header>
        <SourcesSetup known={known} />
      </>
    );
  }

  return (
    <>
      {place && listing && !owns && (cat.sources.length > 0 || bare) && createPortal(
        <div className="cx-narrow mono">
          <div className="cx-narrow-sources">
            {cat.sources.length === 0 && bare && <span>{t('catalogue.noSources')}</span>}
            {cat.sources.length > 1 && (
              <button type="button" data-on={!cat.source || undefined} onClick={() => cat.source && swap(() => cat.setSource(null), 'inner', -1)}>
                {t('catalogue.allSources')}
              </button>
            )}
            {/*
              Every source, whatever is open: which of them hold this kind differs from tab to tab, and
              a line that dropped the others moved all of them at every turn. One with nothing here is
              quieter, and leads to where it does have something. A single one is nothing to choose from,
              and what its own pages hold is under the kinds.
            */}
            {cat.sources.length > 1 && cat.sources.map((source) => {
              const on = door?.id === source.service && cat.source !== null;
              const away = source.at !== cat.tab;
              return (
                <button
                  type="button"
                  key={source.service}
                  data-on={on || undefined}
                  data-away={away || undefined}
                  style={flies(source.service)}
                  title={
                    on && door
                      ? t('catalogue.open', { name: door.name })
                      : away
                        ? t('catalogue.elsewhere', { name: source.name, kind: t(`catalogue.tabs.${source.at}`) })
                        : undefined
                  }
                  onClick={() => {
                    if (on && door) {
                      onOpenService(door);
                      return;
                    }
                    const order = cat.tabs.map((entry) => entry.tab);
                    const to = away
                      ? side(order, cat.tab, source.at)
                      : side([null, ...cat.sources.map((entry) => entry.service)], cat.source, source.service);
                    swap(
                      () => {
                        cat.setSource(source.service);
                        cat.setTab(source.at);
                      },
                      'inner',
                      to,
                    );
                  }}
                >
                  {named(source, on)}
                </button>
              );
            })}
            {/*
              To where they are set up, as Home has it for the rooms: another is brought in there, and those
              that are in are changed there.
            */}
            {configure && (
              <>
                <button
                  type="button"
                  className="cx-narrow-cfg"
                  style={flies('cfg')}
                  onClick={() => configure(true)}
                  title={t('catalogue.configureSources')}
                >
                  {t('catalogue.configure')}
                </button>
              </>
            )}
          </div>
          {/* A kind with one order only keeps the word's place, so nothing beside it moves. */}
            <button
              type="button"
              className="cx-narrow-sort"
              data-none={!cat.setSort || undefined}
              title={t(`catalogue.sort.${cat.sort}.title`)}
              onClick={() => swap(() => cat.setSort?.(SORTS[cat.sort].next), 'inner')}
            >
              {t(`catalogue.sort.${cat.sort}.word`)}
            </button>
        </div>,
        place,
      )}

      {owns && <CollectionHead state={cat.collection} side={place} onOpen={onOpenRecord} onSetUp={onSetUpLibrary} />}
      {owns && onSetUpLibrary && cat.collection.files && <Files place={cat.collection.place} onPlace={cat.collection.setPlace} onAddShare={onSetUpLibrary} revision={cat.revision + setUps} />}

      {listing && before && <div className="cx-cat-above" ref={head} />}

      {cat.tab === 'inputs' ? (
        inputs
      ) : cat.tab === 'radio' ? (
        radio
      ) : cat.tab === 'discover' ? (
        <DiscoverSheet
          shelves={cat.discover.shelves}
          loading={cat.discover.loading}
          names={!cat.source && cat.holders.length > 1 ? new Map(cat.holders.map((holder) => [holder.service, holder.name])) : null}
          returning={returning}
          onOpen={onOpen}
          onPlay={onPlay}
          onOpenFolder={(shelf) => shelf.folder && onOpenFolder(shelf.folder, shelf.name)}
        />
      ) : cat.summary === null && !owns ? (
        <p className="cx-browse-empty mono">{t('catalogue.noCatalogue')}</p>
      ) : cat.loading ? null : cat.items.length === 0 ? (
        <p className="cx-browse-empty mono">
          {cat.summary?.state === 'building' ? t('catalogue.reading') : t(owns ? (cat.collection.files ? 'collection.noFiles' : 'collection.none') : 'catalogue.nothingOfKind')}
          {/* With no source to have it in, the one thing to do is add one: an admin's way there. */}
          {cat.summary?.state !== 'building' && !owns && bare && configure && (
            <>
              {' · '}
              <button type="button" className="cx-browse-empty-go" onClick={() => configure(true)}>
                {t('catalogue.configure')}
              </button>
            </>
          )}
        </p>
      ) : cat.indexed ? (
        <IndexSheet
          letters={cat.letters.map((entry) => entry.letter)}
          onJump={cat.seek}
          sections={cat.letters
            .filter((entry) => entry.start < reached && entry.start + entry.count > cat.from)
            .map((entry) => {
              const start = Math.max(entry.start, cat.from);
              const filed = cat.items.slice(start - cat.from, entry.start + entry.count - cat.from);
              const pointed = cat.tab === 'artist' && face && filed.some((item) => item.id === face.id) ? face : null;
              return {
                letter: entry.letter,
                count: entry.count,
                rows: rows(filed, start),
                side: pointed && (
                  <span
                    key={pointed.id}
                    className="cx-index-face"
                    style={pointed.coverUrl ? { backgroundImage: itemCoverCss(pointed.coverUrl) } : undefined}
                    data-empty={!pointed.coverUrl || undefined}
                    aria-hidden="true"
                  >
                    {!pointed.coverUrl && fileKey(pointed.name).slice(0, 1).toUpperCase()}
                  </span>
                ),
              };
            })}
        />
      ) : (
        rows(cat.items, cat.from)
      )}

      {listing && more && (
        <div className="cx-browse-more" ref={foot}>
          {cat.paging && <span className="mono">{t('catalogue.more')}</span>}
        </div>
      )}

      {/* A service that did not answer leaves a hole shaped like music that is not there, so it is named. */}
      {listing && !owns && unanswered.length > 0 && (
        <div className="cx-search-notes">
          <p className="cx-search-note mono">{t('catalogue.notAnswered', { services: unanswered.join(', ') })}</p>
        </div>
      )}
    </>
  );
}
