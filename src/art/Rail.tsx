/**
 * What is coming, what has been and what the room keeps — as lists, for the sheet that holds them.
 *
 * These used to live in a permanent 240px rail down the right of the stage, held at 62% opacity so that
 * a list of ten track titles would not compete with the 90px title beside it. That opacity was the
 * argument for the rail existing at all, and it was the wrong way round: a thing that has to be faded to
 * be tolerable on screen is a thing that should not be on screen. So the column is gone, the stage has
 * its width back, and both lists appear at full contrast in a sheet — reached from the one line the stage
 * kept (`NextUp`), or from the queue tab on a phone.
 *
 * Rows do the things worth doing to a queue entry — play it, remove it, carry it somewhere else in
 * the order. The row and the carrying are shared with the list of what a room keeps (`Kept`).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useApi } from '@/state/ServerContext';
import { useT } from '@/i18n';
import { itemCoverCss } from '@/art/cover';
import { Bars, CloseGlyph, ControlGlyph, EmptyArtGlyph, GripGlyph, PlusGlyph, RepeatGlyph, ShuffleGlyph } from '@/art/glyphs';
import { Timeline } from '@/art/Stage';
import { zoneSleeveCss } from '@/art/cover';
import { called, type Dial } from '@/art/stations';
import { isStill, turntableOf, type Cur } from '@/art/useCur';
import { entryTitleOf, formatTime } from '@/lib/format';
import { SongName } from '@/art/SongName';
import { mainTitle } from '@/lib/title';
import { discOn, DiscsInside, DiscSongs } from '@/art/Changer';
import type { HeldRecord } from '@/art/Collection';
import { recordDoor, RecordEditionEdit, RecordRows, useRecords } from '@/art/Records';
import { LinerNotes } from '@/art/Platter';
import { placeOf, SheetAlbum, usePlayOn, useSongsOf } from '@/art/Around';
import { LocalInputRows, type LocalInputs } from '@/art/LocalInputs';
import type { ContentItem } from '@/api/content';
import type { ApiDisc, ApiFavorite, ApiQueue, ApiRecentItem, ApiRecordAbout, ApiZoneState } from '@/api/types';

/**
 * One row: a mark on the left, two lines, and the actions that appear when you reach for them.
 *
 * The mark is either the entry's own artwork or its position in the running order — see `oneRecord` for
 * which and why. The row that is playing shows three moving bars, over its sleeve or for its number, the only
 * thing in the list that needs to be seen from across a room.
 */
export function Row({
  cover,
  index,
  numbered,
  title,
  song = false,
  sub,
  meta,
  current,
  still = false,
  past,
  onPlay,
  onRemove,
  removeLabel,
  leaving = false,
  qid,
  onGrip,
  dragging = false,
  over,
}: {
  cover: string | undefined;
  /** Position in the running order, 1-based, for a queue that is one record. */
  index?: number;
  numbered?: boolean;
  title: string;
  /** A song: its edition stands small behind its name. A station or a list has its name as it is. */
  song?: boolean;
  sub: string;
  meta?: string;
  current?: boolean;
  /** It is on, and held: its bars stand. */
  still?: boolean;
  past?: boolean;
  onPlay: () => void;
  onRemove?: (() => void) | undefined;
  removeLabel?: string;
  /** On its way out: it fades where it stands before the rows close up. */
  leaving?: boolean;
  /** The entry's id, for a row that can be picked up and put down somewhere else. */
  qid?: string | undefined;
  onGrip?: ((event: React.PointerEvent) => void) | undefined;
  dragging?: boolean;
  /** Another row is being held over this one: it will land on this side of it. */
  over?: Landing | undefined;
}) {
  const t = useT();
  const inner = (
    <>
      <span className="cx-qmark">
        {current && numbered ? (
          <Bars still={still} />
        ) : numbered ? (
          <span className="cx-qnum mono">{index}</span>
        ) : (
          <span className="cx-qcov" style={{ backgroundImage: itemCoverCss(cover) }}>
            {current && <Bars still={still} />}
          </span>
        )}
      </span>
      <span className="cx-qmeta">
        <span className="cx-qtitle">{song ? <SongName title={title} /> : title}</span>
        {sub && <span className="cx-qsub">{sub}</span>}
      </span>
    </>
  );
  return (
    <div
      className="cx-qrow"
      data-current={current || undefined}
      data-past={past || undefined}
      data-numbered={numbered || undefined}
      data-qid={qid}
      data-dragging={dragging || undefined}
      data-over={over}
      data-leaving={leaving || undefined}
    >
      <button type="button" className="cx-qmain" onClick={onPlay}>
        {inner}
      </button>
      {meta && <span className="cx-qdur mono">{meta}</span>}
      {onRemove && (
        <button type="button" className="cx-qrm" onClick={onRemove} aria-label={removeLabel ?? t('rail.removeFromQueue')}>
          <CloseGlyph size={13} />
        </button>
      )}
      {onGrip && (
        <span className="cx-qgrip" onPointerDown={onGrip} role="presentation" title={t('rail.dragToReorder')}>
          <GripGlyph size={16} />
        </span>
      )}
    </div>
  );
}

