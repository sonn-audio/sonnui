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
 * row is the house's as well: the scenes, which are rooms and levels together, what the house
 * played lately, which is every room's history read as one, and what came into it lately.
 *
 * Press a room with something on to stand in it and look at its record; press a quiet one to stand
 * in it. Pull one onto another and they play together — the same gesture and payload the room sheet has.
 *
 * A server without rooms, a music server, has no house to show: this browser is where it plays. The
 * row is then what was played lately, sleeves where the rooms would stand, each with the service it
 * came from, and a press plays it here. Under it only what came in: the scenes are rooms and levels,
 * the tally counts rooms, and played lately is the row already.

 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useApi } from '@/state/ServerContext';
import { locale, useT } from '@/i18n';
import { zoneSleeveCss } from '@/art/cover';
import { artKeyOf } from '@/art/artKey';
import { useLight } from '@/art/PaneLight';
import { isOutside, outsideLine } from '@/art/outside';
import { greeting } from '@/art/Stage';
import { bareAlbum, mainTitle } from '@/lib/title';
import { houseTally, isLit, type HouseRoom } from '@/art/useCur';

/** `Wednesday 11 November` */
function dayLine(now = new Date()): string {
  return now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

export type Shelf = { key: string; title: string; sub?: string; cover: string | undefined; play: () => void }[];

/** Which of the house's lists is open under the rooms; remembered, as a reader leaves it. */
type Lately = 'played' | 'added' | 'foryou';
/** In the order their words stand, which is the order a turn goes. */
const LISTS: Lately[] = ['played', 'added', 'foryou'];
const LATELY_KEY = 'sonn.player.homeLately';

/* How long the list that was open takes to go, while the other one's rows come in after it. */
const LATE_OUT_MS = 200;
/** How long a room takes to its place beside the ones it joined. */
const SLIDE_MS = 640;

function heldLately(): Lately {
  try {
    const held = localStorage.getItem(LATELY_KEY);
    return LISTS.find((which) => which === held) ?? 'played';
  } catch {
    return 'played';
  }
}

export function House({
  rooms,
  currentId,
  scenes,
  lately,
  added,
  onAllAdded,
  forYou = [],
  onAllForYou,
  heldRoom,
  onSelect,
  onOpen,
  onSaveScene,
  roomless = false,
  onMusic,
  onConfigure,
  trouble = false,
}: {
  rooms: HouseRoom[];
  currentId: number | null;
  /** Saved moments: the rooms, what was on, how loud. */
  scenes: Shelf;
  /** What the house played lately, across its rooms, newest first. See `useHouseLately`. */
  lately: (Shelf[number] & { room: string; service?: string })[];
  /** What came into the house lately, newest first, with when. See `useHouseAdded`. */
  added: (Omit<Shelf[number], 'play'> & { when: string; open: () => void })[];
  /** The albums, newest first: the rest of what came in. */
  onAllAdded: () => void;
  /** What the services put forward, from the head of Discover, with what each is. See `useHouseForYou`. */
  forYou?: (Omit<Shelf[number], 'play'> & { what: string; open: () => void })[];
  /** To Discover, where the rest of it stands. */
  onAllForYou?: (() => void) | undefined;
  /** The room a press plays in: the one held, by its name. Undefined when none is. */
  heldRoom?: string | undefined;
  /** Stand in this room. */
  onSelect: (zoneId: number) => void;
  /** Stand in it and look at its record. */
  onOpen: (zoneId: number) => void;
  /** Keep this moment. Absent when nothing is on in the room you stand in. */
  onSaveScene?: (() => void) | undefined;
  /** No rooms on this server: the row is what was played lately, played here. */
  roomless?: boolean;
  /** To the catalogue, from a row with nothing played yet. */
  onMusic?: () => void;
  /** An admin's way to set the rooms up (`Configure`); absent for anyone else. */
  onConfigure?: (() => void) | undefined;
  /** A room of the house cannot play: `configure` carries a mark. */
  trouble?: boolean;
}) {
  const api = useApi();
  const t = useT();
  const [picked, setPicked] = useState<Lately>(heldLately);
  /*
   * A turn between the two lists: the one that was open stays a moment while it goes, sideways away
   * from the word now lit, and the other's rows come in after it from that side, one after another.
   */
  const [leaving, setLeaving] = useState<Lately | null>(null);
  /* Which way the last turn went; none before the first, so Home's own arrival is not a turn. */
  const [dir, setDir] = useState<1 | -1 | null>(null);
  const turning = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(turning.current), []);
  const pick = (which: Lately): void => {
    if (shown && which !== shown) {
      setLeaving(shown);
      setDir(LISTS.indexOf(which) > LISTS.indexOf(shown) ? 1 : -1);
      window.clearTimeout(turning.current);
      turning.current = window.setTimeout(() => setLeaving(null), LATE_OUT_MS);
    }
    setPicked(which);
    try {
      localStorage.setItem(LATELY_KEY, which);
    } catch {
      /* Not remembered, then; it still turns. */
    }
  };
  /* The lists there are — a house without rooms has what it played as its row above, not here —
     and the open one, or the first there is when that one is empty. */
  const lists = LISTS.filter((which) =>
    which === 'played' ? !roomless && lately.length > 0 : which === 'added' ? added.length > 0 : forYou.length > 0,
  );
  const shown: Lately | null = lists.includes(picked) ? picked : (lists[0] ?? null);

  /* The lit stretch under the open word, one for both, so it moves to the word chosen. */
  const words = useRef<HTMLSpanElement>(null);
  const [lit, setLit] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const on = words.current?.querySelector<HTMLElement>('.cx-home-lately-word[data-on]');
    setLit(on ? { x: on.offsetLeft, w: on.offsetWidth } : null);
    /* `t`: in another language the words are another width, so they are measured again. */
  }, [shown, lists.length, t]);

  /* One list's rows: what was played, to play again, or what came in, to open. */
  const rows = (which: Lately): ReactNode =>
    which === 'played'
      ? lately.map((item, index) => (
          <li key={item.key} style={{ '--i': index } as React.CSSProperties}>
            <button
              type="button"
              className="cx-upnext-item"
              onClick={item.play}
              title={heldRoom ? t('house.playIn', { title: item.title, room: heldRoom }) : t('house.play', { title: item.title })}
            >
              <span className="cx-upnext-art" style={{ backgroundImage: item.cover }} aria-hidden="true" />
              <span className="cx-upnext-txt">
                {/* By its name, as the rooms above have it: the edition is not what you look for here. */}
                <span className="cx-upnext-title">{mainTitle(item.title)}</span>
                {item.sub && <i className="cx-upnext-artist">{item.sub}</i>}
              </span>
              <span className="cx-home-late-room mono">{item.room}</span>
            </button>
          </li>
        ))
      : which === 'foryou'
        ? forYou.map((item, index) => (
            <li key={item.key} style={{ '--i': index } as React.CSSProperties}>
              <button type="button" className="cx-upnext-item" onClick={item.open} title={t('house.open', { title: item.title })}>
                <span className="cx-upnext-art" style={{ backgroundImage: item.cover }} aria-hidden="true" />
                <span className="cx-upnext-txt">
                  <span className="cx-upnext-title">{bareAlbum(item.title)}</span>
                  {item.sub && <i className="cx-upnext-artist">{item.sub}</i>}
                </span>
                {item.what && <span className="cx-home-late-room mono">{item.what}</span>}
              </button>
            </li>
          ))
      : added.map((item, index) => (
          <li key={item.key} style={{ '--i': index } as React.CSSProperties}>
            <button type="button" className="cx-upnext-item" onClick={item.open} title={t('house.open', { title: item.title })}>
              <span className="cx-upnext-art" style={{ backgroundImage: item.cover }} aria-hidden="true" />
              <span className="cx-upnext-txt">
                {/* A record by its name, as its own page has it: `- Single` is its shape, not its name. */}
                <span className="cx-upnext-title">{bareAlbum(item.title)}</span>
                {item.sub && <i className="cx-upnext-artist">{item.sub}</i>}
              </span>
              <span className="cx-home-late-room mono">{item.when}</span>
            </button>
          </li>
        ));

  const count = roomless ? lately.length : rooms.length;

  /* Rooms that changed places slide there: a group comes together, and comes apart, in sight. */
  const row = useRef<HTMLDivElement>(null);
  const places = useRef({ order: '', at: new Map<string, { x: number; y: number }>() });
  const order = rooms.map(({ room }) => room.id).join();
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

  /* The light in the house is what plays in it: the room you stand in if it plays, else the first
     that does. Nothing playing, no light. */
  const playing = roomless
    ? undefined
    : (rooms.find((channel) => channel.room.id === currentId && channel.playing && isLit(channel)) ??
      rooms.find((channel) => channel.playing && isLit(channel)));
  const glow = playing ? zoneSleeveCss(api, playing.music, 640) : undefined;
  useLight(playing && glow ? { key: `${playing.music.id}|${artKeyOf(playing.music.track)}`, cover: glow } : null);
  return (
    <div className="cx-home" data-lately={shown !== null || undefined}>
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-home-lbl mono">{dayLine()}</span>
          <h1 className="cx-home-greet">{t('house.greeting', { greeting: greeting() })}</h1>
        </div>
        {/* Where the house's tally stands, and as quiet: what the row is, without rooms. In the head,
            so the row costs no more height than the rooms do and Home stays one screen. */}
        <span className="cx-home-lbl mono" data-dim>
          {!roomless ? houseTally(rooms) : lately.length > 0 ? t('house.roomlessLately') : t('house.roomlessNothing')}
        </span>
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
        onConfigure={onConfigure}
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
          /* Its group, as far as it stands on this row: how many before it and after it. */
          const line = Math.floor(index / across);
          const along = (step: 1 | -1): number => {
            let n = 0;
            for (let i = index + step; rooms[i]?.key === channel.key && Math.floor(i / across) === line; i += step) n += 1;
            return n;
          };
          const before = along(-1);
          const together = before + 1 + along(1);
          /* One line under all of them: each room draws its stretch of it. */
          const pct = lit && music.duration > 0 ? Math.min(100, Math.max(0, (music.position / music.duration) * together - before) * 100) : null;
          return (
            <button
              type="button"
              className="cx-home-room"
              key={room.id}
              data-room={room.id}
              data-joined={(lit && before + 1 < together) || undefined}
              data-current={room.id === currentId || undefined}
              data-on={(lit && channel.playing) || undefined}
              data-quiet={!lit || undefined}
              data-off={(!lit && off) || undefined}
              onClick={() => (lit ? onOpen(room.id) : onSelect(room.id))}
              title={lit ? `${room.name} — ${music.track?.title ?? ''}` : room.name}
              /* What moves to `Configure` and back: the sleeve and the name, by the room. */
              style={{ '--vt-cov': `cx-room-${room.id}`, '--vt-name': `cx-room-name-${room.id}`, '--together': together } as React.CSSProperties}
            >
              {/* A quiet room wears the house's sleeve with its meter laid flat; one that is off, the same, darker. */}
              {lit && isOutside(music) && !music.track?.coverUrl ? (
                <OutsideSleeve name={music.track?.title || music.source?.name || room.name} />
              ) : (
                <span className="cx-home-room-cov" style={cover ? { backgroundImage: cover } : undefined} aria-hidden="true" />
              )}
              <span className="cx-home-room-name mono">
                <span>{room.name}</span>
                {/* How the room is, on the room's own line: a pause is the room's, not the artist's. */}
                {lit && !channel.playing && <b className="cx-home-room-state">{t('house.paused')}</b>}
              </span>
              {lit && before > 0 ? null : lit ? (
                <>
                  <span className="cx-home-room-title">{music.track?.title ? mainTitle(music.track.title) : ''}</span>
                  <span className="cx-home-room-artist">{[music.track?.artist, outsideLine(music)].filter(Boolean).join(' · ')}</span>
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
       * What the house played lately, and what came into it.
       *
       * The one thing Home has that no room's page has: the rooms' histories as one. A press plays
       * it in the room that is held, which the head of the list names, because a list of the whole
       * house does not say by itself where a press will be heard.
       *
       * Beside it, in the same place, what the house took in: the collection's newest records, each
       * with when; and what the services put forward, the head of Discover, each with what it is.
       * Lists under words rather than blocks, so Home stays one screen at every height — the house
       * is an overview, and an overview that scrolls is a page.
       */}
      {shown && (
        <section className="cx-home-sec cx-home-lately">
          <div className="cx-home-sec-head">
            {lists.length > 1 ? (
              <span className="cx-home-lately-words" ref={words}>
                <span className="cx-home-lbl mono">{t('house.lately')}</span>
                {lists.map((which) => (
                  <button
                    type="button"
                    key={which}
                    className="cx-home-lbl mono cx-home-lately-word"
                    data-on={shown === which || undefined}
                    aria-pressed={shown === which}
                    onClick={() => pick(which)}
                  >
                    {t(`house.word.${which}`)}
                  </button>
                ))}
                {lit && (
                  <i
                    className="cx-home-lately-lit"
                    aria-hidden="true"
                    style={{ '--x': `${lit.x}px`, '--w': `${lit.w}px` } as React.CSSProperties}
                  />
                )}
              </span>
            ) : (
              <span className="cx-home-lbl mono">{t(`house.alone.${shown}`)}</span>
            )}
            {shown !== 'played' ? (
              (shown === 'added' || onAllForYou) && (
                <button type="button" className="cx-home-lbl mono" data-act onClick={shown === 'added' ? onAllAdded : onAllForYou}>
                  {t('house.all')}
                </button>
              )
            ) : (
              heldRoom && (
                <span className="cx-home-lbl mono" data-dim>
                  {t('house.playsIn', { room: heldRoom })}
                </span>
              )
            )}
          </div>
          <div className="cx-home-late-turn" style={{ '--dir': dir ?? 1 } as React.CSSProperties}>
            {leaving && leaving !== shown && (
              <ol className="cx-home-late-list" data-leaving aria-hidden="true">
                {rows(leaving)}
              </ol>
            )}
            <ol className="cx-home-late-list" key={shown} data-turned={dir ? '' : undefined}>
              {rows(shown)}
            </ol>
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * The sleeve of a source that has none, a television on the speaker's own input: its name, set as
 * large as the sleeve takes its longest word.
 */
function OutsideSleeve({ name }: { name: string }) {
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length), 1);
  return (
    <span className="cx-home-room-cov cx-home-room-own" aria-hidden="true">
      <span style={{ fontSize: `${Math.min(27, 160 / longest)}cqi` }}>{name}</span>
    </span>
  );
}

/**
 * The house's row: every room the same width, under its name and an admin's way to set them up.
 *
 * How many stand side by side: all of them, while each keeps a width worth a sleeve (`--least`). A
 * house with more rooms than the window has width for goes on to a second row, and then the rows are
 * made even: seven rooms that fit six across stand four and three, not six and one left over.
 * Measured, because it is the page's width that decides and not the window's.
 */
export function RoomsRow({
  count,
  label,
  onConfigure,
  trouble = false,
  row: house,
  children,
}: {
  count: number;
  /** The row's name over it; none, no head. */
  label?: string | undefined;
  /** An admin's way to set the rooms up (`Configure`). */
  onConfigure?: (() => void) | undefined;
  /** A room cannot play: `configure` carries a mark. */
  trouble?: boolean;
  row: RefObject<HTMLDivElement>;
  /** Told how many stand side by side. */
  children: (across: number) => ReactNode;
}) {
  const t = useT();
  const [across, setAcross] = useState(count);
  useLayoutEffect(() => {
    const row = house.current;
    /* The page decides, not the rooms' own frame, whose width follows from how many stand across. */
    const page = row?.closest<HTMLElement>('.cx-home');
    if (!row || !page || count === 0) {
      return undefined;
    }
    const fit = (): void => {
      const own = getComputedStyle(row);
      const around = getComputedStyle(page);
      const gap = parseFloat(own.columnGap) || 0;
      const least = parseFloat(own.getPropertyValue('--least')) || 1;
      const width = page.clientWidth - parseFloat(around.paddingLeft) - parseFloat(around.paddingRight);
      const fits = Math.max(1, Math.floor((width + gap) / (least + gap)));
      setAcross(Math.ceil(count / Math.ceil(count / fits)));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(page);
    return () => watch.disconnect();
  }, [count, house]);

  const side = Math.min(across, count) || 1;
  return (
    <div className="cx-home-rooms" style={{ '--across': side } as React.CSSProperties}>
      {label && (
        <div className="cx-home-sec-head cx-home-rooms-head">
          <span className="cx-home-lbl mono">{label}</span>
          {onConfigure && (
            <button type="button" className="cx-home-lbl mono" data-act data-trouble={trouble || undefined} onClick={() => onConfigure()}>
              {t('house.configure')}
            </button>
          )}
        </div>
      )}
      <div className="cx-home-house" ref={house}>
        {children(side)}
      </div>
    </div>
  );
}
