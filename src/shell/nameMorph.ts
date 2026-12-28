/**
 * A name flies from where it was pressed to the head of its page.
 *
 * The artists stand as a bill of names (`NameWall`), and the page a name opens is headed by that
 * name, larger. It is the same words before and after, so they move (rule 1 in `art/movement.ts`):
 * the name rises out of the bill and grows into the title while the page comes up around it, and
 * the face, if it was pointed at, flies beside it (`coverMorph`).
 *
 * As the sleeve does, it flies as a copy laid over both pages: the bill is gone the moment the page
 * changes, and the title it becomes is held back until the copy has landed on it. A name is type,
 * so it is scaled rather than set again: the bill and the title are the same face and weight, and
 * the little the tracking differs is crossed in the last moment, the copy fading into the title.
 */

type Capture = {
  rect: DOMRect;
  text: string;
  /** The type it had, so the copy starts as exactly what was there. */
  font: string;
  fontSize: number;
  letterSpacing: string;
  color: string;
  at: number;
};

/** As the sleeve's: the page has a frame or two to put the title down; a stale capture never flies. */
const FRESH_MS = 1600;
/** The sleeve's flight, so the two arrive together. */
const FLIGHT_MS = 760;
const EASE = 'cubic-bezier(0.22, 0.9, 0.24, 1)';

let pending: Capture | null = null;

export function captureNameFrom(element: HTMLElement): void {
  const style = getComputedStyle(element);
  pending = {
    rect: element.getBoundingClientRect(),
    text: (element.textContent ?? '').replace(/\s+/g, ' ').trim(),
    font: style.fontFamily,
    fontSize: parseFloat(style.fontSize),
    letterSpacing: style.letterSpacing,
    color: style.color,
    at: Date.now(),
  };
}

/** A name is waiting for its title: the page changes at once under it (see `swap`). */
export function nameFlightDue(): boolean {
  return pending !== null && Date.now() - pending.at <= FRESH_MS;
}

/**
 * Hold the title back from its first frame when a name is on its way to it, so it is not seen
 * before the copy has left the bill. `flyNameTo` gives it back, landed or not.
 */
export function holdForName(title: HTMLElement): void {
  if (nameFlightDue()) {
    title.style.opacity = '0';
  }
}

/** Fly the waiting name onto this title, if it is that name. */
export function flyNameTo(title: HTMLElement): void {
  const from = pending;
  pending = null;
  const shown = (): void => {
    title.style.opacity = '';
  };
  if (!from || Date.now() - from.at > FRESH_MS || typeof title.animate !== 'function') {
    shown();
    return;
  }
  /* The bill sets a leading article small; the title does not. The words are what must agree. */
  const words = (text: string): string => text.toLowerCase().replace(/^(the|a|an|los|las|les)\s+/, '');
  if (words(title.textContent ?? '') !== words(from.text) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    shown();
    return;
  }

  const style = getComputedStyle(title);
  const to = title.getBoundingClientRect();
  const toSize = parseFloat(style.fontSize);
  if (!toSize || !from.fontSize || to.width < 1) {
    shown();
    return;
  }

  /* The title's own text, measured where it starts: a heading is a block, its words are not. */
  const range = document.createRange();
  range.selectNodeContents(title);
  const first = range.getClientRects()[0] ?? to;

  const copy = document.createElement('span');
  copy.textContent = title.textContent;
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, {
    position: 'fixed',
    left: `${from.rect.left}px`,
    top: `${from.rect.top}px`,
    margin: '0',
    zIndex: '60',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
    fontFamily: from.font,
    fontWeight: style.fontWeight,
    fontSize: `${from.fontSize}px`,
    lineHeight: `${from.rect.height}px`,
    letterSpacing: from.letterSpacing,
    color: style.color,
    transformOrigin: '0 0',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(copy);

  const scale = toSize / from.fontSize;
  /* Line boxes differ; the tops of the letters are what should meet. */
  const dx = first.left - from.rect.left;
  const dy = first.top + (first.height - from.rect.height * scale) / 2 - from.rect.top;

  title.style.opacity = '0';
  const flight = copy.animate(
    [
      { transform: 'translate(0, 0) scale(1)', color: from.color },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, color: style.color },
    ],
    { duration: FLIGHT_MS, easing: EASE, fill: 'forwards' },
  );
  const land = (): void => {
    shown();
    title.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'linear' });
    copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'linear', fill: 'forwards' }).finished.then(
      () => copy.remove(),
      () => copy.remove(),
    );
  };
  flight.finished.then(land, () => {
    shown();
    copy.remove();
  });
}
