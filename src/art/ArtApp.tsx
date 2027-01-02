/**
 * The art player: the same rooms, the same API, the technology out of sight.
 *
 * This is the second face of one bundle (see `shell/useFace`), and it shares everything below the
 * presentation with the technical one — the client, the event stream, the zone store, the selected
 * room. What differs is what it is *for*: the artwork is the subject, the controls are quiet, and no
 * codec, sample rate or signal path appears anywhere. When you want to know what the audio is doing,
 * you switch face; that is the point of there being two.
 *
 * The shell is deliberately not responsive-by-CSS-alone. Desktop and phone get different component
 * trees (`Stage` vs `MobileStage`, a rail and a fader strip vs sheets and a bottom nav) because they
 * are different products: one has a pointer, a lot of width and every room on screen at once; the
 * other has a thumb, one column, and a player that must never scroll. A single tree bent by media
 * queries serves whichever one it was written for first.
 *
 * Everything modal is a sheet — bottom-anchored on a phone, centred on a desk, one component either
 * way. Grouping, the queue and the settings are decisions about the house rather than places in it,
 * so they overlay what you were doing instead of replacing it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApi, useServer } from '@/state/ServerContext';
import { useT } from '@/i18n';
import { useSelectedZone } from '@/state/useSelectedZone';
import { useFirstRun } from '@/state/FirstRunContext';
import { useSession } from '@/state/SessionContext';
import { useLocalPlayback } from '@/state/useLocalPlayback';
import { useMediaSession } from '@/state/useMediaSession';
import { sceneable, useScenes } from '@/state/useScenes';
import { useWakeLock } from '@/state/useWakeLock';
import { Mark } from '@/components/Mark';
import { UiWord } from '@/components/UiWord';
import { Stage, MobileStage } from '@/art/Stage';
import { useDialStations, type Dial } from '@/art/stations';
import { Signal } from '@/art/Signal';
import { PlayerBar, TopLine, YouPanel } from '@/art/Shell';
import { ServerPlace } from '@/art/Server';
import { canMove, RoomsSheet } from '@/art/Channels';
import { HomeHead, type HomeWord } from '@/art/HomeHead';
import { Listen, rowsThere, varied, type HomeRow, type HomeRows, type Pick as HomePick } from '@/art/Listen';
import { Gallery, Wall } from '@/art/Wall';
import { useEdges, useEscape } from '@/art/useEdges';
import { RoomSheet, roomTabFor, roomTabShown, type RoomTab } from '@/art/Rail';
import { SideHost } from '@/art/settings/Panel';
import { RightsPanel } from '@/art/settings/RightsPanel';
import { EarlierAside, useClearEarlier } from '@/art/useClearEarlier';
import { KeptAside, KeptList, useKept } from '@/art/Kept';
import { Browse, MiniBar, type BrowseNode } from '@/art/Browse';
import type { HeldRecord, Medium } from '@/art/Collection';
import { sourcesIn } from '@/art/FirstMusic';
import { FirstRun } from '@/art/FirstRun';
import { House } from '@/art/House';
import { PhoneHome } from '@/art/PhoneHome';
import { Painting, PAINTING_OUT_MS } from '@/art/Painting';
import { LightProvider, PaneLight, type Light } from '@/art/PaneLight';
import { homeAssistantReturn } from '@/state/homeAssistantReturn';
import { Configure } from '@/art/setup/Configure';
import type { RoomsConfig } from '@/api/client';
import { UnheardFigure } from '@/art/Unheard';
import { UpdateFigure } from '@/art/Updates';
import { useDiscAhead, useDiscs } from '@/art/Changer';
import { channelsOf, houseRooms, isLit, musicOf, turntableOf, useCur } from '@/art/useCur';
import { serviceOf, useResolved } from '@/art/useOrigin';
import { useFavorites, useQueue, useRecents } from '@/art/useCollections';
import type { ApiListeningPeriod } from '@/api/types';
import { Heard } from '@/art/Heard';
import { useHouseLately } from '@/art/useHouseLately';
import { useHouseAdded } from '@/art/useHouseAdded';
import { useForNow } from '@/art/useForNow';
import { useRoomMore } from '@/art/useRoomMore';
import { Favourites } from '@/art/Favourites';
import { ItemMenuProvider } from '@/art/ItemMenu';
import { useSheetPull } from '@/art/sheetPull';
import { mainTitle } from '@/lib/title';
import { artKeyOf } from '@/art/artKey';
import { useClock, useIdle } from '@/art/useIdle';
import { itemCoverCss, largeItemCoverCss } from '@/art/cover';
import { SHEET_OUT_MS, swap, useLeaving, type SwapScope } from '@/art/movement';
import { PlayerSheet } from '@/art/PlayerSheet';
import { raiseKeys } from '@/art/keyboard';
import { LanguageChoice } from '@/art/Language';
import { AsApp } from '@/art/AsApp';
import { OnPhone, usePhoneNext } from '@/art/OnPhone';
import { HomeScreen } from '@/shell/HomeScreen';
import { embedded, setFullScreen, useFullScreen, way } from '@/shell/browserBars';
import {
  ChevronGlyph,
  ForwardGlyph,
  GridGlyph,
  HomeGlyph,
  LineInGlyph,
  RadioGlyph,
  MoreGlyph,
  SearchGlyph,
  SpeakerGlyph,
} from '@/art/glyphs';
import type { ContentItem, ContentService } from '@/api/content';

/** Where the desktop tree ends and the phone tree begins. Matches `art.css`. */
const PHONE_MAX = 979;

/**
 * How long the room has to be left alone before the screen becomes the record.
 *
 * A minute. Long enough that it never fires while someone is deciding what to play, short enough that
 * the panel on the wall spends its day in the state that was designed for it rather than in the state
 * that was designed for being used.
 */
