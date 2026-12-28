/**
 * The stations on a dial.
 *
 * A station is not looked up, it is tuned to: the scale runs under a needle that stands still, and
 * the one at the needle is the one that is large. Tuning only looks; a press on the station at the
 * needle plays it. The scale has no figures, because a stream has no frequency.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { CatalogueItem, ContentItem } from '@/api/content';
import { itemCoverCss } from '@/art/cover';
import { BackGlyph, EmptyArtGlyph, ForwardGlyph, PlayGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { useTurning } from '@/art/turning';
import { useT } from '@/i18n';

/** Where the needle stood, for as long as the app is open. */
let tuned: string | null = null;

export function Dial({ items, onPlay }: { items: CatalogueItem[]; onPlay: (item: ContentItem) => void }) {
  const t = useT();
  const menu = useItemMenu();
  const box = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<string>(() => (items.find((item) => item.id === tuned) ?? items[Math.floor((items.length - 1) / 2)]!).id);
  const at = Math.max(0, items.findIndex((item) => item.id === held));
  const station = items[at]!;
  const tune = (to: number): void => {
    const next = items[Math.max(0, Math.min(items.length - 1, to))]!;
    tuned = next.id;
    setHeld(next.id);
  };
  const turning = useTurning(box, (by) => tune(at + by));
  /* The first place is not travelled to. */
  const [still, setStill] = useState(true);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => setStill(false));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className="cx-dial" ref={box} data-still={still || undefined} style={{ '--at': at, '--n': items.length } as React.CSSProperties} {...turning}>
      <div className="cx-dial-window">
        <div className="cx-dial-band">
          {items.map((item, index) => (
            <button
              type="button"
              key={item.id}
              className="cx-dial-station"
              data-on={index === at || undefined}
              data-near={Math.abs(index - at) === 1 || undefined}
              style={{ backgroundImage: itemCoverCss(item.coverUrl) }}
              aria-label={index === at ? t('browse.playItem', { name: item.name }) : item.name}
              aria-current={index === at || undefined}
              onClick={() => (index === at ? onPlay(item) : tune(index))}
              onContextMenu={(event) => {
                if (menu && item.playable) {
                  event.preventDefault();
                  menu.open(item, { x: event.clientX, y: event.clientY });
                }
              }}
            >
              {!item.coverUrl && <EmptyArtGlyph size={30} />}
            </button>
          ))}
        </div>
        <div className="cx-dial-scale" aria-hidden="true">
          {items.map((item, index) => (
            <span key={item.id} data-on={index === at || undefined}>
              {item.name}
            </span>
          ))}
        </div>
        <i className="cx-dial-needle" aria-hidden="true" />
      </div>
      <div className="cx-dial-foot">
        <button type="button" className="cx-turn" disabled={at === 0} aria-label={t('discover.back')} onClick={() => tune(at - 1)}>
          <BackGlyph size={20} />
        </button>
        <span className="cx-dial-said" aria-live="polite">
          <span className="disp cx-dial-name">{station.name}</span>
        </span>
        <button type="button" className="cx-turn" disabled={at === items.length - 1} aria-label={t('discover.on')} onClick={() => tune(at + 1)}>
          <ForwardGlyph size={20} />
        </button>
        <button type="button" className="cx-play-btn" aria-label={t('browse.playItem', { name: station.name })} onClick={() => onPlay(station)}>
          <PlayGlyph size={16} />
        </button>
      </div>
    </div>
  );
}
