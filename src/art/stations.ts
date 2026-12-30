/** The stations of the house, by where they come from: for the page of the radio and the dial on the player. */
import { useEffect, useMemo, useState } from 'react';
import type { ApiSource } from '@/api/types';
import type { ContentItem } from '@/api/content';
import { useServer } from '@/state/ServerContext';

/** One place stations come from, and what stands in it. */
export type Shelf = { door: ContentItem; items: ContentItem[]; more: boolean };

/** What a source with a hundred stations shows of itself here; the rest is behind its name. */
const SHOWN = 20;
/** Two spellings of one station: a room says `Radio Paradise – Main Mix`, the list `Radio Paradise - Main Mix`. */
export const stationKey = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** A station's own name: without its source's, which stands over it, and without the number a cable box gave it. */
export function called(name: string, source = ''): string {
  const bare = name.replace(/^\d{1,3}\s*\|\s*/, '');
  const rest = source && bare.toLowerCase().startsWith(source.toLowerCase()) ? bare.slice(source.length).replace(/^[\s\-–—:·]+/, '') : bare;
  return rest || bare || name;
}

/** Kept between visits, so the page and the dial stand at once and are read again behind it. */
let held: { root: string; shelves: Shelf[] } | null = null;

export function useShelves(root: string | undefined): Shelf[] | null {
  const { content } = useServer();
  const [shelves, setShelves] = useState<Shelf[] | null>(held && held.root === root ? held.shelves : null);
  useEffect(() => {
    if (!root) {
      setShelves([]);
      return undefined;
    }
    let current = true;
    void (async () => {
      const doors = (await content.browse(root)).items.filter((item) => item.browsable);
      const read = await Promise.all(
        doors.map(async (door) => {
          const { items, total } = await content.browse(door.id, 0, SHOWN + 1);
          return { door, items: items.slice(0, SHOWN), more: Math.max(items.length, total ?? 0) > SHOWN };
        }),
      );
      /* What the house chose from everywhere comes before the channels of one broadcaster. */
      const filled = read.filter((shelf) => shelf.items.length > 0);
      const own = (shelf: Shelf): boolean => shelf.items.every((item) => called(item.name, shelf.door.name) !== called(item.name));
      const next = [...filled.filter((shelf) => !own(shelf)), ...filled.filter(own)];
      if (current) {
        held = { root, shelves: next };
        setShelves(next);
      }
    })().catch(() => current && setShelves((was) => was ?? []));
    return () => {
      current = false;
    };
  }, [content, root]);
  return shelves;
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
export function useDialStations(root: string | undefined, source: ApiSource | null | undefined): Pick<Dial, 'stations' | 'on'> {
  const shelves = useShelves(source?.kind === 'radio' ? root : undefined);
  const id = source?.id;
  const name = stationKey(source?.station?.name ?? source?.name ?? '');
  return useMemo(() => {
    const plays = (item: ContentItem): boolean => item.id === id || stationKey(item.name) === name;
    const shelf = shelves?.find(({ items }) => items.some(plays)) ?? shelves?.[0];
    const stations = shelf?.items.filter((item) => item.playable) ?? [];
    return { stations, on: stations.find(plays)?.id };
  }, [shelves, id, name]);
}