const IDLE_AFTER_MS = 60_000;

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent): void => setMatches(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/**
 * What the middle of the screen is showing.
 *
 * `signal` is the technical side of the product, and it is a view here rather than a second app
 * because that is all it ever was: one room's chain, meters and clock, which needs a room with
 * something playing in it and no shell of its own. See `art/Signal`.
 */
/** What has a word of its own in the top line; every other front is Music's. On a phone what the house owns is too. */
type Beside = 'radio' | 'inputs' | 'collection';
function besideMusic(tab: BrowseNode['tab'], phone: boolean): Beside | undefined {
  return tab === 'radio' || tab === 'inputs' || (tab === 'collection' && !phone) ? tab : undefined;
}

/**
 * What makes one visit to the catalogue a different visit from another: the place it starts at, and
 * at the front, the kind a door asked for — the phone's tabs `radio` and `inputs` have to arrive there
 * even when Music was already open three records deep.
 */
function browseKey(node: BrowseNode): string {
  return node.held ? `record:${node.held.inputId}:${node.held.record.id}` : (node.id ?? `front:${node.tab ?? ''}${node.setUp ? ':setup' : ''}`);
}

type View =
  | { kind: 'home' }
  /* `from`: opened from a row of Home, and back to it. */
  | { kind: 'browse'; node: BrowseNode; from?: 'house' }
  | { kind: 'signal' }
  /* The house as light: every room a window — the desk's home. See `House`. */
  | { kind: 'house' }
  /* What the house listened to, behind the server's page. See `Heard`. */
  | { kind: 'heard'; period: ApiListeningPeriod }
  /* What every room keeps, behind Home. See `Favourites`. */
  | { kind: 'favourites' }
  /* The server, an admin's place. See `ServerPlace`. */
  | { kind: 'server' };

/** Where a desk can be: Home, Music or, for an admin, the server. */
type Place = Extract<View, { kind: 'house' | 'favourites' | 'heard' | 'browse' | 'server' }>;

type Sheet = null | 'rooms' | 'queue' | 'more';

/** Whether the house can start it itself. What a phone sent is the phone's, and its sleeve went with the stream. */
const ownMusic = (source: string): boolean => !/^(bluetooth|airplay):/i.test(source);

/** How long what was put on has to sound before the page is left as it is. */
const STARTS_MS = 12_000;

/** What a row of Home holds, as the catalogue would have it: for its menu, and for its page where it has one. */
const asItem = (id: string, name: string, from: { artist?: string | undefined; service?: string; coverUrl?: string | undefined }, rest: Partial<ContentItem> = {}): ContentItem => ({
  id,
  name,
  kind: 'track',
  browsable: false,
  playable: true,
  service: from.service ?? '',
  ...(from.artist ? { artist: from.artist } : {}),
  ...(from.coverUrl ? { coverUrl: from.coverUrl } : {}),
  ...rest,
});

export function ArtApp({ arrived }: { /** The splash has gone. */ arrived: boolean }) {
  const api = useApi();
  const t = useT();
  const { zones: serverZones, status, synced, content } = useServer();
  const local = useLocalPlayback();

  /*
   * This device takes its place among the rooms — here too, not only in the technical face.
   *
   * The art face is the phone's face, and a phone player that can only *point at* other rooms is
   * a remote control. With the local destination merged in ("This phone", first in the list), the
   * rooms sheet offers the device in your hand alongside the kitchen, and picking it makes this a
   * music player in its own right — same components, same transport, audio out of this speaker.
   * The technical face has always done this; the phone face needing it more was an oversight.
   */
  const zones = useMemo(
    /* The server numbers browsers that share a name — "This browser 2" — so a house with four tabs open
       can tell them apart. In this tab there is only ever this one, so the number is noise. */
    () => (local.zone ? [{ ...local.zone, name: local.zone.name.replace(/ \d+$/, '') }, ...serverZones] : serverZones),
    [local.zone, serverZones],
  );
  const { zone, zoneId, select } = useSelectedZone(zones, synced);
  /*
   * A server without rooms, a music server that apps and devices play from: this browser is the one
   * place the sound can go, so there is no room to choose and no door to the rooms. The server's own
   * list counts, not this tab's; another browser plays on its own and is not a room of the house.
   */
  const roomless = synced && serverZones.length === 0;
  const phone = useMedia(`(max-width: ${PHONE_MAX}px)`);
  /* A new server, being set up: Home asks, and the frame keeps to the brand and the places. */
  const firstRun = useFirstRun();
  /* The way to a phone, and on one the way out of the browser. */
  const [onPhone, setOnPhone] = useState(false);
  const [homeScreen, setHomeScreen] = useState(false);
  const [asApp, setAsApp] = useState(false);
  const full = useFullScreen();
  usePhoneNext(arrived && !firstRun && !phone && !embedded && way === null, () => setOnPhone(true));

  /* A desk opens on the house. A phone's `home` is that already; a desk's is the record, which is
     not a place there but what the bar opens (see `over`). */
  const [view, setViewNow] = useState<View>(() => (phone ? { kind: 'home' } : { kind: 'house' }));
  /* The desk's place: the last of Home and Music that was gone to. It stays under the record. */
  const [place, setPlace] = useState<Place>({ kind: 'house' });
  /*
   * Configure: the house's rooms as an admin sets them up, opened from Setup and in its place. Its
   * configuration is read before it opens, so the rooms stand where they belong at once (see `Configure`).
   */
  const [configure, setConfigure] = useState<RoomsConfig | null>(null);
  /*
   * A change of view is one movement, not a cut.
   *
   * The old page leaves and the new one comes up a beat behind it; the top line and the bar, or on a
   * phone the head and the tabs, hold still because they did not change. See `movement.ts`.
   */
  const covered = useRef(false);
  const setView = useCallback((next: View, scope?: SwapScope): void => {
    const go = (): void => {
      setViewNow(next);
      if (next.kind === 'house' || next.kind === 'favourites' || next.kind === 'heard' || next.kind === 'browse' || next.kind === 'server') {
        setPlace(next);
        /* Any word of the line leaves it, Setup's own as well. */
        setConfigure(null);
      }
    };
    /* Under a sheet the page changes unseen: the sheet leaving is the movement. */
    if (covered.current) {
      go();
    } else {
      swap(go, scope);
    }
  }, []);
  /*
   * The phone's player, as a place you go rather than the place you start.
   *
   * Home used to *be* the player: opening the app put you in front of one record with the catalogue
   * a tab away. That is the right shape for a wall panel and the wrong one for a phone, where the
   * first question is almost always "what shall I put on" and only sometimes "what is on". So the
   * phone follows the shape every music app has settled on for good reasons — a home you browse, a
   * bar along the bottom that says what is playing, and the full player one press up from it.
   *
   * A layer over the app rather than a fourth view, because that is what it is: dismissing it puts
   * you back exactly where you were, mid-scroll in whatever you were reading.
   */
  const [playerOpen, setPlayerOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  /** Where the settings panel is drawn, once that is: the desk's column for it, or the phone's place. */
  const [sideHost, setSideHost] = useState<HTMLElement | null>(null);
  const side = useMemo(() => ({ host: sideHost, alone: phone }), [sideHost, phone]);
  /*
   * The rooms, under the top line — the desk's quick way to them.
   *
   * The room's button used to *go* to the Rooms page, which answered "also in the kitchen" by taking
   * away the record you were reading. On a desk it is a panel that comes down from the button and leaves
   * the page where it was: no scrim, no blur, gone on a press anywhere else. The phone keeps its sheet.
   *
   * The name at the end of the line opens one the same way (`YouPanel`), and the two are one state:
   * a line with two doors has one of them open at a time.
   */
  const [pop, setPop] = useState<'rooms' | 'you' | null>(null);
  const roomsPop = pop === 'rooms';
  /* Under its door: the right edge of the panel is the right edge of the door that opened it. */
  const [popRight, setPopRight] = useState(40);
  /* Both leave the way they came: mounted for as long as the way out takes. See `movement.ts`. */
  const roomsPopOut = useLeaving(roomsPop, SHEET_OUT_MS);
  const youPopOut = useLeaving(pop === 'you', SHEET_OUT_MS);
  const session = useSession();
  const admin = session?.admin === true;
  /* Configure, the rooms as an admin sets them up: from Setup, and done it is Setup again. */
  const startConfigure = useCallback((): void => {
    void api
      .roomsConfig()
      .then((config) =>
        swap(() => {
          setViewNow({ kind: 'server' });
          setPlace({ kind: 'server' });
          setConfigure(config);
        }),
      )
      .catch(() => undefined);
  }, [api]);
  /* The sources' setup on Music, from Setup. Which are in is asked first, so it opens with each in its place. */
  const startSources = useCallback((): void => {
    void api
      .serverConfig()
      .then(sourcesIn, () => undefined)
      .then((known) => setView({ kind: 'browse', node: { setUp: { known } } }));
  }, [api, setView]);
  /* Back from the sign-in at Home Assistant: it goes on where it was begun, on the Setup page or in configure. */
  useEffect(() => {
    const back = admin ? homeAssistantReturn() : null;
    if (back?.server) setView({ kind: 'server' });
    else if (back) startConfigure();
  }, [admin, startConfigure, setView]);
  const endConfigure = useCallback((): void => swap(() => setConfigure(null)), []);
  covered.current = sheet !== null || pop !== null || (phone && playerOpen);
  const [services, setServices] = useState<ContentService[]>([]);

  const plain = useCur(zone, zones);
  const discs = useDiscs(api, plain.music?.id, plain.hasTrack ? plain.music?.source?.changer : undefined, plain.title);
  const cur = useDiscAhead(plain, discs);
  const channels = useMemo(() => channelsOf(zones), [zones]);
  /* The room plays, or is only paused since: Home keeps that music forward, and does not turn over at a pause. */
  const sounded = useRef<number | null>(null);
  if (cur.isPlaying) {
    sounded.current = zoneId;
  }
  const sounding = cur.hasTrack && (cur.isPlaying || (sounded.current === zoneId && zone?.powerState.power !== 'off'));
  /*
   * The house's rooms, where they are shown as rooms: Home, the house at rest, configure. This
   * browser is a place to play, chosen in the room choice, not a room of the house.
   */
  const rooms = useMemo(() => houseRooms(serverZones), [serverZones]);
  const music = cur.music;
  /* Re-read when the record changes as well as when the queue does — see `useQueue`. */
  const { queue } = useQueue(music?.id ?? null, music?.source?.id);
  const serverRecents = useRecents(zone?.id ?? null);
  /* Cleared from its list or the room's sheet, the history is gone at once and can be taken back. */
  const earlier = useClearEarlier(zone?.id ?? null, serverRecents);
  const recents = earlier.shown;
  /* The house's own history, for a Home that is not known well enough yet. */
  const lately = useHouseLately(zones, true);
  const added = useHouseAdded(true);
  /* What the house would want to hear now, for Home on both. */
  const forNow = useForNow(lately, added, rooms.filter(isLit).map(({ music }) => mainTitle(music.track?.title ?? '')).join('\n'), phone || roomless);
  /* The light under the page, as the page shown sets it (`PaneLight`). */
  const [light, setLight] = useState<Light | null>(null);
  const putForward = forNow.map((item) => ({
    key: item.uri,
    title: item.title,
    sub: item.artist,
    cover: itemCoverCss(item.coverUrl),
    why: item.why,
    play: () => zone && void api.play(zone.id, item.uri),
  }));
  const { favorites, refresh: refreshFavorites } = useFavorites(zone?.id ?? null);
  /*
   * The room's sheet, and which of its lists is up: what follows, what was, what the room keeps.
   * Opened without a wish it shows the one that fits the room at that moment — see `roomTabFor`.
   */
  const [roomTab, setRoomTab] = useState<RoomTab>('next');
  const roomMore = useRoomMore(zone ?? null, cur, discs, admin, phone);
  const roomTabNow = roomTabShown(cur, recents.length > 0 || earlier.held, roomTab, discs, roomMore);
  const openRoom = (tab?: RoomTab): void => {
    setRoomTab(tab ?? roomTabFor(cur));
    setSheet('queue');
  };
  const kept = useKept(zone?.id ?? null, favorites, sheet === 'queue' && roomTabNow === 'kept', refreshFavorites);
  /* What the room played and what it keeps, as its page on a desk shows them. */
  const roomLately = recents
    /* A record, with a sleeve: an alert sound or a bare stream address is not something a room "played lately". */
    .filter((item) => item.coverUrl && item.source !== music?.source?.id)
    /* Nor is what is on now, which a service can give another id each time. */
    .filter((item) => !(item.title && item.title === music?.track?.title && item.artist === music.track.artist))
    .slice(0, 7)
    .map((item) => ({
      key: item.source,
      title: item.title || item.album || item.source,
      artist: item.artist,
      cover: itemCoverCss(item.coverUrl),
      play: () => zone && void api.play(zone.id, item.source),
    }));
  const roomKept = kept.shown.map((item) => ({
    key: String(item.id),
    title: item.name,
    artist: [item.artist, item.album].find((part) => part && part !== item.name) ?? '',
    cover: itemCoverCss(item.coverUrl),
    play: () => zone && void api.play(zone.id, item.source),
  }));
  const { scenes, recall, save } = useScenes();

  // The lock screen and the media keys follow the music of the room this face controls, read
  // where `useCur` reads it.
  useMediaSession(music);

  /*
   * A playing room keeps the screen on.
   *
   * The idle state below turns this face into a picture of the record, which is what a wall
   * panel is for — and the OS, seeing only an inputless minute, would blank it. Held while
   * audio flows and released when the house goes quiet, so a silent panel still sleeps.
   */
  useWakeLock(cur.isPlaying);

  /* The handle that says when the artwork changed: every dissolve is keyed off it. */
  const artKey = artKeyOf(music?.track);

  /*
   * Left alone, this becomes a picture of a record.
   *
   * Only while something is playing, and only on `home` — dimming the chrome away from a listing leaves
   * a wall of covers with no way to scroll them, and dimming a quiet house hides the only useful thing
   * on the screen. See `.cx-root[data-idle]`.
   */
  /*
   * The same picture, asked for.
   *
   * The resting state is the best thing this face does and the only way in was to *stop touching it for a
   * minute*, which is a strange thing to ask of someone who came to look at a record. So it is a place
   * now: `canvas` in the volume row opens it, and the timeout still arrives on its own for the panel on
   * the wall that nobody is holding.
   *
   * Two ways in, one state — `data-idle` stays the single attribute everything downstream keys off, so
   * there is no second look to keep in step with the first. What differs is only how you leave: the
   * timeout's version lifts the moment a pointer moves, because that is someone arriving at the panel;
   * the asked-for version does not, because a mouse resting on a desk would close a thing you opened on
   * purpose. That one leaves on a key or on a click of the page around the sleeve.
   */
  /*
   * Two things worth looking at when nobody is touching it, and they are not the same thing.
   *
   *  - `record` is the picture: this room's sleeve, hung, with its label under it.
   *  - `house` is the gallery: every room the same width, each showing what is playing in it. This is
   *    the one for a panel in a hallway, where the useful question is not *what is this* but *what is
   *    the house doing* — and it is the wall's own logic taken to its end, since the wall is already
   *    N panels with one of them wide.
   *
   * The timeout still arrives on its own and always chooses the record: a screen that dims itself is
   * answering "what is playing here", because here is where the person stopped touching it.
   */
  const [asked, setAsked] = useState<'record' | 'house' | null>(null);
  /* A phone is looked at to press something, and sleeps by itself; what rests is a panel or a desk. */
  const handheld = useMedia('(max-width: 599px), (max-width: 979px) and (max-height: 599px)');
  const timedOut = useIdle(
    IDLE_AFTER_MS,
    !handheld && !asked && !firstRun && cur.isPlaying && (view.kind === 'home' || view.kind === 'house') && sheet === null && pop === null,
  );
  const idle = asked !== null || timedOut;
  const rest = asked ?? (timedOut ? 'record' : null);
  /* On a desk: the record, its reading or the rest stands over the place. The whole house does from any page. */
  const over = view.kind === 'home' || view.kind === 'signal' || (view.kind === 'house' && idle) || rest === 'house';

  /*
   * Stillness, before rest.
   *
   * Six seconds without a pointer moving and the page's controls step back to a whisper — the title and
   * the sleeve stay, the transport, the shelf and the house go to a third — so a screen nobody is touching
   * is a poster with one word on it, long before the minute that turns it into the canvas. Any movement
   * brings everything back at once. Desk only; a phone is either in the hand or asleep.
   */
  const still = useIdle(6_000, !phone && !idle && cur.isPlaying && view.kind === 'home' && sheet === null && pop === null);
  const clock = useClock(idle);
  const painting = useLeaving(rest === 'record' && !phone, PAINTING_OUT_MS);

  /* Leaving what was asked for. Any key at all, the way a screensaver has always ended. */
  useEffect(() => {
    if (!asked) {
      return undefined;
    }
    const onKey = (): void => setAsked(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asked]);

  /*
   * And the moment there is nothing to look at, it closes itself rather than resting on an empty page.
   *
   * `hasTrack`, not `isPlaying`. The timeout above is right to insist on playing — dimming a screen
   * nobody asked to dim, in a room that has stopped, hides the one useful thing on it. But a record that
   * is paused is still a picture, and the door said so: `canvas` appears whenever there is a track, so
   * guarding the *state* on playback meant pressing it on a paused room opened and shut the canvas in
   * one frame. Two conditions for one thing is how a control ends up doing nothing.
   */
  useEffect(() => {
    if (asked && !((asked === 'house' || (cur.hasTrack && (view.kind === 'home' || view.kind === 'house'))) && sheet === null)) {
      setAsked(null);
    }
  }, [asked, cur.hasTrack, view.kind, sheet]);

  /*
   * The queue down the right edge and the house along the bottom, folded.
   *
   * One piece of state for both, because the rules are about the pair — see `useEdges`.
   */
  const edges = useEdges();
  useEscape(edges.open !== null, edges.closeAll);

  // The dim folds both, and a sheet does too: a panel behind a modal is a panel nobody can reach.
  useEffect(() => {
    if (idle || sheet !== null) {
      edges.closeAll();
    }
  }, [idle, sheet, edges]);

  useEffect(() => {
    if (!content.available) {
      return;
    }
    void content
      .services()
      .then(setServices)
      .catch(() => setServices([]));
  }, [content]);


  /**
   * The next few entries as sleeves, for the room's shelf.
   *
   * Four, because the shelf sits under a composition rather than beside it: five starts competing with
   * the record above them, and three is not a shelf. A live source has no running order, so it has no
   * shelf either — which is honest, and is also why this is empty rather than absent.
   */
  const upNext = useMemo(() => {
    if (queue.currentIndex === null || cur.isLive) {
      return [];
    }
    return queue.items.slice(queue.currentIndex + 1, queue.currentIndex + 9).map((item) => ({
      key: item.id,
      title: item.title,
      artist: item.artist,
      cover: itemCoverCss(item.coverUrl),
      duration: item.duration,
      play: () => music && void api.queuePlay(music.id, item.id),
    }));
  }, [queue, cur.isLive, api, music]);

  /** The entry after the one playing, for the canvas's one line about the future. */
  const nextUp = useMemo(() => {
    if (queue.currentIndex === null) {
      return null;
    }
    const next = queue.items[queue.currentIndex + 1];
    return next ? { title: next.title, artist: next.artist, cover: itemCoverCss(next.coverUrl) } : null;
  }, [queue]);

  /**
   * Music in another room, for a room with none — see `Stage`'s `elsewhere`. The first channel playing
   * something that is not this one; joining it is the same call the desk's `join` makes.
   */
  const elsewhere = useMemo(() => {
    if (cur.hasTrack || !zone) {
      return undefined;
    }
    const other = channels.find(
      (channel) => channel.playing && channel.hasTrack && !channel.members.some((member) => member.id === zone.id),
    );
    if (!other) {
      return undefined;
    }
    return {
      room: other.music.name,
      title: other.music.track?.title ?? '',
      join: () => void api.join(zone.id, other.music.id).catch(() => undefined),
    };
  }, [cur.hasTrack, zone, zones, channels, api]);

  /** How many entries follow the one playing — the number the shelf's label carries. */
  const upNextTotal =
    queue.currentIndex === null || cur.isLive ? 0 : Math.max(0, queue.total - queue.currentIndex - 1);

  /*
   * The house as pages you turn.
   *
   * Every room is a page of one magazine: the next room slides in as a page does, with its own record and
   * its own colour. Shift with the arrows, a horizontal wheel or trackpad swipe on the stage, or the edge
   * of the page under the pointer. `turn` carries the direction for the animation and a nonce so two
   * turns in a row both play; it clears itself once the page has landed.
   */
  const [turn, setTurn] = useState<{ dir: 'left' | 'right'; at: number } | null>(null);
  const turnRoom = useCallback(
    (dir: 'left' | 'right') => {
      if (channels.length < 2) {
        return;
      }
      const mine = musicOf(zone, zones)?.id ?? null;
      const at = channels.findIndex((channel) => channel.music.id === mine);
      const next = channels[(at + (dir === 'right' ? 1 : -1) + channels.length) % channels.length];
      if (!next) {
        return;
      }
      setTurn({ dir, at: Date.now() });
      select(next.music.id);
    },
    [channels, zone, zones, select],
  );
  useEffect(() => {
    if (!turn) {
      return undefined;
    }
    const timer = window.setTimeout(() => setTurn(null), 700);
    return () => window.clearTimeout(timer);
  }, [turn]);

  /*
   * Where the record playing here came from, as somewhere you can go.
   *
   * Every other player has this behind a context menu; here the artist's name and the album's name are
   * already printed on the page, so they are the doors — see `Stage`'s `Origin`. Resolved by name in
   * the service the room is playing from (`useOrigin`), which is the only route the contract offers:
   * a track's album and artist are words, not ids.
   */
  const playingService = serviceOf(music, services);
  /* Not gated on `isLive`: that reads `source.seekable`, which at least one provider says `false` to for
     an ordinary album track (the queue rail carries the same note). A station simply has no album, and
     its service cannot search, so it answers nothing and no door is drawn. */
  const originAlbum = useResolved('album', cur.album, playingService, cur.artist);
  const originArtist = useResolved('artist', cur.artist, playingService);
  const origin = useMemo(() => ({ album: originAlbum, artist: originArtist }), [originAlbum, originArtist]);
  const openOrigin = useCallback(
    (item: ContentItem) => {
      setPlayerOpen(false);
      setSheet(null);
      setView({
        kind: 'browse',
        node: { id: item.id, label: item.name, ...(item.coverUrl ? { seed: item } : {}) },
      });
    },
    [],
  );

  /* What stood on the turntable of a room, as its page among the records of the house. */
  const openRecord = useCallback(
    (held: HeldRecord) => {
      setPlayerOpen(false);
      setSheet(null);
      setView({ kind: 'browse', node: { held, label: held.record.album } });
    },
    [],
  );
  const openCollection = useCallback((only: Medium) => setView({ kind: 'browse', node: { tab: 'collection', only } }), []);

  /* The dial, for a room on a station: the others beside it, read the first time a room plays the radio. */
  const dialStations = useDialStations(cur.hasTrack ? music?.source : null);
  const goHome = (): void => setView({ kind: 'home' });
  /*
   * The record on a desk: opened from the bar, and closed back to the place it stands over.
   *
   * It was a word in the frame beside Home and Music, and a sleeve in the bar that went to the same
   * page. A phone never had the word: its player comes up out of its bar. So does this one now.
   */
  const closePlayer = useCallback((): void => setView(place), [setView, place]);
  /* To Home from there: where something else is chosen, and where a room without music has its page. */
  const chooseElse = useCallback((): void => setView({ kind: 'house' }), [setView]);
  /* The machines have a page of their own in a room that is quiet: their discs and records. */
  const quiet = !cur.hasTrack || (music?.state === 'stopped' && !music.source?.changer && !turntableOf(cur));
  const togglePlayer = (): void => (view.kind === 'home' ? closePlayer() : quiet ? chooseElse() : goHome());
  useEscape(
    !phone && view.kind === 'home' && !idle && sheet === null && pop === null && edges.open === null,
    closePlayer,
  );
  /*
   * The rooms: a panel over the bar on a desk, a sheet from the foot on a phone — and no page.
   *
   * There was one, a place in the frame beside Home and Music. Once the panel could do everything
   * the page did, the page was the same list a second time, a long way from the bar it belongs to.
   */
  const togglePop = (which: 'rooms' | 'you'): void => {
    /* The rooms have doors on the page as well; their panel still hangs from the line's. */
    const door = document.querySelector(which === 'rooms' ? '.cx-top [data-rooms-door]' : '.cx-top [data-you-door]');
    if (door) {
      setPopRight(Math.round(document.documentElement.clientWidth - door.getBoundingClientRect().right));
    }
    setPop((open) => (open === which ? null : which));
  };
  const openRooms = (): void => {
    if (phone) {
      setSheet('rooms');
    } else {
      togglePop('rooms');
    }
  };
  /* From the record on a desk: the same panel, asking at once where to. */
  const [asksWhere, setAsksWhere] = useState(false);
  useEffect(() => {
    if (pop !== 'rooms') {
      setAsksWhere(false);
    }
  }, [pop]);
  const moveMusic = (): void => {
    setAsksWhere(true);
    if (pop !== 'rooms') {
      togglePop('rooms');
    }
  };
  const closePop = useCallback((): void => setPop(null), []);
  /* One room is no house to look at. */
  const showWall =
    rooms.length > 1
      ? (): void => {
          setPop(null);
          setAsked('house');
        }
      : undefined;
  useEscape(pop !== null, closePop);
  /* A press anywhere that is not the panel or one of the doors puts it away — and still does what it
     was a press on, because the panel never covered the page in the first place. A window that
     changes size moves the doors, so the panel goes rather than hang where its door was. */
  useEffect(() => {
    if (pop === null) {
      return undefined;
    }
    const onDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.cx-roompop, .cx-hr, [data-rooms-door], [data-you-door]')) {
        setPop(null);
      }
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', closePop);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', closePop);
    };
  }, [pop, closePop]);
  /* It belongs to the desk's frame: gone with the frame, and with the rest. */
  useEffect(() => {
    if (pop !== null && (phone || idle)) {
      setPop(null);
    }
  }, [pop, phone, idle]);
  /* Home on a desk: what plays here, and the rows to put something on from (`HomeHead`). */
  const homeRows: HomeRows = {
    now: varied(
      forNow.filter((item) => ownMusic(item.uri)).map((item) => ({
        key: item.uri,
        title: item.title,
        artist: item.artist,
        why: item.why,
        cover: itemCoverCss(item.coverUrl),
        large: largeItemCoverCss(item.coverUrl),
        item: asItem(item.uri, item.title, item, { kind: item.kind as ContentItem['kind'], browsable: item.page }),
        album: item.kind === 'album' ? item.title : '',
      })),
    ),
    kept: kept.shown.map((item) => ({
      key: String(item.id),
      title: item.name,
      artist: [item.artist, item.album].find((part) => part && part !== item.name) ?? '',
      why: '',
      /* An input of the speaker, which has no sleeve. */
      input: item.source.startsWith('speaker:'),
      cover: itemCoverCss(item.coverUrl),
      large: largeItemCoverCss(item.coverUrl),
      item: asItem(item.source, item.name, item, { playable: !item.source.startsWith('speaker:') }),
      album: item.album || item.name,
    })),
    lately: lately.filter((item) => ownMusic(item.source)).map((item) => ({
      key: item.source,
      title: mainTitle(item.title || item.album || item.source),
      artist: item.artist,
      why: t('forNow.why.lately', { room: item.room }),
      cover: itemCoverCss(item.coverUrl),
      large: largeItemCoverCss(item.coverUrl),
      item: asItem(item.source, mainTitle(item.title || item.album || item.source), item),
      album: item.album,
    })),
  };
  const [rowAsked, setRowAsked] = useState<HomeRow>('now');
  const rowsOf = rowsThere(homeRows);
  const homeRow = rowsOf.includes(rowAsked) ? rowAsked : (rowsOf[0] ?? 'now');
  const playsHere = view.kind === 'home';
  const headed = !phone && !firstRun && !roomless && !idle && (playsHere || view.kind === 'house');
  const toWord = (word: HomeWord): void => {
    if (word === 'playing') {
      setView({ kind: 'home' }, 'inner');
      return;
    }
    /* Under what plays the row changes unseen; between two rows only what stands in the places does. */
    setRowAsked(word);
    if (playsHere) setView({ kind: 'house' }, 'inner');
  };
  /* It opens on what plays. Which room that is asked of settles under the splash, so it is followed until that goes. */
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (phone || !zone || (arrived && opened.current)) return;
    opened.current = true;
    const first: View = quiet || roomless || firstRun ? { kind: 'house' } : { kind: 'home' };
    setViewNow((now) => ((now.kind === 'house' || now.kind === 'home') && now.kind !== first.kind ? first : now));
  }, [phone, zone, arrived, quiet, roomless, firstRun]);
  /*
   * Put on from a row of Home: when it sounds here, Home goes on to what plays, where its sleeve stands in the same
   * place. Until then the row holds it in front. Gone elsewhere in the meantime, there is nothing to go on from.
   */
  const sounds = sounding ? `${music?.source?.id ?? ''}|${cur.title}|${cur.artist}` : '';
  const [starting, setStarting] = useState<{ key: string; zoneId: number; was: string } | null>(null);
  const putOn = (pick: HomePick): void => {
    if (!zone) return;
    setStarting({ key: pick.key, zoneId: zone.id, was: sounds });
    api.play(zone.id, pick.item.id).catch(() => setStarting(null));
  };
  const choosing = view.kind === 'house' && starting?.zoneId === zone?.id;
  useLayoutEffect(() => {
    if (!starting) return undefined;
    if (!choosing) {
      setStarting(null);
      return undefined;
    }
    if (sounds && sounds !== starting.was) {
      setView({ kind: 'home' }, 'inner');
      return undefined;
    }
    const timer = window.setTimeout(() => setStarting(null), STARTS_MS);
    return () => window.clearTimeout(timer);
  }, [starting, choosing, sounds, setView]);
  const openBrowse = (node: BrowseNode = {}): void => setView({ kind: 'browse', node });
  /* The words that lead to a front. From the player over it, back to where one was in it; pressed
     while it is what is open, to its beginning. */
  const goFront = (tab?: Beside): void => {
    const under = phone ? view : place;
    const covered = phone ? playerOpen : view.kind !== 'browse';
    setPlayerOpen(false);
    /* Gone to another place, the question goes with the one it was asked in. */
    setFinding(false);
    searchedFrom.current = null;
    if (covered && under.kind === 'browse' && !under.node.id && !under.node.held && besideMusic(under.node.tab, phone) === tab) {
      setView(under);
    } else {
      openBrowse(tab ? { tab } : {});
    }
  };

  const dial: Dial | undefined =
    music && dialStations.stations.length > 0
      ? { ...dialStations, onPlay: (station) => void api.play(music.id, station.id), onAll: () => goFront('radio') }
      : undefined;

  /*
   * Search: the question at the head of Music, asked from anywhere by the glass in the top line or
   * by `/`. It asks the whole catalogue. Put away with nothing found to go on with, it goes back to
   * where it was asked; gone on into a record, it stays there (`Browse`'s `search.onEnd`).
   */
  const [finding, setFinding] = useState(false);
  const searchedFrom = useRef<View | null>(null);
  const find = (): void => {
    /* Music's own question; the radio and the inputs stand beside it, as Home does. */
    const music = view.kind === 'browse' && view.node.tab !== 'radio' && view.node.tab !== 'inputs' ? view.node : null;
    if (!finding) searchedFrom.current = music ? null : view;
    setFinding(true);
    openBrowse({ ...music, find: Date.now(), fromRadio: view.kind === 'browse' && view.node.tab === 'radio' });
  };
  const endFind = useCallback((back: boolean): void => {
    setFinding(false);
    /* Gone on into a record it is not over: back from there the question is open again. */
    if (!back) return;
    const from = searchedFrom.current;
    searchedFrom.current = null;
    if (from) setView(from);
  }, []);
  const findAgain = useCallback((): void => setFinding(true), []);
  /* Gone from Music some other way, the question goes with it. */
  useEffect(() => {
    if (view.kind !== 'browse') {
      setFinding(false);
      searchedFrom.current = null;
    }
  }, [view.kind]);

  /* Into the reading and back out. */
  const openSignal = (): void => setView({ kind: 'signal' });
  const leaveSignal = useCallback((): void => setView({ kind: 'home' }), []);

  /* The one shortcut a view that covers the player owes you. The door in the band is the discoverable
     half; this is for the hand already on the keyboard. */
  useEscape(view.kind === 'signal' && pop === null, leaveSignal);
  const leaveHeard = useCallback((): void => setView({ kind: 'server' }), [setView]);
  useEscape(view.kind === 'heard' && pop === null && sheet === null, leaveHeard);
  const openFavourites = useCallback((): void => {
    setSheet(null);
    setPlayerOpen(false);
    setView({ kind: 'favourites' });
  }, [setView]);
  const leaveFavourites = useCallback((): void => setView({ kind: phone ? 'home' : 'house' }), [setView, phone]);
  useEscape(view.kind === 'favourites' && pop === null && sheet === null, leaveFavourites);

  /*
   * The keys a player on a desk is expected to answer.
   *
   * Space plays and pauses, the arrows seek and set the level, `n` and `p` skip, `/` puts the cursor
   * in the search field. Never while typing — an input, a textarea, anything editable — and never with a
   * modifier held, so the browser's own shortcuts stay its own. Nothing is drawn for these: a player
   * that labels its space bar is a player that does not trust it.
   */
  useEffect(() => {
    if (phone) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.closest('input, textarea, select, [contenteditable="true"]') !== null)) {
        return;
      }
      const room = music;
      switch (event.key) {
        case ' ':
          if (room && cur.hasTrack) {
            event.preventDefault();
            void (cur.isPlaying ? api.pause(room.id) : api.play(room.id));
          }
          break;
        case 'ArrowRight':
        case 'ArrowLeft':
          if (event.shiftKey) {
            /* Shift turns the page: the next room, or the one before. */
            event.preventDefault();
            turnRoom(event.key === 'ArrowRight' ? 'right' : 'left');
          } else if (room && cur.showBar && cur.seekable && cur.durationSec > 0) {
            event.preventDefault();
            const next = cur.elapsedSec + (event.key === 'ArrowRight' ? 10 : -10);
            void api.seek(room.id, Math.max(0, Math.min(cur.durationSec, Math.round(next))));
          }
          break;
        case 'ArrowUp':
        case 'ArrowDown':
          if (zone) {
            event.preventDefault();
            const max = zone.volumeLimits.max ?? 100;
            const step = event.shiftKey ? 5 : 2;
            const next = zone.volume + (event.key === 'ArrowUp' ? step : -step);
            void api.setVolume(zone.id, Math.max(0, Math.min(max, next)));
          }
          break;
        case 'n':
          if (room && cur.hasTrack && cur.can.skip) {
            void api.next(room.id);
          }
          break;
        case 'p':
          if (room && cur.hasTrack && cur.can.skip) {
            void api.previous(room.id);
          }
          break;
        case '/':
          event.preventDefault();
          /* To the question, wherever this was pressed — see `BrowseNode.find`. */
          find();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phone, music, zone, cur, api, view, turnRoom]);

  /*
   * And the moment there is nothing to read, it closes itself.
   *
   * The same rule the canvas has, for the same reason and deliberately not a different one: two
   * answers to "the record went away while I was looking at it" is how a window becomes
   * unpredictable. `hasTrack`, not `isPlaying` — a paused room still has a chain, a format and a
   * clock lock worth reading, and pausing from the band must not throw you out of the view you
   * pressed pause in.
   */
  useEffect(() => {
    if (view.kind === 'signal' && !cur.hasTrack) {
      setView({ kind: 'home' });
    }
  }, [view.kind, cur.hasTrack]);

  /* What the middle of the screen shows. One tree, placed by the phone directly and by the desk in its pane. */
  const body = (
    <div className="cx-body">
      <div className="cx-main-wrap">
        <div className="cx-content-row">
          <main className="cx-main" data-home={headed || undefined}>
            {/*
             * On a desk with music in the house, the wall is the shell — and what the room is doing
             * goes *inside* its panel.
             *
             * Browsing used to replace the whole screen, which put a page with a menu bar over a
             * player that had just spent its whole design becoming a room. It also lost the one thing
             * a browser needs to be unambiguous about: which room this is going to play in. Inside the
             * panel, between the slivers, that question answers itself — you are looking for something
             * *in this room*, and the rest of the house is still standing either side of it.
             *
             * A quiet house has no wall to put anything in, so it keeps the old shape: the welcome
             * screen, or a listing at full width.
             */}
            {/*
             * The deck stands on its own, edge to edge.
             *
             * Browsing goes *inside* the wall because the question it raises — which room is this
             * going to play in — is answered by the rooms standing either side of it. The deck
             * raises no such question: it is one room's instruments, and the only thing 152px of
             * other rooms' spines does here is take the width the spectrum wanted. A rack is
             * edge to edge or it is a widget.
             */}
            {!phone ? (
              <>
                {headed && (
                  <HomeHead
                    zone={zone}
                    words={['playing', ...rowsOf]}
                    quiet={quiet}
                    at={playsHere ? 'playing' : homeRow}
                    onAt={toWord}
                    elsewhere={channels
                      .filter((channel) => channel.playing && !channel.members.some((member) => member.id === zoneId))
                      .map((channel) => ({
                        key: channel.key,
                        room: channel.members.map((member) => member.name).join(' + '),
                        title: channel.music.track?.title ? mainTitle(channel.music.track.title) : (channel.music.source?.name ?? ''),
                        go: () => select(channel.members[0]!.id),
                      }))}
                    onRooms={openRooms}
                  />
                )}
                {/*
                 * The place, and what stands over it.
                 *
                 * Home and Music are the desk's two places. The record, its reading and the rest are
                 * not a third: they come up over the place you were in, which stays as it was under
                 * them, a search half typed and a list scrolled to M included, so that closing the
                 * record is a way back and not a new visit. Hidden and inert meanwhile, not gone.
                 */}
                <div className="cx-place" data-under={over || undefined} {...(over ? { inert: '' } : null)}>
                  {firstRun ? (
                    <FirstRun zones={serverZones} />
                  ) : place.kind === 'server' && configure && admin ? (
                    <Configure
                      zones={serverZones}
                      config={configure}
                      currentId={zone?.id ?? null}
                      onConfig={setConfigure}
                      onDone={endConfigure}
                    />
                  ) : place.kind === 'server' ? (
                    <ServerPlace onHeard={() => setView({ kind: 'heard', period: 'month' })} onRooms={phone ? undefined : startConfigure} onSources={startSources} />
                  ) : place.kind === 'heard' ? (
                    <Heard opened={place.period} onBack={leaveHeard} />
                  ) : place.kind === 'favourites' ? (
                    <Favourites zones={serverZones} currentId={zone?.id ?? null} onBack={leaveFavourites} />
                  ) : place.kind === 'house' && !roomless ? (
                    <Listen
                      zone={zone}
                      playing={
                        sounding
                          ? { title: mainTitle(cur.title), artist: cur.artist || cur.via || cur.source, album: cur.station?.name ?? cur.album }
                          : null
                      }
                      onMusic={() => openBrowse()}
                      starting={starting?.key ?? null}
                      onPlay={putOn}
                      onOpen={(item) => setView({ kind: 'browse', from: 'house', node: { id: item.id, label: item.name, ...(item.coverUrl ? { seed: item } : {}) } })}
                      rows={homeRows}
                      which={homeRow}
                      scenes={scenes.slice(0, 8).map((scene) => ({
                        key: scene.id,
                        title: scene.name,
                        cover: scene.coverUrl,
                        play: () => void recall(scene),
                      }))}
                      onFavourites={openFavourites}
                    />
                  ) : place.kind === 'house' ? (
                    <House
                      onFavourites={openFavourites}
                      rooms={rooms}
                      currentId={zone?.id ?? null}
                      scenes={scenes.slice(0, 8).map((scene) => ({
                        key: scene.id,
                        title: scene.name,
                        sub: scene.rooms.map((room) => room.name).join(' + '),
                        cover: scene.coverUrl,
                        play: () => void recall(scene),
                      }))}
                      lately={lately.slice(0, 8).map((item) => ({
                        key: item.source,
                        title: mainTitle(item.title || item.album || item.source),
                        sub: item.artist,
                        cover: itemCoverCss(item.coverUrl),
                        room: item.room,
                        service: item.service
                          ? (services.find((service) => service.id === item.service || item.service.startsWith(`${service.id}@`))?.name ?? '')
                          : t('artApp.library'),
                        play: () => zone && void api.play(zone.id, item.source),
                      }))}
                      roomless={roomless}
                      onMusic={() => openBrowse()}
                      forNow={putForward}
                      heldRoom={zone?.name}
                      onOpen={(zoneId) => {
                        select(zoneId);
                        setView({ kind: 'home' });
                      }}
                      onSaveScene={
                        sceneable(musicOf(zone, zones))
                          ? () => {
                              const who = musicOf(zone, zones);
                              if (!who) return;
                              const name = window.prompt(t('artApp.nameMoment'), who.track?.title || who.source?.name || '');
                              if (name?.trim()) save(who, zones, name.trim());
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <Wall>
                      <Browse
                        zone={zone}
                        zones={zones}
                        root={place.node}
                        onCollection={openCollection}
                        services={services}
                        onExit={place.from ? chooseElse : goHome}
                        from={place.from !== undefined}
                        onOpenRooms={openRooms}
                        search={{ asked: finding, onEnd: endFind, onAgain: findAgain }}
                        phone={false}
                        // Remount on a different root so the internal path stack starts fresh rather than
                        // keeping the last service's trail.
                        key={browseKey(place.node)}
                      />
                    </Wall>
                  )}
                </div>
                {over && (
                  <div className="cx-over">
                    {view.kind === 'signal' && zone && rest !== 'house' ? (
                      <Signal cur={cur} zone={zone} onLeave={leaveSignal} bare />
                    ) : (
                      <Wall>
                        {rest === 'house' ? (
                          /* The house at rest: every room the same width — see `Gallery`. */
                          <Gallery
                            rooms={rooms}
                            currentId={zone?.id ?? null}
                            onSelect={select}
                            onLeave={() => setAsked(null)}
                          />
                        ) : (
                          <Stage
                            cur={cur}
                            discs={discs}
                            /* Inside the frame the record is a composition; at rest the frame steps back and the
                               record has the window, which is the spread's own argument. */
                            spread={idle}
                            upNextRows={7}
                            lately={roomLately}
                            dial={dial}
                            /* Home has them, a word further. */
                            kept={headed ? undefined : roomKept}
                            headed={headed}
                            origin={origin}
                            onOpenOrigin={openOrigin}
                            queue={queue}
                            onElse={chooseElse}
                            onEditKept={() => openRoom('kept')}
                            earlier={earlier}
                            onSignal={openSignal}
                            onLeaveCanvas={() => setAsked(null)}
                            resting={idle}
                            onOpenRooms={openRooms}
                            onMove={canMove(channels.find((channel) => channel.members.some((member) => member.id === zoneId)), zones, local.zone?.id ?? null) ? moveMusic : undefined}
                            onOpenQueue={() => openRoom()}
                            onBrowse={() => openBrowse()}
                            onOpenRecord={openRecord}
                            upNext={upNext}
                            upNextTotal={upNextTotal}
                            elsewhere={elsewhere}
                          />
                        )}
                      </Wall>
                    )}
                  </div>
                )}
              </>
            ) : view.kind === 'server' ? (
              <ServerPlace onHeard={() => setView({ kind: 'heard', period: 'month' })} onRooms={phone ? undefined : startConfigure} onSources={startSources} />
            ) : view.kind === 'heard' ? (
              <Heard opened={view.period} onBack={leaveHeard} />
            ) : view.kind === 'favourites' ? (
              <Favourites phone zones={serverZones} currentId={zone?.id ?? null} onBack={leaveFavourites} />
            ) : view.kind === 'browse' ? (
              <Browse
                zone={zone}
                zones={zones}
                root={view.node}
                onCollection={openCollection}
                services={services}
                onExit={goHome}
                onOpenRooms={() => setSheet('rooms')}
                search={{ asked: finding, onEnd: endFind, onAgain: findAgain }}
                phone
                key={browseKey(view.node)}
              />
            ) : view.kind === 'signal' && zone ? (
              /* One column of instruments, read one at a time down the page — which is what a phone
                 can honestly do with a deck, and what it never could with a whole second shell. */
              <Signal cur={cur} zone={zone} onLeave={leaveSignal} />
            ) : (
              /*
               * Home is where you decide what to play.
               *
               * On a phone that is *always* true now — the record you are listening to lives in
               * the bar along the bottom and in the player above it — while a desk keeps the
               * stage on home and only falls back to this when the whole house is quiet, because
               * a desk has the width to be both at once and a wall panel should show the record.
               */
              firstRun ? (
                <FirstRun zones={serverZones} />
              ) : (
                <PhoneHome
                  rooms={rooms}
                  currentId={zone?.id ?? null}
                  forNow={putForward}
                  heldRoom={zone?.name}
                  scenes={scenes.map((scene) => ({
                    key: scene.id,
                    title: scene.name,
                    cover: itemCoverCss(scene.coverUrl),
                    play: () => void recall(scene),
                  }))}
                  /* A room with a record opens on the record. A quiet one has no record to show: it opens
                     its sheet on what it keeps, which is how music starts there. */
                  onOpen={(channel) => {
                    select(channel.room.id);
                    if (channel.hasTrack) {
                      setPlayerOpen(true);
                    } else {
                      openRoom('kept');
                    }
                  }}
                  onFavourites={openFavourites}
                />
              )
            )}
          </main>
        </div>

      </div>
    </div>
  );

  return (
    <div
      className="cx-root"
      data-shell={!phone || undefined}
      data-idle={idle || undefined}
      /* Which room the wash is lighting — see `.cx-bg-scrim`: a record's colour belongs to the page
         that is showing that record, and nowhere near a wall of thirty other people's covers. */
      data-view={view.kind}
      data-rest={rest ?? undefined}
      data-still={still || undefined}
      data-turn={turn?.dir}
    >
      {/* One menu for every row and sleeve under it: see `ItemMenu`. */}
      <ItemMenuProvider zone={zone} zones={serverZones}>
      {/* The settings panel's column at the desk's right: see `SettingsPanel`. */}
      <SideHost.Provider value={side}>

      {/* The record as paint, behind the full screen of it: see `Painting`. */}
      {painting.shown && music?.track?.coverUrl && (
        <Painting
          zoneId={music.id}
          cover={api.coverUrl(music.id, { size: 320, cacheKey: music.track.coverUrl })}
          playing={cur.isPlaying}
          heard={!cur.outside}
          rate={cur.zone?.output?.capabilities?.visualizer?.rateMax ?? 30}
          leaving={painting.leaving}
        />
      )}

      {/* The dimmed screen's one readout: a panel on a wall is also a clock — and a calendar. */}
      {idle && (
        <span className="cx-idle-clock disp">
          {clock.time}
          <i className="cx-idle-date mono">{clock.date}</i>
        </span>
      )}

      {/*
       * The one measurement the poster keeps: how far into the record the room is, as a light
       * along the bottom edge rather than a bar with a knob. Faint enough to ignore, present
       * enough to answer the glance from across the room. Only when there is a position at all —
       * a station gets nothing, which is honest.
       */}
      {idle && cur.showBar && (
        <span className="cx-idle-progress" aria-hidden="true">
          <i style={{ width: cur.pct }} />
        </span>
      )}

      {/* And the one thing about the future a glance from across the room might want: what is next.
          Bottom-left, in the greys the clock uses, so the record stays the only bright thing. */}
      {idle && rest === 'record' && nextUp && (
        <span className="cx-idle-next" aria-hidden="true">
          {nextUp.cover && <i className="cx-idle-next-cov" style={{ backgroundImage: nextUp.cover }} />}
          <i className="cx-idle-next-lbl mono">{t('artApp.upNext')}</i>
          <i className="cx-idle-next-txt">{mainTitle(nextUp.title)}</i>
        </span>
      )}


      {/*
       * The phone header, on every screen.
       *
       * It used to vanish on home whenever a record was playing, and that was right while home *was*
       * the player: the artwork ran to all four edges and carried the room name itself, so a 54px
       * strip above it holding a logo and a second copy of that name was 54px of sleeve, spent twice.
       *
       * Home is a list now and the full-bleed sleeve lives in its own layer, so the rule had nothing
       * left to protect — and it was doing real damage once the installed app started filling the
       * screen properly: the header is what holds `env(safe-area-inset-top)`, so on a phone with
       * music playing the greeting ran straight under the status bar and the notch sat on it.
       */}
      {phone && (
        <header className="cx-mhead">
          <span className="cx-brand" aria-label="Sonn UI">
            <Mark className="cx-brand-mark" />
            <span className="cx-top-word disp">
              Sonn
              <UiWord />
            </span>
          </span>
          {!firstRun && !roomless && (
            <span className="cx-mhead-side">
            {/* The question, from any page: the desk's glass, in the same line. */}
            <button
              type="button"
              className="cx-mhead-find"
              data-on={(finding && view.kind === 'browse') || undefined}
              aria-pressed={finding && view.kind === 'browse'}
              aria-label={t('shell.searchEverything')}
              onClick={() => {
                if (finding && view.kind === 'browse') {
                  endFind(true);
                  return;
                }
                raiseKeys();
                find();
              }}
            >
              <SearchGlyph size={19} />
            </button>
            <button type="button" className="cx-room-btn" onClick={() => setSheet('rooms')}>
              <SpeakerGlyph size={15} />
              <span>
                {cur.name || t('artApp.rooms')}
                {cur.grouped && <i> + {cur.groupExtra === 1 && cur.rooms[1] ? cur.rooms[1] : t('artApp.moreRooms', { count: cur.groupExtra })}</i>}
              </span>
              <ChevronGlyph size={13} />
            </button>
            </span>
          )}
        </header>
      )}

      {phone ? (
        <>
          {/* Only Home has a light in the hand: the others push their own sleeves along under the thumb. */}
          <PaneLight light={light} on={!firstRun && view.kind === 'home'} />
          <LightProvider set={setLight}>{body}</LightProvider>
        </>
      ) : (
        <div className="cx-shell">
          <TopLine
            view={view.kind === 'heard' ? 'server' : view.kind === 'favourites' ? 'house' : view.kind}
            cur={cur}
            onRooms={openRooms}
            roomsOpen={roomsPop}
            onYou={() => togglePop('you')}
            youOpen={pop === 'you'}
            onHouse={() => (quiet || roomless ? chooseElse() : goHome())}
            front={view.kind === 'browse' ? view.node.tab : undefined}
            onBrowse={(node) => {
              if (node?.id) {
                setFinding(false);
                searchedFrom.current = null;
                openBrowse(node);
              } else goFront(besideMusic(node?.tab, phone));
            }}
            onServer={() => setView({ kind: 'server' })}
            finding={finding && view.kind === 'browse'}
            onFind={() => (finding && view.kind === 'browse' ? endFind(true) : find())}
            setup={Boolean(firstRun)}
            rooms={!roomless}
          />
          <section className="cx-pane">
            <PaneLight light={light} on={!firstRun && !over} />
            <LightProvider set={setLight}>{body}</LightProvider>
          </section>
          <aside className="cx-side" ref={setSideHost} />
        </div>
      )}

      {!phone && !firstRun && (
        <PlayerBar
          cur={cur}
          playerOpen={view.kind === 'home'}
          onPlayer={togglePlayer}
          onBrowse={() => openBrowse()}
          onQueue={() => openRoom()}
          onCanvas={() => setAsked('record')}
          onHouse={showWall}
        />
      )}

      {/*
       * The phone's player, over everything, and the bar that opens it.
       *
       * The bar is the same `MiniBar` the desk shows while browsing — one object for "what is
       * playing, wherever you are" rather than two that drift apart. It sits directly on the nav,
       * and it is the only way up to the player, which is what makes the player a *place*.
       */}
      {phone && (
        <PlayerSheet open={playerOpen} onDismiss={() => setPlayerOpen(false)}>
          <MobileStage
            cur={cur}
            discs={discs}
            artKey={artKey}
            currentMusicId={musicOf(zone, zones)?.id ?? null}
            onOpenRooms={() => setSheet('rooms')}
            onOpenQueue={() => openRoom()}
            onBrowse={() => {
              setPlayerOpen(false);
              openBrowse();
            }}
            /* The reading is a view under the player layer, so the layer goes first. */
            origin={origin}
            onOpenOrigin={openOrigin}
            onOpenRecord={openRecord}
            onDismiss={() => setPlayerOpen(false)}
          />
        </PlayerSheet>
      )}

      {phone && !firstRun && music && cur.hasTrack && (
        <MiniBar cur={cur} onOpen={() => setPlayerOpen(true)} />
      )}

      {/*
        --- phone nav ---

        Under the player's sheet, with the page and the bar that opens it: pulled down, the player
        shows them where they were, the place you are in still lit. Every tab puts the player away.
      */}
      {phone && !firstRun && (
        <nav className="cx-bnav">
          <NavTab
            label={t('artApp.nav.home')}
            on={view.kind === 'home' || view.kind === 'favourites'}
            onClick={() => {
              setPlayerOpen(false);
              goHome();
            }}
          >
            <HomeGlyph size={19} />
          </NavTab>
          <NavTab
            label={t('artApp.nav.radio')}
            on={view.kind === 'browse' && view.node.tab === 'radio'}
            onClick={() => {
              goFront('radio');
            }}
          >
            <RadioGlyph size={19} />
          </NavTab>
          <NavTab
            label={t('artApp.nav.music')}
            on={view.kind === 'browse' && view.node.tab !== 'inputs' && view.node.tab !== 'radio'}
            onClick={() => {
              goFront();
            }}
          >
            <GridGlyph size={19} />
          </NavTab>
          <NavTab
            label={t('artApp.nav.inputs')}
            on={view.kind === 'browse' && view.node.tab === 'inputs'}
            onClick={() => {
              goFront('inputs');
            }}
            figure={<UnheardFigure />}
          >
            <LineInGlyph size={19} />
          </NavTab>
          {/*
           * No queue tab: the queue belongs to the record, one swipe up from the player. No rooms tab
           * either: the room's name at the top of every screen opens the same sheet, and two doors to
           * one place made the rooms look like two things. Five: where you start, the stations, what
           * there is, what is wired in, the rest.
           */}
          <NavTab label={t('artApp.nav.more')} on={sheet === 'more'} onClick={() => setSheet('more')} figure={<UpdateFigure />}>
            <MoreGlyph size={19} />
          </NavTab>
        </nav>
      )}

      {/* Who has it open, under their name: the desk's other panel — see `pop`. */}
      {!phone && session && youPopOut.shown && (
        <div
          className="cx-roompop cx-youpop"
          role="dialog"
          aria-label={t('artApp.signedIn')}
          data-leaving={youPopOut.leaving || undefined}
          style={{ right: popRight }}
        >
          <YouPanel
            session={session}
            onPhone={() => {
              setPop(null);
              setOnPhone(true);
            }}
            onHomeScreen={() => {
              setPop(null);
              setHomeScreen(true);
            }}
            onAsApp={() => {
              setPop(null);
              setAsApp(true);
            }}
          />
        </div>
      )}

      {/* The rooms, down out of the top line over the whole width: see `roomsPop`. */}
      {!phone && roomsPopOut.shown && (
        <section className="cx-hr" role="dialog" aria-label={t('artApp.roomsTitle')} data-leaving={roomsPopOut.leaving || undefined}>
          <RoomsSheet
            zones={zones}
            channels={channels}
            selectedId={zoneId}
            localId={local.zone?.id ?? null}
            phone={false}
            asksWhere={asksWhere}
            onSelect={select}
            onWall={showWall}
          />
        </section>
      )}

      {/* --- sheets --- */}
      <Sheet
        open={phone && sheet === 'rooms'}
        title={t('artApp.roomsTitle')}
        onClose={() => setSheet(null)}
        headless
      >
        {/* The phone's alone: a desk has the panel under its top line, and a second copy behind the scenes
            would be a second set of marks nobody can see. */}
        {phone && (
          <RoomsSheet
            zones={zones}
            channels={channels}
            selectedId={zoneId}
            localId={local.zone?.id ?? null}
            phone
            onSelect={select}
          />
        )}
      </Sheet>

      {/* The room's sheet: its head names the room, and says one thing about the list that is up. */}
      <Sheet
        open={sheet === 'queue'}
        title={cur.name || t('artApp.thisRoom')}
        onClose={() => setSheet(null)}
        steady
        aside={
          roomTabNow === 'kept' ? (
            <KeptAside kept={kept} />
          ) : roomTabNow === 'earlier' ? (
            <EarlierAside held={earlier.held} onClear={earlier.clear} onUndo={earlier.undo} />
          ) : roomTabNow === 'next' && upNextTotal > 0 ? (
            <span className="cx-sheet-tab-static mono">{t('artApp.toCome', { count: upNextTotal })}</span>
          ) : undefined
        }
      >
        {zone && (
          <RoomSheet
            onOpenRecord={openRecord}
            phone={phone}
            album={phone ? origin.album : null}
            more={roomMore}
            favorites={favorites}
            onFavorites={refreshFavorites}
            zone={zone}
            cur={cur}
            discs={discs}
            queue={queue}
            recents={recents}
            earlierHeld={earlier.held}
            dial={dial}
            tab={roomTabNow}
            onTab={setRoomTab}
            kept={<KeptList kept={kept} onPlay={(item) => void api.play(zone.id, item.source)} onEveryRoom={serverZones.length > 0 ? openFavourites : undefined} />}
            onBrowse={() => {
              setSheet(null);
              setPlayerOpen(false);
              openBrowse();
            }}
          />
        )}
      </Sheet>

      <Sheet open={sheet === 'more'} title={t('artApp.more.title')} onClose={() => setSheet(null)}>
        <div className="cx-more">
          {/*
           * The reading, on a phone too.
           *
           * This door could not exist while the technical side was a *face*: that player was a shell
           * with a nav rail, a browser and a queue, and the one-column version of it was a different
           * app rather than the same one in a narrow coat. As a view of one record it is a stack of
           * instruments, which is exactly what a phone can hold — so the squeeze the old note was
           * protecting against is not what is on offer any more.
           */}
          {cur.hasTrack && (
            <button
              type="button"
              className="cx-more-row"
              onClick={() => {
                setSheet(null);
                setPlayerOpen(false);
                openSignal();
              }}
            >
              <span className="cx-more-name">{t('artApp.more.signal')}</span>
              <span className="cx-more-sub">{t('artApp.more.signalSub')}</span>
              <span className="cx-more-go">
                <ForwardGlyph size={15} />
              </span>
            </button>
          )}
          {/* The server, an admin's place: the desk's word in the top line, here as a row. */}
          {session?.admin && (
            <button
              type="button"
              className="cx-more-row"
              onClick={() => {
                setSheet(null);
                setPlayerOpen(false);
                setView({ kind: 'server' });
              }}
            >
              <span className="cx-more-name">
                {t('artApp.more.server')}
                <UpdateFigure />
              </span>
              <span className="cx-more-sub">{t('artApp.more.serverSub')}</span>
              <span className="cx-more-go">
                <ForwardGlyph size={15} />
              </span>
            </button>
          )}
          {/* The language, as the desk's `YouPanel` has it: the row itself goes nowhere, its words choose. */}
          <div className="cx-more-row" data-still>
            <span className="cx-more-name">{t('language.name')}</span>
            <span className="cx-more-go">
              <LanguageChoice />
            </span>
          </div>
          {way === 'ios' && (
            <button
              type="button"
              className="cx-more-row"
              onClick={() => {
                setSheet(null);
                setHomeScreen(true);
              }}
            >
              <span className="cx-more-name">{t('homeScreen.row')}</span>
              <span className="cx-more-sub">{t('homeScreen.rowSub')}</span>
              <span className="cx-more-go">
                <ForwardGlyph size={15} />
              </span>
            </button>
          )}
          {way === 'android' && (
            <button type="button" className="cx-more-row" aria-pressed={full} onClick={() => setFullScreen(!full)}>
              <span className="cx-more-name">{t('homeScreen.fullRow')}</span>
              <span className="cx-more-sub">{t('homeScreen.rowSub')}</span>
              <span className="cx-more-state mono" data-on={full || undefined}>
                {t(full ? 'homeScreen.on' : 'homeScreen.off')}
              </span>
            </button>
          )}
          {/* Leaving, under the name it leaves as: the desk's `YouPanel`, as one row. */}
          {session && (
            <button type="button" className="cx-more-row" onClick={session.signOut}>
              <span className="cx-more-name">{t('artApp.more.signOut')}</span>
              <span className="cx-more-sub">{t('artApp.more.signedInAs', { name: session.username })}</span>
            </button>
          )}
          <p className="cx-more-foot">
            {status === 'open' ? t('artApp.more.footConnected', { count: zones.length }) : t('artApp.more.footReconnecting', { count: zones.length })}
          </p>
        </div>
      </Sheet>
      {phone && <div ref={setSideHost} />}
      <RightsPanel />
      <OnPhone open={onPhone} onClose={() => setOnPhone(false)} />
      <AsApp open={asApp} onClose={() => setAsApp(false)} />
      {homeScreen && <HomeScreen onDone={() => setHomeScreen(false)} />}
      </SideHost.Provider>
      </ItemMenuProvider>
    </div>
  );
}

function NavTab({
  label,
  on,
  onClick,
  figure,
  children,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  /** Beside its word, how many things wait behind it. */
  figure?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button type="button" className="cx-bnav-tab" data-on={on || undefined} onClick={onClick}>
      {children}
      <span>
        {label}
        {figure}
      </span>
    </button>
  );
}

/**
 * A sheet: bottom-anchored on a phone, a centred modal on a desk (see `art.css`).
 *
 * Always mounted and moved with a transform rather than mounted on open, so it slides in and out
 * instead of appearing. `inert`-by-visibility is handled in CSS; the escape key is handled here
 * because a modal you cannot dismiss from the keyboard is a trap on a desktop. On a phone it goes down
 * with the finger (`useSheetPull`).
 *
 * The head does not scroll and the body does, which is what lets the body be *masked* at both ends
 * rather than cut: a list that fades into the sheet's edge reads as a longer list continuing past the
 * lid, and a hard cut at a rounded corner reads as a bug. `aside` is for the one thing a sheet's head
 * may carry besides its name — the queue's two tabs, which were a second header row under the first.
 */
function Sheet({
  open,
  title,
  onClose,
  headless = false,
  steady = false,
  aside,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  /** The body opens with a head of its own — the rooms: `this room` is its first line. */
  headless?: boolean;
  /** One height whatever is in it: a sheet that shows one of several lists must not jump from one
      to the next, or the words that choose between them move from under the hand. */
  steady?: boolean;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const { sheet, scrim } = useSheetPull(open, onClose);

  return (
    <>
      <div className="cx-scrim" ref={scrim} data-open={open || undefined} role="presentation" onClick={onClose} />
      <div
        className="cx-sheet"
        ref={sheet}
        data-open={open || undefined}
        data-steady={steady || undefined}
        role="dialog"
        aria-label={title}
        aria-hidden={!open}
      >
        <span className="cx-sheet-handle" aria-hidden="true" />
        {!headless && (
          <div className="cx-sheet-head">
            <span className="cx-sec-lbl mono">{title}</span>
            <span className="cx-sec-rule" />
            {aside}
          </div>
        )}
        <div className="cx-sheet-body">{children}</div>
      </div>
    </>
  );
}