/** Which side of a row the one being carried will land on. */
export type Landing = 'before' | 'after';

/**
 * Pick a row up, carry it, put it down.
 *
 * The row follows the pointer by a translate; the row under the pointer is marked as where it
 * will land; on release the caller is told which row was let go over which. Rows say who they are
 * with `data-qid` (`Row`'s `qid`). What the move means is the list's own business: the queue asks
 * the server and waits, the favourites send the new order.
 */
export function useRowDrag(onDrop: (id: string, target: string) => void): {
  dragId: string | null;
  /** Where the held row would land if it were let go now, for the row with this id. */
  landing: (id: string) => Landing | undefined;
  grip: (id: string) => (event: React.PointerEvent) => void;
} {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; side: Landing } | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const grip = (id: string) => (event: React.PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    event.preventDefault();
    const row = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-qid]');
    if (!row) {
      return;
    }
    const startX = event.clientX;
    const startY = event.clientY;
    /* Sideways only where there is a second column to carry it to. */
    const two = row.closest('[data-two]') !== null;
    setDragId(id);
    const under = (x: number, y: number): HTMLElement | null => {
      const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-qid]');
      // Of its own list: two rooms' favourites stand side by side, each counting its rows from one.
      return hit && hit.dataset.qid !== id && hit.closest('ol') === row.closest('ol') ? hit : null;
    };
    const move = (moved: PointerEvent): void => {
      row.style.translate = `${two ? moved.clientX - startX : 0}px ${moved.clientY - startY}px`;
      const hit = under(moved.clientX, moved.clientY);
      // Carried down it lands under the row it is over, carried up it lands above it.
      const below = hit !== null && (row.compareDocumentPosition(hit) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      setOver((was) => {
        const next = hit ? { id: hit.dataset.qid!, side: below ? ('after' as const) : ('before' as const) } : null;
        return was?.id === next?.id && was?.side === next?.side ? was : next;
      });
    };
    const up = (upEvent: PointerEvent): void => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      row.style.translate = '';
      const target = under(upEvent.clientX, upEvent.clientY)?.dataset.qid;
      setDragId(null);
      setOver(null);
      if (target) {
        drop.current(id, target);
      }
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  };
  return { dragId, landing: (rowId) => (over?.id === rowId ? over.side : undefined), grip };
}

/**
 * Is this queue one record, or a pile of things?
 *
 * A queue built by pressing play on an album is fourteen entries with the same sleeve, and drawing that
 * sleeve fourteen times down the left edge is fourteen copies of one fact — a wall of identical thumbnails
 * that carries no information and looks like a rendering bug. A run of one record wants what the back of a
 * sleeve has: numbers. A queue you have assembled by hand is the opposite case, where the artwork is the
 * fastest way to find the thing you added twenty minutes ago.
 *
 * Judged on the album name, falling back to the artwork url — a provider that leaves `album` empty on
 * queue entries still sends one cover for all of them.
 */
export function oneRecord(items: ApiQueue['items']): boolean {
  if (items.length < 3) {
    return false;
  }
  const key = (item: ApiQueue['items'][number]): string => item.album || item.coverUrl || '';
  const first = key(items[0]!);
  return first !== '' && items.every((item) => key(item) === first);
}

/** What the room's sheet can show under the record that is on. */
export type RoomTab = 'stations' | 'next' | 'disc' | 'changer' | 'record' | 'story' | 'records' | 'earlier' | 'kept' | 'inputs';

/** What a phone has in this sheet and a desk on its page: what was written about the record or the CD, and the inputs of the room's own speaker. */
export interface RoomMore {
  story: ApiRecordAbout | null;
  local: LocalInputs;
}

/** On a station, which has the others beside it. */
const onRadio = (cur: Cur): boolean => cur.hasTrack && cur.music?.source?.kind === 'radio';

