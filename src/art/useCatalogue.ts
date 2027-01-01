/**
 * The catalogue's state: which kind is open, narrowed to which source, in what order, and the
 * stretch of it that has arrived.
 *
 * Kept in a hook the catalogue's *parent* calls, not in the catalogue itself. Opening a record
 * takes the catalogue off the screen and coming back puts it on again; held any lower, that round
 * trip would return a person to Albums, A, top of the page, from the four-hundredth sleeve they
 * had scrolled to.
 *
 * The server does the work that makes this small. It reads every service through in the
 * background, merges what two of them both hold, files the result under its letters and answers
 * a page of it with a real total — so there is nothing here to merge, sort, file or count.
 *
 * What is held of a list is a *stretch* of it, not its head: the rail beside the page goes to W
 * without reading A to V first, so the stretch can start anywhere a letter does and grows at
 * both ends. It only ever starts where a letter starts. Rows added in front of a letter that is
 * half on the page would push every sleeve under it one place along; a whole letter added above
 * moves nothing but the scroll position, and that can be put back.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiClient } from '@/api/client';
import type { Catalogue, CatalogueItem, CatalogueKind, CatalogueLetter, Discover, DiscoverShelf, OwnedMedium, OwnedPage } from '@/api/content';
import type { ApiInput } from '@/api/types';
import { useServer } from '@/state/ServerContext';
import { useInputs } from '@/art/Unheard';
import { useOwned, type CollectionState } from '@/art/Collection';

/** What a front can show: what the services put forward, the kinds, and what is wired in. */
export type CatalogueTab = 'discover' | CatalogueKind | 'collection' | 'inputs';

/** Music's, in their order along the top; each one's word is `catalogue.tabs.<tab>`. The stations and
    what is wired in are no kinds of music but places beside it: see `Browse`'s `own`. So is what the
    house owns, but a phone has no room for it along the foot and keeps it here. */
export const CATALOGUE_TABS: ReadonlyArray<{ tab: CatalogueTab }> = [
  { tab: 'discover' },
  { tab: 'album' },
  { tab: 'artist' },
  { tab: 'playlist' },
  { tab: 'track' },
  { tab: 'collection' },
];

/** By title, by artist, or newest first — by when it came into the house. */
export type CatalogueSort = 'name' | 'artist' | 'added';



/** How many rows to ask for. A few screens of sleeves; the rest arrives as it is scrolled to. */
const PAGE = 120;

/** The most the server hands over in one answer. */
const MAX_PAGE = 500;

/** Events arrive in a burst while services are read; one re-read serves them all. */
const SETTLE_MS = 400;

type View = {
  items: CatalogueItem[];
  /** Where `items[0]` stands in the whole list: 0, or the start of a letter. */
  from: number;
  total: number;
  letters: CatalogueLetter[];
  /** A page at this end would not come; asking again on every scroll would hammer the server. */
  stopDown: boolean;
  stopUp: boolean;
};

const NOTHING: View = { items: [], from: 0, total: 0, letters: [], stopDown: true, stopUp: true };

/**
 * The discover pages that have been read, per server and per source ('' for all of them).
 *
 * Kept past the page that asked: Music is opened many times an evening and the page it opens on
 * changes by the day. So it opens on what was read last, at once, and is read again behind
 * that. `null` is a server that has no such page — remembered too, so a house without one is
 * not shown a page that waits and then turns into another.
 */
const FRONTS = new WeakMap<ApiClient, Record<string, Discover | null>>();

/** Whether two answers would draw the same page. A re-read that changes nothing moves nothing. */
function sameFront(a: Discover | null | undefined, b: Discover | null): boolean {
  if (!a || !b) {
    return a === b;
  }
  const drawn = (front: Discover): string =>
    JSON.stringify([
      front.shelves.map((shelf) => [shelf.id, shelf.name, shelf.folder ?? '', shelf.services, shelf.items.map((item) => item.id)]),
      front.services.map((service) => [service.service, service.failed ?? false]),
    ]);
  return drawn(a) === drawn(b);
}

