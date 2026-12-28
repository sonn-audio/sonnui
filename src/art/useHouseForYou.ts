/**
 * What the services put forward for this house: the head of Discover, for Home.
 *
 * Discover's shelves in the order the server gives them, taken from the front until the list Home
 * shows is full — the first shelf is usually a service's own picks, and one shelf alone is often
 * fewer than a list. Read once when Home is shown; Discover is composed on the server and does not
 * move while a page is open.
 */
import { useEffect, useState } from 'react';
import type { CatalogueItem } from '@/api/content';
import { useServer } from '@/state/ServerContext';

/** As many as the lists beside it hold. */
const COUNT = 8;
const AT_LEAST = 4;

export function useHouseForYou(enabled: boolean): CatalogueItem[] {
  const { api } = useServer();
  const [items, setItems] = useState<CatalogueItem[]>([]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let current = true;
    void api
      .getDiscover()
      .then((discover) => {
        const seen = new Set<string>();
        const picked: CatalogueItem[] = [];
        for (const shelf of discover?.shelves ?? []) {
          for (const item of shelf.items) {
            if (picked.length < COUNT && !seen.has(item.id)) {
              seen.add(item.id);
              picked.push(item);
            }
          }
        }
        return picked;
      })
      .catch(() => [])
      .then((picked) => current && setItems(picked.length >= AT_LEAST ? picked : []));
    return () => {
      current = false;
    };
  }, [api, enabled]);

  return items;
}
