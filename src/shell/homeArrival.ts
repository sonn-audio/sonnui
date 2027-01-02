/**
 * Home comes up out of the splash: it is drawn, and then the light goes on.
 *
 * The mark has gone home and the two rules of the frame are on their way (`Intro`). The drawing goes on from them:
 * four lines run through the frame, one from each side, and where they cross is the place of the record. Its
 * sleeve comes out of the black in there, its colour goes from there into the page, and the lines draw back to its
 * corners and go out round it. Its name is set beside it. Then two lines run the width of the row, towards each
 * other, and the sleeves of the row rise from the lower one as it passes.
 *
 * Every line is the edge of something that will stand there, so none of them is decoration.
 *
 * The sleeve is waited for, a moment: a picture that is still on its way would light an empty place. What
 * depends on it waits along, so the order is the same on a slow line.
 *
 * These run on past the splash, which leaves before the last of them is done. Where Home is another page, a
 * house without rooms or a phone, there is nothing here to move and the page comes up as it is.
 */
const SETTLE = 'cubic-bezier(0.16, 0.84, 0.24, 1)';
/** Even at both ends: light that comes on, not a picture that is shown. */
const WARM = 'cubic-bezier(0.4, 0, 0.3, 1)';

const SLEEVE_MS = 900;
const LIGHT = { after: 180, ms: 1500 };
/** The words beside it, each line a little after the one over it. */
const WORDS = { after: 300, step: 80, ms: 680 };
const HEAD = { after: 420, ms: 600 };
const ROW = { after: 520, step: 50, ms: 620 };
/** The four lines through the frame: off before the page comes up, one after the other, and as good as there when it does. */
const CROSS = { before: 500, step: 70, ms: 640 };
/** They draw back to the sleeve's corners, and what is left round it goes out in its light. */
const BACK = { after: 240, ms: 760 };
const OUT = { after: 760, ms: 620 };
/** The two along the row, and how they run on out of it. */
const ALONG = { after: 300, ms: 760 };
const ON = { after: 1000, ms: 700 };
/** Off at once, arriving without a stop: as the frame's own rules draw. */
const DRAW = 'cubic-bezier(0.3, 0.7, 0.2, 1)';
/** How long a picture is waited for. */
const PATIENCE_MS = 900;

/** The picture an element wears, once it can be drawn; at once when it wears none. */
function pictured(element: Element | null): Promise<unknown> {
  const address = element && /url\("(.+?)"\)/.exec(getComputedStyle(element).backgroundImage)?.[1];
  if (!address) {
    return Promise.resolve();
  }
  const image = new Image();
  image.src = address;
  return Promise.race([image.decode().catch(() => undefined), new Promise((done) => setTimeout(done, PATIENCE_MS))]);
}

type Side = 'top' | 'right' | 'bottom' | 'left';
const cut = (side: Side, much: string): string => `inset(${(['top', 'right', 'bottom', 'left'] as const).map((each) => (each === side ? much : '0')).join(' ')})`;

