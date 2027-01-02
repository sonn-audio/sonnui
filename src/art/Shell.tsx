/**
 * The app's frame on a desk: a line along the top, a player bar along the foot, and between them the
 * pane that holds whatever the room is showing.
 *
 * Why a frame at all, when this face spent its design becoming a poster: the player has two places
 * and a room it plays in, and both should be answered before they are asked. Both stand in the
 * line: the places at its left, the room at its right. The poster is still there: the bar's sleeve opens it over the place you
 * are in, and when the room is left alone the frame steps back and the record has the whole screen
 * again (see `.cx-root[data-idle]` in `app.css`).
 *
 * The line was a column once, with every room of the house listed under the places. The rooms were
 * on Home and in the room sheet as well, and without them the column held three words. One
 * of the three was the record, which the bar already was.
 *
 * Nothing here knows about providers or protocols. The services are not listed here: they are a way
 * to narrow the catalogue, and stand there (see `Catalogue`). The bar is the same `Transport`,
 * `Timeline` and `VolumeRow` the stage draws — one object for "what is playing", not two that
 * drift apart.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useApi, useServer } from '@/state/ServerContext';
import { useT } from '@/i18n';
import { useSession, type Session } from '@/state/SessionContext';
import { useZoneFavorite } from '@/state/useZoneFavorite';
import { UnheardFigure } from '@/art/Unheard';
import { UpdateFigure } from '@/art/Updates';
import { Mark } from '@/components/Mark';
import { UiWord } from '@/components/UiWord';
import { Crossfade } from '@/art/Crossfade';
import { artKeyOf } from '@/art/artKey';
import { itemCoverCss, zoneSleeveCss } from '@/art/cover';
import { Timeline, Transport, VolumeRow } from '@/art/Stage';
import { ChevronGlyph, HeartGlyph, PowerGlyph, QueueGlyph, SearchGlyph } from '@/art/glyphs';

import { bareAlbum, mainTitle } from '@/lib/title';
import type { CatalogueTab } from '@/art/useCatalogue';
import type { Cur } from '@/art/useCur';
import { LanguageChoice } from '@/art/Language';
import { desk, embedded, onMac, setFullScreen, useFullScreen, useInstall, way } from '@/shell/browserBars';

export type ShellView = 'home' | 'browse' | 'signal' | 'house' | 'server';

/**
 * The top line: the brand, the player's two places, the room it plays in, and who has it open.
 *
 * A place is where you are: the word in white, and under it the stretch of the frame's rule that
 * is lit. The rooms of the house are not listed here: the house is Home. The one you hold is named
 * at the far end of the line.
 * Nor is the record: it is the bar, opened (`PlayerBar`), and while it stands over a place no
 * word is lit.
 *
 * Searching is not a place: it is the question at the head of Music, and the glass here or `/`
 * goes there from anywhere. Nor is
 * the signal: it is a reading of what is playing, and its door is the wire on the stage, beside
 * the record it reads.
 */
