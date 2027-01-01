/**
 * The stage: one room, playing, with the technology out of sight.
 *
 * Two layouts of the same room, because a desk and a phone are not the same problem and a single
 * responsive layout serves neither:
 *
 *  - **`Stage`** (desktop) puts the artwork beside the title, which can run to 90px. The room's
 *    other faders live in the strip along the bottom and the queue in the rail, so this half of the
 *    screen holds only what is playing.
 *  - **`MobileStage`** is a full-screen player: artwork dominant and shrinking on short viewports,
 *    everything below it pinned, and the room switcher reduced to a row of chips. Nothing here
 *    scrolls — a home screen that scrolls is one where the controls can be off-screen.
 *
 * Neither shows a codec, a bitrate or a signal path. That is not an omission; it is the difference
 * between the two faces, and anything technical that ends up here belongs in the other one.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '@/state/ServerContext';
import { t as translate, useT } from '@/i18n';
import { isLogo, itemCoverCss, lightOf, zoneCoverCss, zoneSleeveCss } from '@/art/cover';
import { Sleeve } from '@/art/Sleeve';
import type { ApiDisc, ApiQueue } from '@/api/types';
import { horizontalDrag } from '@/art/drag';
import { tick } from '@/art/pull';
import { AlbumSongs, placeOf, useSongsOf } from '@/art/Around';
import { oneRecord } from '@/art/Rail';
import { Playlist, usePlaylistForm } from '@/art/Playlist';
import { SongName } from '@/art/SongName';
import { togetherWord, useGroupVolume, useVolumeControl, type VolumeControl } from '@/art/volume';
import { Crossfade } from '@/art/Crossfade';
import { artKeyOf } from '@/art/artKey';
import { Motion } from '@/art/Motion';
import { useZoneFavorite } from '@/state/useZoneFavorite';
import { useCoverAnchor } from '@/shell/coverMorph';
import { useFitText } from '@/art/useFitText';
import { useLeaving } from '@/art/Leaving';
import { swap } from '@/art/movement';
import { useRestTurn } from '@/art/restTurn';
import { RecordBands, RecordEdition, RecordEditionEdit, RecordFacts, recordDoor, RecordShelf, RecordSpeed, RecordTile, sideOf, useRecords, useSideLeftSaid } from '@/art/Records';
import type { HeldRecord } from '@/art/Collection';
import { LinerNotes, longestSide, SideLine, useLinerNotes, useSides, useTurnSaid } from '@/art/Platter';
import { Changer, ChangerShelf, DiscsInside, SheetSongs, useAsked } from '@/art/Changer';
import { Mark } from '@/components/Mark';
import { EarlierAside } from '@/art/useClearEarlier';
import {
  ForwardGlyph,
  AddRoomGlyph,
  ChevronGlyph,
  QueueGlyph,
  HeartGlyph,
  PowerGlyph,
  PlayGlyph,
  ControlGlyph,
  RepeatGlyph,
  ShuffleGlyph,
  SpeakerGlyph,
} from '@/art/glyphs';
import { formatTime } from '@/lib/format';
import { bareAlbum, mainTitle, splitTitle } from '@/lib/title';
import { isStill, turntableOf, type Cur } from '@/art/useCur';
import { called, type Dial } from '@/art/stations';
import type { ContentItem } from '@/api/content';

/** Greeting by hour — the welcome screen's line, reused as the stage's eyebrow. */
export function partOfDay(hour = new Date().getHours()): 'night' | 'morning' | 'afternoon' | 'evening' {
  return hour < 6 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
}

export function greeting(): string {
  return translate(`stage.greeting.${partOfDay()}`);
}

/** What a control carries while the room has nobody to pass it to: there, but not to see, press or reach. */
function out(can: boolean): { 'data-off'?: ''; disabled?: true; tabIndex?: -1 } {
  return can ? {} : { 'data-off': '', disabled: true, tabIndex: -1 };
}

/** The bar's five controls, on the desk; the phone has three of its own (`PhoneTransport`). */
export function Transport({
  cur,
  size,
}: {
  cur: Cur;
  size: 'bar';
}) {
  const api = useApi();
  const t = useT();
  const music = cur.music;

  const toggle = (): void => {
    if (!music) {
      return;
    }
    void (cur.isPlaying ? api.pause(music.id) : api.play(music.id));
  };

  return (
    <div className="cx-transport" data-size={size}>
      {/*
       * A control the room has nobody to pass to is left out, not greyed: a television on one of its
       * inputs has no next, and a queue someone else holds cannot be shuffled here. The server says
       * which (`cur.can`); play and the volume always go to whatever plays.
       *
       * Left out of sight and out of reach, not out of the row: each keeps its place, so play does
       * not move when the others go, and they go and come back evenly instead of at once (`out`).
       */}
      <button
        type="button"
        className="cx-tr-side"
        {...out(cur.can.shuffle)}
        data-on={cur.shuffle || undefined}
        aria-label={t('stage.transport.shuffle')}
        onClick={() => music && void api.setShuffle(music.id, !cur.shuffle)}
      >
        <ShuffleGlyph size={19} />
      </button>
      <button
        type="button"
        className="cx-tr-skip"
        {...out(cur.can.skip)}
        aria-label={t('stage.transport.previous')}
        onClick={() => music && void api.previous(music.id)}
      >
        <ControlGlyph kind="previous" />
      </button>
      <button type="button" className="cx-tr-play" aria-label={cur.isPlaying ? t('stage.transport.pause') : t('stage.transport.play')} onClick={toggle}>
        <ControlGlyph kind={cur.isPlaying ? 'pause' : 'play'} />
      </button>
      <button
        type="button"
        className="cx-tr-skip"
        {...out(cur.can.skip)}
        aria-label={t('stage.transport.next')}
        onClick={() => music && void api.next(music.id)}
      >
        <ControlGlyph kind="next" />
      </button>
      <button
        type="button"
        className="cx-tr-side"
        {...out(cur.can.repeat)}
        data-on={cur.repeat || undefined}
        aria-label={t('stage.transport.repeat')}
        onClick={() => music && void api.setRepeat(music.id, cur.repeat ? 'off' : 'all')}
      >
        <RepeatGlyph size={19} />
      </button>
    </div>
  );
}

/**
 * The timeline.
 *
 * Drawn only when there is something to seek within — `cur.showBar` is `source.seekable` and a
 * known duration, never `duration > 0` on its own. A live
 * stream and an input get the LIVE mark instead, which is a statement rather than a bar that cannot be dragged.
 */
export function Timeline({ cur, bare = false }: { cur: Cur; bare?: boolean }) {
  const api = useApi();
  const [scrubbing, setScrubbing] = useState(false);
  const music = cur.music;

  const seek = horizontalDrag(
    (fraction) => {
      if (music && cur.durationSec > 0) {
        void api.seek(music.id, Math.round(fraction * cur.durationSec));
      }
    },
    () => setScrubbing(true),
    () => setScrubbing(false),
  );

  const bar = (
    /* While scrubbing the fill must not animate: a transition on `width` fights the finger and the knob
       lands where the drag was a moment ago. */
    <div className="cx-bar" onPointerDown={seek} data-scrub={scrubbing || undefined}>
      {/*
       * Keyed on the record, so a new one starts at nought instead of winding back to it.
       *
       * The fill glides between the server's once-a-second ticks, which is right for a line that is
       * filling and exactly wrong at the moment it empties: 95% to 0% over the same 0.92s is a
       * rewind, drawn every single time a track ends. A remount has no previous width to travel
       * from.
       */}
      <span className="cx-bar-rail" key={`${cur.title}|${cur.durationSec}`}>
        <span className="cx-bar-fill" style={{ width: cur.pct }} />
        <span className="cx-bar-knob" style={{ left: cur.pct }} />
      </span>
    </div>
  );

  /* `bare` splits the bar from its clock, for the bar at the foot; the phone has its own (`useScrub`). */
  if (bare) {
    return bar;
  }

  return (
    <div className="cx-bar-wrap">
      {bar}
      <Times cur={cur} />
    </div>
  );
}

/**
 * The phone's controls: back, play and on, in the line the mark's own roof is drawn in, and nothing
 * else. Shuffle and repeat are about the list, so they are with it, in the room's sheet.
 */
function PhoneTransport({ cur }: { cur: Cur }) {
  const api = useApi();
  const t = useT();
  const music = cur.music;
  return (
    <div className="cx-np-ctl">
      <button type="button" {...out(cur.can.skip)} aria-label={t('stage.transport.previous')} onClick={() => music && void api.previous(music.id)}>
        <ControlGlyph kind="previous" />
      </button>
      <button
        type="button"
        className="cx-np-ctl-play"
        aria-label={cur.isPlaying ? t('stage.transport.pause') : t('stage.transport.play')}
        onClick={() => music && void (cur.isPlaying ? api.pause(music.id) : api.play(music.id))}
      >
        <ControlGlyph kind={cur.isPlaying ? 'pause' : 'play'} />
      </button>
      <button type="button" {...out(cur.can.skip)} aria-label={t('stage.transport.next')} onClick={() => music && void api.next(music.id)}>
        <ControlGlyph kind="next" />
      </button>
    </div>
  );
}

/** This many rooms the player's head names; of a larger group the first, and how many more. */
const NAMED_ROOMS = 3;

/** How long the place that was let go of is shown, until the server reports from there. */
const SEEK_SETTLE_MS = 1500;

/**
 * The phone's place in the track: it goes along with the finger, and the room is asked once, on
 * letting go. Where the finger is, is said on the sleeve, as the level is.
 */
