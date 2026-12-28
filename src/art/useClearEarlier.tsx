/**
 * Clearing what a room played earlier, with a way back.
 *
 * The server cannot give a history back once it has cleared it, so the list goes at once and the
 * server is told only when the time to take it back has run out, or when the room changes or the
 * page goes: the way a favourite is removed (`Kept`). Until the server's own list comes back
 * empty, the old one is not shown again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiRecentItem } from '@/api/types';
import { useApi } from '@/state/ServerContext';
import { useT } from '@/i18n';

/** How long a cleared history can be taken back. */
const UNDO_MS = 6000;

export function useClearEarlier(
  zoneId: number | null,
  recents: ApiRecentItem[],
): {
  /** Cleared, and can still be taken back. */
  held: boolean;
  /** What the room's lists show: nothing while it is cleared. */
  shown: ApiRecentItem[];
  clear: () => void;
  undo: () => void;
} {
  const api = useApi();
  /* The room whose history waits to be cleared, and the one the server was told about. */
  const [held, setHeld] = useState<number | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const heldRef = useRef(held);
  heldRef.current = held;

  const settle = useCallback((): void => {
    const room = heldRef.current;
    if (room === null) {
      return;
    }
    heldRef.current = null;
    setHeld(null);
    setSent(room);
    void api.clearRecents(room).catch(() => setSent(null));
  }, [api]);

  useEffect(() => {
    if (held === null) {
      return undefined;
    }
    const timer = window.setTimeout(settle, UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [held, settle]);
  useEffect(() => settle, [zoneId, settle]);

  /* The server's list came back after it was told: from here it is the truth again. */
  const told = useRef(recents);
  useEffect(() => {
    if (sent !== null && told.current !== recents) {
      setSent(null);
    }
    told.current = recents;
  }, [recents, sent]);

  const clear = (): void => {
    if (zoneId === null) {
      return;
    }
    settle();
    setHeld(zoneId);
  };
  const undo = useCallback((): void => {
    heldRef.current = null;
    setHeld(null);
  }, []);

  const hidden = zoneId !== null && (held === zoneId || sent === zoneId);
  return { held: held !== null && held === zoneId, shown: hidden ? [] : recents, clear, undo };
}

/**
 * What can be done to what the room played earlier, at the end of its line: clear it, and for a
 * moment after, take that back. Shared by the room's sheet and the list under the record.
 */
export function EarlierAside({ held, onClear, onUndo }: { held: boolean; onClear: () => void; onUndo: () => void }) {
  const t = useT();
  return held ? (
    <span className="cx-kept-said mono" role="status">
      <span className="cx-kept-said-what">{t('useClearEarlier.cleared')}</span>
      <button type="button" className="cx-qsec-act mono" onClick={onUndo}>
        {t('useClearEarlier.undo')}
      </button>
    </span>
  ) : (
    <button type="button" className="cx-qsec-act mono" onClick={onClear}>
      {t('useClearEarlier.clear')}
    </button>
  );
}
