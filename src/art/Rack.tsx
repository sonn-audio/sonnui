/**
 * The albums as they stand in a rack: backs side by side, and in every row one sleeve facing out.
 *
 * Eight hundred sleeves laid flat are a contact sheet, which every player has. A rack is read by its
 * backs: a strip of each record's own sleeve with its name along it, five times as many to a screen.
 * Pointing at one turns it to face out and the one that did goes back in, so a row is always as wide
 * as it was and nothing under the pointer runs away. A finger turns it with a first press and opens
 * it with a second.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { CatalogueItem, ContentItem } from '@/api/content';
import { DAY } from '@/art/Browse';
import { itemCoverCss } from '@/art/cover';
import { EmptyArtGlyph, PlayGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { captureCoverFrom, useCoverAnchor } from '@/shell/coverMorph';
import { useT } from '@/i18n';

type Ways = { onOpen: (item: ContentItem) => void; onPlay: (item: ContentItem) => void };

export function Rack({ items, at, returning, ...ways }: { items: CatalogueItem[]; at: number; returning: string | null } & Ways) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) {
      return undefined;
    }
    /* What stands in a row: the one facing out, and backs for the rest of the width. */
    const measure = (): void => {
      const style = getComputedStyle(element);
      const face = parseFloat(style.getPropertyValue('--face'));
      const back = parseFloat(style.getPropertyValue('--back')) + parseFloat(style.getPropertyValue('--slit'));
      setFit(Math.max(3, 1 + Math.floor((element.clientWidth - face) / back)));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const rows: CatalogueItem[][] = [];
  for (let from = 0; fit > 0 && from < items.length; from += fit) {
    rows.push(items.slice(from, from + fit));
  }
  return (
    <div className="cx-rack" ref={box}>
      {rows.map((row, index) => (
        <RackRow key={`${at + index * fit}:${fit}`} row={row} whole={row.length === fit} seed={at + index * 5} returning={returning} {...ways} />
      ))}
    </div>
  );
}

function RackRow({ row, whole, seed, returning, onOpen, onPlay }: { row: CatalogueItem[]; whole: boolean; seed: number; returning: string | null } & Ways) {
  const t = useT();
  const menu = useItemMenu();
  const landing = useCoverAnchor();
  /* Until one is pointed at, the row's own choice for today. */
  const [out, setOut] = useState<string | null>(null);
  const back = row.find((item) => item.id === returning);
  const face = row.find((item) => item.id === out) ?? back ?? row[(DAY + seed) % row.length]!;
  /* Whether the finger came down on the one facing out: focus turns it before the press lands. */
  const turned = useRef(true);
  return (
    <div className="cx-rack-row" data-whole={whole || undefined}>
      {row.map((item, index) => {
        const on = item === face;
        return (
          <div
            className="cx-back"
            key={`${index}:${item.id}`}
            data-out={on || undefined}
            style={{ '--art': itemCoverCss(item.coverUrl) } as CSSProperties}
            onPointerEnter={(event) => event.pointerType === 'mouse' && setOut(item.id)}
            onContextMenu={(event) => {
              if (menu && item.playable) {
                event.preventDefault();
                menu.open(item, { x: event.clientX, y: event.clientY });
              }
            }}
          >
            <button
              type="button"
              className="cx-back-cov"
              aria-label={[item.name, item.artist].filter(Boolean).join(', ')}
              onPointerDown={(event) => {
                turned.current = event.pointerType === 'mouse' || on;
              }}
              onFocus={(event) => event.currentTarget.matches(':focus-visible') && setOut(item.id)}
              onClick={(event) => {
                if (!turned.current) {
                  turned.current = true;
                  setOut(item.id);
                  return;
                }
                if (item.browsable) {
                  captureCoverFrom(event.currentTarget);
                  onOpen(item);
                } else {
                  onPlay(item);
                }
              }}
              {...(item === back ? landing : {})}
            >
              {!item.coverUrl && on && <EmptyArtGlyph size={34} className="cx-back-none" />}
              <span className="cx-back-txt" aria-hidden="true">
                <b>{item.name}</b>
                {item.artist && <i>{item.artist}</i>}
              </span>
            </button>
            {on && item.playable && (
              <button type="button" className="cx-back-play" aria-label={t('browse.playItem', { name: item.name })} onClick={() => onPlay(item)}>
                <PlayGlyph size={14} />
              </button>
            )}
            {on && (
              <span className="cx-back-cap" aria-hidden="true">
                <b>{item.name}</b>
                {item.artist && <i>{item.artist}</i>}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