function useScrub(cur: Cur): { held: boolean; pct: string; elapsedSec: number; onPointerDown: (event: React.PointerEvent) => void } {
  const api = useApi();
  const [at, setAt] = useState<{ track: string; fraction: number } | null>(null);
  const [held, setHeld] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout>>();
  const track = `${cur.title}|${cur.durationSec}`;
  const now = useRef(track);
  now.current = track;

  useEffect(() => () => clearTimeout(settle.current), []);

  const onPointerDown = (event: React.PointerEvent): void => {
    const music = cur.music;
    if (!music || cur.durationSec <= 0) {
      return;
    }
    let to = 0;
    horizontalDrag(
      (fraction) => {
        to = fraction;
        setAt({ track, fraction });
      },
      () => {
        clearTimeout(settle.current);
        setHeld(true);
      },
      () => {
        setHeld(false);
        settle.current = setTimeout(() => setAt(null), SEEK_SETTLE_MS);
        // The track may have ended under the finger; the place was meant in that one.
        if (now.current === track) {
          void api.seek(music.id, Math.round(to * cur.durationSec));
        }
      },
    )(event);
  };

  const mine = at?.track === track ? at.fraction : null;
  return {
    held,
    pct: mine === null ? cur.pct : `${mine * 100}%`,
    elapsedSec: mine === null ? cur.elapsedSec : mine * cur.durationSec,
    onPointerDown,
  };
}

/** Elapsed and remaining, tabular so nothing twitches while it counts. */
/**
 * Elapsed on the left; on the right what is left — or, pressed, how long the whole thing is. The
 * choice is remembered for the session: someone who wants to know the length wants it every time.
 */
let showTotal = false;
function Times({ cur }: { cur: Cur }) {
  const t = useT();
  const [total, setTotal] = useState(showTotal);
  return (
    <div className="cx-times mono">
      <span className="cx-time-el">{cur.elapsed}</span>
      <button
        type="button"
        className="cx-time-tot mono"
        title={total ? t('stage.showRemaining') : t('stage.showLength')}
        onClick={() => {
          showTotal = !total;
          setTotal(!total);
        }}
      >
        {total && cur.durationSec > 0 ? formatTime(cur.durationSec) : cur.remain}
      </button>
    </div>
  );
}

function Live() {
  const t = useT();
  return <span className="cx-np-live mono">{t('stage.live')}</span>;
}

/**
 * The heart. Absent when the source cannot be restarted by id — see `useZoneFavorite`.
 *
 * Bound to the room the music is read from (`musicOf`), not to the selected room: in a group that is
 * where the source and the queue are kept, so favouriting from it saves what plays. The favourite still lands on the room you are looking
 * at, which is what "favourite of where" means here.
 */
/**
 * What is on the line, as a lamp and a figure, and the door to the reading.
 *
 * The lamp is always there and is lit for one thing only: a signal that reached the room untouched.
 * Anything else is a grey dot and the figure — a fact, not a warning.
 */
function Wire({ cur, onSignal }: { cur: Cur; onSignal: () => void }) {
  const t = useT();
  const ok = Boolean(cur.music?.format?.bitPerfect);
  return (
    <button type="button" className="cx-wire mono" data-ok={ok || undefined} onClick={onSignal} title={t('stage.wire.title')}>
      <i className="cx-wire-lamp" aria-hidden="true" />
      {ok && t('stage.wire.bitPerfect')}
      <b>{wireLabel(cur)}</b>
      <ForwardGlyph size={11} />
    </button>
  );
}

/**
 * A changer goes on turning in a pause. This switches the machine off, where the heart is on other music. A room
 * with an amplifier to switch has that in the bar, and it stops the machine as well.
 */
function ChangerOff({ cur }: { cur: Cur }) {
  const api = useApi();
  const t = useT();
  const music = cur.music;

  const inBar = cur.zone?.powerState?.managed && !cur.zone.group;
  if (!cur.hasTrack || !music?.source?.changer || isStill(cur) || inBar) {
    return null;
  }
  return (
    <button type="button" className="cx-fav" aria-label={t('stage.changer.off')} title={t('stage.changer.off')} onClick={() => void api.stop(music.id)}>
      <PowerGlyph size={17} />
    </button>
  );
}

function Favourite({ cur }: { cur: Cur }) {
  const t = useT();
  const { available, saved, toggle } = useZoneFavorite(cur.music);

  if (!available) {
    return null;
  }
  return (
    <button
      type="button"
      className="cx-fav"
      data-on={saved ? '' : undefined}
      aria-label={saved ? t('stage.favourite.remove') : t('stage.favourite.add')}
      onClick={toggle}
    >
      <HeartGlyph size={17} filled={Boolean(saved)} />
    </button>
  );
}

/**
 * The level of what plays, as a horizontal fader with a readout that appears while dragging: the
 * room's own, and in a group that of all its rooms together, named so, as play and next are theirs
 * together too. Each by itself is in the room sheet.
 */
export function VolumeRow({ cur, className }: { cur: Cur; className: string }) {
  const own = useVolumeControl(cur.zone);
  const group = cur.grouped ? (cur.zone?.group ?? null) : null;
  const all = useGroupVolume(group);
  const control = group ? all : own;
  return (
    <span className={className}>
      {group ? <span className="cx-vol-all mono">{togetherWord(group.members.length)}</span> : <SpeakerGlyph size={15} />}
      <span className="cx-vol-slider" onPointerDown={control.onPointerDownH}>
        <span className="cx-vol-rail">
          <span className="cx-vol-fill" style={{ width: control.pct }} />
          <span className="cx-vol-knob" style={{ left: control.pct }} />
          <span className="cx-vol-bubble mono" style={{ left: control.pct, opacity: control.active ? 1 : 0 }}>
            {control.value}
          </span>
        </span>
      </span>
      {/* The number, always: a fader without its reading is a line. The louder speaker glyph it
          replaces said nothing the number does not. */}
      <span className="cx-vol-num mono">{control.value}</span>
    </span>
  );
}

/**
 * How big the title is set, decided by how long it is.
 *
 * The size used to be a pure function of viewport height (`clamp(50px, 8.6vh, 112px)`), so a
 * 1440px-tall monitor set every title at 112px — including `Suddenly (w/ Beatie Wolfe)`, which then
 * ran out of its column and was clipped to `Suddenly (w/ Beatie…` while 900px of the page beside it
 * stayed empty. A title is the subject of this screen; cutting it short with room to spare is the one
 * thing it must never do.
 *
 * Stepped rather than measured, on purpose. A fit-to-width pass has to render, measure and re-render,
 * which costs a frame on every track change and can disagree with itself between two renders of the
 * same track — and the thing being avoided (a clipped title) is a *threshold*, so a threshold is the
 * honest shape of the answer. Step 1 is the shortest title and the largest type; the boundaries sit
 * where two lines of the step above stop fitting the column (see the ladder in `art.css`).
 *
 * Characters, not words: what fills a line is glyph count, and `Ænima` and `Untitled #3` cost the
 * same either way.
 */
/**
 * The phone's level: a hairline with a needle on it, where the timeline above has a knob.
 *
 * It moves from where it stands, wherever the thumb lands, and while it is held the sleeve is its
 * readout (`cx-np-level`): the one place on the screen the hand is not in front of.
 *
 * In a group it is the level of all its rooms, as pause and next are theirs together: the head names
 * them, and the sleeve says so while it is held. Each by itself is in the rooms' sheet, and the speaker
 * with a plus is the way there. It is a glyph with a group too: a word there pushed the line in, and
 * this line and the one of the time are a pair, drawn alike between the same two edges.
 */
function PhoneVolume({ control, onOpenRooms }: { control: VolumeControl; onOpenRooms: () => void }) {
  const t = useT();
  return (
    <span className="cx-np-vol">
      <button type="button" className="cx-np-vol-rooms mono" onClick={onOpenRooms} aria-label={t('stage.whoPlaysAlong')}>
        <AddRoomGlyph size={22} />
      </button>
      <span className="cx-vol-slider" data-held={control.active || undefined} onPointerDown={control.onPointerDownBy}>
        <i style={{ width: control.pct }} />
        <b style={{ left: control.pct }} />
      </span>
      <span className="cx-np-vol-num mono">{control.value}</span>
    </span>
  );
}

/**
 * A name that becomes a door when there is a page behind it.
 *
 * The artist above the title and the album under it are already on the page; a player that wants you
 * to *go* to them does not need a menu for it, it needs those words to be pressable. Rendered as plain
 * type until the catalogue has answered (see `useOrigin`), so a door is never drawn onto a dead end.
 */
export function Origin({
  className,
  text,
  item,
  onOpen,
  title,
}: {
  className: string;
  text: string;
  item: ContentItem | null | undefined;
  onOpen?: ((item: ContentItem) => void) | undefined;
  title: string;
}) {
  if (!item || !onOpen) {
    return <span className={className}>{text}</span>;
  }
  return (
    <button type="button" className={`${className} cx-origin`} onClick={() => onOpen(item)} title={title}>
      {text}
    </button>
  );
}

export function titleStep(title: string): 1 | 2 | 3 | 4 | 5 {
  const length = title.trim().length;
  if (length <= 12) {
    return 1;
  }
  if (length <= 24) {
    return 2;
  }
  if (length <= 40) {
    return 3;
  }
  if (length <= 56) {
    return 4;
  }
  return 5;
}

/**
 * What is on the wire, as three or four characters' worth of mono: `24 / 44.1 → sendspin`.
 *
 * Depth first when the format has one (a lossy codec does not), the rate in kHz with the trailing
 * zero dropped, then the protocol carrying it. When the zone has not reported a format yet the chip
 * still says where it goes — `signal` — so the door does not blink in and out while a stream starts.
 */
/**
 * Whether the album line is worth a line: not when it is the title again with `- Single` or `- EP`
 * behind it, which is how a store spells "this is the only track".
 */
export function albumWorthShowing(title: string, album: string): boolean {
  if (!album || album === title) {
    return false;
  }
  return bareAlbum(album).toLowerCase() !== mainTitle(title).toLowerCase();
}

export function wireLabel(cur: Cur): string {
  const protocol = cur.music?.output?.protocol;
  return `${wireFigures(cur)}${cur.music?.format?.output && protocol ? ` → ${protocol}` : ''}`;
}

/** Depth and rate alone: `24 / 48`. */
function wireFigures(cur: Cur): string {
  /* `format.output` is what is on the wire — the reading's own "handed off" column, not the source. */
  const format = cur.music?.format?.output;
  if (!format) {
    return translate('stage.wire.signal');
  }
  const rate = (format.sampleRate / 1000).toString().replace(/\.0$/, '');
  return `${format.bitDepth ? `${format.bitDepth} / ` : ''}${rate}`;
}

