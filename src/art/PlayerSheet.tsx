/**
 * The phone's player, as a sheet over the page: pulled up from the bar at the foot, and down again.
 *
 * It came up as another screen, and the tabs were gone with the page. They are not gone, they lie
 * under it, and that is only seen when the player moves as a sheet does: with the finger, with what
 * is under it coming out from behind. So all of it hangs on one number, how far down the sheet is,
 * 0 open and 1 away. The finger sets it, opening and closing run it to its end, and one that is
 * caught half way goes on from there.
 *
 * For the first half of the way it is one piece, the sleeve and the words with it, as anything is that
 * is pulled by its top. The sleeve is in the bar and in the player both, so over the second half it
 * goes from the one place to the other: a copy does, by the same number, and the two themselves are
 * held back for it. The bar under the clock is iOS's and stays where it is, so the sheet has a piece of
 * its own on top, as black, which comes out from under it. What else is on the player goes then too, and over the last of it the sheet
 * itself, so it does not go past the bar but becomes it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { swallowClick, tick } from '@/art/pull';

/** Opening may take its time; leaving is not the event. */
const OPEN_MS = 460;
const CLOSE_MS = 320;
const EASE = 'cubic-bezier(0.22, 0.9, 0.24, 1)';
/** Before this a finger has not said yet which way it goes. */
const DECIDE_PX = 8;
/** Let go past this, or thrown faster than this many px in a ms, and it goes away. */
const AWAY_PX = 130;
const THROWN = 0.45;
/** Until here it is one piece; from here the sleeve goes to the bar. */
const ONE_PIECE = 0.5;
/** By how far down its words are gone, and from where the sheet itself goes. */
const WORDS_GONE = 0.7;
const SHEET_GOES = 0.68;
/** A run is drawn in this many stretches, as not all of it goes evenly along the way. */
const STRETCHES = 16;
/** What has a drag of its own. */
const OWN_DRAG = '.cx-vol-slider, .cx-bar';

type Flight = { big: HTMLElement; copy: HTMLElement; shade: HTMLElement | null; from: DOMRect; to: DOMRect; back: () => void };

/** How high the bar under the clock is: only an installed app has one, and only upright. */
function barOver(): number {
  const over = window.screen.height - window.innerHeight;
  return 'standalone' in document.documentElement.dataset && window.innerHeight > window.innerWidth && over > 0 && over < 80 ? over : 0;
}

const calm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The sleeve's copy, for as long as the sheet is under way; none when either place has no sleeve. */
function takeOff(sheet: HTMLElement, down: number): Flight | null {
  const big = sheet.querySelector<HTMLElement>('.cx-np-cover');
  const small = document.querySelector<HTMLElement>('.cx-mini-cov');
  if (!big || !small) {
    return null;
  }
  const picture = (box: HTMLElement): string => {
    const front = box.querySelector<HTMLElement>('[data-front] > .cx-np-cover-art, [data-front] > :only-child');
    const own = front ? getComputedStyle(front).backgroundImage : 'none';
    return own !== 'none' ? own : getComputedStyle(box).backgroundImage;
  };
  /* The picture itself: on a tall phone its place is larger than that, as its colour goes on past it. */
  const rect = (big.querySelector('[data-front] > .cx-np-cover-art') ?? big).getBoundingClientRect();
  const from = new DOMRect(rect.x, rect.y - down, rect.width, rect.height);
  const to = small.getBoundingClientRect();
  if (from.width === 0 || to.width === 0) {
    return null;
  }
  const copy = document.createElement('span');
  copy.className = 'cx-player-sleeve';
  /* The bar's picture under the player's: that one may have to be fetched still. */
  copy.style.backgroundImage = [picture(big), picture(small)].filter((one) => one !== 'none').join(', ');
  /* A station's logo is drawn at a size of its own. */
  const drawn = big.querySelector<HTMLElement>('[data-front] > .cx-np-cover-art');
  if (drawn) {
    const { backgroundSize, backgroundColor } = getComputedStyle(drawn);
    copy.style.setProperty('background-size', backgroundSize.split(',')[0] ?? 'cover', 'important');
    copy.style.backgroundColor = backgroundColor;
  }
  copy.style.width = `${from.width}px`;
  copy.style.height = `${from.height}px`;
  /* One that goes into the black at its foot does so here too, and comes out of it on its way to the bar. */
  const mask = getComputedStyle(big).maskImage;
  const shade = mask && mask !== 'none' ? document.createElement('i') : null;
  if (shade) {
    copy.dataset.wide = '';
    copy.append(shade);
  }
  sheet.parentElement?.append(copy);
  small.style.visibility = 'hidden';
  return {
    big,
    copy,
    shade,
    from,
    to,
    back: () => {
      big.style.opacity = '';
      small.style.visibility = '';
      copy.remove();
    },
  };
}

