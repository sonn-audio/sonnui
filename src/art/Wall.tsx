/**
 * The wall: the page of the room you are in.
 *
 * The rooms themselves are listed on Home and in the room sheet, so the wall carries nothing but the page.
 * At rest the house is a gallery — see `Gallery`.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useApi } from '@/state/ServerContext';
import { lightOf, zoneSleeveCss } from '@/art/cover';
import { groupPlace, orderOf, RoomCover, RoomLine, RoomName, useSliding } from '@/art/houseRow';
import { mainTitle } from '@/lib/title';
import { isLit, lengthOf, type HouseRoom } from '@/art/useCur';

export function Wall({ children }: { children: React.ReactNode }) {
  return (
    <div className="cx-wall">
      <div className="cx-wall-room">{children}</div>
    </div>
  );
}

/** Between two sleeves, and between two rows of them. */
const GAP = { part: 0.03, min: 24, max: 56 };
const ROW_GAP = 44;
/** Free at the head of the screen, and where the clock hangs: its width at the right, or its height over everything. */
const HEAD = 52;
const CLOCK = { width: 220, height: 150 };
/** Of a larger group no more than this many stand beside each other. */
const ABREAST = 4;
/** No sleeve is larger than this, nor its title, of which there is room for two lines. */
const LARGEST = 620;
const titleOf = (sleeve: number): number => Math.min(40, Math.max(20, sleeve * 0.088));
/** Under a sleeve: the room, the title on two lines, who made it, how far along. */
const wordsOf = (sleeve: number): number => 88 + 2.4 * titleOf(sleeve);

/** Rooms that stand as one pane. A group too long for a row goes on in a second one (`on`). */
type Pane = { rooms: HouseRoom[]; on: boolean };

function panesOf(rooms: HouseRoom[]): Pane[] {
  const groups: HouseRoom[][] = [];
  for (const room of rooms) {
    const last = groups[groups.length - 1];
    if (last?.[0]?.key === room.key) last.push(room);
    else groups.push([room]);
  }
  return groups.flatMap((group) => {
    const each = Math.ceil(group.length / Math.ceil(group.length / ABREAST));
    return Array.from({ length: Math.ceil(group.length / each) }, (_, at) => ({ rooms: group.slice(at * each, (at + 1) * each), on: at > 0 }));
  });
}

/** How the panes hang: in the house's order, over as many rows as makes the sleeves largest. */
function hang(panes: Pane[], width: number, height: number): { rows: Pane[][]; across: number; gap: number; sleeve: number } {
  const gap = Math.min(GAP.max, Math.max(GAP.min, width * GAP.part));
  const wide = (row: Pane[]): number => row.reduce((sum, pane) => sum + pane.rooms.length, 0);
  const all = wide(panes);
  let best = { rows: [panes], across: Math.max(1, all), gap, sleeve: 0 };
  for (let across = Math.max(1, ...panes.map((pane) => pane.rooms.length)); across <= all; across += 1) {
    const rows: Pane[][] = [];
    for (const pane of panes) {
      const row = rows[rows.length - 1];
      if (row && wide(row) + pane.rooms.length <= across) row.push(pane);
      else rows.push([pane]);
    }
    const fits = (head: number, side: number): number => {
      const top = wide(rows[0] ?? []);
      const tall = (height - head - (rows.length - 1) * ROW_GAP) / rows.length;
      let sleeve = Math.min(LARGEST, (width - (across - 1) * gap) / across, (width - side - (top - 1) * gap) / top);
      while (sleeve > 40 && sleeve + wordsOf(sleeve) > tall) sleeve -= 2;
      return sleeve;
    };
    /* Beside the clock, or under it. */
    const sleeve = Math.floor(Math.max(fits(HEAD, 2 * CLOCK.width), fits(CLOCK.height, 0)));
    if (sleeve > best.sleeve) best = { rows, across, gap, sleeve };
  }
  return best;
}

