/**
 * A page comes up the way Home does out of the splash (`shell/homeArrival`), at the tempo of a press.
 *
 * The large sleeve is the thread from page to page: it goes to where the next one has it and becomes that one
 * (`hold`, `handOver`). Round it the words rise line by line, and the row under it is laid down one by one. Where
 * the page before had no sleeve it is lit in its place.
 * The splash's lines stay with the splash: seen once they draw the house, seen at every press they are in the way.
 *
 * What a page is made of is read off the page itself, by shape: a square is a picture, the largest one leads, those
 * at one height are a row, and what is left is words.
 *
 * On a desk and in the hand alike. The frame, and a heading that stays, hold still.
 */
const SETTLE = 'cubic-bezier(0.16, 0.84, 0.24, 1)';
const WARM = 'cubic-bezier(0.4, 0, 0.3, 1)';

const LIGHT = { after: 70, ms: 420 };
const WORDS = { after: 70, step: 18, most: 200, ms: 360 };
const ROW = { after: 110, step: 18, row: 40, most: 220, ms: 380 };
/** A page is measured once it stands still: nothing added for this long, and not waited for longer than that. */
const STILL_MS = 45;
const WAIT_MS = 240;
/** What a page still has to fetch arrives the same way, when it is there within this. */
const PATIENCE_MS = 1400;

const SMALLEST = 88;
const LEADS = { desk: 200, phone: 140 };
const STAYS = '.cx-listen-head, .cx-browse-head, .cx-narrow';

/** The sleeve in the browser's own crossing; its movement is in `app.css`. */
const THREAD = 'cx-thread';
/** How long a picture is waited for, by the sleeve that turns into it and by a place in a row. */
const PICTURE_MS = 180;
const TILE_MS = 700;
/** A press this long ago is still what made the page change. */
const PRESS_MS = 500;

let off: (() => void) | null = null;

/** The page and the part of the window it is seen in: a desk's pane, or what a phone has between its head and its foot. */
export function stand(): { main: Element; sight: DOMRect; phone: boolean } | null {
  const pane = document.querySelector('.cx-root[data-shell] .cx-pane');
  const body = pane ?? document.querySelector('.cx-root:not([data-shell]) > .cx-body');
  const main = body?.querySelector('.cx-main');
  if (!body || !main) {
    return null;
  }
  const sight = body.getBoundingClientRect();
  if (pane) {
    return { main, sight, phone: false };
  }
  /* The page runs on under both. */
  const top = Math.max(sight.top, document.querySelector('.cx-root > .cx-mhead')?.getBoundingClientRect().bottom ?? 0);
  const foot = document.querySelector('.cx-root > .cx-mini') ?? document.querySelector('.cx-root > .cx-bnav');
  const bottom = Math.min(sight.bottom, foot?.getBoundingClientRect().top || window.innerHeight);
  return { main, sight: new DOMRect(sight.left, top, sight.width, Math.max(0, bottom - top)), phone: true };
}

/** Whether a change is built like this; otherwise it is the plain crossing of `app.css`. */
export function arrives(): boolean {
  return (
    document.querySelector('.cx-main') !== null &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !(document.activeElement instanceof HTMLInputElement)
  );
}

type Picture = { element: HTMLElement; box: DOMRect };
type Found = { pictures: Picture[]; words: { element: Element; box: DOMRect }[] };

/** Whether words hang out under it: then the picture is further in, and the words are words. */
const captioned = (element: Element, box: DOMRect): boolean =>
  Array.from(element.querySelectorAll('*')).some((one) => one.childElementCount === 0 && one.textContent?.trim() && one.getBoundingClientRect().top >= box.bottom - 1);

/** What is in sight, each thing once. */
function look(root: Element, sight: DOMRect, skip: string | null): Found {
  const found: Found = { pictures: [], words: [] };
  const walk = (element: Element): void => {
    if ((skip && element.matches(skip)) || element.hasAttribute('inert')) {
      return;
    }
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return;
    }
    const seen = box.width > 0 && box.height > 0;
    if (seen && (box.top >= sight.bottom || box.bottom <= sight.top)) {
      return;
    }
    if (seen && box.width >= SMALLEST && Math.abs(box.width - box.height) <= 2 && !captioned(element, box)) {
      found.pictures.push({ element: element as HTMLElement, box });
      return;
    }
    const speaks = Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    if (speaks || element.childElementCount === 0 || element instanceof SVGElement) {
      /* A wash behind the page is not a word of it. */
      if (seen && box.height < 320) {
        found.words.push({ element, box });
      }
      return;
    }
    Array.from(element.children).forEach(walk);
  };
  walk(root);
  return found;
}