export type CatalogueState = {
  tab: CatalogueTab;
  setTab: (tab: CatalogueTab) => void;
  /** The words to draw along the top: every tab, less Discover in a house with nothing to put forward. */
  tabs: ReadonlyArray<{ tab: CatalogueTab }>;
  /** The discover page, under the source in effect. */
  discover: {
    shelves: DiscoverShelf[];
    /** Nothing of it has arrived yet. */
    loading: boolean;
    /** The services that would not answer, by name. */
    unanswered: string[];
  };
  /** The one service the list is narrowed to, or null for all of them. */
  source: string | null;
  setSource: (service: string | null) => void;
  sort: CatalogueSort;
  /** Null where the kind has one order only. */
  setSort: ((sort: CatalogueSort) => void) | null;
  /** `undefined` while the first answer is on its way, `null` when the server keeps no catalogue. */
  summary: Catalogue | null | undefined;
  /** The services that hold the open kind, in the server's order. */
  holders: Array<{ service: string; name: string }>;
  /**
   * Every source of the house, in the server's order and the same whatever is open, so each keeps
   * its place in the line. `at` is where a press on it leads: the open tab when it has something
   * there, else the first tab where it does. Empty until all of them are known.
   */
  sources: Array<{ service: string; name: string; at: CatalogueTab }>;
  /** How many of a kind there are, under the source in effect. Null when not known yet. */
  count: (tab: CatalogueTab) => number | null;
  inputs: ApiInput[];
  /** What the house owns, and how its list is narrowed and ordered. */
  collection: CollectionState;
  /** Goes up when the catalogue moved. */
  revision: number;
  /** Which list this is — kind, source and order — so what is remembered of one is not applied to another. */
  list: string;
  items: CatalogueItem[];
  /** Where `items[0]` stands in the whole list. */
  from: number;
  total: number;
  /** The divider cards of the whole list, when it is long enough to be drawn with them. */
  letters: CatalogueLetter[];
  indexed: boolean;
  /** Nothing of this view has arrived yet. */
  loading: boolean;
  /** There is more of it below what has arrived. */
  more: boolean;
  /** And above. */
  before: boolean;
  paging: boolean;
  grow: () => void;
  growUp: () => void;
  /** Go to a letter: at once when it is on the page, after reading it when it is not. */
  seek: (letter: string) => void;
  /** The letter being gone to, once its rows are on the page; `n` tells two visits to one letter apart. */
  sought: { letter: string; n: number } | null;
  /** The page is there. Going to a letter happens once: a page that comes back later — from a
      record it opened — comes back to where it was, not to the last letter the rail was on. */
  arrived: () => void;
};

/**
 * Is a list worth its divider cards?
 *
 * A card over two sleeves is a divider in a box of two records: fifty-five playlists under
 * eighteen letters would be eighteen headings and a page twice as long. So a list is indexed
 * when the average letter holds more than a row of it.
 */
function worthIndexing(total: number, letters: CatalogueLetter[]): boolean {
  return letters.length > 0 && total >= letters.length * 8;
}

function sameLetters(a: CatalogueLetter[], b: CatalogueLetter[]): boolean {
  return a.length === b.length && a.every((entry, at) => entry.letter === b[at]!.letter && entry.start === b[at]!.start && entry.count === b[at]!.count);
}

/** What the house owns as rows of the catalogue; a record without files is opened by its own page. */
function ownedPage(page: OwnedPage | null): { items: CatalogueItem[]; total: number; letters: CatalogueLetter[] } {
  return {
    items: (page?.items ?? []).map((owned) => ({
      ...(owned.file ?? { kind: 'album' as const, browsable: false, playable: false, service: '' }),
      id: owned.id,
      name: owned.name,
      artist: owned.artist,
      ...(owned.coverUrl ? { coverUrl: owned.coverUrl } : {}),
      owned,
    })),
    total: page?.total ?? 0,
    letters: page?.letters ?? [],
  };
}

