/**
 * The stations of the house, for the page of the radio, the heart on a station, and the dial on the
 * player. One store for all three: a station kept in a folder deep in TuneIn stands on the page at once.
 */
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ApiClient } from '@/api/client';
import type { ApiSource } from '@/api/types';
import type { ContentItem, Radio } from '@/api/content';
import { useApi } from '@/state/ServerContext';

/** Two spellings of one station: a room says `Radio Paradise – Main Mix`, the list `Radio Paradise - Main Mix`. */
export const stationKey = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** A station's own name: without its source's, which stands over it, and without the number a cable box gave it. */
export function called(name: string, source = ''): string {
  const bare = name.replace(/^\d{1,3}\s*\|\s*/, '');
  const rest = source && bare.toLowerCase().startsWith(source.toLowerCase()) ? bare.slice(source.length).replace(/^[\s\-–—:·]+/, '') : bare;
  return rest || bare || name;
}

/** Kept between visits, so the page and the dial stand at once and are read again behind it. */
let held: Radio | null | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const put = (next: Radio | null | undefined): void => {
  held = next;
  listeners.forEach((listener) => listener());
};

export async function readRadio(api: ApiClient): Promise<void> {
  try {
    put(await api.getRadio());
  } catch {
    put(held ?? null);
  }
}

/** The radio's page; undefined until it is read, null when the server has none. */
export function useRadio(wanted = true): Radio | null | undefined {
  const api = useApi();
  const radio = useSyncExternalStore(subscribe, () => held);
  useEffect(() => {
    if (wanted) void readRadio(api);
  }, [api, wanted]);
  return radio;
}

/** Whether a station is one of the house's own, and the way to make it one or let it go. */
export function useKeep(): { kept: (id: string) => boolean; toggle: (station: ContentItem) => void } {
  const api = useApi();
  const radio = useSyncExternalStore(subscribe, () => held);
  /* A folder opened from elsewhere, before the page of the radio was ever read. */
  useEffect(() => {
    if (held === undefined) void readRadio(api);
  }, [api]);
  const ids = useMemo(() => new Map((radio?.favorites ?? []).map((one) => [one.id, one.favoriteId])), [radio]);
  const toggle = useCallback(
    (station: ContentItem): void => {
      if (!held) return;
      const before = held.favorites;
      const was = before.find((one) => one.id === station.id);
      /* Still on its way to the server: it has no id to let go by yet. */
      if (was && !was.favoriteId) return;
      const { subtitle: _now, ...plain } = station;
      put({ ...held, favorites: was ? before.filter((one) => one !== was) : [...before, { ...plain, favoriteId: '' }] });
      const told = was
        ? api.dropStation(was.favoriteId)
        : api.keepStation(station).then((made) => {
            if (held) put({ ...held, favorites: held.favorites.map((one) => (one.id === station.id ? made : one)) });
          });
      void told.catch(() => readRadio(api));
    },
    [api],
  );
  return { kept: useCallback((id) => ids.has(id), [ids]), toggle };
}

/** The lists on the radio's page, the house's own first. */
export function shelvesOf(radio: Radio | null | undefined): Array<{ name: string; items: ContentItem[] }> {
  return radio
    ? [
        { name: '', items: radio.favorites },
        { name: radio.popular?.folder.name ?? '', items: radio.popular?.items ?? [] },
        ...radio.shelves.map(({ folder, items }) => ({ name: folder.name, items })),
      ].filter((shelf) => shelf.items.length > 0)
    : [];
}

/** The stations beside the one that is on. */
export type Dial = {
  stations: ContentItem[];
  /** Which of them is on, by its id; none when it is not among them. */
  on: string | undefined;
  onPlay: (station: ContentItem) => void;
  /** To the page of the radio, where all of them are. */
  onAll: () => void;
};

/** The shelf the station on air stands on, in its own order; without one, the first, which is what the house chose. */
export function useDialStations(source: ApiSource | null | undefined): Pick<Dial, 'stations' | 'on'> {
  const radio = useRadio(source?.kind === 'radio');
  const id = source?.id;
  const name = stationKey(source?.station?.name ?? source?.name ?? '');
  return useMemo(() => {
    const shelves = shelvesOf(radio);
    const plays = (item: ContentItem): boolean => item.id === id || stationKey(item.name) === name;
    const shelf = shelves.find(({ items }) => items.some(plays)) ?? shelves[0];
    const stations = shelf?.items.filter((item) => item.playable) ?? [];
    return { stations, on: stations.find(plays)?.id };
  }, [radio, id, name]);
}
