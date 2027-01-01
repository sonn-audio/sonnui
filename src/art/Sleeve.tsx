/**
 * A picture with a pane to itself. A sleeve fills it. So does the logo of a station that is square, but one that is
 * wider than it is high would stand from edge to edge with its points against the frame, and gets air around it.
 * Only the picture knows its shape, so it is asked; once, as the same few stations come back all day.
 */
import { useEffect, useState } from 'react';
import { isLogo } from '@/art/cover';

/** From this many times as wide as high. */
const WIDE = 1.15;
const shapes = new Map<string, boolean>();

function useWide(cover: string | undefined): boolean {
  const url = cover && isLogo(cover) ? cover.slice(5, -2) : undefined;
  const [, seen] = useState(0);
  useEffect(() => {
    if (!url || shapes.has(url)) {
      return undefined;
    }
    let live = true;
    const picture = new Image();
    picture.onload = () => {
      shapes.set(url, picture.naturalWidth > picture.naturalHeight * WIDE);
      if (live) seen((count) => count + 1);
    };
    picture.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return url !== undefined && shapes.get(url) === true;
}

export function Sleeve({ cover, className }: { cover: string | undefined; className: string }) {
  const wide = useWide(cover);
  return <span className={className} data-wide={wide || undefined} style={cover ? { backgroundImage: cover } : undefined} aria-hidden="true" />;
}
