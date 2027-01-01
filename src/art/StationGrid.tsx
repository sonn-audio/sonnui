/**
 * Stations as they stand everywhere: a small logo, the name, what plays there, and the heart that
 * keeps one for the house. And the folders they are filed in, which have no picture, as words.
 */
import type { ApiZoneState } from '@/api/types';
import type { ContentItem } from '@/api/content';
import { itemCoverCss } from '@/art/cover';
import { Bars, EmptyArtGlyph, HeartGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { called, stationKey, useKeep } from '@/art/stations';
import { useT } from '@/i18n';

/** The rooms each station plays in, by its key, the room you are in first. */
export function onAir(zones: ApiZoneState[], zone: ApiZoneState | null, known?: (key: string) => boolean): Map<string, ApiZoneState[]> {
  const on = new Map<string, ApiZoneState[]>();
  for (const room of [...zones].sort((a, b) => Number(b.id === zone?.id) - Number(a.id === zone?.id))) {
    const key = stationKey(room.source?.name ?? '');
    if (room.state === 'playing' && key && (room.source?.kind === 'radio' || known?.(key))) {
      on.set(key, [...(on.get(key) ?? []), room]);
    }
  }
  return on;
}

export function StationGrid({
  items,
  source,
  zone,
  zones,
  onPlay,
  onDone,
}: {
  items: ContentItem[];
  /** Whose they are, when that stands over them: it is left off their names. */
  source?: string | undefined;
  zone: ApiZoneState | null;
  zones: ApiZoneState[];
  onPlay: (item: ContentItem) => void;
  /** To the player, for a station that is on here already. */
  onDone: () => void;
}) {
  const t = useT();
  const menu = useItemMenu();
  const { kept, toggle } = useKeep();
  const on = onAir(zones, zone);
  /* A broadcaster's name in front of every channel says nothing; `Jazz` in front of some is their name. */
  const over = source && items.every((item) => called(item.name, source) !== called(item.name)) ? source : undefined;
  return (
    <ul className="cx-stations">
      {items.map((item) => {
        const rooms = on.get(stationKey(item.name));
        const mine = kept(item.id);
        const name = called(item.name, over);
        return (
          <li key={item.id} className="cx-station-one" data-kept={mine || undefined}>
            <button
              type="button"
              className="cx-station"
              data-on={rooms ? '' : undefined}
              aria-label={t('browse.playItem', { name: item.name })}
              disabled={!zone}
              onClick={() => (rooms?.some((one) => one.id === zone?.id) ? onDone() : onPlay(item))}
              onContextMenu={(event) => {
                if (menu) {
                  event.preventDefault();
                  menu.open(item, { x: event.clientX, y: event.clientY });
                }
              }}
            >
              <span className="cx-station-logo" style={{ backgroundImage: itemCoverCss(item.coverUrl) }}>
                {!item.coverUrl && <EmptyArtGlyph size={26} />}
              </span>
              <span className="cx-station-name">
                {rooms && <Bars />}
                <span>{name}</span>
              </span>
              {item.subtitle && <span className="cx-station-line">{item.subtitle}</span>}
            </button>
            <button
              type="button"
              className="cx-station-keep"
              aria-pressed={mine}
              aria-label={t(mine ? 'browse.radio.letGo' : 'browse.radio.keep', { name })}
              onClick={() => toggle(item)}
            >
              <HeartGlyph size={17} filled={mine} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Folders of stations: genres, countries, cities. */
export function Ways({ items, onOpen, large = false }: { items: ContentItem[]; onOpen: (item: ContentItem) => void; large?: boolean }) {
  return (
    <ul className="cx-ways" data-large={large || undefined}>
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" onClick={() => onOpen(item)}>
            {item.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
