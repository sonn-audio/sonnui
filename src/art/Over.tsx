/**
 * One thing taking the place of another, in the same spot: the new comes up where the old still stands.
 *
 * `id` says which it is. While it stays the same the content is simply kept up to date; when it changes the old is
 * held for as long as it takes to leave. Words make way for each other (`words`), and a change made in the middle of
 * another goes on from where that was; a picture is covered by the next, which never lets the ground through.
 *
 * Played from here and not by the stylesheet: Safari plays a `@starting-style` again once it has ended.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** How long the old is held: a little past the longest fade. */
const HELD_MS = 520;
const EASE = 'cubic-bezier(0.42, 0, 0.36, 1)';
/* The end is held: without that Safari shows the first moment once more as it finishes. */
const PICTURE = { duration: 420, easing: EASE, fill: 'both' } as const;
const COME = { duration: 320, delay: 110, easing: EASE, fill: 'both' } as const;
const GO = { duration: 170, easing: EASE, fill: 'forwards' } as const;

export function Over({ id, words = false, children }: { id: string; words?: boolean; children: ReactNode }) {
  const [held, setHeld] = useState(id);
  const [gone, setGone] = useState<{ id: string; node: ReactNode }[]>([]);
  const node = useRef(children);
  if (held !== id) {
    const old = { id: held, node: node.current };
    setHeld(id);
    setGone((was) => [...was.filter((one) => one.id !== id && one.id !== held), old].slice(-2));
  }
  useEffect(() => {
    node.current = children;
  });
  const box = useRef<HTMLSpanElement>(null);
  const shown = useRef(id);
  const known = useRef(new WeakSet<Element>());
  useLayoutEffect(() => {
    const layers = Array.from(box.current?.children ?? []);
    if (shown.current !== id) {
      shown.current = id;
      layers.forEach((layer, index) => {
        const now = getComputedStyle(layer).opacity;
        if (index === layers.length - 1) {
          layer.animate([{ opacity: words && known.current.has(layer) ? now : 0 }, { opacity: 1 }], words ? COME : PICTURE);
        } else if (words) {
          layer.animate([{ opacity: now }, { opacity: 0 }], GO);
        }
      });
    }
    layers.forEach((layer) => known.current.add(layer));
  }, [id, words]);
  useEffect(() => {
    const timer = setTimeout(() => setGone((was) => (was.length > 0 ? [] : was)), HELD_MS);
    return () => clearTimeout(timer);
  }, [id]);

  return (
    <span className="cx-take" ref={box} data-words={words || undefined}>
      {[...gone.filter((one) => one.id !== id), { id, node: children }].map((one) => (
        <span className="cx-take-one" key={one.id} data-gone={one.id !== id || undefined} aria-hidden={one.id !== id || undefined}>
          {one.node}
        </span>
      ))}
    </span>
  );
}
