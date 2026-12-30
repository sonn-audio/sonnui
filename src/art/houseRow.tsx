/**
 * What a row of the house's rooms does wherever it stands: on Home (`House`) and at rest
 * (`Gallery`); the sliding is the room sheet's as well. Rooms that play together stand side by side as one pane, over what they have in common,
 * and a room that changes places slides there.
 */
import { Fragment, useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import type { ApiZoneState } from '@/api/types';
import { useT } from '@/i18n';
import { From } from '@/art/From';
import { SpeakerGlyph } from '@/art/glyphs';
import { isOutside } from '@/art/outside';
import { albumWorthShowing } from '@/art/Stage';
import { useSideLeft } from '@/art/Records';
import { useQueue } from '@/art/useCollections';
import { isLit, lengthOf, type HouseRoom } from '@/art/useCur';
import { bareAlbum, mainTitle } from '@/lib/title';

/** How long a room takes to its place beside the ones it joined. */
const SLIDE_MS = 640;

/** From this much colour on, of 1, a sleeve lights the wall in full. */
const FULL_COLOUR = 0.35;

/**
 * How much light a room's sleeve throws, 0–1: as much as it has colour. One in black and white has
 * none to give, and lit as bright as the others it laid a grey mist over the page. A picture whose
 * colours the server does not know counts as coloured.
 */
export function lightOf({ track }: ApiZoneState): number {
  if (!track?.coverUrl) {
    return 0;
  }
  if (!track.colors) {
    return 1;
  }
  const colour = Math.max(
    ...[track.colors.primary, track.colors.accent].map((rgb) => (Math.max(...rgb) - Math.min(...rgb)) / Math.max(...rgb, 1)),
  );
  return Math.min(1, colour / FULL_COLOUR);
}

/** The order of a row of rooms, for `useSliding`. */
export const orderOf = (rooms: HouseRoom[]): string => rooms.map(({ room }) => room.id).join();

/**
 * Rooms (`[data-room]` in `row`) that changed places slide there: a group comes together, and comes
 * apart, in sight. `order` says when they did; places that move without it follow at once.
 */
export function useSliding(row: RefObject<HTMLElement>, order: string): void {
  const places = useRef({ order: '', at: new Map<string, { x: number; y: number }>() });
  useLayoutEffect(() => {
    const before = places.current;
    const at = new Map<string, { x: number; y: number }>();
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const room of row.current?.querySelectorAll<HTMLElement>('[data-room]') ?? []) {
      const id = room.dataset.room ?? '';
      const now = { x: room.offsetLeft, y: room.offsetTop };
      const was = before.at.get(id);
      at.set(id, now);
      if (was && before.order !== order && !calm && (was.x !== now.x || was.y !== now.y)) {
        room.animate([{ translate: `${was.x - now.x}px ${was.y - now.y}px` }, { translate: '0 0' }], {
          duration: SLIDE_MS,
          easing: getComputedStyle(room).getPropertyValue('--m-ease') || 'ease',
        });
      }
    }
    places.current = { order, at };
  });
}

/**
 * A room's group as far as it stands on the room's own line, with `across` rooms to a line: how many
 * stand before it, how many they are together, and how full its stretch of their one progress line
 * is (0–100, null when there is nothing to measure).
 */
export function stretchOf(rooms: HouseRoom[], index: number, across: number): { before: number; together: number; pct: number | null } {
  const channel = rooms[index];
  if (!channel) {
    return { before: 0, together: 1, pct: null };
  }
  const line = Math.floor(index / across);
  const along = (step: 1 | -1): number => {
    let n = 0;
    for (let i = index + step; rooms[i]?.key === channel.key && Math.floor(i / across) === line; i += step) n += 1;
    return n;
  };
  const before = along(-1);
  const together = before + 1 + along(1);
  const { position } = channel.music;
  const duration = lengthOf(channel.music);
  const pct = isLit(channel) && duration > 0 ? Math.min(100, Math.max(0, (position / duration) * together - before) * 100) : null;
  return { before, together, pct };
}

/**
 * By whom it is, and at the far end who keeps the room's group together, when that is not this
 * house: a group fixed in Loxone, or made in the speakers' own app. One made here says nothing, it
 * is the one you can change.
 */
