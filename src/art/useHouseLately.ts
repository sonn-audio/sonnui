/**
 * What the house played lately: every room's history, read as one.
 *
 * A room keeps its own short list (`/zones/{id}/recents`). Home is the house's page, so it reads
 * them together: newest first by the time each last started, a record once however many rooms
 * played it or services it came from, and without what is playing right now, which the rooms
 * above already show. An entry
 * from before the server kept the time comes after every entry that has one, each room's latest
 * in turn: its own list's order is all it knows.
 */
import { useEffect, useState } from 'react';
import { useApi, useServer } from '@/state/ServerContext';
import { mainTitle } from '@/lib/title';
import type { ApiRecentItem, ApiZoneState } from '@/api/types';

export type HouseLate = ApiRecentItem & {
  /** The room it played in, and its name as the house says it. */
  zoneId: number;
  room: string;
};

/** What it is called on Home: the song that was put on. */
export const nameOf = (item: ApiRecentItem): string => item.title || item.album || item.source;

/** One room's list is five long on the server; a few more cost nothing if that grows. */
const PER_ROOM = 8;

export function houseLately(
  rooms: { zoneId: number; room: string; items: ApiRecentItem[] }[],
  /** What sounds or stands in a room now: `zone.source.id` of every room that has one. */
  playing: ReadonlySet<string>,
): HouseLate[] {
  type Ranked = HouseLate & { rank: number; order: number };
  const best = new Map<string, Ranked>();
  rooms.forEach((entry, order) => {
    entry.items.forEach((item, rank) => {
      /* A record, with a sleeve: an alert sound or a bare stream address is not something a house "played lately". */
      if (!item.coverUrl || playing.has(item.source)) {
        return;
      }
      const next: Ranked = { ...item, zoneId: entry.zoneId, room: entry.room, rank, order };
      /*
       * One record is one name by one artist: the same track from two services is not two rows.
       * By the first artist named, because the services do not agree on who else to list: one
       * says `Daft Punk`, the next `Daft Punk, Pharrell Williams, Nile Rodgers`.
       */
      const lead = item.artist.split(/,|&|\bfeat\b|\bft\b/i)[0]!.trim().toLowerCase();
      const name = `${mainTitle(item.title || item.album).toLowerCase()}\n${lead}`;
      const key = name.trim() ? name : item.source;
      const held = best.get(key);
      if (!held || before(next, held)) {
        best.set(key, next);
      }
    });
  });
  return [...best.values()].sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));

  function before(a: Ranked, b: Ranked): boolean {
    const at = a.playedAt ?? null;
    const bt = b.playedAt ?? null;
    if (at !== null || bt !== null) {
      return at !== null && (bt === null || at > bt);
    }
    return a.rank !== b.rank ? a.rank < b.rank : a.order < b.order;
  }
}

export function useHouseLately(zones: ApiZoneState[], active: boolean): HouseLate[] {
  const api = useApi();
  const { store } = useServer();
  const [lists, setLists] = useState<ReadonlyMap<number, ApiRecentItem[]>>(new Map());
  /* The rooms there are, as one word: a list is fetched per room, not per tick of a room's state. */
  const ids = zones.map((zone) => zone.id).join(',');

  useEffect(() => {
    if (!active || ids === '') {
      return undefined;
    }
    let current = true;
    const read = (zoneId: number): void => {
      api
        .getRecents(zoneId, 0, PER_ROOM)
        .then((page) => {
          if (current) {
            setLists((was) => new Map(was).set(zoneId, page.items));
          }
        })
        /* A room that does not answer keeps what it last said; the house's list is not worth an error. */
        .catch(() => undefined);
    };
    const rooms = ids.split(',').map(Number);
    rooms.forEach(read);
    const stop = store.subscribeCollections((zoneId, kind) => {
      if (kind === 'recents' && rooms.includes(zoneId)) {
        read(zoneId);
      }
    });
    return () => {
      current = false;
      stop();
    };
  }, [api, store, ids, active]);

  return houseLately(
    zones.map((zone) => ({ zoneId: zone.id, room: zone.name, items: lists.get(zone.id) ?? [] })),
    new Set(zones.map((zone) => (zone.track ? (zone.source?.id ?? '') : '')).filter(Boolean)),
  );
}