/** The one that leads: the largest, and the only one of its size at its height. */
function leading(pictures: Picture[], phone: boolean): Picture | null {
  const largest = pictures.reduce<Picture | null>((most, one) => (!most || one.box.width > most.box.width + 2 ? one : most), null);
  if (!largest || largest.box.width < (phone ? LEADS.phone : LEADS.desk)) {
    return null;
  }
  return pictures.some((one) => one !== largest && Math.abs(one.box.top - largest.box.top) < 2 && Math.abs(one.box.width - largest.box.width) < 3) ? null : largest;
}

/** The address of the picture an element wears, itself or in it. */
function address(element: Element): string | null {
  const shown = element.querySelectorAll<HTMLElement>('[data-front], [data-front] *');
  for (const one of [element, ...shown, ...element.querySelectorAll<HTMLElement>('*')]) {
    if (one instanceof HTMLImageElement && one.currentSrc) {
      return one.currentSrc;
    }
    const found = /url\("(.+?)"\)/.exec(getComputedStyle(one).backgroundImage)?.[1];
    if (found) {
      return found;
    }
  }
  return null;
}

/** The same picture, whatever size it was asked for in. */
const plain = (from: string | null): string | null => from && from.replace(/\d+x\d+[a-z]*/g, '');

/** When the picture can be drawn, or was waited for long enough. */
function drawn(element: Element, ms: number): Promise<unknown> {
  const from = address(element);
  if (!from) {
    return Promise.resolve();
  }
  const image = new Image();
  image.src = from;
  return Promise.race([image.decode().catch(() => undefined), new Promise((done) => setTimeout(done, ms))]);
}

let thread: HTMLElement | null = null;
let held: string | null = null;
let pressed: { target: Element; at: number } | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('click', (event) => (pressed = event.target instanceof Element ? { target: event.target, at: performance.now() } : null), true);
}

/** Lets go of the sleeve, so that no two of them are ever the thread. */
export function letGo(): void {
  thread?.style.removeProperty('view-transition-name');
  thread = null;
}

/** Takes the thread before the page changes: the sleeve that was pressed, or the one that leads. */
export function hold(): void {
  letGo();
  held = null;
  const on = stand();
  if (!on) {
    return;
  }
  const { main, sight, phone } = on;
  const { pictures } = look(main, sight, null);
  const under = pressed && performance.now() - pressed.at < PRESS_MS ? pressed.target : null;
  const one = pictures.find(({ element }) => under && (element.contains(under) || (element.parentElement?.contains(under) && under !== main))) ?? leading(pictures, phone);
  /* One half out of sight would come out from under the frame. */
  if (one && one.box.top >= sight.top && one.box.bottom <= sight.bottom) {
    held = plain(address(one.element));
    take(one.element);
  }
}

function take(element: HTMLElement): void {
  letGo();
  thread = element;
  element.style.setProperty('view-transition-name', THREAD);
}

/** Gives the thread to the new page: to the same record if that is on it, or else to the sleeve that leads. */
export async function handOver(): Promise<void> {
  const before = thread !== null;
  letGo();
  const on = stand();
  if (!before || !on) {
    return;
  }
  const { main, sight, phone } = on;
  const { pictures } = look(main, sight, null);
  const same = held ? leadingOf(pictures.filter(({ element }) => plain(address(element)) === held)) : null;
  const one = same ?? leading(pictures, phone);
  if (one && one.box.top >= sight.top && one.box.bottom <= sight.bottom) {
    await drawn(one.element, PICTURE_MS);
    take(one.element);
  }
}

const leadingOf = (pictures: Picture[]): Picture | null => pictures.reduce<Picture | null>((most, one) => (!most || one.box.width > most.box.width ? one : most), null);

/** When the new page, in place behind the picture of the old, has what it asks for at once. */
export function settled(): Promise<void> {
  const main = document.querySelector('.cx-main');
  if (!main) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const done = (): void => {
      watch.disconnect();
      window.clearTimeout(still);
      window.clearTimeout(last);
      resolve();
    };
    let still = window.setTimeout(done, STILL_MS);
    const last = window.setTimeout(done, WAIT_MS);
    const watch = new MutationObserver(() => {
      window.clearTimeout(still);
      still = window.setTimeout(done, STILL_MS);
    });
    watch.observe(main, { childList: true, subtree: true, characterData: true });
  });
}