// --- desktop ----------------------------------------------------------------

/** The lists under the record, in the order their words stand. */
type FootList = 'album' | 'artist' | 'disc' | 'story' | 'changer' | 'cds' | 'record' | 'records' | 'next' | 'radio' | 'earlier' | 'kept';
const FOOT_LISTS: FootList[] = ['album', 'artist', 'disc', 'changer', 'cds', 'record', 'story', 'records', 'next', 'radio', 'earlier', 'kept'];
const FOOT_KEY = 'sonn.player.stageList';

function heldFoot(): FootList | null {
  try {
    const held = localStorage.getItem(FOOT_KEY);
    return held === 'earlier' || held === 'kept' ? held : null;
  } catch {
    return null;
  }
}

/** How long a room that stopped keeps its record before the page asks what to play. */
const CHOOSING_AFTER_MS = 15_000;

/**
 * Whether nothing plays here, so that the page is for choosing. Paused is not that: the music waits.
 *
 * Another room is what it is at once, and so is music that starts; a room that stops under your eyes
 * keeps its record a while, as it also stops between two records and when it is only put out of the way.
 */
function useChoosing(cur: Cur): boolean {
  const room = cur.zone?.id ?? null;
  const quiet = !cur.hasTrack || cur.music?.state === 'stopped';
  const [held, setHeld] = useState({ room, quiet });
  useEffect(() => {
    if (held.room === room && held.quiet === quiet) {
      return undefined;
    }
    if (held.room !== room) {
      setHeld({ room, quiet });
      return undefined;
    }
    const timer = window.setTimeout(() => swap(() => setHeld({ room, quiet })), quiet ? CHOOSING_AFTER_MS : 0);
    return () => window.clearTimeout(timer);
  }, [held, room, quiet]);
  return !cur.hasTrack || (held.room === room ? held.quiet : quiet);
}

/** What the page of a station asks for the others: two lines of them, under a name of two lines and the station's own. */
const DIAL_HEIGHT = 370;

/** How long music that was chosen may take to come on before the page no longer waits for it. */
const COMING_MS = 8_000;

/**
 * The way from the record that is on to all the room can play, and back. Asked for by hand, and until another
 * room or until what was chosen there comes on: the next song of the record is no reason to leave it.
 */
function useAway(cur: Cur): { asked: boolean; go: (away: boolean) => void; chosen: () => void } {
  const room = cur.zone?.id ?? null;
  const on = `${cur.music?.source?.kind} ${cur.music?.source?.id} ${cur.title}`;
  const [at, setAt] = useState<number | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const asked = at !== null && at === room;
  useEffect(() => {
    if (waiting === null) {
      return undefined;
    }
    if (waiting !== on) {
      setWaiting(null);
      swap(() => setAt(null));
      return undefined;
    }
    const timer = window.setTimeout(() => setWaiting(null), COMING_MS);
    return () => window.clearTimeout(timer);
  }, [waiting, on]);
  /* Back in this room later it is the music again. */
  useEffect(() => setAt((was) => (was === room ? was : null)), [room]);
  return { asked, go: (away) => swap(() => setAt(away ? room : null)), chosen: () => asked && setWaiting(on) };
}