export function TopLine({
  view,
  cur,
  onHouse,
  front,
  onBrowse,
  onServer,
  onRooms,
  roomsOpen,
  onYou,
  youOpen,
  setup = false,
  rooms = true,
  finding = false,
  onFind,
}: {
  view: ShellView;
  cur: Cur;
  /** The rooms, as a panel under this line's room — see `roomsPop` in `ArtApp`. */
  onRooms: () => void;
  roomsOpen: boolean;
  /** Who has it open, as a panel under their name — see `YouPanel`. */
  onYou: () => void;
  youOpen: boolean;
  /** The house as light — the desk's home. */
  onHouse: () => void;
  /** Which front is open: the stations, what is wired in, or Music. */
  front?: CatalogueTab | undefined;
  onBrowse: (node?: { id?: string; label?: string; tab?: CatalogueTab }) => void;
  /** The server, as a place: an admin's (`ServerPlace`). */
  onServer: () => void;
  /** A new server being set up (`FirstRun`): the places stand but go nowhere, and no room is held. */
  setup?: boolean;
  /** Whether the house has rooms to choose; without, this browser plays and the door is not there. */
  rooms?: boolean;
  /** Music is asking what to find: the glass is lit, and pressed again it puts the question away. */
  finding?: boolean;
  /** To the question at the head of Music, or away from it (`ArtApp`'s `findOrLeave`). */
  onFind?: () => void;
}) {
  const t = useT();
  const { status } = useServer();
  const session = useSession();
  const admin = !setup && session?.admin === true;
  /* Which of the words is on, counted from the left. Setup and the room are not among them: they stand at the other end. */
  const at = view === 'browse' ? (front === 'radio' ? 1 : front === 'inputs' ? 4 : front === 'collection' ? 3 : 2) : view === 'house' ? 0 : null;
  const lineAt = useRef(at ?? 0);
  if (at !== null) {
    lineAt.current = at;
  }

  /* Where the lit stretch lies: under the word, as wide as the word. Measured, because the words
     are as wide as their type, and again when that changes (a face that arrives late). */
  const nav = useRef<HTMLElement>(null);
  const [lit, setLit] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const row = nav.current;
    if (!row) {
      return;
    }
    const measure = (): void => {
      const place = row.querySelectorAll<HTMLElement>('.cx-top-place')[lineAt.current];
      if (place) {
        const next = { x: place.offsetLeft, w: place.offsetWidth };
        setLit((now) => (now && now.x === next.x && now.w === next.w ? now : next));
      }
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(row);
    return () => watch.disconnect();
    /* `t`: in another language the words are another width, so they are measured again. */
  }, [at, t]);

  return (
    <header className="cx-top">
      {/* The line itself, in a header that measures it: a narrow line (a panel beside the page, a
          small window) gives its words back, the brand's and the name's first (`@container top`). */}
      <div className="cx-top-line">
        {/* The mark is the product's signature, not a way anywhere. */}
        <span className="cx-top-brand" aria-label="Sonn UI">
          <Mark className="cx-top-mark" />
          <span className="cx-top-word disp">
            Sonn
            <UiWord />
          </span>
          {/* Out of touch with the house: a dot, as the old bar had. */}
          {status !== 'open' && <span className="cx-stale" title={t('shell.stale')} />}
        </span>

        <nav className="cx-top-nav" aria-label={t('shell.nav')} ref={nav}>
          <button
            type="button"
            className="cx-top-place"
            data-on={at === 0 || undefined}
            onClick={onHouse}
            disabled={setup}
          >
            {t('shell.home')}
          </button>
          <button type="button" className="cx-top-place" data-on={at === 1 || undefined} onClick={() => onBrowse({ tab: 'radio' })} disabled={setup}>
            {t('shell.radio')}
          </button>
          <button type="button" className="cx-top-place" data-on={at === 2 || undefined} onClick={() => onBrowse()} disabled={setup}>
            {t('shell.music')}
          </button>
          <button type="button" className="cx-top-place" data-on={at === 3 || undefined} onClick={() => onBrowse({ tab: 'collection' })} disabled={setup}>
            {t('shell.collection')}
          </button>
          <button type="button" className="cx-top-place" data-on={at === 4 || undefined} onClick={() => onBrowse({ tab: 'inputs' })} disabled={setup}>
            {t('shell.inputs')}
            <UnheardFigure />
          </button>
          {/* One stretch for the places, so it moves to the place you went instead of going out under
              one word and on under another. With nowhere to stand it goes out where it was. */}
          {lit && (
            <i
              className="cx-top-lit"
              aria-hidden="true"
              data-on={at !== null || undefined}
              style={{ '--x': `${lit.x}px`, '--w': lit.w } as React.CSSProperties}
            />
          )}
        </nav>

        {/*
         * The way to the question, at the line's end with the room and who has it open: the glass
         * alone, as quiet as the doors beside it. The question itself is asked on Music, in the
         * page's own type where its title stands (`Browse`), not in a field squeezed into this line.
         */}
        {!setup && onFind && (
          <button
            type="button"
            className="cx-top-find"
            data-on={finding || undefined}
            aria-pressed={finding}
            aria-label={t('shell.searchEverything')}
            title={t('shell.searchEverything')}
            onClick={onFind}
          >
            <SearchGlyph size={15} />
          </button>
        )}
        {!setup && onFind && rooms && <i className="cx-top-sep" aria-hidden="true" />}

        {/*
         * Which room this is, said once, at the far end of the line that says where you are.
         *
         * Everything under this line belongs to one room: the bar, what it played lately, what it
         * keeps. The left of the line names the place, the right names the room, and the page between
         * them is that room's. It stood in the bar before, the fifth thing on the bar's right and a
         * corner away from an empty half of this line. It is the door to the rooms, which come down
         * under it.
         *
         * It is a word and the way down, as the name beside it is. It was a capsule with a label once,
         * the one outlined thing in the frame, and beside the name that read as two products. What says
         * it is the room you hold is the word in white, and before it what the room is doing: still bars
         * of the mark's meter while it sounds, a dot while it holds a track, a darker one when silent.
         * Bare, not in a ring: a ring is a person's, and the two doors are not the same kind of thing.
         * Still while it plays, because the bar under the page is what moves with the music; but it
         * moves when the room does: stopping, the meter sinks and the dot comes up where it stood, and
         * starting, the dot goes and the bars rise one after another, as the splash's meter did.
         *
         * The player is this room's page, and so is the reading behind it: there the lit stretch stands under
         * its name, as it does under the word of every other place.
         */}
        {!setup && rooms && (
          <button
            type="button"
            className="cx-top-room"
            data-rooms-door
            data-on={roomsOpen || undefined}
            data-here={view === 'home' || view === 'signal' || undefined}
            aria-expanded={roomsOpen}
            aria-label={cur.name ? t('shell.roomNamed', { name: cur.name }) : t('shell.roomNone')}
            onClick={onRooms}
          >
            <span
              className="cx-top-state"
              data-sounding={cur.isPlaying || undefined}
              data-held={cur.hasTrack || undefined}
              aria-hidden="true"
            >
              <span className="cx-top-bars">
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="cx-top-still" />
            </span>
            <span className="cx-top-room-name">
              {cur.name || t('shell.rooms')}
              {cur.grouped && <i className="cx-top-room-plus"> +{cur.groupExtra}</i>}
            </span>
            <ChevronGlyph size={11} className="cx-top-room-chev" />
          </button>
        )}

        {/* What stands at this end is kept apart by a hairline rather than by distance. */}
        {!setup && rooms && <i className="cx-top-sep" aria-hidden="true" />}

        {/*
         * Setup, an admin's: between the room and who has it open. The words at the left are what there is to
         * hear, the same for everyone in the house; this is the house itself, gone to now and then. It is a
         * place all the same and no door, so it has no way down, and its own lit stretch while you are there.
         */}
        {admin && (
          <>
            <button type="button" className="cx-top-place cx-top-setup" data-on={view === 'server' || undefined} data-alone={!rooms || undefined} onClick={onServer}>
              {t('shell.server')}
              <UpdateFigure />
            </button>
            <i className="cx-top-sep" aria-hidden="true" />
          </>
        )}

        {/*
         * Who has the player open, last on the line: their initial in a ring and their name, as the
         * admin's bar says who is in, in the quiet grey of a place not gone to, where the room beside it
         * is white. No fill and no colour: green says that something worked. It is the door to leaving.
         *
         * The ring is always there, empty while nobody is named: on a new server being set up, and on
         * one without accounts. It is where somebody will be, so the first account comes into a ring
         * that stands, the letter and then the name, without the ring being drawn again.
         *
         * It is the last stroke of the arrival: once the frame stands the ring draws itself, the letter
         * comes into it and the name comes out from behind it (`html[data-framed]` in `app.css`).
         */}
        <button
          type="button"
          className="cx-top-you"
          data-you-door
          data-nobody={session ? undefined : ''}
          data-alone={setup || (!rooms && !admin) || undefined}
          data-on={(session && youOpen) || undefined}
          aria-expanded={session ? youOpen : undefined}
          aria-label={session ? t('shell.signedInAs', { name: session.username }) : t('shell.nobodySignedIn')}
          disabled={!session}
          onClick={onYou}
        >
          <Initial name={session?.username ?? ''} drawn />
          <span className="cx-top-you-fold">
            <span className="cx-top-you-name">{session?.username ?? ''}</span>
            <ChevronGlyph size={11} className="cx-top-room-chev" />
          </span>
        </button>
      </div>
    </header>
  );
}