/** Which of them this room has something to show for, in the order they stand. */
export function roomTabs(cur: Cur, earlier: boolean, discs: ApiDisc[], more?: RoomMore): RoomTab[] {
  const tabs: RoomTab[] = [];
  if (discOn(cur, discs)) {
    tabs.push('disc');
  }
  if (cur.hasTrack && cur.music?.source?.changer) {
    tabs.push('changer');
    if (more?.story) {
      tabs.push('story');
    }
  }
  // What lies on a turntable, once it was recognized, and what lay on it before.
  const turntable = turntableOf(cur);
  if (turntable) {
    if (turntable.id) {
      tabs.push('record');
      if (more?.story) {
        tabs.push('story');
      }
    }
    tabs.push('records');
  }
  if (onRadio(cur)) {
    tabs.push('stations');
  }
  // A stream has no running order: nothing follows it, so there is nothing to choose there.
  if (!cur.isLive) {
    tabs.push('next');
  }
  if (earlier) {
    tabs.push('earlier');
  }
  tabs.push('kept');
  if (more && more.local.inputs.length > 0) {
    tabs.push('inputs');
  }
  return tabs;
}

/** The list that is up: the one asked for, or the first the room has when it has nothing for that. */
export function roomTabShown(cur: Cur, earlier: boolean, tab: RoomTab, discs: ApiDisc[], more?: RoomMore): RoomTab {
  const tabs = roomTabs(cur, earlier, discs, more);
  return tabs.includes(tab) ? tab : tabs[0]!;
}

/** The tab a room's sheet opens on when nobody asked for one: what follows, what lies in its changer, or what it keeps. */
export function roomTabFor(cur: Cur): RoomTab {
  if (cur.hasTrack && cur.music?.source?.changer) {
    return 'changer';
  }
  const turntable = turntableOf(cur);
  if (turntable) {
    return turntable.id ? 'record' : 'records';
  }
  if (onRadio(cur)) {
    return 'stations';
  }
  return cur.hasTrack && !cur.isLive ? 'next' : 'kept';
}

/**
 * The three words over the list, and the one lit stretch under the word that is on.
 *
 * One stretch for all of them, so it moves to the word that was pressed instead of going out under
 * one and on under another: the top line's own way of saying where you are, a size smaller.
 */
function Tabs({
  tabs,
  at,
  onTab,
  collection = false,
  children,
}: {
  tabs: RoomTab[];
  at: RoomTab;
  onTab: (tab: RoomTab) => void;
  /** Nothing lies on the turntable: its records are all there is. */
  collection?: boolean | undefined;
  /** What can be done to the list that is showing, at the far end of the line. */
  children?: React.ReactNode;
}) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState<{ x: number; w: number } | null>(null);
  const index = tabs.indexOf(at);
  /* More words than a phone is wide: the line is pushed along, and the one that is on comes into sight. */
  useLayoutEffect(() => {
    const line = row.current;
    const word = line?.querySelectorAll<HTMLElement>('.cx-qtab')[index];
    if (line && word && line.scrollWidth > line.clientWidth) {
      line.scrollTo({ left: word.offsetLeft - (line.clientWidth - word.offsetWidth) / 2 });
    }
  }, [index]);
  useLayoutEffect(() => {
    const line = row.current;
    if (!line) {
      return undefined;
    }
    const measure = (): void => {
      const word = line.querySelectorAll<HTMLElement>('.cx-qtab')[index];
      // A sheet that is put away has no width yet; it is measured again when it has.
      if (word && word.offsetWidth > 0) {
        const next = { x: word.offsetLeft, w: word.offsetWidth };
        setLit((now) => (now && now.x === next.x && now.w === next.w ? now : next));
      }
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(line);
    return () => watch.disconnect();
    /* `t`: in another language the words are another width, so they are measured again. */
  }, [index, tabs.length, collection, t]);

  return (
    <div className="cx-qtabs" role="tablist" ref={row}>
      {tabs.map((tab) => (
        <button
          type="button"
          role="tab"
          className="cx-qtab mono"
          key={tab}
          aria-selected={tab === at}
          data-on={tab === at || undefined}
          onClick={() => onTab(tab)}
        >
          {t(tab === 'records' && collection ? 'rail.collection' : `rail.tabs.${tab}`)}
        </button>
      ))}
      <span className="cx-qtabs-acts">{children}</span>
      {lit && (
        <i className="cx-qtabs-lit" aria-hidden="true" style={{ '--x': `${lit.x}px`, '--w': lit.w } as React.CSSProperties} />
      )}
    </div>
  );
}

