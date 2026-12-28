/**
 * The turn into the full screen, and back out of it.
 *
 * The splash, run the other way (`shell/Intro`): there the mark flies home, the frame's two rules
 * draw themselves and the frame comes up. Here the frame steps back, so its rules withdraw to where
 * they were drawn from, the sleeve travels to where it now hangs with its meter under it, and the
 * words come up a beat behind. Leaving is the same again in reverse: the rules draw, the sleeve
 * goes back.
 *
 * The sleeve is not drawn again, it is moved (rule 1 in `movement.ts`): its place is read before
 * the change and after it, and it is carried from the one to the other. The meter hangs from the
 * sleeve, so it is carried by the same movement.
 */
import { useCallback, useLayoutEffect, useRef } from 'react';

/* The splash's own figures, so the two read as one hand. */
const EASE = 'cubic-bezier(0.22, 0.9, 0.24, 1)';
const FLIGHT_MS = 760;
const DRAW = 'cubic-bezier(0.3, 0.7, 0.2, 1)';
const RULE_TOP_MS = 620;
const RULE_FOOT_MS = 700;
const DIM_MS = 600;
/* The words follow the sleeve: they are up when it has all but landed. */
const WORDS = { at: 300, ms: 420 };

/** How long the meter is kept while it leaves; `cx-smeter-out` in `app.css` is the same length. */
export const METER_OUT_MS = 260;

type Box = { left: number; top: number; width: number; height: number };

function calm(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The frame's two rules, withdrawn or drawn.
 *
 * Lines of their own over the frame's hairlines, as the splash has them, because a hairline that is
 * part of the top line can only fade with it. Brighter than what they trace: going, they are what is
 * seen to leave; coming, they dim into the hairlines the frame has brought back by then.
 */
function frameRules(entering: boolean): Animation[] {
  const top = document.querySelector('.cx-top')?.getBoundingClientRect();
  const foot = document.querySelector('.cx-pbar')?.getBoundingClientRect();
  const running: Animation[] = [];
  const rule = (at: number, ms: number): void => {
    const line = document.createElement('i');
    line.className = 'cx-turn-rule';
    line.style.top = `${at}px`;
    document.body.appendChild(line);
    const drop = (): void => line.remove();
    const move = entering
      ? line.animate([{ transform: 'none' }, { transform: 'scaleX(0)' }], { duration: ms, easing: DRAW, fill: 'both' })
      : line.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: ms, easing: DRAW, fill: 'both' });
    const light = entering
      ? line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease', fill: 'both' })
      : line.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DIM_MS, delay: ms, easing: 'ease', fill: 'both' });
    (entering ? move : light).finished.then(drop, drop);
    running.push(move, light);
  };
  if (top && top.width > 4 && top.height > 4) {
    rule(top.bottom - 1, RULE_TOP_MS);
  }
  if (foot && foot.width > 4 && foot.height > 4) {
    rule(foot.top, RULE_FOOT_MS);
  }
  return running;
}

/**
 * Carry the sleeve, its meter and the words through the change of `resting`.
 *
 * Hand `cover` to the sleeve, `meter` to what hangs under it and `words` to the column beside it.
 * Asked for less motion, nothing is carried: the stylesheet's dissolves are the whole change.
 */
export function useRestTurn(resting: boolean): {
  cover: (element: HTMLElement | null) => void;
  meter: React.RefObject<HTMLSpanElement>;
  words: React.RefObject<HTMLDivElement>;
} {
  const sleeve = useRef<HTMLElement | null>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLDivElement>(null);
  /* Where the sleeve stood when this was last drawn: the place it leaves from. */
  const stood = useRef<Box | null>(null);
  const was = useRef(resting);
  const running = useRef<Animation[]>([]);

  const cover = useCallback((element: HTMLElement | null) => {
    sleeve.current = element;
  }, []);

  useLayoutEffect(() => {
    const element = sleeve.current;
    const turned = was.current !== resting;
    was.current = resting;
    if (!element || typeof element.animate !== 'function') {
      stood.current = null;
      return;
    }
    const from = stood.current;
    if (turned && from && !calm()) {
      /* A turn overtaken by the next starts from where the sleeve was seen, and lands where it lies. */
      for (const animation of running.current) {
        animation.cancel();
      }
      const to = element.getBoundingClientRect();
      const centre = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
      const flight = [
        {
          transform: `translate(${from.left + from.width / 2 - centre.x}px, ${from.top + from.height / 2 - centre.y}px) scale(${from.width / to.width}, ${from.height / to.height})`,
        },
        { transform: 'none' },
      ];
      const timing = { duration: FLIGHT_MS, easing: EASE };
      const started = [element.animate(flight, timing)];

      const hung = meter.current;
      if (hung) {
        /* The same movement about the same point, so the meter stays where it hangs. */
        const own = hung.getBoundingClientRect();
        hung.style.transformOrigin = `${centre.x - own.left}px ${centre.y - own.top}px`;
        started.push(hung.animate(flight, timing));
      }

      const down = { opacity: 0, transform: 'translateY(10px)' };
      const rise = [down, { ...down, offset: WORDS.at / (WORDS.at + WORDS.ms) }, { opacity: 1, transform: 'none' }];
      if (words.current) {
        started.push(words.current.animate(rise, { duration: WORDS.at + WORDS.ms, easing: 'ease' }));
      }

      running.current = [...started, ...frameRules(resting)];
    }
    const now = element.getBoundingClientRect();
    stood.current = { left: now.left, top: now.top, width: now.width, height: now.height };
  });

  return { cover, meter, words };
}