export function useCatalogue(initial: CatalogueTab = 'discover', initialSort?: CatalogueSort, only?: OwnedMedium, keepsCollection = false, admin = false): CatalogueState {
  const { api, store } = useServer();
  const [picked, setTab] = useState<CatalogueTab>(initial);
  const [fronts, setFronts] = useState<Record<string, Discover | null>>(() => FRONTS.get(api) ?? {});
  const [chosen, setChosen] = useState<string | null>(null);
  const [order, setOrder] = useState<CatalogueSort>(initialSort ?? 'name');
  const [summary, setSummary] = useState<Catalogue | null | undefined>(undefined);
  const inputs = useInputs();
  const [views, setViews] = useState<Record<string, View>>({});
  const [paging, setPaging] = useState(false);
  const [sought, setSought] = useState<{ letter: string; n: number } | null>(null);
  /* Bumped when the server says the catalogue moved, or a page shows that it has. */
  const [revision, setRevision] = useState(0);
  const collection = useOwned(only, revision, admin);
  const inFlight = useRef(false);
  const seeking = useRef(0);

  // A page reached by a door that names its tab — the phone's tab for inputs — opens there.
  useEffect(() => setTab(initial), [initial]);
  // …and in the order it names: "all" under what came in lately is the albums, newest first.
  useEffect(() => {
    if (initialSort) {
      setOrder(initialSort);
    }
  }, [initialSort]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = store.subscribeCatalogue(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setRevision((value) => value + 1), SETTLE_MS);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [store]);

  useEffect(() => {
    let current = true;
    void api
      .getCatalogue()
      .then((next) => current && setSummary(next))
      .catch(() => current && setSummary((held) => held ?? null));
    return () => {
      current = false;
    };
  }, [api, revision]);

  /* One answer of the discover page, kept if it would draw another page than the one held. */
  const keepFront = useCallback(
    (key: string, next: Discover | null) => {
      setFronts((all) => {
        if (key in all && sameFront(all[key], next)) {
          return all;
        }
        const now = { ...all, [key]: next };
        FRONTS.set(api, now);
        return now;
      });
    },
    [api],
  );

  /*
   * The whole discover page is read whenever Music is opened, whichever tab it opens on: it is
   * what says whether there is a Discover to offer at all. A server that cannot be reached has
   * not said it has none, so that answer is not remembered past this visit.
   */
  useEffect(() => {
    let current = true;
    void api
      .getDiscover()
      .then((next) => current && keepFront('', next))
      .catch(() => current && setFronts((all) => ('' in all ? all : { ...all, '': null })));
    return () => {
      current = false;
    };
  }, [api, keepFront]);

  const whole = fronts[''];
  /* A house with only its own files has nothing put forward to it. It gets no empty page and no
     word along the top for one: Music opens on its albums, as it did. */
  const discoverable = whole === undefined ? undefined : Boolean(whole?.shelves.length);
  const tab: CatalogueTab = (picked === 'discover' && discoverable === false) || (picked === 'collection' && keepsCollection && collection.total === 0) ? 'album' : picked;
  const collects = keepsCollection && Boolean(collection.total);
  const tabs = useMemo(
    () => CATALOGUE_TABS.filter((entry) => (entry.tab === 'discover' ? discoverable !== false : entry.tab === 'collection' ? collects : true)),
    [discoverable, collects],
  );

  const kind: CatalogueKind | 'collection' | null = tab === 'inputs' || tab === 'discover' ? null : tab;

  const holders = useMemo(() => {
    if (tab === 'discover') {
      // The services that put anything on the page, in the server's order.
      const on = new Set((whole?.shelves ?? []).flatMap((shelf) => shelf.services));
      return (whole?.services ?? []).filter((entry) => on.has(entry.service)).map((entry) => ({ service: entry.service, name: entry.name }));
    }
    return kind && kind !== 'collection' && summary
      ? summary.services
          .filter((entry) => entry.kinds[kind] > 0)
          .map((entry) => ({ service: entry.service, name: entry.name }))
      : [];
  }, [summary, kind, tab, whole]);
  const sources = useMemo(() => {
    if (summary === undefined || whole === undefined) {
      return [];
    }
    const names = new Map([...(summary?.services ?? []), ...(whole?.services ?? [])].map((entry) => [entry.service, entry.name]));
    const fronted = new Set((whole?.shelves ?? []).flatMap((shelf) => shelf.services));
    return [...names].flatMap(([service, name]) => {
      const kinds = summary?.services.find((entry) => entry.service === service)?.kinds;
      const has = tabs.map((entry) => entry.tab).filter((to) => (to === 'discover' ? fronted.has(service) : to !== 'inputs' && to !== 'collection' && (kinds?.[to] ?? 0) > 0));
      const at = has.includes(tab) ? tab : has[0];
      return at ? [{ service, name, at }] : [];
    });
  }, [summary, whole, tabs, tab]);
  /* A source that holds none of this kind narrows it to nothing; it stands down until a kind it
     does hold is open again, rather than being forgotten. */
  const source = chosen && holders.some((entry) => entry.service === chosen) ? chosen : null;
  const sortable = kind === 'album' || kind === 'track';
  const sort: CatalogueSort = sortable ? order : 'name';
  const { only: medium, place: storage, order: ownedOrder } = collection;
  const key = kind === 'collection' ? `collection|${medium ?? ''}|${storage ?? ''}|${ownedOrder}` : kind ? `${kind}|${source ?? ''}|${sort}` : '';
  const view = key ? views[key] : undefined;

  /* Narrowed, the page is the server's to compose again: a shelf two services shared is then one
     service's own folder. Read when it is turned to, shown from what was read before meanwhile. */
  const narrowed = tab === 'discover' ? source : null;
  useEffect(() => {
    if (!narrowed) {
      return undefined;
    }
    let current = true;
    void api
      .getDiscover([narrowed])
      .then((next) => current && keepFront(narrowed, next))
      .catch(() => current && setFronts((all) => (narrowed in all ? all : { ...all, [narrowed]: null })));
    return () => {
      current = false;
    };
  }, [api, narrowed, keepFront]);
  const front = fronts[narrowed ?? ''];

  const discover = useMemo(
    () => ({
      shelves: front?.shelves ?? [],
      loading: front === undefined,
      unanswered: (front?.services ?? []).filter((entry) => entry.failed).map((entry) => entry.name),
    }),
    [front],
  );

  /** Rows `start` up to `end` of the open list, in as many answers as the server needs for it. */
  const read = useCallback(
    async (start: number, end: number): Promise<Pick<View, 'items' | 'total' | 'letters'>> => {
      const items: CatalogueItem[] = [];
      let total = 0;
      let letters: CatalogueLetter[] = [];
      let at = start;
      do {
        const limit = Math.min(MAX_PAGE, end - at);
        const page =
          kind === 'collection'
            ? ownedPage(await api.getOwned({ medium, storage, sort: ownedOrder, start: at, limit }))
            : await api.getCataloguePage(kind!, { ...(source ? { services: [source] } : {}), sort, start: at, limit });
        items.push(...page.items);
        ({ total, letters } = page);
        if (page.items.length === 0) {
          break;
        }
        at += page.items.length;
      } while (at < Math.min(end, total));
      return { items, total, letters };
    },
    [api, kind, source, sort, medium, storage, ownedOrder],
  );

  /* The stretch that is showing, read again whenever it is a different list or the catalogue
     moved: as many rows as were there, from the letter they started at — which may itself have
     moved, so it is looked up again by name. */
  const held = useRef<View | undefined>(undefined);
  held.current = view;
  useEffect(() => {
    if (!kind) {
      return undefined;
    }
    let current = true;
    const was = held.current;
    const span = Math.max(PAGE, was?.items.length ?? 0);
    const opened = was && was.from > 0 ? was.letters.find((entry) => entry.start === was.from)?.letter : undefined;
    void (async () => {
      let from = opened ? was!.from : 0;
      let got = await read(from, from + span);
      if (opened) {
        const now = got.letters.find((entry) => entry.letter === opened)?.start ?? 0;
        if (now !== from) {
          from = now;
          got = await read(from, from + span);
        }
      }
      if (current) {
        setViews((all) => ({ ...all, [key]: { ...got, from, stopDown: false, stopUp: false } }));
      }
    })().catch(() => {
      if (current) {
        setViews((all) => (all[key] ? all : { ...all, [key]: NOTHING }));
      }
    });
    return () => {
      current = false;
    };
  }, [kind, key, revision, read]);

  /**
   * One more page at an end.
   *
   * A page is only added to the stretch it was asked for: one that lands after the list was read
   * again, or after the rail took the page elsewhere, belongs to the list before. And a page
   * whose letters are not the ones held says the catalogue moved in between, so the whole stretch
   * is read again rather than joined to rows that no longer line up with it.
   */
  const page = useCallback(
    (start: number, end: number, join: (now: View, got: Pick<View, 'items' | 'total' | 'letters'>) => View | null, stop: Partial<View>) => {
      if (!view || inFlight.current) {
        return;
      }
      inFlight.current = true;
      setPaging(true);
      void read(start, end)
        .then((got) => {
          if (!sameLetters(view.letters, got.letters)) {
            setRevision((value) => value + 1);
            return;
          }
          setViews((all) => {
            const now = all[key];
            const next = now && join(now, got);
            return next ? { ...all, [key]: next } : all;
          });
        })
        .catch(() => {
          setViews((all) => (all[key] ? { ...all, [key]: { ...all[key]!, ...stop } } : all));
        })
        .finally(() => {
          inFlight.current = false;
          setPaging(false);
        });
    },
    [view, key, read],
  );

  const grow = useCallback(() => {
    if (!view || view.stopDown) {
      return;
    }
    const at = view.from + view.items.length;
    if (at >= view.total) {
      return;
    }
    page(
      at,
      at + PAGE,
      (now, got) =>
        now.from + now.items.length === at
          ? { ...now, items: [...now.items, ...got.items], total: got.total, stopDown: got.items.length === 0 }
          : null,
      { stopDown: true },
    );
  }, [view, page]);

  /* Upwards a page is whole letters: the one above the stretch, and the ones above that until
     there is a page of them. */
  const growUp = useCallback(() => {
    if (!view || view.stopUp || view.from === 0) {
      return;
    }
    const at = view.from;
    let above = view.letters.findIndex((entry) => entry.start === at) - 1;
    if (above < 0) {
      return;
    }
    while (above > 0 && at - view.letters[above]!.start < PAGE) {
      above -= 1;
    }
    const start = view.letters[above]!.start;
    page(
      start,
      at,
      (now, got) =>
        now.from === at && got.items.length === at - start
          ? { ...now, items: [...got.items, ...now.items], from: start, total: got.total }
          : null,
      { stopUp: true },
    );
  }, [view, page]);

  const seek = useCallback(
    (letter: string) => {
      const entry = view?.letters.find((candidate) => candidate.letter === letter);
      if (!view || !entry) {
        return;
      }
      seeking.current += 1;
      const n = seeking.current;
      if (entry.start >= view.from && entry.start < view.from + view.items.length) {
        setSought({ letter, n });
        return;
      }
      void read(entry.start, entry.start + PAGE)
        .then((got) => {
          // The rail was moved on while this was read: the letter it is on now is the one to show.
          if (seeking.current !== n) {
            return;
          }
          if (got.letters.find((candidate) => candidate.letter === letter)?.start !== entry.start) {
            setRevision((value) => value + 1);
            return;
          }
          setViews((all) => ({ ...all, [key]: { ...got, from: entry.start, stopDown: false, stopUp: false } }));
          setSought({ letter, n });
        })
        .catch(() => {
          // Not read: the page stays where it was, which is the truth.
        });
    },
    [view, key, read],
  );

  const arrived = useCallback(() => setSought(null), []);

  const count = useCallback(
    (which: CatalogueTab): number | null => {
      if (which === 'inputs') {
        return inputs.length;
      }
      if (which === 'collection') {
        return collection.total ?? null;
      }
      // What is put forward is not a number of things the house has.
      if (which === 'discover' || !summary) {
        return null;
      }
      const narrowed = chosen ? summary.services.find((entry) => entry.service === chosen) : undefined;
      // Narrowed to a source that holds some of it, a kind counts what that source holds.
      return narrowed && narrowed.kinds[which] > 0
        ? narrowed.kinds[which]
        : (summary.kinds.find((entry) => entry.kind === which)?.total ?? 0);
    },
    [summary, chosen, inputs.length, collection.total],
  );

  const indexed = Boolean(view) && worthIndexing(view!.total, view!.letters);
  const reached = view ? view.from + view.items.length : 0;

  return {
    tab,
    setTab,
    tabs,
    discover,
    source,
    setSource: setChosen,
    sort,
    setSort: sortable ? setOrder : null,
    summary,
    holders,
    sources,
    count,
    inputs,
    collection,
    revision,
    list: key,
    items: view?.items ?? [],
    from: view?.from ?? 0,
    total: view?.total ?? 0,
    letters: indexed ? view!.letters : [],
    indexed,
    loading: Boolean(kind) && !view,
    more: Boolean(view && !view.stopDown && reached < view.total),
    before: Boolean(view && !view.stopUp && view.from > 0),
    paging,
    grow,
    growUp,
    seek,
    sought,
    arrived,
  };
}