/**
 * The house at rest: what plays, as large as the screen allows, and the names of the rooms that are quiet.
 *
 * This is the gallery — the picture a panel in a hallway shows when nobody is touching it, where the
 * useful question is not *what is this* but *what is the house doing*. So a room that plays has its
 * sleeve and its title whole, to be read from across the hall, and one that does not is a name at the
 * foot. With nothing playing what the rooms hold hangs there dimmed. Rooms that play together stand
 * over one record and one line, as on Home. Pressing a room stands you in it and wakes the screen.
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
  const wall = useRef<HTMLDivElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const box = space.current;
    if (!box) return undefined;
    const look = (): void => {
      const { clientWidth: width, clientHeight: height } = box;
      setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  const sounds = rooms.some((channel) => isLit(channel) && channel.playing);
  const shown = rooms.filter((channel) => isLit(channel) && (channel.playing || !sounds));
  const still = rooms.filter((channel) => !shown.includes(channel));
  const { rows, across, gap, sleeve } = hang(panesOf(shown), size.width, size.height);
  useSliding(wall, `${orderOf(shown)}|${orderOf(still)}`);

  const pick = (id: number) => (): void => {
    onSelect(id);
    onLeave();
  };
  return (
    <div
      className="cx-gallery"
      ref={wall}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button') === null) {
          onLeave();
        }
      }}
    >
      <div
        className="cx-gal-space"
        ref={space}
        hidden={shown.length === 0}
        style={{ '--gap': `${gap}px`, '--row-gap': `${ROW_GAP}px`, '--sleeve': `${sleeve}px`, '--title': `${titleOf(sleeve)}px`, '--across': across } as CSSProperties}
      >
        <div className="cx-gal-rooms">
          {rows.flatMap((row, line) => {
            const wide = row.reduce((sum, pane) => sum + pane.rooms.length, 0);
            let column = 0;
            return row.flatMap((pane) =>
              pane.rooms.map((channel, before) => {
                const { music, room } = channel;
                const cover = zoneSleeveCss(api, music, 1000);
                const together = pane.rooms.length;
                const place = groupPlace(true, before, together);
                const duration = lengthOf(music);
                const pct = !pane.on && duration > 0 ? Math.min(100, Math.max(0, (music.position / duration) * together - before) * 100) : null;
                column += 1;
                return (
                  <button
                    type="button"
                    className="cx-gal-room"
                    key={room.id}
                    data-room={room.id}
                    data-group={place}
                    data-goes-on={pane.on || undefined}
                    aria-label={before > 0 || pane.on ? room.name : undefined}
                    data-current={room.id === currentId || undefined}
                    data-on={channel.playing || undefined}
                    onClick={pick(room.id)}
                    style={
                      {
                        gridRow: line + 1,
                        gridColumn: column,
                        /* A shorter row hangs in the middle. */
                        left: ((across - wide) / 2) * (sleeve + gap),
                        '--together': together,
                        '--before': before,
                        '--art': cover,
                        '--light': lightOf(music),
                      } as CSSProperties
                    }
                  >
                    <RoomCover channel={channel} cover={cover} className="cx-gal-cov" />
                    {before === 0 && <RoomName channel={channel} together={pane.rooms} currentId={currentId} className="cx-gal-name" />}
                    {before === 0 && !pane.on && (
                      <>
                        <span className="cx-gal-title">{music.track?.title ? mainTitle(music.track.title) : ''}</span>
                        <RoomLine channel={channel} className="cx-gal-artist" />
                      </>
                    )}
                    {!pane.on && (
                      <span className="cx-gal-prog" aria-hidden="true">
                        {pct !== null && <i style={{ width: `${pct}%` }} />}
                      </span>
                    )}
                  </button>
                );
              }),
            );
          })}
        </div>
      </div>
      {still.length > 0 && (
        <div className="cx-gal-still">
          {still.map(({ room }) => (
            <button type="button" key={room.id} className="mono" data-room={room.id} data-current={room.id === currentId || undefined} onClick={pick(room.id)}>
              {room.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
