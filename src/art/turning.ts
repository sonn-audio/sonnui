/**
 * Going through a row one at a time: by wheel, by a finger or the mouse drawn across it, by the
 * arrow keys. What a turn does is the row's own: the crate flips a sleeve, the dial moves a station.
 */
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

/** How far a wheel or a finger goes for one turn. */
const NOTCH = 56;

export function useTurning(box: RefObject<HTMLElement>, turn: (by: 1 | -1) => void) {
  const now = useRef(turn);
  now.current = turn;
  const drawn = useRef<{ x: number; moved: boolean } | null>(null);
  const swallow = useRef(false);

  useEffect(() => {
    const element = box.current;
    if (!element) {
      return undefined;
    }
    let sum = 0;
    let last = 0;
    const wheel = (event: WheelEvent): void => {
      const across = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      /* Up and down is the page's, where the page has somewhere to go. */
      const page = element.closest('.cx-browse');
      if (!across && page && page.scrollHeight > page.clientHeight + 4) {
        return;
      }
      event.preventDefault();
      if (event.timeStamp - last > 250) {
        sum = 0;
      }
      last = event.timeStamp;
      sum += (across ? event.deltaX : event.deltaY) * (event.deltaMode === 1 ? 20 : 1);
      if (Math.abs(sum) >= NOTCH) {
        now.current(sum > 0 ? 1 : -1);
        sum = 0;
      }
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [box]);

  return {
    onPointerDown: (event: PointerEvent) => {
      swallow.current = false;
      drawn.current = event.button === 0 ? { x: event.clientX, moved: false } : null;
    },
    onPointerMove: (event: PointerEvent) => {
      const from = drawn.current;
      if (!from || event.buttons === 0) {
        drawn.current = null;
        return;
      }
      const gone = from.x - event.clientX;
      if (Math.abs(gone) >= NOTCH) {
        from.x = event.clientX;
        from.moved = true;
        swallow.current = true;
        now.current(gone > 0 ? 1 : -1);
      }
    },
    onPointerUp: () => {
      drawn.current = null;
    },
    onPointerCancel: () => {
      drawn.current = null;
    },
    /* The press that ends a draw is not a press on what lies under it. */
    onClickCapture: (event: { stopPropagation: () => void; preventDefault: () => void }) => {
      if (swallow.current) {
        swallow.current = false;
        event.stopPropagation();
        event.preventDefault();
      }
    },
    onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
    onKeyDown: (event: KeyboardEvent) => {
      const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : null;
      if (by) {
        event.preventDefault();
        now.current(by);
      }
    },
  };
}