export function PlayerSheet({ open, onDismiss, children }: { open: boolean; onDismiss: () => void; children: ReactNode }) {
  const [held, setHeld] = useState(open);
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const at = useRef(1);
  const flight = useRef<Flight | null>(null);
  const running = useRef<Animation[]>([]);

  /** How far down is away: to the bar, or where there is none past the foot. */
  const way = useRef({ px: 1, toBar: false, over: 0 });
  const measure = useCallback((): void => {
    const bar = document.querySelector('.cx-mini')?.getBoundingClientRect();
    const over = barOver();
    sheet.current?.style.setProperty('--bar-over', `${over}px`);
    way.current = bar && bar.top > 0 ? { px: bar.top, toBar: true, over } : { px: sheet.current?.offsetHeight ?? 1, toBar: false, over };
  }, []);

  /** Everything where it stands with the sheet this far down. */
  const looks = (p: number): Array<[Element | null | undefined, Record<string, string>]> => {
    const fly = flight.current;
    const { px, toBar, over: above } = way.current;
    /* How far the sleeve is on its own way; off gently, as the sheet goes on under it. */
    const own = Math.max(0, (p - ONE_PIECE) / (1 - ONE_PIECE));
    const q = own * own * (3 - 2 * own);
    const mix = (a: number, b: number): number => a + (b - a) * q;
    /* The copy comes over the sleeve itself, and only then that one goes. */
    const over = Math.min(1, own / 0.12);
    /* And it goes up over the piece that was under the clock, so that one is not left standing above it. */
    const up = Math.min(1, own / 0.35);
    const rise = fly?.shade ? above * up * up * (3 - 2 * up) * (1 - q) : 0;
    return [
      [sheet.current, { transform: `translateY(${p * px}px)`, opacity: String(toBar ? Math.min(1, (1 - p) / (1 - SHEET_GOES)) : 1) }],
      [sheet.current?.firstElementChild, { opacity: String(Math.max(0, Math.min(1, (WORDS_GONE - p) / (WORDS_GONE - ONE_PIECE)))) }],
      [scrim.current, { opacity: String(1 - p) }],
      [
        fly?.copy,
        fly
          ? {
              transform: `translate(${mix(fly.from.x, fly.to.x)}px, ${p * px + mix(fly.from.y, fly.to.y - px) - rise}px) scale(${mix(1, fly.to.width / fly.from.width)})`,
              opacity: String(over),
            }
          : {},
      ],
      [fly?.big, { opacity: over < 1 ? '1' : '0' }],
      [fly?.shade, { opacity: String(1 - q) }],
    ];
  };

  const place = useCallback((p: number): void => {
    at.current = p;
    for (const [element, look] of looks(p)) {
      if (element instanceof HTMLElement) {
        Object.assign(element.style, look);
      }
    }
  }, []);

  const lift = useCallback((): void => {
    if (sheet.current && !flight.current) {
      sheet.current.dataset.moving = '';
      flight.current = takeOff(sheet.current, at.current * way.current.px);
    }
  }, []);

  const land = useCallback((): void => {
    flight.current?.back();
    flight.current = null;
    if (sheet.current) {
      delete sheet.current.dataset.moving;
    }
  }, []);

  /** Stops it where it is, and says where that is. */
  const halt = useCallback((): void => {
    if (running.current.length > 0 && sheet.current) {
      const y = new DOMMatrixReadOnly(getComputedStyle(sheet.current).transform).f;
      running.current.forEach((animation) => animation.cancel());
      running.current = [];
      place(Math.max(0, Math.min(1, y / way.current.px)));
    }
  }, [place]);

  const run = useCallback(
    (to: 0 | 1, ms: number, then?: () => void): void => {
      halt();
      const done = (): void => {
        running.current = [];
        place(to);
        land();
        then?.();
      };
      if (calm() && sheet.current) {
        const dim = sheet.current.animate(to === 0 ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
        if (to === 0) {
          place(0);
        }
        land();
        running.current = [];
        dim.onfinish = done;
        return;
      }
      lift();
      const from = at.current;
      const steps = Array.from({ length: STRETCHES + 1 }, (_, n) => looks(from + ((to - from) * n) / STRETCHES));
      running.current = steps[0]!.flatMap(([element], index) =>
        element ? [element.animate(steps.map((step) => step[index]![1]), { duration: ms, easing: EASE, fill: 'both' })] : [],
      );
      const lead = running.current[0];
      if (!lead) {
        done();
        return;
      }
      const mine = running.current;
      lead.onfinish = () => {
        if (running.current === mine) {
          done();
          mine.forEach((animation) => animation.cancel());
        }
      };
    },
    [halt, land, lift, place],
  );

  /* Before the browser paints: the first frame of a player that opens is one still away. */
  useLayoutEffect(() => {
    if (open) {
      setHeld(true);
      if (at.current === 1) {
        measure();
        place(1);
      }
      run(0, OPEN_MS);
    } else if (sheet.current) {
      if (at.current === 0) {
        measure();
      }
      run(1, Math.max(170, CLOSE_MS * (1 - at.current)), () => setHeld(false));
    }
  }, [open, measure, place, run]);

  useEffect(
    () => () => {
      running.current.forEach((animation) => animation.cancel());
      flight.current?.back();
      flight.current = null;
    },
    [],
  );

  /** The finger: down from anywhere that has no drag of its own. */
  const drop = useRef<(() => void) | null>(null);
  useEffect(() => () => drop.current?.(), []);
  const onPointerDown = (event: React.PointerEvent): void => {
    if (!open || !event.isPrimary || event.button !== 0 || (event.target as Element).closest(OWN_DRAG)) {
      return;
    }
    const start = { x: event.clientX, y: event.clientY, p: 0 };
    let pulling = false;
    let last = { y: event.clientY, t: event.timeStamp };
    let speed = 0;
    const move = (moved: PointerEvent): void => {
      if (moved.pointerId !== event.pointerId) {
        return;
      }
      const dx = moved.clientX - start.x;
      const dy = moved.clientY - start.y;
      if (!pulling) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE_PX) {
          return;
        }
        if (dy <= Math.abs(dx)) {
          end();
          return;
        }
        pulling = true;
        halt();
        if (at.current === 0) {
          measure();
        }
        start.p = at.current;
        start.y = moved.clientY;
        lift();
      }
      const passed = moved.timeStamp - last.t;
      if (passed > 0) {
        speed = speed * 0.4 + ((moved.clientY - last.y) / passed) * 0.6;
        last = { y: moved.clientY, t: moved.timeStamp };
      }
      place(Math.max(0, Math.min(1, start.p + (moved.clientY - start.y) / way.current.px)));
    };
    const up = (lifted: PointerEvent): void => {
      if (lifted.pointerId !== event.pointerId) {
        return;
      }
      end();
      if (!pulling) {
        return;
      }
      swallowClick();
      /* A finger that lay still before it let go threw nothing. */
      const thrown = lifted.timeStamp - last.t < 80 ? speed : 0;
      if (lifted.type === 'pointerup' && thrown > -THROWN && (at.current * way.current.px > AWAY_PX || thrown > THROWN)) {
        tick();
        onDismiss();
      } else {
        run(0, CLOSE_MS);
      }
    };
    const end = (): void => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      drop.current = null;
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    drop.current?.();
    drop.current = end;
  };

  if (!open && !held) {
    return null;
  }
  return (
    <>
      <div className="cx-player-scrim" ref={scrim} aria-hidden="true" />
      <div className="cx-player-sheet" ref={sheet} data-leaving={!open || undefined} onPointerDown={onPointerDown}>
        {children}
      </div>
    </>
  );
}
