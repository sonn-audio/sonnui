/**
 * The wall: the page of the room you are in.
 *
 * The rooms themselves are listed on Home and in the room sheet, so the wall carries nothing but the page.
 * At rest the house is a gallery — see `Gallery`.
 */
import { useRef } from 'react';
import { useApi } from '@/state/ServerContext';
import { useT } from '@/i18n';
import { lightOf, zoneSleeveCss } from '@/art/cover';
import { groupPlace, orderOf, RoomCover, RoomLine, RoomName, stretchOf, useSliding } from '@/art/houseRow';
import { mainTitle } from '@/lib/title';
import { isLit, type HouseRoom } from '@/art/useCur';

export function Wall({ children }: { children: React.ReactNode }) {
  return (
    <div className="cx-wall">
      <div className="cx-wall-room">{children}</div>
    </div>
  );
}

/**
 * The house at rest: every room the same width, each showing what is on in it.
 *
 * This is the gallery — the picture a panel in a hallway shows when nobody is touching it, where the
 * useful question is not *what is this* but *what is the house doing*. It reads as Home's row does:
 * what sounds is lit, a paused room is dimmed, a quiet one shows its name on the dark, and rooms that
 * play together stand over one record and one line. Pressing a room stands you in it and wakes the
 * screen.
 */
export function Gallery({
  rooms,
  currentId,
  onSelect,
  onLeave,
}: {
  rooms: HouseRoom[];
  currentId: number | null;
  onSelect: (zoneId: number) => void;
  onLeave: () => void;
}) {
  const api = useApi();
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  useSliding(row, orderOf(rooms));
  return (
    <div
      className="cx-gallery"
      ref={row}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button') === null) {
          onLeave();
        }
      }}
    >
      {rooms.map((channel, index) => {
        const { music, room } = channel;
        const lit = isLit(channel);
        const cover = lit ? zoneSleeveCss(api, music, 640) : undefined;
        const off = room.powerState?.power === 'off';
        const { before, together, pct } = stretchOf(rooms, index, rooms.length);
        const place = groupPlace(lit, before, together);
        return (
          <button
            type="button"
            className="cx-gal-room"
            key={room.id}
            data-room={room.id}
            data-group={place}
            aria-label={place && room.name}
            data-current={room.id === currentId || undefined}
            data-quiet={!lit || undefined}
            data-on={(lit && channel.playing) || undefined}
            onClick={() => {
              onSelect(room.id);
              onLeave();
            }}
            style={{ '--together': together, '--before': before, '--art': cover, '--light': lightOf(music) } as React.CSSProperties}
          >
            {lit ? (
              <RoomCover channel={channel} cover={cover} className="cx-gal-cov" />
            ) : (
              <span className="cx-gal-cov" aria-hidden="true" />
            )}
            {(place === undefined || place === 'first') && (
              <RoomName
                channel={channel}
                together={place ? rooms.slice(index, index + together) : [channel]}
                currentId={currentId}
                className="cx-gal-name"
              />
            )}
            {lit && before > 0 ? null : lit ? (
              <>
                <span className="cx-gal-title">{music.track?.title ? mainTitle(music.track.title) : ''}</span>
                <RoomLine channel={channel} className="cx-gal-artist" />
              </>
            ) : (
              <span className="cx-gal-artist">{off ? t('wall.off') : t('wall.quiet')}</span>
            )}
            <span className="cx-gal-prog" aria-hidden="true">
              {pct !== null && <i style={{ width: `${pct}%` }} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
