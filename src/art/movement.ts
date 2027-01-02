/**
 * How this player moves, said once.
 *
 * Four rules, the ones the splash is built on (`shell/Intro`), kept at a tempo a thing done a
 * hundred times a day can bear:
 *
 *  1. What stays, moves to where it now belongs; it is not drawn again (the sleeve's flight in
 *     `coverMorph`, the line in the index that slides to the place you went).
 *  2. The frame holds still. Only what changed changes: the old leaves evenly, the new comes up a
 *     beat behind it.
 *  3. Nothing just disappears. What arrived with a movement leaves with one (`useLeaving`).
 *  4. One curve and a few lengths, in `app.css` as `--m-*`: a press, a change of content, a sheet,
 *     a flight.
 *
 * `swap` is rule 2 for React: it hands the change to the browser's view transition, which keeps a
 * picture of the old content while the new is put in place and crosses the two as `app.css` says.
 * A browser that cannot do that makes the change at once. Asked for less motion, the same crossing
 * is a plain dissolve; that is the stylesheet's business, not this file's.
 */
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { arrive, arrives, handOver, hold, letGo, settled } from '@/art/arrive';
import { flightDue, stayWithin } from '@/shell/coverMorph';
import { nameFlightDue } from '@/shell/nameMorph';

type Transition = { finished: Promise<unknown>; ready: Promise<unknown> };
type Transitioning = Document & { startViewTransition?: (update: () => void | Promise<void>) => Transition };

/**
 * What counts as the content for one change.
 *
 * `page`: the whole pane, between the index and the bar. `inner`: a page that keeps its heading and
 * changes what is under it, so the heading holds still as well. `rooms`: Home to configure and
 * back, where each room's sleeve and name fly to their place on the other side (`Configure`), and
 * Music to its sources' configure and back, where each source does (`Catalogue`).
 * `arrive`: the Miniserver's rooms coming in, each into the empty output it waited in.
 */
export type SwapScope = 'page' | 'inner' | 'rooms' | 'arrive';

let turn = 0;

/**
 * Make a change of content one movement instead of a cut. `dir`: the change goes to something that
 * stands after what was open (1) or before it (-1), in a row of words the page heads itself with
 * (Music's kinds and sources), so the content leaves away from it and comes in from its side.
 */
export function swap(update: () => void, scope: SwapScope = 'page', dir?: 1 | -1): void {
  const doc = document as Transitioning;
  const html = document.documentElement;
  /*
   * Under the splash nothing is seen changing, and its layer must stay on top of what does. And a
   * sleeve or a name about to fly is the movement of its change (rule 1): the page changes under it
   * at once, and its words come up round that.
   */
  const built = (scope === 'page' || scope === 'inner') && arrives();
  const pane = built && 'startViewTransition' in doc && 'arrived' in html.dataset ? document.querySelector('.cx-root[data-shell] .cx-pane') : null;
  if (pane) stayWithin(pane.getBoundingClientRect());
  const flies = flightDue();
  if (!doc.startViewTransition || !('arrived' in html.dataset) || flies || nameFlightDue()) {
    update();
    if (flies && built) {
      /* After React's own, which a press has put in line already. */
      queueMicrotask(() => arrive(scope === 'inner', true));
    }
    return;
  }
  const mine = ++turn;
  html.dataset.swap = scope;
  /* A page, or what is under its heading, is built as Home is out of the splash; a phone crosses the two. */
  if (built) html.dataset.swapBuilt = '';
  else delete html.dataset.swapBuilt;
  if (dir && !built) html.dataset.swapDir = dir > 0 ? 'on' : 'back';
  else delete html.dataset.swapDir;
  if (built) hold();
  else letGo();
  const transition = doc.startViewTransition(async () => {
    flushSync(update);
    if (built) {
      await settled();
      if (mine === turn) {
        await handOver();
        arrive(scope === 'inner');
      }
    }
  });
  const done = (): void => {
    if (mine === turn) {
      delete html.dataset.swap;
      delete html.dataset.swapDir;
      delete html.dataset.swapBuilt;
      letGo();
    }
  };
  transition.finished.then(done, done);
  /* A change overtaken by the next one is skipped, which is an outcome and not a fault. */
  transition.ready.catch(() => undefined);
}

/**
 * Keep a thing on screen for as long as it takes to leave.
 *
 * `shown` stays true for `ms` after `open` goes false, and `leaving` is true for that stretch, so
 * the element can stay mounted with a `data-leaving` its stylesheet answers with the way out.
 */
export function useLeaving(open: boolean, ms: number): { shown: boolean; leaving: boolean } {
  const [held, setHeld] = useState(open);
  useEffect(() => {
    if (open) {
      setHeld(true);
      return;
    }
    const timer = window.setTimeout(() => setHeld(false), ms);
    return () => window.clearTimeout(timer);
  }, [open, ms]);
  return { shown: open || held, leaving: !open && held };
}

/** How long a sheet takes to leave; `--m-sheet-out` in `app.css` is the same number. */
export const SHEET_OUT_MS = 260;

/** How long the settings' column takes to leave; `--m-side-out` in `app.css` is the same number. */
export const SIDE_OUT_MS = 460;