/**
 * Who has the player open, and the way out.
 *
 * Signing out ends this browser's session only: the admin's own sign-in, and other browsers, keep
 * theirs. The player then starts again at the door (`Root`).
 */
export function YouPanel({ session, onPhone, onHomeScreen, onAsApp }: { session: Session; /** The code for a phone. */ onPhone: () => void; /** How a tablet gets rid of the browser's bars. */ onHomeScreen: () => void; /** Where a computer's browser makes it an app. */ onAsApp: () => void }) {
  const t = useT();
  const full = useFullScreen();
  const install = useInstall();
  return (
    <>
      <div className="cx-you-head">
        <Initial name={session.username} big />
        <span className="cx-you-id">
          <span className="cx-you-name">{session.username}</span>
          <span className="cx-you-role">{session.admin ? t('shell.you.manages') : t('shell.you.listens')}</span>
        </span>
      </div>
      <div className="cx-you-row" data-still>
        {t('language.name')}
        <LanguageChoice />
      </div>
      {way === 'ios' && (
        <button type="button" className="cx-you-row" onClick={onHomeScreen}>
          {t('homeScreen.row')}
        </button>
      )}
      {way === 'android' && (
        <button type="button" className="cx-you-row" aria-pressed={full} onClick={() => setFullScreen(!full)}>
          {t('homeScreen.fullRow')}
          <i className="mono">{t(full ? 'homeScreen.on' : 'homeScreen.off')}</i>
        </button>
      )}
      {desk && (
        <button type="button" className="cx-you-row" onClick={() => (install ? void install() : onAsApp())}>
          {t(onMac ? 'asApp.mac' : 'asApp.computer')}
        </button>
      )}
      {!embedded && (
        <button type="button" className="cx-you-row" onClick={onPhone}>
          {t('onPhone.row')}
        </button>
      )}
      <button type="button" className="cx-you-row" onClick={session.signOut}>
        {t('shell.you.signOut')}
        <i className="mono">{t('shell.you.thisBrowser')}</i>
      </button>
    </>
  );
}

