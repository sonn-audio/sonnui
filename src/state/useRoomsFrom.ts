/**
 * Where the rooms come from: managed in Sonn, Loxone or Home Assistant. Null when the server does not say.
 *
 * Asked each time Home opens, since that is where an admin comes back to after changing it in
 * configure. What was last heard stands meanwhile, so the line does not come in late every time.
 */
import { useEffect, useState } from 'react';
import type { ApiSession } from '@/api/types';
import { useApi } from '@/state/ServerContext';

type RoomsFrom = ApiSession['roomsFrom'] | null;

let last: RoomsFrom = null;

export function useRoomsFrom(): RoomsFrom {
  const api = useApi();
  const [from, setFrom] = useState<RoomsFrom>(last);
  useEffect(() => {
    let live = true;
    api.getSession().then(
      (session) => {
        last = session.roomsFrom ?? null;
        if (live) setFrom(last);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);
  return from;
}
