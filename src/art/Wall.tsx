/**
 * The wall: the page of the room you are in.
 *
 * The rooms themselves are listed on Home and in the room sheet, so the wall carries nothing but the page.
 * At rest the house is a gallery — see `Gallery`.
 */
import { useRef } from 'react';
import { useApi } from '@/state/ServerContext';
import { useT } from '@/i18n';
import { zoneSleeveCss } from '@/art/cover';
import { PowerGlyph, SpeakerGlyph } from '@/art/glyphs';
import { groupPlace, orderOf, RoomCover, stretchOf, useSliding } from '@/art/houseRow';
import { outsideLine } from '@/art/outside';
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
        const off = room.powerState?.power === 'off';
        const { before, together, pct } = stretchOf(rooms, index, rooms.length);
        return (
          <button
            type="button"
            className="cx-gal-room"
            key={room.id}
            data-room={room.id}
            data-group={groupPlace(lit, before, together)}
            data-current={room.id === currentId || undefined}
            data-quiet={!lit || undefined}
            data-on={(lit && channel.playing) || undefined}
            onClick={() => {
              onSelect(room.id);
              onLeave();
            }}
            style={{ '--together': together, '--before': before } as React.CSSProperties}
          >
            {lit ? (
              <RoomCover channel={channel} cover={zoneSleeveCss(api, music, 640)} className="cx-gal-cov" />
            ) : (
              <span className="cx-gal-cov" aria-hidden="true">
                {off ? <PowerGlyph size={22} /> : <SpeakerGlyph size={22} />}
              </span>
            )}
            <span className="cx-gal-name mono">{room.name}</span>
            {lit && before > 0 ? null : lit ? (
              <>
                <span className="cx-gal-title">{music.track?.title ? mainTitle(music.track.title) : ''}</span>
                <span className="cx-gal-artist">{[music.track?.artist, outsideLine(music)].filter(Boolean).join(' · ')}</span>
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