/**
 * A name's first letter in a ring: who, at a glance. `drawn` makes the ring a stroke, so the
 * arrival can draw it.
 */
function Initial({ name, big = false, drawn = false }: { name: string; big?: boolean; drawn?: boolean }) {
  return (
    <span className="cx-initial" data-big={big || undefined} data-drawn={drawn || undefined} aria-hidden="true">
      {drawn && (
        <svg className="cx-initial-ring" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="11.5" pathLength={1} />
        </svg>
      )}
      <span className="cx-initial-letter">{name.trim().charAt(0).toUpperCase()}</span>
    </span>
  );
}

/** The heart, bound to the music — the same rule the stage's `Favourite` follows. */
function BarFavourite({ cur }: { cur: Cur }) {
  const t = useT();
  const { available, saved, toggle } = useZoneFavorite(cur.music);
  if (!available) {
    return null;
  }
  return (
    <button
      type="button"
      className="cx-pbar-fav"
      data-on={saved ? '' : undefined}
      aria-label={saved ? t('shell.favourite.remove') : t('shell.favourite.add')}
      onClick={toggle}
    >
      <HeartGlyph size={16} filled={Boolean(saved)} />
    </button>
  );
}

/**
 * The switch of the room's amplifier, where the house switches one (`powerManager`). Off is off now: it stops the
 * music and does not wait for the time after which the amplifier goes off by itself. In a group the room leaves
 * first, so the others play on; a group that is not ours to change has no switch here.
 */
