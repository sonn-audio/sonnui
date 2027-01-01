/**
 * Home: the house.
 *
 * One row, every room the same width, in the house's own order. A room keeps its place whether it
 * plays or not, so the row is the house and not a list of what happens to be on: one that sounds is
 * lit, a paused one is dimmed, and one with nothing on is a dark pane. Under a sleeve the room's
 * name, what is on, and a hairline of how far along.
 *
 * Rooms that play together stand side by side, each with its own sleeve and name, over what they
 * have in common said once: the record, and one line that runs under all of them. A room that joins
 * or leaves slides to its place.
 *
 * Nothing on this page belongs to one room. What a room played lately and what it keeps are on its
 * own page, the record (`Stage`); the way to the catalogue is the frame's. What is left under the
 * row is the house's as well: the scenes, which are rooms and levels together, and what the house
 * would want to hear now, read off what it listened to, each with why.
 *
 * Press a room with something on to stand in it and look at its record; press a quiet one to stand
 * in it. Pull one onto another and they play together — the same gesture and payload the room sheet has.
 *
 * A server without rooms, a music server, has no house to show: this browser is where it plays. The
 * row is then what was played lately, sleeves where the rooms would stand, each with the service it
 * came from, and a press plays it here. The scenes are rooms and levels and the tally counts rooms, so
 * neither is there.

 */
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useApi } from '@/state/ServerContext';
import { locale, useT } from '@/i18n';
import { RoomsFrom } from '@/art/RoomsFrom';
import { lightOf, zoneSleeveCss } from '@/art/cover';
import { artKeyOf } from '@/art/artKey';
import { useLight } from '@/art/PaneLight';
import { groupPlace, orderOf, RoomCover, RoomLine, RoomMore, RoomName, stretchOf, useSliding } from '@/art/houseRow';
import { greeting, partOfDay } from '@/art/Stage';
import { UnheardLines } from '@/art/Unheard';
import { mainTitle } from '@/lib/title';
import { houseTally, isLit, type HouseRoom } from '@/art/useCur';