export function RoomLine({ channel, className, album = false }: { channel: HouseRoom; className: string; /** And what it is from, a step quieter, as on the player. */ album?: boolean }) {
  const t = useT();
  const { music, group } = channel;
  const from = music.track && albumWorthShowing(music.track.title, music.track.album) ? bareAlbum(music.track.album) : '';
  const kept = group?.kind === 'fixed' ? t('house.groupFixed') : group?.kind === 'speaker' ? t('house.groupSpeakers') : null;
  return (
    <span className={className} data-kept={kept ? true : undefined}>
      <span>
        {music.track?.artist}
        {album && from && <i className="cx-room-album">{from}</i>}
      </span>
      {kept && <b className="cx-room-kept mono">{kept}</b>}
    </span>
  );
}

/**
 * Under a room's line, what its record does not say: what comes after it, and how loud the room is. A
 * changer has no queue, but a disc and a song on it; a station has nothing after it. `said`: a room
 * before it in its group says what comes; how loud is each room's own.
 */
export function RoomMore({ channel, said }: { channel: HouseRoom; said: boolean }) {
  const t = useT();
  const { room, music } = channel;
  const lit = isLit(channel);
  const { source } = music;
  const queued = lit && !said && source !== null && source.seekable && source.kind !== 'linein';
  const { queue } = useQueue(queued ? music.id : null, source?.id);
  const next = queued && queue.zoneId === music.id && queue.currentIndex !== null ? queue.items[queue.currentIndex + 1] : undefined;
  const at = source?.changer;
  /* A record has to be turned by hand, also when it is heard in another room. The minutes first: a narrow tile cuts the end. */
  const side = channel.playing ? source?.record?.side : undefined;
  const left = useSideLeft(side);
  /* Switched off with its last record still up. */
  const off = !channel.playing && room.powerState?.power === 'off';
  const word = ((): string => {
    if (!lit) return '';
    if (off) return t('house.off');
    if (said) return '';
    if (at?.disc) return at.track ? t('house.discSong', { disc: at.disc, song: at.track }) : t('house.disc', { disc: at.disc });
    if (side) return [left === 'last' ? t('stage.lastSong') : left !== null && t('stage.minutes', { count: left }), t('stage.side', { side: side.name })].filter(Boolean).join(' · ');
    if (source?.kind === 'radio' && channel.playing) return t('house.live');
    return next ? t('house.next') : '';
  })();
  return (
    <span className="cx-room-more">
      <span className="cx-room-next">
        {word && <b className="mono">{word}</b>}
        {!off && next && mainTitle(next.title)}
      </span>
      {!off && (
        <span className="cx-room-vol mono" aria-label={t('house.volume', { volume: room.volume })}>
          <SpeakerGlyph size={13} />
          {room.volume}
        </span>
      )}
    </span>
  );
}

/**
 * A room by its name, and at the line's end where its music comes from. Rooms that play together are
 * named together, `Kitchen + Study`, on the first one's line, which runs under all of them;
 * `together` is those rooms, from this one on.
 */
export function RoomName({
  channel,
  together,
  currentId,
  className,
}: {
  channel: HouseRoom;
  together: HouseRoom[];
  currentId: number | null;
  className: string;
}) {
  return (
    <span className={`${className} cx-room-name mono`}>
      <span>
        {together.length < 2
          ? channel.room.name
          : together.map(({ room }, index) => (
              <Fragment key={room.id}>
                {index > 0 && <i className="cx-room-plus">+</i>}
                <b
                  className="cx-room-one"
                  data-current={room.id === currentId || undefined}
                  style={{ '--vt-name': `cx-room-name-${room.id}` } as CSSProperties}
                >
                  {room.name}
                </b>
              </Fragment>
            ))}
      </span>
      {isLit(channel) && <From zone={channel.music} />}
    </span>
  );
}

/** Where a room stands in its group's one pane, for the corners and the line; undefined for a room by itself. */
export function groupPlace(lit: boolean, before: number, together: number): 'first' | 'mid' | 'last' | undefined {
  if (!lit || together < 2) {
    return undefined;
  }
  return before === 0 ? 'first' : before + 1 < together ? 'mid' : 'last';
}

/**
 * A room's sleeve. A source that has none, a television on the speaker's own input, wears its name,
 * set as large as the sleeve takes its longest word.
 */
export function RoomCover({ channel, cover, className }: { channel: HouseRoom; cover: string | undefined; className: string }) {
  const { music, room } = channel;
  if (!isLit(channel) || !isOutside(music) || music.track?.coverUrl) {
    return <span className={className} style={cover ? { backgroundImage: cover } : undefined} aria-hidden="true" />;
  }
  const name = music.track?.title || music.source?.name || room.name;
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length), 1);
  return (
    <span className={`${className} cx-home-room-own`} aria-hidden="true">
      <span style={{ fontSize: `${Math.min(27, 160 / longest)}cqi` }}>{name}</span>
    </span>
  );
}