export function Stage({
  cur,
  discs,
  onOpenRooms,
  onMove,
  onOpenQueue,
  onBrowse,
  onSignal,
  onLeaveCanvas,
  resting,
  upNext,
  upNextTotal,
  elsewhere,
  origin,
  onOpenOrigin,
  onOpenRecord,
  spread = true,
  upNextRows = 3,
  dial,
  lately,
  kept,
  onEditKept,
  earlier,
  queue,
  overview,
}: {
  cur: Cur;
  /** What lies in the CD changer the room listens to. */
  discs: ApiDisc[];
  /**
   * Whether a wide window draws the record as a two-page spread — the sleeve the whole left page, the
   * words the right. True on a bare window; false inside the app's frame, where the pane is a sheet
   * between a top line and a bar and a full-bleed sleeve would be a page torn out of the frame. See `app.css`.
   */
  spread?: boolean;
  /** How many of what is next to list under the record. Three on a bare window; the frame gives the column more. */
  upNextRows?: number;
  /**
   * What this room played lately, for a record with nothing after it: the column keeps a shelf rather
   * than a line saying there is none. Same rows as the running order, so the eye reads one list.
   */
  lately?: { key: string; title: string; artist: string; cover: string | undefined; play: () => void }[] | undefined;
  /**
   * What a station has instead of a running order: the stations beside it, in the foot where the
   * queue would be. See `useDialStations`.
   */
  dial?: Dial | undefined;
  /**
   * What this room was told to keep: its favourites, as one of the lists under the record. They are
   * the room's, so they stand on the room's page and not on Home, which is the house's. A station
   * among them is here too, which is why the dial has no list of its own.
   */
  kept?: { key: string; title: string; artist: string; cover: string | undefined; play: () => void }[] | undefined;
  /** The way to the same favourites as a list to put in order and thin out. */
  onEditKept?: (() => void) | undefined;
  /** Clearing what the room played earlier, and taking that back for a moment. See `useClearEarlier`. */
  earlier?: { held: boolean; clear: () => void; undo: () => void } | undefined;
  /** The room's running order, whole: the list beside a record that plays. See `Playlist`. */
  queue: ApiQueue;
  /**
   * What this room can play (`RoomOverview`), for a room where nothing plays: there one is choosing.
   * While music plays the page is about that music. Not at rest, and not beside a machine, which has
   * the page with its discs or records.
   */
  overview?: React.ReactNode;
  onOpenRooms: () => void;
  /** To give the music another room; none where it cannot go. */
  onMove?: (() => void) | undefined;
  onOpenQueue: () => void;
  onBrowse: () => void;
  /** The third way of looking: what the audio is doing, in this same window. Opened from the format chip. */
  onSignal: () => void;
  /** Leave it again — see the click handler below for what counts as leaving. */
  onLeaveCanvas: () => void;
  /** Whether the picture is what is on screen, however it was arrived at. */
  resting: boolean;
  /** What comes after this one, as sleeves — the room's own shelf. See `.cx-upnext`. */
  upNext: {
    key: string;
    title: string;
    artist: string;
    cover: string | undefined;
    /** Seconds; 0 when unknown. */
    duration: number;
    play: () => void;
  }[];
  /** How many entries follow the one playing — the shelf shows two, the count says the rest. */
  upNextTotal: number;
  /**
   * Music playing in another room, for a room with none: the one thing a quiet stage can offer that a
   * catalogue cannot. `join` puts this room in that room's group.
   */
  elsewhere?: { room: string; title: string; join: () => void } | undefined;
  /** The album and the artist this record belongs to, once the catalogue has answered. See `useOrigin`. */
  origin?: { album: ContentItem | null; artist: ContentItem | null } | undefined;
  onOpenOrigin?: ((item: ContentItem) => void) | undefined;
  /** To the page of a record in the collection. */
  onOpenRecord?: ((held: HeldRecord) => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  const music = cur.music;
  const coverAnchor = useCoverAnchor();
  /* What "the artwork changed" means — the same handle the page's wash dissolves on. */
  const artKey = artKeyOf(music?.track);

  /* The name is a nameplate, not a poster: three sizes by its length, so a long title steps down
     rather than filling the column. `Nothing playing` is a state, not a title, and is set smaller. */
  /* A record on the platter is played as a record: the page has its name, and the song is marked among the others. */
  const { asked, go, chosen } = useAway(cur);
  const away = asked && Boolean(overview) && !spread && !resting;
  const turntable = away ? undefined : turntableOf(cur);
  const records = useRecords(api, cur.hasTrack ? music : null);
  const record = turntable && records.find((one) => one.id === turntable.id);
  const lp = useSides(record, turntable?.track, turntable?.side);
  const whole = record && lp.sides.length > 0 && !spread && !resting ? record : undefined;
  const title = whole?.album || cur.title;
  const by = whole?.artist || cur.artist;
  const named = splitTitle(title);
  /* The edition behind it is small type and counts for less: enough to keep both on one line. */
  const letters = named.main.length + named.tags.join(' · ').length * 0.4;
  const plate = !cur.hasTrack ? 56 : letters > 30 ? 44 : letters > 16 ? 56 : 72;
  /* At rest the name is read from across the room: the same three steps, at the size of a poster. */
  const fit = { size: Math.round(plate * (resting ? 1.6 : spread ? 1.34 : 1)) };
  /* The sleeve and the words are carried into the rest and out of it. See `useRestTurn`. */
  const turn = useRestTurn(resting);
  /* A line-in that is a CD changer has the machine standing past the words. See `Changer`. */
  const changer = cur.hasTrack && !away ? music?.source?.changer : undefined;
  /* Named before it plays: its sleeve and its songs are there while the carriage is still on its way. */
  const lying = changer && discs.find((one) => one.disc === changer.disc);
  const disc = lying && lying.tracks.length > 0 ? lying : undefined;
  const [pointed, setPointed] = useState<number | null>(null);
  /* Which side is up and when to turn it, in the word over its songs: the list itself is scrolled along. */
  const up = record && record.tracks.find((song) => song.track === turntable.track)?.side;
  const sideUp = record && up ? sideOf(t, record.tracks, up) : '';
  const sideLeft = useSideLeftSaid(turntable?.side);
  const turnSaid = useTurnSaid(lp.sides, turntable?.side, cur.isPlaying);
  /* No signal, no sleeve: nothing says which record lies there, and the collection has the page. */
  const shelf = isStill(cur) && !resting && !away && !changer;
  /* A changer has the same page as when it plays, so nothing moves once a disc is chosen: the sleeve is the one pointed at. */
  const waits = changer !== undefined && isStill(cur) && !resting;
  const [looked, setLooked] = useState<number | null>(null);
  useEffect(() => {
    if (pointed !== null) setLooked(pointed);
  }, [pointed]);
  const offered = waits ? (discs.find((one) => one.disc === looked && one.album) ?? discs.find((one) => one.album)) : undefined;
  const choosing = useChoosing(cur);
  const framed = !spread && !resting && !changer && !turntable;
  const overviewed = Boolean(overview) && framed && (choosing || away);
  /* Nothing to go back to in a room that has nothing on, or stopped long enough ago. */
  const door = cur.hasTrack && Boolean(overview) && !spread && !resting && (away ? !choosing : !overviewed);
  /* The record with its whole list beside it. */
  const machine = Boolean(changer || turntable);
  const listed = cur.hasTrack && (machine ? !spread && !resting && !shelf : framed && !overviewed);
  /* What lies in the machine has its own songs, which stand there as an album's do. */
  const lain = listed ? (disc ?? record) : undefined;
  /* Of a record only the side that is up. */
  const oneSide = lain && lain === record ? longestSide(record.tracks) : 0;
  const lainRows = oneSide || (lain?.tracks.length ?? 0);
  const onNow = record ?? (disc && records.find((one) => bareAlbum(one.album) === bareAlbum(disc.album)));
  const story = useLinerNotes(listed ? music?.source?.id : undefined, onNow?.id);
  const playlist = listed && !machine && !cur.isLive && queue.items.length > 1;
  /* One song by itself: the album it is from stands beside it, and what else the artist made. */
  const alone = listed && !machine && !cur.isLive && queue.items.length <= 1;
  const albumSongs = useSongsOf(alone ? origin?.album : null);
  const artistSongs = useSongsOf(alone ? origin?.artist : null);
  const albumAt = placeOf(albumSongs, cur.title);
  /* Without the song that is on, it is not the album this song is from. */
  const hasAlbum = alone && albumAt >= 0 && albumSongs.length > 1;
  const hasArtist = alone && artistSongs.length > 1;
  const numbered = useMemo(() => oneRecord(queue.items), [queue.items]);
  const fits = usePlaylistForm(lainRows || (hasAlbum ? albumSongs.length : queue.items.length), lainRows > 0 || hasAlbum || numbered);
  /* A side is short: in two columns it leaves the page its air. */
  /* Every disc in two columns, as the machine beside them has one place. */
  const halved = oneSide > 0 || (lain !== undefined && lain === disc && Math.ceil(lainRows / 2) * 49 <= fits.height);
  const form = halved && fits.wide ? { ...fits, columns: 2 as const, scrolls: false, height: Math.ceil(lainRows / 2) * 49 } : fits;
  const inRoom = playlist || hasAlbum || lainRows > 0;
  /* The song that is on plays on, and the rest of its album comes after it, one by one to keep the order. */
  const [following, setFollowing] = useState(false);
  const playOn = async (): Promise<void> => {
    if (!music) return;
    setFollowing(true);
    try {
      for (const song of albumSongs.slice(albumAt + 1)) {
        await api.queueAppend(music.id, song.id);
      }
    } catch {
      /* What did get there is in the list for all to see. */
    } finally {
      setFollowing(false);
    }
  };
  const landed = useCallback(
    (element: HTMLElement | null) => {
      coverAnchor.ref(element);
      turn.cover(element);
    },
    [coverAnchor.ref, turn.cover],
  );

  /*
   * A track change is a dissolve, so each line keeps the one it is replacing.
   *
   * Four lines, four identities, each changing on its own: two tracks by the same artist do not
   * redraw the artist, and a record whose name carries no edition leaves that line alone. What
   * dissolves is what actually changed, which is the difference between a page turning and a page
   * flickering. See `useLeaving`.
   */
  const titleId = `${title}|${by}`;
  const tagsText = splitTitle(title).tags.join(' · ');
  const albumText = !whole && albumWorthShowing(cur.title, cur.album) ? bareAlbum(cur.album) : '';
  const gone = {
    artist: useLeaving(by, by),
    title: useLeaving(titleId, { text: mainTitle(title), size: fit.size, tags: tagsText }),
    album: useLeaving(albumText, albumText),
  };

  const toggle = (): void => {
    if (!music || !cur.hasTrack) {
      return;
    }
    void (cur.isPlaying ? api.pause(music.id) : api.play(music.id));
  };

  const toDisc = (disc: number): Promise<void> => (music ? api.playDisc(music.id, disc) : Promise.resolve());

  /*
   * Leaving the picture by pressing the page it is on.
   *
   * Everything except the sleeve is hidden while resting, so "click anywhere that is not a control" is
   * the whole of the page around it — and the sleeve keeps meaning what it means everywhere else, which
   * is play and pause. Closing on the sleeve would be the one place in this player where pressing the
   * artwork does something other than stop the music.
   */
  const leave = (event: React.MouseEvent): void => {
    if (resting && !(event.target as HTMLElement).closest('button')) {
      onLeaveCanvas();
    }
  };

  /*
   * The lists under the record, one at a time under their words: what comes next, the dial's
   * shelves on a station, what the room played earlier, and what it keeps. A word stands only when
   * there is something under it. What comes next opens by itself when there is any; otherwise the
   * one last chosen, remembered as Home remembers its two.
   */
  const [footPicked, setFootPicked] = useState<FootList | null>(null);
  const laterFrom = cur.hasTrack ? 0 : 1;
  const hasEarlier = !overviewed && !(cur.hasTrack && cur.isLive) && ((lately !== undefined && lately.length > laterFrom) || earlier?.held === true);
  const hasKept = !overviewed && !spread && kept !== undefined && kept.length > 0;
  /* Only a station has a dial around it: a line-in is as live, and has none. */
  const hasRadio = cur.hasTrack && cur.isLive && !machine && dial !== undefined;
  /* The ones to see beside what plays: what lies there now has the page already. */
  const inside = new Set(waits ? discs.map((one) => bareAlbum(one.album)) : []);
  const others = records.filter((one) => one !== onNow && !inside.has(bareAlbum(one.album)));
  const hasNext = !machine && (playlist || (cur.hasTrack && !cur.isLive && (upNext.length > 0 || (!overviewed && !hasEarlier && !hasKept && !hasAlbum && !hasArtist))));
  /* A disc and a record have their own running order; the queue, the dial and the favourites have nothing to do with it. */
  const lists: FootList[] = changer
    ? [...(disc ? ['disc' as const] : []), ...(story ? ['story' as const] : []), 'changer', ...(others.length > 0 ? ['cds' as const] : [])]
    : FOOT_LISTS.filter((list) => ({ album: hasAlbum, artist: hasArtist, record: record !== undefined, story: story !== null && record !== undefined, records: others.length > 0, next: hasNext, radio: hasRadio, earlier: hasEarlier, kept: hasKept && !turntable, disc: false, changer: false, cds: false })[list]);

  const sideSongs = record?.tracks.filter((song) => song.side === lp.shown) ?? [];

  const footHeld = heldFoot();
  const footShown: FootList | undefined =
    footPicked && lists.includes(footPicked)
      ? footPicked
      : disc
        ? 'disc'
      : hasAlbum
        ? 'album'
      : record
        ? 'record'
      : !changer && hasNext && (playlist || upNext.length > 0)
        ? 'next'
        : !changer && hasRadio
          ? 'radio'
          : footHeld && lists.includes(footHeld)
            ? footHeld
            : lists[0];
  const footWord = (list: FootList): string =>
    list === 'album'
      ? t('stage.foot.album', { count: albumSongs.length })
      : list === 'artist'
      ? t('stage.foot.artist', { artist: cur.artist })
      : list === 'story' && story?.of === 'artist'
      ? t('stage.foot.storyOf', { artist: onNow?.artist || cur.artist })
      : list === 'next' && playlist
      ? t('stage.foot.playlist', { at: queue.start + (queue.currentIndex ?? 0) + 1, count: queue.start + queue.total })
      : list === 'next' && upNextTotal > 0
      ? t('stage.foot.nextCount', { count: upNextTotal })
      : list === 'disc' && disc
        ? t('stage.foot.discCount', { count: disc.tracks.length })
        : list === 'record' && record
          ? sideUp
            ? [t('stage.foot.record'), sideUp, sideLeft].filter(Boolean).join(' · ')
            : t('stage.foot.recordCount', { count: record.tracks.length })
          : list === 'records'
            ? t(turntable?.silent ? 'stage.foot.collectionCount' : 'stage.foot.recordsCount', { count: others.length })
            : list === 'cds'
              ? t('stage.foot.cdsCount', { count: others.length })
              : t(`stage.foot.${list}`);
  const pickFoot = (list: FootList): void => {
    setFootPicked(list);
    if (list === 'earlier' || list === 'kept') {
      try {
        localStorage.setItem(FOOT_KEY, list);
      } catch {
        /* Not remembered, then; it still turns. */
      }
    }
  };
  const footRows =
    footShown === 'artist'
      ? artistSongs
          .filter((song) => song.name !== cur.title)
          .slice(0, 20)
          .map((song) => ({ key: song.id, title: song.name, artist: song.album && song.album !== song.name ? bareAlbum(song.album) : '', cover: itemCoverCss(song.coverUrl), duration: song.duration ?? 0, play: () => music && void api.play(music.id, song.id) }))
      : footShown === 'next'
      ? upNext.slice(0, upNextRows)
      : footShown === 'earlier'
        ? (lately ?? []).slice(laterFrom, listed ? undefined : laterFrom + upNextRows)
        : footShown === 'kept'
          ? (kept ?? []).slice(0, listed ? undefined : upNextRows)
          : [];

  return (
    <div
      className="cx-stage"
      data-spread={(cur.hasTrack && spread) || undefined}
      data-changer={changer ? '' : undefined}
      data-turntable={turntable ? '' : undefined}
      data-shelf={shelf || undefined}
      data-overview={overviewed || undefined}
      data-listed={listed || undefined}
      data-whole={(listed && whole !== undefined) || undefined}
      data-two={(inRoom && form.columns === 2) || undefined}
      style={inRoom || waits || (listed && hasRadio) ? ({ '--list': `${waits ? changer.discs * 61 : inRoom ? form.height : DIAL_HEIGHT}px` } as React.CSSProperties) : undefined}
      onClick={leave}
    >
      {/* The composition is one block, centred: cover and column together, capped, rather than a cover
          pinned left and a column stretching to whatever the window happens to be. A player on a
          2560px monitor should look composed, not spread. */}
      <div className="cx-stage-inner">
        {!shelf && (
        <div className="cx-stage-art" data-quiet={(!cur.isPlaying && !waits) || undefined}>
          {/*
           * The sleeve, blurred behind itself.
           *
           * Not a gradient in an extracted colour — *the artwork*, a second copy of it clipped to a circle
           * the same size as the cover, sitting directly behind it under a 52px blur and pushed a quarter
           * more saturated. Which means the light in the room is the record's own light at the record's own
           * distribution, and no palette has to be guessed at: a sleeve that is mostly one colour throws
           * that colour, and a busy one throws a wash of all of it.
           *
           * It breathes on a 7s cycle while playing and settles when paused. That is the one continuous
           * animation in this face and it is load-bearing — a still page with a still glow reads as a
           * screenshot, and this is the thing that says the room is live.
           */}
          {cur.hasTrack && !waits && (
            /* The light dissolves too, and slower than the sleeve that throws it: 1.9s is the same
               beat the page's wash keeps, so the room settles into the new record after it has
               arrived rather than with it. One picture feeds both halos — at 52px and 130px of blur
               the difference between a 160px copy and a 320px one is not a difference. */
            <Crossfade
              artKey={artKey}
              cover={zoneCoverCss(api, music, 320)}
              ms={1900}
              render={(slot) => (
                <>
                  <span className="cx-bloom-far" style={{ backgroundImage: slot.cover }} aria-hidden="true" />
                  <span className="cx-bloom" style={{ backgroundImage: slot.cover }} aria-hidden="true" />
                </>
              )}
            />
          )}

          {waits ? (
            <button
              type="button"
              className="cx-cover"
              disabled={!offered}
              aria-label={offered ? t('stage.changer.play', { disc: offered.disc }) : undefined}
              title={offered && t('stage.changer.play', { disc: offered.disc })}
              onClick={() => offered && void toDisc(offered.disc).catch(() => undefined)}
            >
              <Crossfade
                artKey={offered?.coverUrl ?? ''}
                cover={itemCoverCss(offered?.coverUrl ?? undefined)}
                ms={420}
                render={(slot) => <span className="cx-cover-art" style={{ backgroundImage: slot.cover }} />}
              />
              {offered && (
                <span className="cx-cover-hover">
                  <span className="cx-cover-glyph">
                    <ControlGlyph kind="play" />
                  </span>
                </span>
              )}
            </button>
          ) : cur.hasTrack ? (
            <>
              {turntable && <RecordSpeed speed={turntable.speed} />}
              {turntable && <RecordEdition record={record} known />}
              <button
                type="button"
                className="cx-cover"
                data-paused={!cur.isPlaying || undefined}
                aria-label={cur.isPlaying ? t('stage.transport.pause') : t('stage.transport.play')}
                onClick={toggle}
                ref={landed}
                data-morph={coverAnchor['data-morph']}
              >
                {/*
                 * One record dissolves into the next.
                 *
                 * The artwork was an inline `background-image` on this button, which cannot animate —
                 * a url does not interpolate, so every track change cut. The wash behind the page has
                 * dissolved for as long as it has existed and the *sleeve itself*, the one thing on
                 * screen anybody is looking at, snapped. Same two-slot component, faster: 900ms is a
                 * record being replaced, where the room's light takes 1.9s to follow it.
                 */}
                <Crossfade
                  artKey={cur.ahead ?? artKey}
                  cover={itemCoverCss(cur.ahead) ?? zoneSleeveCss(api, music)}
                  ms={900}
                  render={(slot) => (
                    <Sleeve className="cx-cover-art" cover={slot.cover} />
                  )}
                />
                {/* The sleeve, if this record has one that moves. A still underneath, always. */}
                <Motion src={cur.motion} />
                <span className="cx-cover-hover">
                  <span className="cx-cover-glyph">
                    <ControlGlyph kind={cur.isPlaying ? 'pause' : 'play'} />
                  </span>
                </span>
              </button>
            </>
          ) : lately && lately.length > 0 ? (
            /*
             * A silent room with a past offers it back.
             *
             * It showed the last record in the dark — grayscale, a fifth of the brightness, `nothing
             * playing` engraved over it — which was honest and useless: a picture you could not press.
             * The same sleeve, lit, with the one word that makes it an offer, is the most useful thing
             * a quiet room can show, and the first thing most people do in one.
             */
            <button
              type="button"
              className="cx-cover cx-cover-last"
              style={lately[0]!.cover ? { backgroundImage: lately[0]!.cover } : undefined}
              onClick={lately[0]!.play}
              title={t('stage.last.playAgainTitle', { title: lately[0]!.title })}
            >
              <span className="cx-cover-last-scrim" aria-hidden="true" />
              <span className="cx-cover-last-txt">
                <span className="mono cx-cover-last-lbl">{t('stage.last.here')}</span>
                <span className="cx-cover-last-title">{lately[0]!.title}</span>
                {lately[0]!.artist && <span className="cx-cover-last-artist">{lately[0]!.artist}</span>}
              </span>
              <span className="cx-cover-last-go mono">
                <PlayGlyph size={11} />
                {t('stage.last.playAgain')}
              </span>
            </button>
          ) : (
            /* A room that has never played anything: the mark, faint, in a frame. Not a dashed one —
               dashes mean "drop something here". */
            <div className="cx-cover cx-cover-empty">
              <Mark className="cx-cover-empty-mark" />
            </div>
          )}
        </div>
        )}

        <div className="cx-stage-meta" ref={turn.words}>
          {/*
           * The room and where the music came from, on one line.
           *
           * The source used to be a bordered chip beside the artist — the only boxed thing left on a
           * screen whose design says nothing is boxed — and it competed with the artist's name for the
           * same row. As the second half of the eyebrow it is provenance, which is what it is.
           */}
          <span className="mono cx-eyebrow">
            {cur.name || greeting()}
            {/* A station stands under it with its logo, or is the title itself. */}
            {cur.hasTrack && cur.source && music?.source?.kind !== 'radio' && <i className="cx-eyebrow-src">{cur.source}</i>}
            {/*
             * The one measurement this face carries, and it is a door.
             *
             * What is on the wire to the room — `24 / 44.1 → sendspin` — in a small boxed chip at the far
             * end of the eyebrow: the only boxed thing on the screen, because it is the only thing on the
             * screen that is *about the technology*. Pressing it opens the reading (`Signal`), which is
             * where every other number lives. A hidden word (`signal`) used to do this from the volume row;
             * a chip that says what it is about is a door that says where it goes.
             */}
            {/* Not for a source of the speaker's own: no stream of ours runs there, so there is no reading. */}
            {cur.hasTrack && !cur.outside && <Wire cur={cur} onSignal={onSignal} />}
            {door && (
              <button type="button" className="cx-wire mono cx-stage-away" title={t(away ? 'stage.away.backTitle' : 'stage.away.goTitle', { room: cur.name })} onClick={() => go(!away)}>
                {t(away ? 'stage.away.back' : 'stage.away.go')}
                <ForwardGlyph size={11} />
              </button>
            )}
          </span>

          {/*
           * A track change is a moment, so the words arrive like one.
           *
           * Each line keeps the line it replaces for a beat and hands over to it — the copy that is
           * leaving lifts and blurs away, the new one rises into its place, a beat later for each
           * step down the column. See `useLeaving` and `.cx-in` / `.cx-out`. Lines are identified by
           * what they say rather than by the zone object, which is replaced every second: a dissolve
           * per progress tick would turn a gesture into a twitch.
           */}
          {/*
           * Who, then what — a gallery card's order, not a search result's.
           *
           * The artist used to sit under the title, which is how a listing is written: the thing you
           * matched on first, then who it was by. A page with one record on it is not a listing, it is a
           * label on a wall, and every label ever printed reads *Artist / Title / medium*. It also fixes
           * what was under the title before: a 100px headline followed by two lines of grey, one of
           * which was the same size as the other. Now the drop is deliberate — a tracked name, the work
           * at full size, and the record it came from set small underneath.
           */}
          <div className="cx-artistrow">
            {gone.artist && gone.artist.value !== cur.station?.name && (
              <span className="cx-artist cx-out" key={gone.artist.id} aria-hidden="true">
                {gone.artist.value}
              </span>
            )}
            {/* Between songs a station names itself as the artist; it stands over the title already. */}
            {by && by !== cur.station?.name && (
              <Origin
                className="cx-artist cx-in"
                key={by}
                text={by}
                item={by === cur.artist ? origin?.artist : undefined}
                onOpen={onOpenOrigin}
                title={t('stage.everythingBy', { artist: by })}
              />
            )}
            {/* Whose sleeve it is, in the words of a disc that plays. */}
            {offered && (
              <Fragment key={offered.disc}>
                {offered.artist && <span className="cx-artist cx-in">{offered.artist}</span>}
                <span className="cx-from-album">
                  <span className="cx-artist cx-album cx-in">{bareAlbum(offered.album)}</span>
                </span>
              </Fragment>
            )}
            {cur.via && !waits && (
              <span className="cx-artist cx-outside-line cx-in" key={cur.via}>
                {cur.via}
              </span>
            )}
            {/* What it is from, on the same line and a step quieter: who and from what are one answer. */}
            {(albumText || gone.album) && (
              <span className="cx-from-album">
                {gone.album && (
                  <span className="cx-artist cx-album cx-out" key={gone.album.id} aria-hidden="true">
                    {gone.album.value}
                  </span>
                )}
                {albumText && (
                  <Origin
                    className="cx-artist cx-album cx-in cx-in-3"
                    key={albumText}
                    text={albumText}
                    item={origin?.album}
                    onOpen={onOpenOrigin}
                    title={t('stage.open', { album: albumText })}
                  />
                )}
              </span>
            )}
            {/* When it came out, as it stands on the back of a sleeve. */}
            {machine && story?.of === 'album' && story.year && <span className="cx-year mono">{story.year}</span>}
            {/* The heart is not part of the record, it is a control that happens to sit beside one, so
                it stands still while the name behind it changes. */}
            {cur.hasTrack && !cur.isLineIn && <Favourite cur={cur} />}
            <ChangerOff cur={cur} />
            {onMove && (
              <button type="button" className="cx-stage-move mono" data-rooms-door title={t('channels.moveWhole')} onClick={onMove}>
                {t('channels.move')}
                <ForwardGlyph size={11} />
              </button>
            )}
          </div>

          {/*
           * The name, measured into a box of a height that never changes — see `useFitText`. The old
           * ladder sized it by character count, which is a guess about width, and a title that wrapped
           * to a third line pushed the timeline, the transport and the house down the page with it.
           *
           * The name that is leaving keeps the size that was measured for *it* — `useLeaving` hands
           * back the value that was on screen, and at the moment of the change that is still the old
           * measurement, because the new one has not been taken yet.
           */}
          <div className="cx-titlebox">
            {gone.title && (
              <div
                className="cx-titleline cx-out"
                key={gone.title.id}
                style={{ '--fs': `${gone.title.value.size}px` } as React.CSSProperties}
                aria-hidden="true"
              >
                <h1 className="disp cx-title">{gone.title.value.text}</h1>
                {gone.title.value.tags && <small className="cx-edition mono">{gone.title.value.tags}</small>}
              </div>
            )}
            <div className="cx-titleline cx-in cx-in-2" key={titleId} style={{ '--fs': `${fit.size}px` } as React.CSSProperties}>
              <h1 className="disp cx-title">{mainTitle(title)}</h1>
              {/* Which edition, small behind the name as on the phone; a name that needs the line has it under it. */}
              {tagsText && <small className="cx-edition mono">{tagsText}</small>}
            </div>
          </div>

          {cur.station && <OnStation key={cur.station.name} station={cur.station} />}

          {/* Why the last attempt failed. `play` answers before anything is resolved, so this is the
              only place a failure can appear — and it belongs beside the title it failed to become. */}
          {cur.error && <p className="cx-error">{cur.error}</p>}

          {!cur.hasTrack && (
            <>
              <span className="cx-cta">
                <button type="button" className="mono" onClick={onBrowse}>
                  {t('stage.browseMusic')}
                </button>
                <button type="button" className="mono" data-rooms-door onClick={onOpenRooms}>
                  {t('stage.rooms')}
                </button>
              </span>
              {/* What the house is doing, as an invitation rather than a fact: one press and this room
                  is listening too. Only when there is something to join. */}
              {elsewhere && !overviewed && (
                <button type="button" className="cx-else" onClick={elsewhere.join}>
                  <span className="cx-else-txt">
                    {t.rich('stage.elsewhere.playing', { room: <i className="cx-else-room mono">{elsewhere.room}</i>, title: elsewhere.title })}
                  </span>
                  <span className="cx-else-go mono">{t('stage.elsewhere.listen')}</span>
                </button>
              )}
            </>
          )}

          {/*
           * No transport, timeline or fader here: on a desk those are the player bar's, one set of controls
           * under every view (see `art/Shell`). The column keeps what is this room's alone — the record's
           * words and its running order.
           */}
          <div className="cx-stage-foot">
            {shelf ? (
              <div className="cx-upnext">
                <RecordShelf records={records} onOpen={recordDoor(music?.source, onOpenRecord)} />
              </div>
            ) : footShown && (
              <div className="cx-upnext">
                <div className="cx-upnext-head" data-lined={(footShown === 'record' && oneSide > 0) || undefined}>
                  {lists.length > 1 || lp.sides.length > 1 ? (
                    <span className="cx-upnext-words">
                      {lists.flatMap((list) => list === 'record' && oneSide > 0 ? lp.sides.map((side) => (
                        <button
                          type="button"
                          key={side}
                          className="cx-upnext-lbl mono cx-upnext-word"
                          data-on={(footShown === 'record' && side === lp.shown) || undefined}
                          aria-pressed={footShown === 'record' && side === lp.shown}
                          onClick={() => {
                            pickFoot('record');
                            lp.look(side);
                          }}
                        >
                          {[sideOf(t, record!.tracks, side), side === lp.lies && up ? (turnSaid ?? sideLeft) : ''].filter(Boolean).join(' · ')}
                        </button>
                      )) : (
                        <button
                          type="button"
                          key={list}
                          className="cx-upnext-lbl mono cx-upnext-word"
                          data-on={list === footShown || undefined}
                          aria-pressed={list === footShown}
                          onClick={() => pickFoot(list)}
                        >
                          {footWord(list)}
                        </button>
                      ))}
                    </span>
                  ) : (
                    <span className="cx-upnext-lbl mono">
                      {footWord(footShown)}
                    </span>
                  )}
                  {footShown === 'album' && albumAt < albumSongs.length - 1 && (
                    <button type="button" className="cx-qsec-act mono" title={t('stage.playOnTitle', { album: bareAlbum(cur.album) })} disabled={following} onClick={() => void playOn()}>
                      {t('stage.playOn')}
                    </button>
                  )}
                  {footShown === 'artist' && origin?.artist && onOpenOrigin && (
                    <button type="button" className="cx-qsec-act mono" onClick={() => onOpenOrigin(origin.artist!)}>
                      {t('stage.foot.all')}
                    </button>
                  )}
                  {footShown === 'next' && !playlist && upNext.length > 0 && (
                    <button type="button" className="cx-qsec-act mono" onClick={onOpenQueue}>
                      {t('stage.foot.all')}
                    </button>
                  )}
                  {footShown === 'radio' && dial && (
                    <button type="button" className="cx-qsec-act mono" onClick={dial.onAll}>
                      {t('stage.foot.all')}
                    </button>
                  )}
                  {footShown === 'record' && record && music?.source?.id && <RecordEditionEdit api={api} inputId={music.source.id} record={record} />}
                  {footShown === 'earlier' && earlier && <EarlierAside held={earlier.held} onClear={earlier.clear} onUndo={earlier.undo} />}
                  {footShown === 'kept' && onEditKept && (
                    <button type="button" className="cx-qsec-act mono" onClick={onEditKept}>
                      {t('stage.foot.edit')}
                    </button>
                  )}
                </div>
                {footShown === 'disc' && disc ? (
                  <SheetSongs id={disc.disc} tracks={disc.tracks} track={changer?.track ?? null} playing={cur.isPlaying} form={form} />
                ) : footShown === 'record' && record ? (
                  oneSide > 0 ? (
                    <>
                      <SideLine songs={sideSongs} track={turntable?.track ?? null} up={lp.shown === lp.lies ? turntable?.side : null} playing={cur.isPlaying} />
                      <SheetSongs id={`${record.id} ${lp.shown}`} tracks={sideSongs} track={turntable?.track ?? null} playing={cur.isPlaying} form={form} />
                    </>
                  ) : (
                    <SheetSongs id={record.id} tracks={record.tracks} track={turntable?.track ?? null} playing={cur.isPlaying} form={form} />
                  )
                ) : footShown === 'story' && story ? (
                  <LinerNotes story={story} />
                ) : footShown === 'records' || footShown === 'cds' ? (
                  <ol className="cx-record-shelf cx-list-turn" key="records">
                    {others.map((one) => (
                      <li key={one.id}>
                        <RecordTile record={one} onOpen={() => recordDoor(music?.source, onOpenRecord)?.(one)} />
                      </li>
                    ))}
                  </ol>
                ) : footShown === 'changer' && changer ? (
                  <DiscsInside changer={changer} discs={discs} playing={cur.isPlaying} onDisc={toDisc} onPoint={setPointed} />
                ) : footShown === 'radio' && dial ? (
                  <div className="cx-dial cx-list-turn" key="radio">
                    {dial.stations.map((station) => (
                      <StationKey key={station.id} station={station} dial={dial} />
                    ))}
                  </div>
                ) : footShown === 'album' ? (
                  <AlbumSongs songs={albumSongs} at={albumAt} form={form} playing={cur.isPlaying} onPlay={(song) => music && void api.play(music.id, song.id)} onToggle={toggle} />
                ) : footShown === 'next' && playlist && music ? (
                  <Playlist zoneId={music.id} queue={queue} form={form} playing={cur.isPlaying} />
                ) : (
                  /* Rows, each a record: sleeve, name, who, and for what comes next how long. */
                  <ol className="cx-upnext-list cx-list-turn" key={footShown}>
                    {footRows.map((entry) => (
                      <li key={entry.key}>
                        <button
                          type="button"
                          className="cx-upnext-item"
                          onClick={entry.play}
                          title={entry.artist ? t('stage.playEntryBy', { title: entry.title, artist: entry.artist }) : t('stage.playEntry', { title: entry.title })}
                        >
                          <span className="cx-upnext-art" style={{ backgroundImage: entry.cover }} aria-hidden="true" />
                          <span className="cx-upnext-txt">
                            <span className="cx-upnext-title">{entry.artist ? <SongName title={entry.title} /> : entry.title}</span>
                            {entry.artist && <i className="cx-upnext-artist">{entry.artist}</i>}
                          </span>
                          {'duration' in entry && typeof entry.duration === 'number' && entry.duration > 0 && <span className="cx-upnext-dur mono">{formatTime(entry.duration)}</span>}
                        </button>
                      </li>
                    ))}
                    {footShown === 'next' && upNext.length === 0 && <li className="cx-upnext-empty">{t('stage.foot.empty')}</li>}
                  </ol>
                )}
              </div>
            )}
          </div>
        </div>
        {changer && <Changer changer={changer} discs={discs} pointed={pointed} onPoint={setPointed} playing={cur.isPlaying} onDisc={toDisc} />}
      </div>
      {overviewed && (
        /* Whatever is pressed in a row plays here, and then the page is about that. */
        <div className="cx-stage-over" onClick={(event) => (event.target as HTMLElement).closest('.cx-upnext-item') && chosen()}>
          {overview}
        </div>
      )}
    </div>
  );
}

// --- phone ------------------------------------------------------------------

/**
 * The phone player.
 *
 * The artwork absorbs every spare pixel and is the *first* thing to give them back: the control rows
 * beneath it are all `flex: none`, so on a short viewport (a landscape phone, a small screen) the
 * cover shrinks and the transport, volume and room chips stay exactly where they are. The
 * alternative — letting the block below scroll — puts the play button under the fold on precisely
 * the devices where it matters most.
 */
/** How far the sleeve has to travel before letting go changes the track. */
const SWIPE_COMMIT_PX = 55;

/** Under this it was a tap, not a drag. Without the band, an imprecise tap skips the track. */
const SWIPE_TAP_PX = 8;

/** How small the name may be set to keep its edition on the line with it. */
const EDITION_MIN_PX = 21;

export function MobileStage({
  cur,
  discs,
  artKey,
  currentMusicId,
  onOpenRooms,
  onOpenQueue,
  onBrowse,
  onDismiss,
  upNextTotal = 0,
  origin,
  onOpenOrigin,
  onOpenRecord,
}: {
  cur: Cur;
  /** What is known to be in the changer that plays. */
  discs: ApiDisc[];
  artKey: string;
  currentMusicId: number | null;
  onOpenRooms: () => void;
  /** Raised by swiping up on the canvas, and by the row along the bottom. */
  onOpenQueue: () => void;
  onBrowse: () => void;
  /** How many entries follow the one playing; the foot's `up next` carries the number. */
  upNextTotal?: number;
  /** The album and the artist this record belongs to — see `useOrigin`. */
  origin?: { album: ContentItem | null; artist: ContentItem | null } | undefined;
  onOpenOrigin?: ((item: ContentItem) => void) | undefined;
  /** To the page of a record in the collection. */
  onOpenRecord?: ((held: HeldRecord) => void) | undefined;
  /**
   * Put the player away — it is a layer over the app now, not the app's home screen.
   *
   * Both the chevron and a downward swipe on the sleeve call this. Down was deliberately dead
   * before, on the argument that a pull which opens what a push closes feels broken; that held
   * while the player *was* home and there was nowhere to go. Now down is the one gesture every
   * phone has taught for exactly this, and up (the queue) keeps its opposite.
   */
  onDismiss?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  const music = cur.music;
  /* The same measured fit the desk uses, in a box two lines tall: a long name is set smaller rather
     than cut off at an ellipsis, and the transport below it does not move from track to track. */
  const [tooLong, setTooLong] = useState('');
  /* On a changer artist and album are the disc's, and stand at the disc: only the title is the song's. A
     guest stands behind the title, and on a compilation every song has its own artist under it. The same
     for the record on a turntable. */
  const changer = cur.hasTrack ? music?.source?.changer : undefined;
  /* Pressed in the list or on the machine: both show it. */
  const [asked, ask] = useAsked(changer?.disc ?? null, (disc) => (music ? api.playDisc(music.id, disc) : Promise.resolve()));
  const turntable = turntableOf(cur);
  const onRadio = cur.hasTrack && music?.source?.kind === 'radio';
  const records = useRecords(api, turntable || changer ? music : null);
  const record = turntable && records.find((one) => one.id === turntable.id);
  /* Which side is up: where the song that plays is. */
  const side = record && record.tracks.find((song) => song.track === turntable.track)?.side;
  const disc = record ?? (changer && discs.find((one) => one.disc === changer.disc));
  const discBy = disc ? (disc.artist ?? '') : cur.artist;
  const discAlbum = disc?.album || cur.album;
  const guest = disc?.artist && cur.artist !== disc.artist ? cur.artist : '';
  const npArtist = (changer || turntable) && (discBy || !disc) ? '' : cur.artist;
  const ofDisc = (
    <>
      {discBy && (
        <Origin
          className="cx-np-artist"
          text={discBy}
          item={discBy === cur.artist ? origin?.artist : undefined}
          onOpen={onOpenOrigin}
          title={t('stage.everythingBy', { artist: discBy })}
        />
      )}
      {discAlbum && (
        <Origin
          className="cx-np-album"
          text={bareAlbum(discAlbum)}
          item={discAlbum === cur.album ? origin?.album : undefined}
          onOpen={onOpenOrigin}
          title={t('stage.open', { album: bareAlbum(discAlbum) })}
        />
      )}
    </>
  );
  const npTags = tooLong === cur.title ? '' : [...splitTitle(cur.title).tags, guest].filter(Boolean).join(' · ');
  const fit = useFitText(`${mainTitle(cur.title)}|${npTags}`, { max: 27, min: 17 });
  /* Which edition stands small behind the name, and the name gives a little for it, not a lot. */
  useLayoutEffect(() => {
    if (npTags && fit.size !== undefined && fit.size < EDITION_MIN_PX) {
      setTooLong(cur.title);
    }
  }, [npTags, fit.size, cur.title]);

  /* The label that is leaving, kept whole — see the head below and `useLeaving`. */
  const npId = `${currentMusicId ?? 'none'}:${cur.title}`;
  const npAlbum = !changer && !turntable && albumWorthShowing(cur.title, cur.album) ? bareAlbum(cur.album) : '';
  const npGone = useLeaving(npId, {
    title: mainTitle(cur.title),
    size: fit.size,
    tags: npTags,
    artist: npArtist,
    album: npAlbum,
  });

  const toggle = (): void => {
    if (!music || !cur.hasTrack) {
      return;
    }
    void (cur.isPlaying ? api.pause(music.id) : api.play(music.id));
  };

  /*
   * Swipe the sleeve for previous/next, tap it to pause — and let it follow the finger.
   *
   * The gesture worked before and gave no sign that it was working: you dragged across a sleeve that did
   * not move, let go, and either the track changed or it did not. Following the drag turns a hidden
   * threshold into a visible one — the sleeve leans, the lean stops keeping up past the commit distance,
   * and letting go under it springs back.
   */
  const swipe = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onDown = (event: React.PointerEvent): void => {
    swipe.current = { x: event.clientX, y: event.clientY, moved: false };
    setDragging(true);
  };
  const onMove = (event: React.PointerEvent): void => {
    const start = swipe.current;
    if (!start) {
      return;
    }
    const raw = event.clientX - start.x;
    if (Math.abs(raw) > SWIPE_TAP_PX || Math.abs(event.clientY - start.y) > SWIPE_TAP_PX) {
      start.moved = true;
    }
    // Linear to the commit point, then a third of the distance — rubber, not rails. The lean is
    // horizontal only: a vertical swipe barely moves x, so the sleeve holds still under it.
    // With nothing to skip to, a radio station, it does not lean at all.
    const over = Math.max(0, Math.abs(raw) - SWIPE_COMMIT_PX);
    setDx(cur.can.skip ? (Math.abs(raw) - over + over / 3) * Math.sign(raw) : 0);
  };
  const settle = (): void => {
    swipe.current = null;
    setDragging(false);
    setDx(0);
  };
  const onUp = (event: React.PointerEvent): void => {
    const start = swipe.current;
    if (!start || !music) {
      settle();
      return;
    }
    const travelledX = event.clientX - start.x;
    const travelledY = event.clientY - start.y;
    if (start.moved && Math.abs(travelledY) >= SWIPE_COMMIT_PX && Math.abs(travelledY) > Math.abs(travelledX)) {
      /*
       * Up, from the sleeve: what is behind this track. The queue was reachable only through the
       * bottom nav, a reach away from where the thumb already is — and pulling upward on the thing
       * that is playing to see what follows it is the gesture every phone player has taught.
       * Down is the whole player's: it goes along with the finger, see `PlayerSheet`.
       */
      if (travelledY < 0) {
        tick();
        onOpenQueue();
      }
    } else if (start.moved && cur.can.skip && Math.abs(travelledX) >= SWIPE_COMMIT_PX) {
      tick();
      void (travelledX < 0 ? api.next(music.id) : api.previous(music.id));
    } else if (!start.moved) {
      tick();
      toggle();
    }
    settle();
  };

  const ownLevel = useVolumeControl(cur.zone);
  const group = cur.grouped ? (cur.zone?.group ?? null) : null;
  const groupLevel = useGroupVolume(group);
  const level = group ? groupLevel : ownLevel;
  const together = group ? togetherWord(group.members.length) : null;
  /* What the hand is on, large on the sleeve: the level or the place in the track. The last one stays
     while it fades. */
  const scrub = useScrub(cur);
  const reading = useRef<'level' | 'time'>('level');
  if (scrub.held) {
    reading.current = 'time';
  } else if (level.active) {
    reading.current = 'level';
  }
  const time = formatTime(scrub.elapsedSec);
  const readout = (
    <span className="cx-np-level" data-held={level.active || scrub.held || undefined} aria-hidden="true">
      {reading.current === 'time' ? (
        <span className="disp" data-time={time.length > 5 ? 'long' : ''}>
          {time}
        </span>
      ) : (
        <>
          <span className="disp">{level.value}</span>
          <span className="mono">{together ?? cur.rooms[0]}</span>
        </>
      )}
    </span>
  );

  return (
    <div className="cx-np" data-quiet={!cur.hasTrack || undefined} data-changer={changer ? '' : undefined} data-turntable={turntable ? '' : undefined} data-shelf={isStill(cur) || undefined}>
      {/* The light of the sleeve on the wall behind it: full while it plays, low while it is held. */}
      <div
        className="cx-np-light"
        data-on={cur.isPlaying || undefined}
        style={{ '--light': cur.hasTrack && music && !isStill(cur) ? (cur.ahead ? 1 : lightOf(music)) : 0 } as React.CSSProperties}
        aria-hidden="true"
      >
        <Crossfade
          artKey={cur.ahead ?? artKey}
          cover={itemCoverCss(cur.ahead) ?? zoneCoverCss(api, music, 160)}
          ms={1200}
          render={(slot) => slot.cover && <span className="cx-np-light-art" style={{ backgroundImage: slot.cover }} />}
        />
      </div>
      {/* The head: the way back down, which room this is, and what follows. */}
      <div className="cx-np-top">
        {onDismiss && (
          <button type="button" className="cx-np-close" onClick={onDismiss} aria-label={t('stage.closePlayer')}>
            <ChevronGlyph size={22} />
          </button>
        )}
        {/* Named as what it is, a room, with all that play along: a name alone read as a title. */}
        <button type="button" className="cx-np-room" onClick={onOpenRooms}>
          <span className="cx-np-room-lbl mono">
            {cur.hasTrack && cur.isPlaying
              ? t('stage.playingIn', { count: Math.max(1, cur.groupExtra + 1) })
              : t('stage.roomCount', { count: Math.max(1, cur.groupExtra + 1) })}
            {/* With the word, not the names: those stand in the middle and need the width. */}
            <ChevronGlyph size={11} />
          </span>
          <span className="cx-np-room-name" data-many={cur.rooms.length > 1 || undefined}>
            {/* Every room by its whole name, on two lines when it takes two; more than that are counted. */}
            <span>
              {cur.rooms.length === 0 && t('stage.rooms')}
              {(cur.rooms.length > NAMED_ROOMS ? cur.rooms.slice(0, 1) : cur.rooms).map((name, at) => (
                <i key={name}>{at > 0 ? `+ ${name}` : name}</i>
              ))}
              {cur.rooms.length > NAMED_ROOMS && <i>+ {t('artApp.moreRooms', { count: cur.rooms.length - 1 })}</i>}
            </span>
          </span>
        </button>
        {/* The room's sheet: what follows, what was, what it keeps — so a stream has the door too. */}
        {cur.zone && (
          <button type="button" className="cx-np-queue mono" onClick={onOpenQueue} aria-label={t('stage.roomSheet')}>
            {upNextTotal > 0 && <b>{upNextTotal}</b>}
            <QueueGlyph size={18} />
          </button>
        )}
      </div>

      {/*
       * The sleeve as a square, inset, with corners.
       *
       * It was full-bleed and *not* square — a landscape crop of the artwork bleeding to all four
       * edges with its bottom third melting into black. On a wall panel that reads as the record
       * taking the room; in a hand it reads as a picture that has been cut, and it cost the screen
       * its centre of gravity. A square with margins is what a record is, and what every phone
       * player shows, and it leaves the type below a clean edge to start from.
       */}
      {isStill(cur) ? (
        <div className="cx-np-shelf">
          {changer && music ? (
            <ChangerShelf changer={changer} discs={discs} records={records} asked={asked} onAsk={ask} onOpen={recordDoor(music.source, onOpenRecord)} />
          ) : (
            <RecordShelf records={records} onOpen={recordDoor(music?.source, onOpenRecord)} />
          )}
        </div>
      ) : (
      <div className="cx-np-art">
        {turntable && <RecordEdition record={record} />}
        {cur.hasTrack ? (
          <div
            className="cx-np-cover"
            style={{
              translate: dx ? `${dx}px 0` : undefined,
              scale: dragging ? 0.985 : undefined,
            }}
            data-dragging={dragging || undefined}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={settle}
          >
            {/* The sleeve was an inline `background-image` on the box itself, which cannot animate —
                so every track change cut, on the one screen that is almost entirely artwork. Same
                two slots the desk's sleeve has had all along. */}
            <Crossfade
              artKey={cur.ahead ?? artKey}
              cover={itemCoverCss(cur.ahead) ?? zoneSleeveCss(api, music)}
              ms={900}
              render={(slot) =>
                slot.cover && isLogo(slot.cover) ? (
                  /* Often see-through, so nothing of the house stands behind it. */
                  <Sleeve className="cx-np-cover-art" cover={slot.cover} />
                ) : (
                  <span className="cx-np-cover-art" style={{ backgroundImage: slot.cover && `${slot.cover}, var(--cx-sleeve)` }} />
                )
              }
            />
            <Motion src={cur.motion} />
            {readout}
          </div>
        ) : (
          <div className="cx-np-cover cx-np-cover-empty">
            <Mark className="cx-cover-empty-mark" />
            {readout}
          </div>
        )}
      </div>
      )}

      <div className="cx-np-meta">
        {/* The station over the song, as on the desk, and the way to the others: they are in the room's sheet. */}
        {onRadio && (
          <div className="cx-np-station">
            <button type="button" onClick={onOpenQueue} aria-label={t('stage.foot.radio')}>
              {cur.station ? <OnStation key={cur.station.name} station={cur.station} /> : <span className="mono">{t('stage.foot.radio')}</span>}
              <ForwardGlyph size={11} />
            </button>
            <Live />
          </div>
        )}
        {/*
         * The label, as one object that is replaced rather than four lines that blink.
         *
         * The whole block dissolves here, not line by line as on the desk: a phone's lines sit
         * directly under one another and the edition and the album come and go, so a per-line
         * dissolve would leave a frozen copy hanging beside lines that had already moved up. The
         * copy that is leaving is a still of the whole label, at the size and the spacing it had.
         */}
        <div className="cx-np-head">
          <span className="cx-np-titles">
            {npGone && (
              <span className="cx-np-ghost cx-out" key={npGone.id} aria-hidden="true">
                <span className="cx-np-titlebox">
                  <span
                    className="disp cx-np-title"
                    style={npGone.value.size ? { fontSize: `${npGone.value.size}px` } : undefined}
                  >
                    {npGone.value.title}
                    {npGone.value.tags && <small className="cx-edition mono">{npGone.value.tags}</small>}
                  </span>
                </span>
                {npGone.value.artist && <span className="cx-np-artist">{npGone.value.artist}</span>}
                {npGone.value.album && <span className="cx-np-album">{npGone.value.album}</span>}
              </span>
            )}
            <span className="cx-np-titlebox cx-in" key={`t:${npId}`}>
              <span className="disp cx-np-title" ref={fit.ref} style={fit.size ? { fontSize: `${fit.size}px` } : undefined}>
                {mainTitle(cur.title)}
                {npTags && <small className="cx-edition mono">{npTags}</small>}
              </span>
            </span>
            {npArtist && (
              <Origin
                className="cx-np-artist cx-in cx-in-2"
                key={`a:${npId}`}
                text={npArtist}
                item={origin?.artist}
                onOpen={onOpenOrigin}
                title={t('stage.everythingBy', { artist: cur.artist })}
              />
            )}
            {cur.via && (
              <span className="cx-np-artist cx-outside-line cx-in cx-in-2" key={`o:${npId}`}>
                {cur.via}
              </span>
            )}
            {npAlbum && (
              <Origin
                className="cx-np-album cx-in cx-in-3"
                key={`b:${npId}`}
                text={npAlbum}
                item={origin?.album}
                onOpen={onOpenOrigin}
                title={t('stage.open', { album: npAlbum })}
              />
            )}
          </span>
          {/* At the end of the names, on the artist's line: that it is live, and the heart. A line-in has
              neither: it is always live, and what is on it cannot be asked for again. */}
          {cur.hasTrack && !cur.isLineIn && (
            <span className="cx-np-side">
              {cur.isLive && !onRadio && <Live />}
              <Favourite cur={cur} />
            </span>
          )}
          {changer && !isStill(cur) && (
            <span className="cx-np-side" data-title>
              <ChangerOff cur={cur} />
            </span>
          )}
        </div>

        {cur.error && <p className="cx-error">{cur.error}</p>}

        {!cur.hasTrack && (
          <span className="cx-cta">
            <button type="button" className="mono" onClick={onBrowse}>
              {t('stage.browseMusic')}
            </button>
          </span>
        )}

        {/* The discs of a changer; they stand above the title, right under the sleeve (`order`). */}
        {changer && music && (
          <Changer lying choosing={isStill(cur)} changer={changer} discs={discs} pointed={asked} playing={cur.isPlaying} onDisc={(number) => (isStill(cur) ? Promise.resolve(ask(number)) : api.playDisc(music.id, number))}>
            {ofDisc}
          </Changer>
        )}
        {/* The record on a turntable the same: whose it is, and which of its songs. */}
        {turntable && !turntable.silent && (
          <div className="cx-np-record">
            <span className="cx-np-record-of">{ofDisc}</span>
            <RecordBands record={record} track={turntable.track} />
            <RecordFacts side={side && record ? sideOf(t, record.tracks, side) : null} up={turntable.side} speed={turntable.speed} />
          </div>
        )}

        {/*
         * The position, as a hairline with its two clocks under it.
         *
         * Elapsed and *total* rather than elapsed and remaining: this is the one screen where the
         * record's own length is the more useful of the two, and it is what the design asks for.
         * A scanned envelope belongs to the desk — at this size it was texture rather than shape.
         */}
        {cur.showBar && (
          <div className="cx-np-prog mono">
            <span data-held={scrub.held || undefined}>{time}</span>
            <div className="cx-bar" data-scrub={scrub.held || undefined} onPointerDown={scrub.onPointerDown}>
              {/* Keyed on the record, as the desk's: a new one starts at nought. */}
              <span className="cx-bar-rail" key={`${cur.title}|${cur.durationSec}`}>
                <span className="cx-bar-fill" style={{ width: scrub.pct }} />
              </span>
            </div>
            <span>{`-${formatTime(Math.max(0, cur.durationSec - scrub.elapsedSec))}`}</span>
          </div>
        )}

        <PhoneTransport cur={cur} />

        <PhoneVolume control={level} onOpenRooms={onOpenRooms} />
      </div>
    </div>
  );
}

/** The station a song is on, with the logo that gave its place to the cover. */
function OnStation({ station }: { station: NonNullable<Cur['station']> }) {
  return (
    <span className="cx-onair cx-in cx-in-3">
      {station.logoUrl && <span className="cx-onair-logo" style={{ backgroundImage: itemCoverCss(station.logoUrl) }} aria-hidden="true" />}
      <span className="cx-onair-name">{station.name}</span>
    </span>
  );
}

/** One station on the dial: its logo, lit while it is on. A press goes there. */
function StationKey({ station, dial }: { station: ContentItem; dial: Dial }) {
  const t = useT();
  const on = station.id === dial.on;
  return (
    <button
      type="button"
      className="cx-dial-key"
      data-on={on || undefined}
      aria-pressed={on}
      aria-label={t('browse.playItem', { name: station.name })}
      title={called(station.name)}
      style={{ backgroundImage: itemCoverCss(station.coverUrl) }}
      onClick={() => !on && dial.onPlay(station)}
    >
      {!station.coverUrl && <span>{called(station.name)}</span>}
    </button>
  );
}