/** `Wednesday 11 November` */
function dayLine(now = new Date()): string {
  return now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

export type Shelf = { key: string; title: string; sub?: string; cover: string | undefined; play: () => void }[];

export function House({
  rooms,
  currentId,
  scenes,
  lately,
  forNow,
  heldRoom,
  onOpen,
  onSaveScene,
  roomless = false,
  onMusic,
  onConfigure,
  onFavourites,
  trouble = false,
}: {
  rooms: HouseRoom[];
  currentId: number | null;
  /** Saved moments: the rooms, what was on, how loud. */
  scenes: Shelf;
  /** What the house played lately, across its rooms, newest first. See `useHouseLately`. */
  lately: (Shelf[number] & { room: string; service?: string })[];
  /** What the house would want to hear now, each with why. See `useForNow`. */
  forNow: (Shelf[number] & { why: string })[];
  /** The room a press plays in: the one held, by its name. Undefined when none is. */
  heldRoom?: string | undefined;
  /** Stand in it, on its own page: its record, or a quiet room's ways to start one. */
  onOpen: (zoneId: number) => void;
  /** Keep this moment. Absent when nothing is on in the room you stand in. */
  onSaveScene?: (() => void) | undefined;
  /** No rooms on this server: the row is what was played lately, played here. */
  roomless?: boolean;
  /** To the catalogue, from a row with nothing played yet. */
  onMusic?: () => void;
  /** An admin's way to set the rooms up (`Configure`); absent for anyone else. */
  onConfigure?: (() => void) | undefined;
  /** To what every room keeps (`Favourites`). */
  onFavourites?: (() => void) | undefined;
  /** A room of the house cannot play: `configure` carries a mark. */
  trouble?: boolean;
}) {
  const api = useApi();
  const t = useT();
  const count = roomless ? lately.length : rooms.length;

  const row = useRef<HTMLDivElement>(null);
  useSliding(row, orderOf(rooms));

  /* The light in the house is what plays in it: the room you stand in if it plays, else the first
     that does. Nothing playing, no light, and none from a sleeve without colour. */
  const playing = roomless
    ? undefined
    : (rooms.find((channel) => channel.room.id === currentId && channel.playing && isLit(channel)) ??
      rooms.find((channel) => channel.playing && isLit(channel)));
  const glow = playing ? zoneSleeveCss(api, playing.music, 640) : undefined;
  useLight(playing && glow && lightOf(playing.music) > 0.3 ? { key: `${playing.music.id}|${artKeyOf(playing.music.track)}`, cover: glow } : null);
  return (
    <div className="cx-home" data-lately={forNow.length > 0 || undefined}>
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-home-lbl mono">{dayLine()}</span>
          <h1 className="cx-home-greet">{t('house.greeting', { greeting: greeting() })}</h1>
        </div>
        {/* Where the house's tally stands, and as quiet: what the row is, without rooms. In the head,
            so the row costs no more height than the rooms do and Home stays one screen. */}
        <div className="cx-home-head-far">
          <UnheardLines zone={rooms.find(({ room }) => room.id === currentId)?.room ?? null} />
          <span className="cx-home-lbl mono" data-dim>
            {!roomless ? houseTally(rooms) : lately.length > 0 ? t('house.roomlessLately') : t('house.roomlessNothing')}
          </span>
        </div>
      </header>

      {roomless && lately.length === 0 ? (
        <p className="cx-home-empty">
          {t.rich('house.empty', {
            music: (
              <button type="button" onClick={onMusic}>
                {t('house.music')}
              </button>
            ),
          })}
        </p>
      ) : (
      <RoomsRow
        count={count}
        label={!roomless ? t('house.rooms') : onConfigure ? t('house.noRoomsLately') : undefined}
        mark={!roomless && <RoomsFrom />}
        onConfigure={onConfigure}
        onFavourites={!roomless ? onFavourites : undefined}
        trouble={trouble}
        row={row}
      >
        {(across) => roomless ?
          lately.map((item) => (
            <button type="button" className="cx-home-room" key={item.key} onClick={item.play} title={t('house.play', { title: item.title })}>
              <span className="cx-home-room-cov" style={item.cover ? { backgroundImage: item.cover } : undefined} aria-hidden="true" />
              <span className="cx-home-room-name mono">
                <span>{item.service || t('house.library')}</span>
              </span>
              <span className="cx-home-room-title">{item.title}</span>
              {item.sub && <span className="cx-home-room-artist">{item.sub}</span>}
            </button>
          )) : rooms.map((channel, index) => {
          const { music, room } = channel;
          const lit = isLit(channel);
          const cover = lit ? zoneSleeveCss(api, music, 640) : undefined;
          const off = room.powerState?.power === 'off';
          const { before, together, pct } = stretchOf(rooms, index, across);
          const place = groupPlace(lit, before, together);
          return (
            <button
              type="button"
              className="cx-home-room"
              key={room.id}
              data-room={room.id}
              data-group={place}
              aria-label={place && room.name}
              data-current={room.id === currentId || undefined}
              data-on={(lit && channel.playing) || undefined}
              data-quiet={!lit || undefined}
              data-off={(lit && !channel.playing && off) || undefined}
              onClick={() => onOpen(room.id)}
              title={lit ? `${room.name} — ${music.track?.title ?? ''}` : room.name}
              /* What moves to `Configure` and back: the sleeve and the name, by the room. */
              style={{ '--vt-cov': `cx-room-${room.id}`, '--vt-name': `cx-room-name-${room.id}`, '--art': cover, '--light': lightOf(music), '--together': together, '--before': before } as React.CSSProperties}
            >
              <RoomCover channel={channel} cover={cover} className="cx-home-room-cov" />
              {(place === undefined || place === 'first') && (
                <RoomName
                  channel={channel}
                  together={place ? rooms.slice(index, index + together) : [channel]}
                  currentId={currentId}
                  className="cx-home-room-name"
                />
              )}
              {lit && before > 0 ? null : lit ? (
                <>
                  <span className="cx-home-room-title">{music.track?.title ? mainTitle(music.track.title) : ''}</span>
                  <RoomLine channel={channel} className="cx-home-room-artist" album />
                </>
              ) : (
                /* Nothing on: what the room is, in the place a record's name stands, so every room reads alike. */
                <span className="cx-home-room-title" data-idle>
                  {off ? t('house.off') : t('house.quiet')}
                </span>
              )}
              {/* Every room stands on the line, so the row ends on one; only a record fills it. */}
              <span className="cx-home-room-prog" aria-hidden="true">
                {pct !== null && <i style={{ width: `${pct}%` }} />}
              </span>
              <RoomMore channel={channel} said={before > 0} />
            </button>
          );
        })}
      </RoomsRow>
      )}

      {!roomless && scenes.length > 0 && (
        <section className="cx-home-sec">
          <div className="cx-home-sec-head">
            <span className="cx-home-lbl mono">{t('house.scenes')}</span>
            {onSaveScene && (
              <button type="button" className="cx-home-lbl mono" data-act onClick={onSaveScene}>
                {t('house.saveMoment')}
              </button>
            )}
          </div>
          <div className="cx-home-scenes">
            {scenes.map((item) => (
              <button type="button" className="cx-home-scene" key={item.key} onClick={item.play}>
                {item.title}
                {item.sub && <em>{item.sub}</em>}
              </button>
            ))}
          </div>
        </section>
      )}

      {/*
       * What the house would want to hear now: the one part of Home that knows the house. Each says
       * why it is there, over its name as a room stands over its record, and a press plays it in the
       * room that is held, which the head names. One row of them and no lists to choose from: what
       * came in and what the services put forward are Music's, and here only when they fit.
       */}
      {forNow.length > 0 && (
        <section className="cx-home-sec cx-home-lately">
          <div className="cx-home-sec-head">
            <span className="cx-home-lbl mono">{t(`forNow.for.${partOfDay()}`)}</span>
            {heldRoom && (
              <span className="cx-home-lbl mono" data-dim>
                {t('house.playsIn', { room: heldRoom })}
              </span>
            )}
          </div>
          <ForNowRows items={forNow} heldRoom={heldRoom} />
        </section>
      )}
    </div>
  );
}

/** What Home puts forward, as rows: on a desk and on a phone. */
export function ForNowRows({ items, heldRoom }: { items: (Shelf[number] & { why: string })[]; heldRoom?: string | undefined }) {
  const t = useT();
  return (
    <ol className="cx-home-late-list">
      {items.map((item) => (
        <li key={item.key}>
          <button
            type="button"
            className="cx-upnext-item"
            onClick={item.play}
            title={heldRoom ? t('house.playIn', { title: item.title, room: heldRoom }) : t('house.play', { title: item.title })}
          >
            <span className="cx-upnext-art" style={{ backgroundImage: item.cover }} aria-hidden="true" />
            <span className="cx-upnext-txt">
              <span className="cx-home-why mono">{item.why}</span>
              <span className="cx-upnext-title">{item.title}</span>
              {item.sub && <i className="cx-upnext-artist">{item.sub}</i>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The smallest sleeve that still reads as one; under it something else on the page makes way. */
const LEAST_SLEEVE = 96;

/**
 * What makes way, in this order, when the page is too low for a house at its full size: the sleeves
 * shrink first, then lately goes to one line, then it goes, and last the rooms stand as lines, a small
 * sleeve beside its words.
 */
const STEPS = ['', 'line', 'rooms', 'lines'] as const;

/**
 * The house's row: every room the same width, under its name and an admin's way to set them up.
 *
 * How many stand side by side: all of them, while each keeps a width worth a sleeve (`--least`). A
 * house with more rooms than the window has width for goes on to a second row, and then the rows are
 * made even: seven rooms that fit six across stand four and three, not six and one left over.
 * Measured, because it is the page's width that decides and not the window's.
 *
 * And no larger than the page is high: Home is one screen with every room on it, so a sleeve is at
 * most (`--most`) what leaves the rest of the page its place. See `STEPS`.
 */
export function RoomsRow({
  count,
  label,
  mark,
  onConfigure,
  onFavourites,
  trouble = false,
  row: house,
  children,
}: {
  count: number;
  /** The row's name over it; none, no head. */
  label?: string | undefined;
  /** Before the name: where the rooms come from. */
  mark?: ReactNode;
  /** An admin's way to set the rooms up (`Configure`). */
  onConfigure?: (() => void) | undefined;
  /** To what every room keeps (`Favourites`). */
  onFavourites?: (() => void) | undefined;
  /** A room cannot play: `configure` carries a mark. */
  trouble?: boolean;
  row: RefObject<HTMLDivElement>;
  /** Told how many stand side by side. */
  children: (across: number) => ReactNode;
}) {
  const t = useT();
  const [{ across, lines }, setForm] = useState({ across: count, lines: false });
  useLayoutEffect(() => {
    const row = house.current;
    /* The page decides, not the rooms' own frame, whose width follows from how many stand across. */
    const page = row?.closest<HTMLElement>('.cx-home');
    const frame = row?.parentElement;
    if (!row || !page || !frame || count === 0) {
      return undefined;
    }
    /* What the outcome follows from: the page's size and what each part of it takes. */
    const measures = (): string =>
      [page.clientWidth, page.clientHeight, ...Array.from(page.children, (part) => (part as HTMLElement).offsetHeight)].join();
    let settled = '';

    const fit = (): void => {
      if (measures() === settled) {
        return;
      }
      const around = getComputedStyle(page);
      const width = page.clientWidth - parseFloat(around.paddingLeft) - parseFloat(around.paddingRight);
      for (const step of STEPS) {
        page.dataset.fit = step;
        frame.style.removeProperty('--most');
        const own = getComputedStyle(row);
        const gap = parseFloat(own.columnGap) || 0;
        const least = parseFloat(own.getPropertyValue('--least')) || 1;
        const fits = Math.max(1, Math.floor((width + gap) / (least + gap)));
        const lineCount = Math.ceil(count / fits);
        const side = Math.ceil(count / lineCount);
        frame.style.setProperty('--across', String(side));
        const over = page.scrollHeight - page.clientHeight;
        /* Its height: a sleeve in a group is wider than its column, by the space it closes. */
        const sleeve = row.querySelector<HTMLElement>('.cx-home-room-cov')?.offsetHeight ?? 0;
        /* A pixel to spare: what is measured here is rounded, a line's height is not. */
        const most = Math.floor(sleeve - over / lineCount) - 1;
        const last = step === 'lines';
        if (over > 0 && !last && most < Math.min(LEAST_SLEEVE, sleeve)) {
          continue;
        }
        if (over > 0 && !last) {
          frame.style.setProperty('--most', `${most}px`);
        }
        setForm((was) => (was.across === side && was.lines === last ? was : { across: side, lines: last }));
        break;
      }
      settled = measures();
    };

    fit();
    const watch = new ResizeObserver(fit);
    const watchParts = (): void => {
      watch.disconnect();
      watch.observe(page);
      for (const part of page.children) watch.observe(part);
    };
    watchParts();
    /* Lately and the scenes come when their lists have been read. */
    const parts = new MutationObserver(watchParts);
    parts.observe(page, { childList: true });
    return () => {
      watch.disconnect();
      parts.disconnect();
    };
  }, [count, house]);

  const side = Math.min(across, count) || 1;
  return (
    <div className="cx-home-rooms" style={{ '--across': side } as React.CSSProperties}>
      {label && (
        <div className="cx-home-sec-head cx-home-rooms-head">
          <span className="cx-home-lbl mono">
            {mark}
            {label}
          </span>
          <span className="cx-home-acts">
            {onFavourites && (
              <button type="button" className="cx-home-lbl mono" data-act onClick={onFavourites}>
                {t('favourites.door')}
              </button>
            )}
            {onConfigure && (
              <button type="button" className="cx-home-lbl mono" data-act data-trouble={trouble || undefined} onClick={() => onConfigure()}>
                {t('house.configure')}
              </button>
            )}
          </span>
        </div>
      )}
      <div className="cx-home-house" ref={house}>
        {/* As lines no room stands beside its group as one pane, so each says for itself what it plays. */}
        {children(lines ? 1 : side)}
      </div>
    </div>
  );
}