/**
 * The room's sheet: what is on, and under it one of three lists — what follows, what was, what the
 * room keeps.
 *
 * The record that is on is not an item in a list: it stands at the top with its own play button and
 * timeline, whichever list is showing. Under it the three lists are tabs, because they are three
 * answers to one question (what shall this room play) and a phone has the height for one of them.
 * The sheet opens on the one that fits the room at that moment — see `roomTabFor`.
 *
 * `up next` carries the two things done to a queue at the end of its line (shuffle, clear), with the
 * tracks already played folded away under it; on a phone they have a line of their own, with repeat. `earlier` is what this room played before. `favourites`
 * is what it keeps, and the one place that list is put in order and thinned out — see `Kept`.
 *
 * This is the room's page on a phone, and the same sheet on a desk.
 */
export function RoomSheet({
  phone,
  zone,
  cur,
  discs,
  queue,
  recents,
  earlierHeld = false,
  dial,
  kept,
  tab,
  onTab,
  onBrowse,
  onOpenRecord,
  album = null,
  more,
  favorites = [],
  onFavorites,
}: {
  /** On a phone what is done to the list has a line of its own, with repeat: the player has neither. */
  phone: boolean;
  zone: ApiZoneState;
  cur: Cur;
  /** What is known to be in the changer that plays. */
  discs: ApiDisc[];
  queue: ApiQueue;
  recents: ApiRecentItem[];
  /** What the room played earlier was just cleared and can still be taken back: its tab stays. */
  earlierHeld?: boolean;
  /** The stations beside the one that is on. */
  dial?: Dial | undefined;
  /** The room's favourites as a list, with the editing of them: `KeptList`. */
  kept: React.ReactNode;
  /** The list that was asked for; one the room has nothing for gives way to the first it has. */
  tab: RoomTab;
  onTab: (tab: RoomTab) => void;
  /** The way to the catalogue, from an empty queue. */
  onBrowse: () => void;
  onOpenRecord: (held: HeldRecord) => void;
  /** On a phone: the album of the song that is on, for when it is there by itself. */
  album?: ContentItem | null;
  more?: RoomMore | undefined;
  favorites?: ApiFavorite[];
  onFavorites?: () => void;
}) {
  const api = useApi();
  const t = useT();
  const at = queue.currentIndex ?? -1;
  const ahead = at >= 0 ? queue.items.slice(at + 1) : queue.items;
  const numbered = oneRecord(queue.items);
  const lead = cur.music ?? zone;
  const toggle = (): void => {
    void (cur.isPlaying ? api.pause(zone.id) : api.play(zone.id));
  };

  const aheadRef = useRef(ahead);
  aheadRef.current = ahead;
  /* `queueMove` is the contract's own verb — nothing here reorders locally, the next queue event
     does, which is why the row snaps back and then moves rather than moving twice. */
  const { dragId, landing, grip } = useRowDrag((id, target) => {
    const list = aheadRef.current;
    const from = list.findIndex((item) => item.id === id);
    const to = list.findIndex((item) => item.id === target);
    if (from < 0 || to < 0) {
      return;
    }
    // Dragged down: land *after* the row under the pointer, i.e. before the one below it.
    const before = to > from ? list[to + 1]?.id : target;
    void api.queueMove(zone.id, id, before);
  });

  const tabs = roomTabs(cur, recents.length > 0 || earlierHeld, discs, more);
  const shown = roomTabShown(cur, recents.length > 0 || earlierHeld, tab, discs, more);
  /* One song by itself: the album it is from stands where nothing follows. */
  const albumSongs = useSongsOf(cur.hasTrack && !cur.isLive && queue.items.length <= 1 ? album : null);
  const albumAt = placeOf(albumSongs, cur.title);
  const { following, playOn } = usePlayOn(lead.id, albumSongs, albumAt);
  const disc = discOn(cur, discs);
  const changer = lead.source?.changer;
  const turntable = turntableOf(cur);
  const records = useRecords(api, turntable ? lead : null);
  const record = turntable && records.find((one) => one.id === turntable.id);

  return (
    <div className="cx-qsheet">
      {cur.hasTrack && (
        <div className="cx-qnow">
          <span className="cx-qnow-cov" style={{ backgroundImage: itemCoverCss(cur.ahead) ?? zoneSleeveCss(api, cur.music, 160) }} />
          <span className="cx-qnow-txt">
            {!isStill(cur) && <span className="cx-qnow-lbl mono">{t('rail.nowPlaying')}</span>}
            <span className="cx-qnow-title">{mainTitle(cur.title)}</span>
            {cur.artist && <span className="cx-qnow-sub">{cur.artist}</span>}
          </span>
          <button type="button" className="cx-qnow-ring" aria-label={cur.isPlaying ? t('rail.pause') : t('rail.play')} onClick={toggle}>
            <ControlGlyph kind={cur.isPlaying ? 'pause' : 'play'} />
          </button>
          {cur.showBar && (
            <span className="cx-qnow-bar">
              <Timeline cur={cur} />
            </span>
          )}
        </div>
      )}

      <Tabs tabs={tabs} at={shown} onTab={onTab} collection={turntable?.silent}>
        {!phone && shown === 'next' && ahead.length > 0 && (
          <>
            {cur.can.shuffle && (
              <button
                type="button"
                className="cx-qsec-act mono"
                data-on={cur.shuffle || undefined}
                onClick={() => void api.setShuffle(zone.id, !cur.shuffle)}
              >
                {t('rail.shuffle')}
              </button>
            )}
            <button type="button" className="cx-qsec-act mono" onClick={() => void api.queueClear(zone.id)}>
              {t('rail.clear')}
            </button>
          </>
        )}
      </Tabs>

      {phone && shown === 'next' && (cur.can.shuffle || cur.can.repeat || ahead.length > 0) && (
        <div className="cx-qmodes mono">
          {cur.can.shuffle && (
            <button type="button" role="switch" aria-checked={cur.shuffle} onClick={() => void api.setShuffle(lead.id, !cur.shuffle)}>
              <ShuffleGlyph size={18} />
              <span>{t('rail.shuffle')}</span>
            </button>
          )}
          {cur.can.repeat && (
            <button type="button" role="switch" aria-checked={cur.repeat} onClick={() => void api.setRepeat(lead.id, cur.repeat ? 'off' : 'all')}>
              <RepeatGlyph size={18} />
              <span>{t('rail.repeat')}</span>
            </button>
          )}
          {ahead.length > 0 && (
            <button type="button" onClick={() => void api.queueClear(zone.id)}>
              {t('rail.clear')}
            </button>
          )}
        </div>
      )}

      {/* One list at a time, and the one that arrives comes up the way a page does. */}
      <div className="cx-qlist" key={shown} role="tabpanel">
      {shown === 'next' && (
        <>
      {ahead.length > 0 ? (
        <div className="cx-rail-sec">
          {numbered && (queue.items[0]!.album || queue.items[0]!.artist) && (
            <p className="cx-qrun mono">{[queue.items[0]!.album, queue.items[0]!.artist].filter(Boolean).join(' · ')}</p>
          )}
          {ahead.map((item, offset) => (
            <Row
              key={item.id}
              cover={item.coverUrl}
              index={at + offset + 2}
              numbered={numbered}
              song
              title={entryTitleOf(item)}
              sub={numbered ? '' : [item.artist, item.album].filter(Boolean).join(' — ')}
              {...(item.duration > 0 ? { meta: formatTime(item.duration) } : {})}
              onPlay={() => void api.queuePlay(zone.id, item.id)}
              onRemove={() => void api.queueRemove(zone.id, item.id)}
              qid={item.id}
              onGrip={ahead.length > 1 ? grip(item.id) : undefined}
              dragging={dragId === item.id}
              over={landing(item.id)}
            />
          ))}
        </div>
      ) : albumAt >= 0 && albumSongs.length > 1 ? (
        <SheetAlbum
          album={cur.album}
          songs={albumSongs}
          at={albumAt}
          playing={cur.isPlaying}
          following={following}
          onPlayOn={() => void playOn()}
          onPlay={(song) => void api.play(lead.id, song.id)}
          onToggle={() => void (cur.isPlaying ? api.pause(lead.id) : api.play(lead.id))}
        />
      ) : (
        <button type="button" className="cx-qadd mono" onClick={onBrowse}>
          <PlusGlyph size={14} />
          {queue.items.length > 0 ? t('rail.nothingAfterAdd') : t('rail.addFromMusic')}
        </button>
      )}

      {/* What the room does when this list is through. It is the music's to say, as the queue is,
          and a server that does not know the word shows no line. */}
      {lead.autoplay !== undefined && queue.items.length > 0 && (
        <button
          type="button"
          role="switch"
          aria-checked={lead.autoplay}
          className="cx-qsec cx-qthen"
          onClick={() => void api.setAutoplay(lead.id, !lead.autoplay)}
        >
          <span className="cx-qsec-lbl mono">{t('rail.thenMoreLikeThis')}</span>
          <span className="cx-qsec-rule" aria-hidden="true" />
          <span className="cx-qsec-act mono" data-on={lead.autoplay || undefined}>
            {lead.autoplay ? t('rail.on') : t('rail.off')}
          </span>
        </button>
      )}

      {at > 0 && (
        <details className="cx-qplayed">
          <summary className="cx-qsec cx-qsec-toggle">
            <span className="cx-qsec-lbl mono">{t('rail.played', { count: at })}</span>
            <span className="cx-qsec-rule" aria-hidden="true" />
            <span className="cx-qsec-act mono">{t('rail.show')}</span>
          </summary>
          <div className="cx-rail-sec">
            {queue.items.slice(0, at).map((item, index) => (
              <Row
                key={item.id}
                cover={item.coverUrl}
                index={index + 1}
                numbered={numbered}
                song
                title={entryTitleOf(item)}
                sub={numbered ? '' : [item.artist, item.album].filter(Boolean).join(' — ')}
                {...(item.duration > 0 ? { meta: formatTime(item.duration) } : {})}
                past
                onPlay={() => void api.queuePlay(zone.id, item.id)}
                onRemove={() => void api.queueRemove(zone.id, item.id)}
              />
            ))}
          </div>
        </details>
      )}

        </>
      )}

      {shown === 'disc' && disc && <DiscSongs id={disc.disc} tracks={disc.tracks} track={changer?.track ?? null} playing={cur.isPlaying} />}
      {shown === 'changer' && changer && <DiscsInside changer={changer} discs={discs} playing={cur.isPlaying} onDisc={(number) => api.playDisc(lead.id, number)} />}

      {shown === 'record' && record && lead.source?.id && (
        <div className="cx-edition-row">
          <span className="cx-edition-is">{record.edition ?? ''}</span>
          <RecordEditionEdit api={api} inputId={lead.source.id} record={record} />
        </div>
      )}
      {shown === 'record' && record && <DiscSongs id={record.id} tracks={record.tracks} track={turntable?.track ?? null} playing={cur.isPlaying} {...(phone ? { up: turntable?.side ?? null } : {})} />}
      {shown === 'story' && more?.story && <LinerNotes story={more.story} />}
      {shown === 'stations' && (dial ? <DialStations dial={dial} /> : <p className="cx-qnone">{t('browse.radio.none')}</p>)}

      {shown === 'records' && (records.length > 0 ? <RecordRows records={records} onOpen={recordDoor(lead.source, onOpenRecord)} /> : <p className="cx-qnone">{t('rail.noRecords')}</p>)}

      {shown === 'earlier' && (
        <div className="cx-rail-sec cx-qearlier">
          {recents.slice(0, 20).map((item, index) => (
            <Row
              key={`${item.source}-${index}`}
              cover={item.coverUrl}
              song={Boolean(item.artist)}
              title={item.title || item.album || item.source}
              sub={[item.artist, item.album].filter(Boolean).join(' — ')}
              onPlay={() => void api.play(zone.id, item.source)}
            />
          ))}
        </div>
      )}

      {shown === 'kept' && kept}
      {shown === 'inputs' && more && <LocalInputRows local={more.local} zone={zone} favorites={favorites} onFavorites={() => onFavorites?.()} />}
      </div>
    </div>
  );
}

/** The stations as they stand on the page of the radio. The sheet stays: what is on changes over them. */
function DialStations({ dial }: { dial: Dial }) {
  const t = useT();
  return (
    <ul className="cx-stations">
      {dial.stations.map((station) => {
        const on = station.id === dial.on;
        return (
          <li key={station.id}>
            <button
              type="button"
              className="cx-station"
              data-on={on || undefined}
              aria-pressed={on}
              aria-label={t('browse.playItem', { name: station.name })}
              onClick={() => !on && dial.onPlay(station)}
            >
              <span className="cx-station-logo" style={{ backgroundImage: itemCoverCss(station.coverUrl) }}>
                {!station.coverUrl && <EmptyArtGlyph size={26} />}
              </span>
              <span className="cx-station-name">
                {on && <Bars />}
                <span>{called(station.name)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