/**
 * Call it with the new page in place and not yet painted. `stays`: its heading was there already. `flies`: a sleeve
 * is on its way to its place, which is the movement of the pictures; only the words come up round it.
 */
export function arrive(stays: boolean, flies = false): void {
  off?.();
  const on = stand();
  if (!on) {
    return;
  }
  const { main, phone } = on;
  const moves: Animation[] = [];
  const known = new WeakSet<Element>();
  const move = (element: Element, frames: Keyframe[], after: number, ms: number, easing: string, when?: Promise<unknown>): void => {
    const one = element.animate(frames, { duration: ms, delay: after, easing, fill: 'both' });
    moves.push(one);
    if (when) {
      one.pause();
      void when.then(() => one.playState === 'paused' && one.play());
    }
  };

  const play = (late: boolean): void => {
    if (!flies) {
      /* A tile's own way in, for a list that fills itself, would be a second movement on top of this one. */
      main.getAnimations({ subtree: true }).forEach((one) => one instanceof CSSAnimation && one.animationName === 'cx-tile-in' && one.finish());
    }
    const sight = stand()?.sight ?? on.sight;
    const { pictures, words } = look(main, sight, stays ? STAYS : null);
    const fresh = flies ? [] : pictures.filter(({ element }) => !known.has(element));
    if (late && fresh.length === 0 && words.every(({ element }) => known.has(element))) {
      return;
    }
    /* What came late has been waited for already. */
    const sooner = late || flies ? LIGHT.after : 0;

    const lead = leading(fresh, phone);

    if (lead && lead.element !== thread) {
      move(lead.element, [{ filter: 'brightness(0)' }, { filter: 'brightness(1)' }], LIGHT.after - sooner, LIGHT.ms, WARM, drawn(lead.element, TILE_MS));
    }

    const row = fresh.filter((one) => one !== lead && one.element !== thread).sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left);
    const tops: number[] = [];
    row.forEach(({ box }) => {
      if (!tops.some((top) => Math.abs(top - box.top) < 4)) tops.push(box.top);
    });
    let at = 0;
    let level = -1;
    row.forEach(({ element, box }) => {
      const now = tops.findIndex((top) => Math.abs(top - box.top) < 4);
      at = now === level ? at + 1 : 0;
      level = now;
      /* The open side reaches past the picture, for its shadow. */
      move(element, [{ clipPath: 'inset(100% -60px -60px -60px)' }, { clipPath: 'inset(-60px -60px -60px -60px)' }], ROW.after - sooner + Math.min(ROW.most, at * ROW.step + now * ROW.row), ROW.ms, SETTLE, drawn(element, TILE_MS));
    });

    const coming = words.filter(({ element }) => !known.has(element));
    const heights = [...new Set(coming.map(({ box }) => Math.round(box.top / 6)))].sort((a, b) => a - b);
    coming.forEach(({ element, box }) => {
      /* What lies on a picture comes once that is there. */
      const on = pictures.some((one) => box.left >= one.box.left && box.right <= one.box.right + 1 && box.top >= one.box.top && box.bottom <= one.box.bottom + 1);
      if (on) {
        move(element, [{ opacity: 0 }, {}], ROW.after + ROW.most - sooner, WORDS.ms, WARM);
        return;
      }
      const after = WORDS.after - sooner + Math.min(WORDS.most, heights.indexOf(Math.round(box.top / 6)) * WORDS.step);
      move(element, [{ opacity: 0, translate: '0 10px' }, {}], after, WORDS.ms, SETTLE);
    });
    pictures.forEach(({ element }) => known.add(element));
    words.forEach(({ element }) => known.add(element));
  };

  play(false);
  const watch = new MutationObserver(() => play(true));
  watch.observe(main, { childList: true, subtree: true });
  let over = false;
  const end = (): void => {
    if (!over) {
      over = true;
      watch.disconnect();
      window.clearTimeout(timer);
      moves.forEach((one) => one.cancel());
      if (off === end) off = null;
    }
  };
  off = end;
  const timer = window.setTimeout(() => {
    watch.disconnect();
    void Promise.all(moves.map((one) => one.finished)).then(end, () => undefined);
  }, PATIENCE_MS);
}
