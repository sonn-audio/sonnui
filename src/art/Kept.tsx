/**
 * What a room keeps, as a list: the `favourites` tab of the room's sheet (`Rail`).
 *
 * Every favourite a row, the queue's own row with the queue's own way of carrying: press it to play
 * it, the × takes it away, the grip carries it to another place in the order. The shelf on the
 * record's page shows the same list for playing from; this is the one place it is arranged.
 *
 * **Taking away can be taken back, and costs nothing to take back.** The row leaves at once, but
 * the server is only told a few seconds later, or when the sheet closes or shows another list, or
 * when the next row is taken away. Until then `undo` simply lets the row stand again. The other way
 * round — delete at once, add again on undo — would give the favourite a new id, and that id is
 * what the house knows it by.
 *
 * What was taken away, and the way back, stand in the sheet's head where the count stood: the one
 * place on the sheet that does not scroll and that no row has to make room for. So the editing is
 * a hook, and the sheet's two parts — `KeptAside` for the head, `KeptList` for the body — read it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '@/state/ServerContext';
import { ForwardGlyph } from '@/art/glyphs';
import { Row, useRowDrag, type Landing } from '@/art/Rail';
import type { ApiFavorite } from '@/api/types';
import { useT } from '@/i18n';

/** How long a row that was taken away can still be put back. */
const UNDO_MS = 6000;
/** A row's own way out, before the rows under it close up: `--m-out`. */
const LEAVE_MS = 180;

type Held = { zoneId: number; item: ApiFavorite };

export type Kept = {
  /** The rows as they stand now: in the order they were put, without what was taken away. */
  shown: ApiFavorite[];
  /** The id of the row on its way out. */
  leaving: number | null;
  /** What was taken away and can still be put back. */
  held: ApiFavorite | null;
  undo: () => void;
  remove: (item: ApiFavorite) => void;
  dragId: string | null;
  landing: (id: string) => Landing | undefined;
  grip: (id: string) => (event: React.PointerEvent) => void;
};

export function useKept(
  zoneId: number | null,
  /** The room's favourites, as the server has them. */
  items: ApiFavorite[],
  /** The list is showing. Putting it away is the last moment to take anything back. */
  open: boolean,
  /** The server was told something: read the list again. */
  onChanged: () => void,
): Kept {
  const api = useApi();

  /* The order as it will be once the server has answered: a row lands where it was put down, not a
     round trip later. The server's own list, when it arrives, is the list again. */
  const [ahead, setAhead] = useState<ApiFavorite[] | null>(null);
  useEffect(() => setAhead(null), [items]);

  /* On its way out, taken away but not yet told, and told but not yet gone from the server's list. */
  const [leaving, setLeaving] = useState<number | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [sent, setSent] = useState<number[]>([]);
  useEffect(() => {
    setSent((ids) => {
      const still = ids.filter((id) => items.some((item) => item.id === id));
      return still.length === ids.length ? ids : still;
    });
  }, [items]);

  const heldRef = useRef(held);
  heldRef.current = held;
  const changed = useRef(onChanged);
  changed.current = onChanged;

  /** Tell the server about the row that was taken away. After this it cannot be put back. */
  const settle = useCallback((): void => {
    const gone = heldRef.current;
    if (!gone) {
      return;
    }
    heldRef.current = null;
    setHeld(null);
    setSent((ids) => [...ids, gone.item.id]);
    void api.removeFavorite(gone.zoneId, gone.item.id).then(
      () => changed.current(),
      () => setSent((ids) => ids.filter((id) => id !== gone.item.id)),
    );
  }, [api]);

  /* The time to take it back runs out; so does it when the sheet closes, the room changes or the
     page goes. */
  useEffect(() => {
    if (!held) {
      return undefined;
    }
    const timer = window.setTimeout(settle, UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [held, settle]);
  useEffect(() => {
    if (!open) {
      settle();
    }
  }, [open, settle]);
  useEffect(() => settle, [zoneId, settle]);

  const all = ahead ?? items;
  const shown = all.filter((item) => item.id !== held?.item.id && !sent.includes(item.id));

  const remove = (item: ApiFavorite): void => {
    if (leaving !== null || zoneId === null) {
      return;
    }
    setLeaving(item.id);
    window.setTimeout(() => {
      // One at a time can be taken back: the one before this is told now.
      settle();
      setLeaving(null);
      setHeld({ zoneId, item });
    }, LEAVE_MS);
  };

  const allRef = useRef(all);
  allRef.current = all;
  const { dragId, landing, grip } = useRowDrag((id, target) => {
    const list = allRef.current;
    const from = list.findIndex((item) => String(item.id) === id);
    const to = list.findIndex((item) => String(item.id) === target);
    if (from < 0 || to < 0 || zoneId === null) {
      return;
    }
    // Put down on a row: it takes that row's place, and the rows between move one along.
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    setAhead(next);
    void api.reorderFavorites(zoneId, next.map((item) => item.id)).then(
      () => changed.current(),
      () => setAhead(null),
    );
  });

  const undo = useCallback((): void => {
    heldRef.current = null;
    setHeld(null);
  }, []);

  return { shown, leaving, held: held?.item ?? null, undo, remove, dragId, landing, grip };
}

/** The list: every favourite a row, to play, to take away, to carry somewhere else in the order. */
export function KeptList({ kept, onPlay, onEveryRoom }: { kept: Kept; onPlay: (item: ApiFavorite) => void; /** To the page with every room's (`Favourites`). */ onEveryRoom?: (() => void) | undefined }) {
  const t = useT();
  const { shown, leaving, held, remove, dragId, landing, grip } = kept;
  const everyRoom = onEveryRoom && (
    <button type="button" className="cx-home-lbl mono cx-favs-door" data-act onClick={onEveryRoom}>
      {t('favourites.everyRoom')}
      <ForwardGlyph size={11} />
    </button>
  );
  if (shown.length === 0) {
    return (
      <>
        {!held && <p className="cx-kept-none">{t('kept.none')}</p>}
        {everyRoom}
      </>
    );
  }
  return (
    <>
    <div className="cx-rail-sec cx-keptlist">
      {shown.map((item) => (
        <Row
          key={item.id}
          cover={item.coverUrl}
          song={Boolean(item.artist)}
          title={item.name}
          /* The second line a recent has: whose it is and what it is from, where that says more
             than the name already does. */
          sub={[item.artist, item.album].filter((part) => part && part !== item.name).join(' — ')}
          onPlay={() => onPlay(item)}
          onRemove={() => remove(item)}
          removeLabel={t('kept.remove', { name: item.name })}
          leaving={leaving === item.id}
          qid={String(item.id)}
          onGrip={shown.length > 1 ? grip(String(item.id)) : undefined}
          dragging={dragId === String(item.id)}
          over={landing(String(item.id))}
        />
      ))}
    </div>
    {everyRoom}
    </>
  );
}

/** The sheet's head, right of the rule: how many are kept, or what was just taken away and the way back. */
export function KeptAside({ kept }: { kept: Kept }) {
  const t = useT();
  const { shown, held, undo } = kept;
  if (held) {
    return (
      <span className="cx-kept-said mono" role="status" key={held.id}>
        <span className="cx-kept-said-what">{t('kept.removed', { name: held.name })}</span>
        <button type="button" className="cx-qsec-act mono" onClick={undo}>
          {t('kept.undo')}
        </button>
      </span>
    );
  }
  return shown.length > 0 ? <span className="cx-sheet-tab-static mono">{t('kept.count', { count: shown.length })}</span> : null;
}
