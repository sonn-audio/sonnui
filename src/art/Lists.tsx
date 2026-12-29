/**
 * The playlists: their sleeves large, each with its name as a title under it.
 *
 * A playlist's sleeve is a poster, often of twenty-five others, and nothing can be read off it
 * small. The one pointed at comes forward: the rest step back and the page takes its light.
 */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { CatalogueItem } from '@/api/content';
import { itemCoverCss } from '@/art/cover';
import { useLight } from '@/art/PaneLight';

/** How long a sleeve is pointed at before the page takes its light: passing over is not choosing. */
const DWELL_MS = 160;

export function Lists({ items, children }: { items: CatalogueItem[]; children: ReactNode }) {
  const [lit, setLit] = useState<CatalogueItem | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const cover = itemCoverCss(lit?.coverUrl);
  useLight(lit && cover ? { key: `playlist|${lit.id}`, cover } : null);

  /* One sleeve per item and in its order, so where the sleeve stands says which it is. */
  const point = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType !== 'mouse') {
      return;
    }
    const tile = (event.target as Element).closest('.cx-tile');
    const item = tile && items[Array.prototype.indexOf.call(event.currentTarget.children, tile)];
    window.clearTimeout(timer.current);
    if (item) {
      timer.current = window.setTimeout(() => setLit(item), DWELL_MS);
    }
  };

  return (
    <div className="cx-grid cx-lists" onPointerOver={point} onPointerLeave={() => window.clearTimeout(timer.current)}>
      {children}
    </div>
  );
}
