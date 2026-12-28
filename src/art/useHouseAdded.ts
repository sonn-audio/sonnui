/**
 * What came into the house lately: the newest records of the collection, across services.
 *
 * The other half of what Home says about the house's music beside what it played. The server keeps
 * the order (`/collection/album?sort=added`); only the rows a service dated are kept, so a house
 * whose services say nothing about when gets nothing rather than the alphabet under another name.
 * Lately is the last three months: what came in before that is the collection, not news.
 *
 * Read when Home is shown and again when the collection moved. A server that cannot order by it
 * answers with none.
 */
import { useEffect, useState } from 'react';
import type { CatalogueItem } from '@/api/content';
import { locale, t } from '@/i18n';
import { useServer } from '@/state/ServerContext';

/** As many as the list of what the house played holds. */
const COUNT = 8;
const MONTHS = 3;
/** The collection moves in bursts while it is read; one answer for a burst. */
const SETTLE_MS = 1500;

export function useHouseAdded(enabled: boolean): CatalogueItem[] {
  const { api, store } = useServer();
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = store.subscribeCatalogue(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setRevision((value) => value + 1), SETTLE_MS);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [store, enabled]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let current = true;
    void api
      .getCataloguePage('album', { sort: 'added', limit: COUNT })
      .then((page) => {
        const since = new Date();
        since.setMonth(since.getMonth() - MONTHS);
        return page.items.filter((item) => item.addedAt && new Date(item.addedAt) >= since);
      })
      .catch(() => [])
      .then((fresh) => current && setItems(fresh));
    return () => {
      current = false;
    };
  }, [api, enabled, revision]);

  return items;
}

/**
 * When a record came in, as Home says it: `today`, `yesterday`, the weekday within the week, and
 * the date before that — the way a person says when they got something.
 */
export function addedWhen(iso: string, now = new Date()): string {
  const then = new Date(iso);
  const day = (date: Date): number => Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 864e5);
  const ago = day(now) - day(then);
  if (ago <= 0) {
    return t('houseAdded.today');
  }
  if (ago === 1) {
    return t('houseAdded.yesterday');
  }
  if (ago < 7) {
    return then.toLocaleDateString(locale(), { weekday: 'long' });
  }
  return then.toLocaleDateString(locale(), {
    day: 'numeric',
    month: 'short',
    ...(then.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
