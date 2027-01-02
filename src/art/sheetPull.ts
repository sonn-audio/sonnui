/**
 * A sheet on a phone goes down with the finger, from anywhere on it.
 *
 * Its list scrolls, and that comes first: a pull down is the sheet's only where nothing under the finger has been
 * scrolled, or beside the list, by its handle and its head. What has a drag of its own keeps it. Let go far enough
 * or thrown, it goes away; otherwise it comes back.
 *
 * Touches and not pointers: only a touch can still be kept from becoming a scroll once it has begun, and on an
 * iPhone that is decided by its very first move.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { tick } from '@/art/pull';

const DECIDE_PX = 8;
/** Let go past this, or past a third of a low sheet, or thrown faster than this many px in a ms. */
const AWAY_PX = 120;
const THROWN = 0.45;
const OWN_DRAG = '.cx-rk-rail, .cx-vol-slider, .cx-bar, .cx-qgrip, input';

/** Whether a list under the finger has gone on from its top. */
function scrolled(from: Element, sheet: Element): boolean {
  for (let one: Element | null = from; one && one !== sheet; one = one.parentElement) {
    if (one.scrollTop > 0) return true;
  }
  return false;
}

export function useSheetPull(open: boolean, onClose: () => void): { sheet: RefObject<HTMLDivElement>; scrim: RefObject<HTMLDivElement> } {
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const box = sheet.current;
    const shade = scrim.current;
    if (!open || !box || !shade) {
      return undefined;
    }
    let pull: { id: number; x: number; y: number; on: boolean; down: number; last: { y: number; t: number }; speed: number } | null = null;

    /* Without these the stylesheet has it again, and takes it on from where it is. */
    const release = (): void => {
      for (const one of [box, shade]) {
        one.style.removeProperty('transition');
        one.style.removeProperty('translate');
        one.style.removeProperty('opacity');
      }
    };
    const start = (event: TouchEvent): void => {
      const touch = event.touches[0];
      const target = event.target as Element;
      if (pull?.on) {
        release();
      }
      pull = null;
      if (!touch || event.touches.length > 1 || !window.matchMedia('(max-width: 979px)').matches || target.closest(OWN_DRAG) || scrolled(target, box)) {
        return;
      }
      pull = { id: touch.identifier, x: touch.clientX, y: touch.clientY, on: false, down: 0, last: { y: touch.clientY, t: event.timeStamp }, speed: 0 };
    };
    const move = (event: TouchEvent): void => {
      const touch = pull && Array.from(event.touches).find((one) => one.identifier === pull?.id);
      if (!pull || !touch) {
        return;
      }
      const dx = touch.clientX - pull.x;
      const dy = touch.clientY - pull.y;
      if (!pull.on) {
        if (dy < 0 || Math.abs(dx) > Math.abs(dy) || !event.cancelable) {
          pull = null;
          return;
        }
        event.preventDefault();
        if (dy < DECIDE_PX) {
          return;
        }
        pull.on = true;
        pull.y = touch.clientY;
        box.style.transition = 'none';
        shade.style.transition = 'none';
      }
      event.preventDefault();
      const passed = event.timeStamp - pull.last.t;
      if (passed > 0) {
        pull.speed = pull.speed * 0.4 + ((touch.clientY - pull.last.y) / passed) * 0.6;
        pull.last = { y: touch.clientY, t: event.timeStamp };
      }
      pull.down = Math.max(0, touch.clientY - pull.y);
      box.style.translate = `-50% ${pull.down}px`;
      shade.style.opacity = String(Math.max(0, 1 - pull.down / box.offsetHeight));
    };
    const end = (event: TouchEvent): void => {
      const was = pull;
      if (!was || Array.from(event.touches).some((one) => one.identifier === was.id)) {
        return;
      }
      pull = null;
      if (!was.on) {
        return;
      }
      /* A finger that lay still before it let go threw nothing. */
      const thrown = event.timeStamp - was.last.t < 80 ? was.speed : 0;
      if (event.type === 'touchend' && thrown > -THROWN && (was.down > Math.min(AWAY_PX, box.offsetHeight / 3) || thrown > THROWN)) {
        tick();
        close.current();
      }
      release();
    };
    box.addEventListener('touchstart', start, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    box.addEventListener('touchend', end);
    box.addEventListener('touchcancel', end);
    return () => {
      box.removeEventListener('touchstart', start);
      box.removeEventListener('touchmove', move);
      box.removeEventListener('touchend', end);
      box.removeEventListener('touchcancel', end);
      release();
    };
  }, [open]);

  return { sheet, scrim };
}