/** Lets Home come up from `at` ms on. Answers with how to call it off, or null when Home is not there to move. */
export function arriveHome(at: number): (() => void) | null {
  /* It opens on what plays, or in a quiet room on what to put on. */
  const player = document.querySelector('.cx-over .cx-stage');
  const page = player ?? document.querySelector('.cx-listen');
  const sleeve = page?.querySelector(player ? '.cx-cover' : '.cx-listen-sleeve');
  if (!page || !sleeve || typeof sleeve.animate !== 'function') {
    return null;
  }
  const moves: Animation[] = [];
  const move = (element: Element | null, frames: Keyframe[], after: number, ms: number, easing: string, fill: FillMode = 'backwards'): void => {
    if (element) {
      moves.push(element.animate(frames, { duration: ms, delay: at + after, easing, fill }));
    }
  };
  const all = (selector: string): Element[] => Array.from(page.querySelectorAll(selector));

  /* The lines lie over the splash as well, which is still black when they set off. */
  const sheet = document.createElement('div');
  sheet.className = 'arrival-lines';
  sheet.setAttribute('aria-hidden', 'true');
  document.body.append(sheet);
  const drawn: Animation[] = [];
  /** A line; the part inside it is what leaves, so drawing and leaving do not meet. */
  const line = (left: number, top: number, width: number, height: number): [HTMLElement, HTMLElement] => {
    const outer = document.createElement('i');
    const inner = document.createElement('i');
    Object.assign(outer.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    outer.append(inner);
    sheet.append(outer);
    return [outer, inner];
  };
  const opposite: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const drawFrom = (from: Side): Keyframe[] => [{ clipPath: cut(opposite[from], '100%') }, { clipPath: cut(opposite[from], '0') }];

  const wide = window.innerWidth;
  const ceiling = document.querySelector('.cx-top')?.getBoundingClientRect().bottom ?? 0;
  const floor = document.querySelector('.cx-pbar')?.getBoundingClientRect().top ?? window.innerHeight;
  const box = sleeve.getBoundingClientRect();
  const tall = floor - ceiling;
  /* Round the sleeve, each from the next side of the frame. */
  const cross: [Side, [HTMLElement, HTMLElement]][] = [
    ['top', line(box.left - 1, ceiling, 1, tall)],
    ['right', line(0, box.top - 1, wide, 1)],
    ['bottom', line(box.right, ceiling, 1, tall)],
    ['left', line(0, box.bottom, wide, 1)],
  ];
  cross.forEach(([from, [outer, inner]], index) => {
    drawn.push(outer.animate(drawFrom(from), { duration: CROSS.ms, delay: Math.max(0, at - CROSS.before + index * CROSS.step), easing: DRAW, fill: 'both' }));
    const corners =
      from === 'top' || from === 'bottom'
        ? `inset(${box.top - 1 - ceiling}px 0 ${floor - box.bottom - 1}px 0)`
        : `inset(0 ${wide - box.right - 1}px 0 ${box.left - 1}px)`;
    move(inner, [{ clipPath: 'inset(0px 0 0px 0px)' }, { clipPath: corners }], BACK.after, BACK.ms, WARM, 'both');
    move(outer, [{ opacity: 1 }, { opacity: 0 }], OUT.after, OUT.ms, WARM, 'forwards');
  });

  const covers = all('.cx-listen-cov');
  const first = covers[0]?.getBoundingClientRect();
  if (first && first.bottom < floor) {
    const along: [Side, [HTMLElement, HTMLElement]][] = [
      ['left', line(0, first.bottom, wide, 1)],
      ['right', line(0, first.top - 1, wide, 1)],
    ];
    for (const [from, [outer, inner]] of along) {
      move(outer, drawFrom(from), ALONG.after, ALONG.ms, DRAW, 'both');
      move(inner, [{ clipPath: cut(from, '0') }, { clipPath: cut(from, '100%') }], ON.after, ON.ms, WARM, 'both');
    }
  }

  move(sleeve, [{ filter: 'brightness(0)' }, { filter: 'brightness(1)' }], 0, SLEEVE_MS, WARM);
  /* To what it is there: what plays has no light, and the one that is out belongs to the page under it. */
  move(document.querySelector('.cx-pane > .cx-light'), [{ opacity: 0 }, {}], LIGHT.after, LIGHT.ms, WARM);
  all('.cx-listen-say .cx-take-one > *, .cx-listen-play, .cx-stage-meta > *').forEach((line, index) =>
    move(line, [{ opacity: 0, translate: '0 22px' }, { opacity: 1, translate: '0 0' }], WORDS.after + index * WORDS.step, WORDS.ms, SETTLE),
  );
  [...document.querySelectorAll('.cx-listen-head'), ...all('.cx-listen-foot')].forEach((part) => move(part, [{ opacity: 0 }, { opacity: 1 }], HEAD.after, HEAD.ms, WARM));
  covers.forEach((cover, index) => move(cover, [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], ROW.after + index * ROW.step, ROW.ms, SETTLE));
  all('.cx-listen-name').forEach((name, index) => move(name, [{ opacity: 0 }, { opacity: 1 }], ROW.after + 160 + index * ROW.step, ROW.ms, WARM));

  /* Held at their first frame until the picture is there; one that is there already costs nothing. */
  let off = false;
  moves.forEach((one) => one.pause());
  const asked = performance.now();
  void pictured(sleeve.querySelector('.cx-listen-art, [style*="url("]') ?? sleeve).then(() => {
    if (off) {
      return;
    }
    const late = performance.now() - asked;
    for (const one of moves) {
      one.currentTime = Math.min(late, at);
      one.play();
    }
    /* Called off, they are rejected, and the sheet has gone already. */
    void Promise.all(moves.map((one) => one.finished)).then(() => sheet.remove(), () => undefined);
  });
  return () => {
    off = true;
    [...drawn, ...moves].forEach((one) => one.cancel());
    sheet.remove();
  };
}
