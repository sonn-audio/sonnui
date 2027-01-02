/**
 * What Home puts forward: what the house would want to hear now, each with why (`/for-now`).
 *
 * The server knows a house from what it listened to. One it does not know well enough yet gets the
 * rest of its row from what is known of any house: what came in lately and, where that has no row of
 * its own (`fill`), what it played last, by the room. Asked again while Home stands there, because a morning becomes an afternoon.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ApiForNowItem } from '@/api/types';
import type { CatalogueItem } from '@/api/content';
import { called } from '@/art/stations';
import { nameOf, type HouseLate } from '@/art/useHouseLately';
import { addedWhen } from '@/art/useHouseAdded';
import { locale, t, useT } from '@/i18n';
import { bareAlbum, mainTitle } from '@/lib/title';
import { useServer } from '@/state/ServerContext';

const COUNT = 10;
const AGAIN_MS = 10 * 60_000;

export type ForNow = {
  uri: string;
  title: string;
  artist: string;
  coverUrl: string | undefined;
  why: string;
  /** What `title` is the name of. */
  kind: string;
  service: string;
  /** `uri` is the thing itself, with a page of its own, and not a place in it or a stream. */
  page: boolean;
};

/** Why it is there, as one would say it. */
function whyOf(reason: ApiForNowItem['reason'], now = new Date()): string {
  switch (reason.kind) {
    case 'unfinished':
      return t('forNow.why.unfinished');
    case 'moment': {
      if (reason.weekday === undefined) return t(`forNow.why.${reason.part}`);
      return t(`forNow.why.day.${reason.part}`, { day: now.toLocaleDateString(locale(), { weekday: 'long' }) });
    }
    case 'forgotten': {
      const last = new Date(reason.lastPlayed);
      return t('forNow.why.forgotten', {
        month: last.toLocaleDateString(locale(), { month: 'long', ...(now.getTime() - last.getTime() > 300 * 864e5 ? { year: 'numeric' } : {}) }),
      });
    }
    case 'new':
      return t('forNow.why.new');
    default:
      return t('forNow.why.artist');
  }
}

/** A name as it is compared: without its edition, and by the first of who made it. */
const firstOf = (artist: string): string => artist.split(/,|&/)[0]!.trim().toLowerCase();

/** `up`: the titles the rooms have up already, over this row. `fill`: what was played lately goes in as well. */
export function useForNow(lately: HouseLate[], added: CatalogueItem[], up: string, fill: boolean): ForNow[] {
  const { api } = useServer();
  const words = useT();
  const [items, setItems] = useState<ApiForNowItem[] | null>(null);
  useEffect(() => {
    let live = true;
    const read = (): void => {
      api.forNow().then((next) => live && setItems(next), () => live && setItems((was) => was ?? []));
    };
    read();
    const every = window.setInterval(read, AGAIN_MS);
    return () => {
      live = false;
      window.clearInterval(every);
    };
  }, [api]);

  return useMemo(() => {
    /* Not the filling first and what it makes way for after it. */
    if (items === null) return [];
    const seen = new Set<string>();
    const row: ForNow[] = [];
    const put = (one: ForNow): void => {
      const name = `${mainTitle(one.title).toLowerCase()}\n${firstOf(one.artist)}`;
      if (row.length < COUNT && !seen.has(name)) {
        seen.add(name);
        row.push(one);
      }
    };
    for (const item of items) {
      put({ uri: item.uri, title: item.kind === 'album' ? bareAlbum(item.title) : mainTitle(item.title), artist: item.artist, coverUrl: item.coverUrl ?? undefined, why: whyOf(item.reason), kind: item.kind, service: item.service, page: (item.kind === 'album' || item.kind === 'playlist') && item.reason.kind !== 'unfinished' });
    }
    /* Half of what is left each, so neither fills the row by itself. */
    const last = (fill ? lately : []).map((item): ForNow => ({ uri: item.source, title: called(mainTitle(nameOf(item))), artist: item.artist, coverUrl: item.coverUrl, why: t('forNow.why.lately', { room: item.room }), kind: 'track', service: item.service, page: false }));
    const fresh = added.map((item): ForNow => ({ uri: item.id, title: bareAlbum(item.name), artist: item.artist ?? '', coverUrl: item.coverUrl, why: t('forNow.why.added', { when: addedWhen(item.addedAt!) }), kind: item.kind, service: item.service, page: item.browsable }));
    const half = Math.ceil((COUNT - row.length) / 2);
    /*
     * It is filled with something else each time: an evening with one record would fill it with that record's
     * songs. What is from someone who has a place already, or is up in a room, comes after all the others.
     */
    const makers = new Set(row.map((one) => firstOf(one.artist)));
    const above = new Set(up.split('\n'));
    const again: ForNow[] = [];
    for (const one of [...last.slice(0, half), ...fresh.slice(0, half), ...last.slice(half), ...fresh.slice(half)]) {
      const maker = firstOf(one.artist);
      if ((maker && makers.has(maker)) || above.has(mainTitle(one.title))) {
        again.push(one);
      } else {
        makers.add(maker);
        put(one);
      }
    }
    again.forEach(put);
    return row;
  }, [items, lately, added, up, fill, words]);
}