function BarPower({ cur }: { cur: Cur }) {
  const api = useApi();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const { zone } = cur;
  if (!zone?.powerState?.managed || (zone.group && zone.group.kind !== 'sonn')) {
    return null;
  }
  const on = zone.powerState.power === 'on';
  const turn = async (): Promise<void> => {
    setBusy(true);
    try {
      if (on && zone.group) {
        await api.leave(zone.id);
      }
      await api.setPower(zone.id, on ? 'off' : 'on');
    } catch {
      /* The glyph goes on saying what the amplifier is. */
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className="cx-pbar-ic cx-pbar-power"
      role="switch"
      aria-checked={on}
      disabled={busy}
      aria-label={t('shell.bar.power', { room: cur.name })}
      title={t(on ? 'shell.bar.powerOff' : 'shell.bar.powerOn', { room: cur.name })}
      onClick={() => void turn()}
    >
      <PowerGlyph size={16} />
    </button>
  );
}

export function PlayerBar({
  cur,
  playerOpen,
  onPlayer,
  onBrowse,
  onQueue,
  onCanvas,
  onHouse,
}: {
  cur: Cur;
  /** The record stands over the page now. */
  playerOpen: boolean;
  /** Open the record over the page, or close it back to the page. */
  onPlayer: () => void;
  onBrowse: () => void;
  onQueue: () => void;
  /** The record alone, full screen — the canvas rest, asked for. */
  onCanvas: () => void;
  /** The whole house, full screen — the gallery rest. Absent with one room. */
  onHouse?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  const music = cur.music;
  const artKey = artKeyOf(music?.track);
  /* Between songs a station names itself as the artist; it stands beside its logo already. */
  const words = [cur.artist !== cur.station?.name && cur.artist, cur.album && bareAlbum(cur.album), cur.via].filter(Boolean).join(' · ');

  return (
    <footer className="cx-pbar" data-empty={!cur.hasTrack || undefined}>
      <div className="cx-pbar-np">
        {music && cur.hasTrack ? (
          <button
            type="button"
            className="cx-pbar-cov"
            onClick={onPlayer}
            aria-label={playerOpen ? t('shell.bar.closeNowPlaying') : t('shell.bar.nowPlaying')}
            aria-pressed={playerOpen}
          >
            <Crossfade
              artKey={cur.ahead ?? artKey}
              cover={itemCoverCss(cur.ahead) ?? zoneSleeveCss(api, music, 120)}
              ms={700}
              render={(slot) => <span className="cx-pbar-cov-art" style={{ backgroundImage: slot.cover }} />}
            />
          </button>
        ) : (
          /* A quiet room has a page as well: what it keeps, and what else could play here. */
          <button
            type="button"
            className="cx-pbar-cov"
            data-empty
            disabled={!cur.zone}
            onClick={onPlayer}
            aria-label={playerOpen ? t('shell.bar.closeRoom') : t('shell.bar.openRoom')}
            aria-pressed={playerOpen}
          >
            <Mark className="cx-pbar-cov-mark" />
          </button>
        )}
        {cur.hasTrack ? (
          /* The words are the same door as the sleeve beside them: one small picture was a small
             thing to aim at for the way to the record. Not named twice for a reader. */
          <button type="button" className="cx-pbar-meta" onClick={onPlayer} tabIndex={-1} aria-hidden="true">
            <span className="cx-pbar-title">{mainTitle(cur.title)}</span>
            <span className="cx-pbar-sub">
              {words && <span className="cx-pbar-who">{words}</span>}
              {cur.station && (
                <span className="cx-pbar-station">
                  {cur.station.logoUrl && <i style={{ backgroundImage: itemCoverCss(cur.station.logoUrl) }} />}
                  <span>{cur.station.name}</span>
                </span>
              )}
              {!cur.showBar && cur.isLive && !cur.isLineIn && (
                <span className="cx-pbar-live">
                  <i />
                  {t('shell.bar.live')}
                </span>
              )}
            </span>
          </button>
        ) : (
          <div className="cx-pbar-meta">
            <button type="button" className="cx-pbar-title" disabled={!cur.zone} onClick={onPlayer} tabIndex={-1} aria-hidden="true">
              {cur.name || t('shell.bar.noRoom')}
            </button>
            <button type="button" className="cx-pbar-sub cx-pbar-link" onClick={onBrowse}>
              {t('shell.bar.nothingPlaying')}
            </button>
          </div>
        )}
        {cur.hasTrack && !cur.isLineIn && <BarFavourite cur={cur} />}
      </div>

      {/* How far along, as the bar's own upper edge: the line the frame draws there fills. The times
          stand at either side of the transport, each in a place of its own so nothing shifts. */}
      {cur.showBar && (
        <div className="cx-pbar-line">
          <Timeline cur={cur} bare />
        </div>
      )}
      <div className="cx-pbar-mid">
        <span className="cx-pbar-time mono" data-side="start">
          {cur.showBar ? cur.elapsed : null}
        </span>
        <Transport cur={cur} size="bar" />
        <span className="cx-pbar-time mono">{cur.showBar ? cur.remain : null}</span>
      </div>

      <div className="cx-pbar-right">
        {cur.zone && <VolumeRow cur={cur} className="cx-vol cx-pbar-vol" />}
        <BarPower cur={cur} />
        {/* The room's sheet: what follows, what was, what it keeps. A room always has the last. */}
        {cur.zone && (
          <button type="button" className="cx-pbar-ic" onClick={onQueue} aria-label={t('shell.bar.roomSheet')} title={t('shell.bar.roomSheetTitle')}>
            <QueueGlyph size={17} />
          </button>
        )}
        {/* What fills the screen stands apart from what opens over the page. */}
        {(onHouse || cur.hasTrack) && <span className="cx-top-sep cx-pbar-sep" aria-hidden="true" />}
        {onHouse && (
          <button type="button" className="cx-pbar-ic" onClick={onHouse} aria-label={t('shell.bar.house')} title={t('shell.bar.houseTitle')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <rect x="4" y="4" width="7" height="7" rx="1.5" />
              <rect x="13" y="4" width="7" height="7" rx="1.5" />
              <rect x="4" y="13" width="7" height="7" rx="1.5" />
              <rect x="13" y="13" width="7" height="7" rx="1.5" />
            </svg>
          </button>
        )}
        {cur.hasTrack && (
          <button type="button" className="cx-pbar-ic" onClick={onCanvas} aria-label={t('shell.bar.fullScreen')} title={t('shell.bar.fullScreenTitle')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        )}
      </div>
    </footer>
  );
}
