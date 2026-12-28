/**
 * The playlists by name, each name cut out of its own sleeve.
 *
 * A playlist has no maker and no year; it is a name somebody gave to a mood. So the names are the
 * page, large, and the colour in them is the sleeve's, with the sleeve itself as small as a letter
 * before it to know it by.
 */
import type { CSSProperties } from 'react';
import type { CatalogueItem, ContentItem } from '@/api/content';
import { itemCoverCss } from '@/art/cover';
import { PlayGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { captureCoverFrom, useCoverAnchor } from '@/shell/coverMorph';
import { useT } from '@/i18n';

export function Titles({
  items,
  at,
  returning,
  onOpen,
  onPlay,
}: {
  items: CatalogueItem[];
  at: number;
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
}) {
  const t = useT();
  const menu = useItemMenu();
  const landing = useCoverAnchor();
  return (
    <div className="cx-titles">
      {items.map((item, index) => (
        <span
          className="cx-title"
          key={`${at + index}:${item.id}`}
          style={{ '--art': itemCoverCss(item.coverUrl) } as CSSProperties}
          onContextMenu={(event) => {
            if (menu && item.playable) {
              event.preventDefault();
              menu.open(item, { x: event.clientX, y: event.clientY });
            }
          }}
        >
          <button
            type="button"
            className="cx-title-open"
            onClick={(event) => {
              if (!item.browsable) {
                onPlay(item);
                return;
              }
              const cover = event.currentTarget.querySelector<HTMLElement>('.cx-title-cov');
              if (cover) {
                captureCoverFrom(cover);
              }
              onOpen(item);
            }}
          >
            <span className="cx-title-cov" aria-hidden="true" {...(item.id === returning ? landing : {})} />
            <span className="disp cx-title-name" data-plain={!item.coverUrl || undefined}>
              {item.name}
            </span>
          </button>
          {/* For a mouse, on the sleeve; a finger opens the list and plays it there. */}
          {item.playable && item.browsable && (
            <button type="button" className="cx-title-play" aria-label={t('browse.playItem', { name: item.name })} onClick={() => onPlay(item)}>
              <PlayGlyph size={15} />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
