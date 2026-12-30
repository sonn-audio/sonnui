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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApi, useServer } from '@/state/ServerContext';
import { locale, useT } from '@/i18n';
import { useSelectedZone } from '@/state/useSelectedZone';
import { useFirstRun } from '@/state/FirstRunContext';
import { useSession } from '@/state/SessionContext';
import { useLocalPlayback } from '@/state/useLocalPlayback';
import { useMediaSession } from '@/state/useMediaSession';
import { sceneable, useScenes } from '@/state/useScenes';
import { useWakeLock } from '@/state/useWakeLock';
import { InstallHint } from '@/shell/InstallHint';
import { Mark } from '@/components/Mark';
import { Stage, MobileStage, greeting } from '@/art/Stage';
import { Signal } from '@/art/Signal';
import { PlayerBar, TopLine, YouPanel } from '@/art/Shell';
import { ServerPlace } from '@/art/Server';
import { RoomsSheet } from '@/art/Channels';
import { Gallery, Wall } from '@/art/Wall';
import { useRoomDrag } from '@/art/useRoomDrag';
import { useEdges, useEscape } from '@/art/useEdges';
import { RoomSheet, roomTabFor, roomTabShown, type RoomTab } from '@/art/Rail';
import { SideHost } from '@/art/settings/Panel';
import { EarlierAside, useClearEarlier } from '@/art/useClearEarlier';
import { KeptAside, KeptList, useKept } from '@/art/Kept';
import { Browse, MiniBar, type BrowseNode } from '@/art/Browse';
import { FirstRun } from '@/art/FirstRun';
import { House } from '@/art/House';
import { LightProvider, PaneLight, type Light } from '@/art/PaneLight';
import { Configure, houseTrouble } from '@/art/setup/Configure';
import type { RoomsConfig } from '@/api/client';
import { UpdateFigure } from '@/art/Updates';
import { From } from '@/art/From';
import { useDiscAhead, useDiscs } from '@/art/Changer';
import { channelsOf, houseRooms, houseTally, musicOf, useCur } from '@/art/useCur';
import { serviceOf, useResolved } from '@/art/useOrigin';
import { useFavorites, useQueue, useRecents } from '@/art/useCollections';
import type { ApiListeningPeriod } from '@/api/types';
import { Heard, useHeardLine } from '@/art/Heard';
import { useHouseLately } from '@/art/useHouseLately';
import { addedWhen, useHouseAdded } from '@/art/useHouseAdded';
import { useHouseForYou } from '@/art/useHouseForYou';
import { ItemMenuProvider } from '@/art/ItemMenu';
import { mainTitle } from '@/lib/title';
import { artKeyOf } from '@/art/artKey';
import { useClock, useIdle } from '@/art/useIdle';
import { captureCover } from '@/shell/coverMorph';
import { zoneSleeveCss, itemCoverCss } from '@/art/cover';
import { SHEET_OUT_MS, swap, useLeaving } from '@/art/movement';
import { LanguageChoice } from '@/art/Language';
import {
  Bars,
  ChevronGlyph,
  ForwardGlyph,
  GridGlyph,
  HomeGlyph,
  MoreGlyph,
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

function useIsPhone(): boolean {
  const query = `(max-width: ${PHONE_MAX}px)`;
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent): void => setPhone(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return phone;
}

/**
 * What the middle of the screen is showing.
 *
 * `signal` is the technical side of the product, and it is a view here rather than a second app
 * because that is all it ever was: one room's chain, meters and clock, which needs a room with
 * something playing in it and no shell of its own. See `art/Signal`.
 */
/**
 * What makes one visit to the catalogue a different visit from another: the place it starts at, and
 * at the front, the kind a door asked for — `inputs` from the phone's menu has to arrive on Inputs
 * even when Music was already open three records deep.
 */
function browseKey(node: BrowseNode): string {
  return node.id ?? `front:${node.tab ?? ''}`;
}

type View =
  | { kind: 'home' }
  | { kind: 'browse'; node: BrowseNode }
  | { kind: 'signal' }
  /* The house as light: every room a window — the desk's home. See `House`. */
  | { kind: 'house' }
  /* What the house listened to, behind Home's line of it. See `Heard`. */
  | { kind: 'heard'; period: ApiListeningPeriod }
  /* The server, an admin's place. See `ServerPlace`. */
  | { kind: 'server' };

/** Where a desk can be: Home, Music or, for an admin, the server. */
type Place = Extract<View, { kind: 'house' | 'heard' | 'browse' | 'server' }>;

type Sheet = null | 'rooms' | 'queue' | 'more';

export function ArtApp() {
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
  const phone = useIsPhone();
  /* A new server, being set up: Home asks, and the frame keeps to the brand and the places. */
  const firstRun = useFirstRun();

  /* A desk opens on the house. A phone's `home` is that already; a desk's is the record, which is
     not a place there but what the bar opens (see `over`). */
  const [view, setViewNow] = useState<View>(() => (phone ? { kind: 'home' } : { kind: 'house' }));
  /* The desk's place: the last of Home and Music that was gone to. It stays under the record. */
  const [place, setPlace] = useState<Place>({ kind: 'house' });
  /*
   * Configure: the house's rooms as an admin sets them up, in Home's place. Its configuration is read
   * before it opens, so the rooms move straight to where they belong there (see `Configure`).
   */
  const [configure, setConfigure] = useState<RoomsConfig | null>(null);
  useEffect(() => {
    if (place.kind !== 'house') setConfigure(null);
  }, [place.kind]);
  /*
   * A change of view is one movement, not a cut.
   *
   * The old page leaves and the new one comes up a beat behind it; the top line and the bar, or on a
   * phone the head and the tabs, hold still because they did not change. See `movement.ts`.
   */
  const covered = useRef(false);
  const setView = useCallback((next: View): void => {
    const go = (): void => {
      setViewNow(next);
      if (next.kind === 'house' || next.kind === 'heard' || next.kind === 'browse' || next.kind === 'server') {
        setPlace(next);
      }
    };
    /* Under a sheet the page changes unseen: the sheet leaving is the movement. */
    if (covered.current) {
      go();
    } else {
      swap(go);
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
  const playerOut = useLeaving(playerOpen, SHEET_OUT_MS);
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
  /* Configure, the rooms as an admin sets them up, from Home's rooms. */
  const startConfigure = useCallback((): void => {
    void api
      .roomsConfig()
      .then((config) => swap(() => setConfigure(config), 'rooms'))
      .catch(() => undefined);
  }, [api]);
  const endConfigure = useCallback((): void => swap(() => setConfigure(null), 'rooms'), []);
  covered.current = sheet !== null || pop !== null || (phone && playerOpen);
  const [services, setServices] = useState<ContentService[]>([]);

  const plain = useCur(zone, zones);
  const discs = useDiscs(api, plain.music?.id, plain.hasTrack ? plain.music?.source?.changer : undefined, plain.title);
  const cur = useDiscAhead(plain, discs);
  const channels = useMemo(() => channelsOf(zones), [zones]);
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
  /* The house's own history, for Home; a phone's Home is the list of rooms and asks for none. */
  const lately = useHouseLately(zones, !phone);
  /* What came into the house lately: under the rooms on both, beside what it played on a desk. */
  const added = useHouseAdded(true);
  /* What the services put forward, as Home's third list; a phone's Home has the rooms only. */
  const forYou = useHouseForYou(!phone);
  /* The light under the page, as the page shown sets it (`PaneLight`). */
  const [light, setLight] = useState<Light | null>(null);
  const openRecord = useCallback(
    (item: ContentItem) => setView({ kind: 'browse', node: { id: item.id, label: item.name, kind: item.kind, ...(item.coverUrl ? { seed: item } : {}) } }),
    [],
  );
  const openAdded = useCallback(() => setView({ kind: 'browse', node: { tab: 'album', sort: 'added' } }), []);
  const { favorites, refresh: refreshFavorites } = useFavorites(zone?.id ?? null);
  /*
   * The room's sheet, and which of its lists is up: what follows, what was, what the room keeps.
   * Opened without a wish it shows the one that fits the room at that moment — see `roomTabFor`.
   */
  const [roomTab, setRoomTab] = useState<RoomTab>('next');
  const roomTabNow = roomTabShown(cur, recents.length > 0 || earlier.held, roomTab);
  const openRoom = (tab?: RoomTab): void => {
    setRoomTab(tab ?? roomTabFor(cur));
    setSheet('queue');
  };
  const kept = useKept(zone?.id ?? null, favorites, sheet === 'queue' && roomTabNow === 'kept', refreshFavorites);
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
  const timedOut = useIdle(
    IDLE_AFTER_MS,
    !asked && !firstRun && cur.isPlaying && (view.kind === 'home' || view.kind === 'house') && sheet === null && pop === null,
  );
  const idle = asked !== null || timedOut;
  const rest = asked ?? (timedOut ? 'record' : null);
  /* On a desk: the record, its reading or the rest stands over the place. */
  const over = view.kind === 'home' || view.kind === 'signal' || (view.kind === 'house' && idle);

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
    if (asked && !((cur.hasTrack || asked === 'house') && (view.kind === 'home' || view.kind === 'house') && sheet === null)) {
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

  /*
   * Does this room have a running order — and therefore a queue, a shuffle and a repeat?
   *
   * `source.seekable` is the first-frame answer and the reason it is first: it arrives with the zone, so
   * the queue rail can be laid out before the queue itself lands and the composition never shifts under
   * a cover that is mid-flight. But it is the *provider's* claim about scrubbing, not about ordering, and
   * at least one of them (Apple Music, on this server) sends `seekable: false` for an ordinary album
   * track — which hid the queue tab, the rail and both playback modes for a room with fourteen tracks
   * lined up behind it.
   *
   * So: believe `seekable` when it says yes, and let the queue itself overrule it when it says no. The
   * stable case stays stable; the case that was simply wrong now answers late instead of never.
   *
   * More than one entry, not more than none: a live station reports its own stream as a single queue
   * item, and that item is *this* — the thing already on the stage. A lane whose whole stack is the
   * track you are looking at showed one coverless tile and a sideways "next" for every radio in the
   * house. One entry is a mirror, not a queue.
   */
  const hasQueue = !cur.isLive || queue.total > 1;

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
   * The gesture the wall invites: drag the sleeve onto another room and the music goes there.
   *
   * The wall follows the music after a handoff. Someone who threw the record into the kitchen is now
   * thinking about the kitchen, and leaving the screen on the room they just emptied would be answering
   * a gesture with a shrug. Putting rooms together is the room sheet's, in words that say what happens.
   */
  const [dropSaid, setDropSaid] = useState<string | null>(null);
  const drag = useRoomDrag((payload, target) => {
    if (payload.kind !== 'record') {
      return;
    }
    void api
      .handoff(payload.zoneId, target.zoneId)
      .then(() => select(target.zoneId))
      .catch(() => setDropSaid(t('artApp.dropRefused')));
  });

  /* A refusal is worth one sentence and then silence. */
  useEffect(() => {
    if (!dropSaid) {
      return undefined;
    }
    const timer = window.setTimeout(() => setDropSaid(null), 4200);
    return () => window.clearTimeout(timer);
  }, [dropSaid]);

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

  /*
   * The dial, for a room on a station.
   *
   * The radio service's own shelves (Radio Paradise, the TuneIn presets, custom streams) are read once,
   * the first time a room is heard playing live, and the room's favourites are sifted for stations —
   * the contract has no kind on a favourite, so a station is known by the shape of its id.
   */
  const radio = services.find((service) => service.id === 'radio');
  const [radioDoors, setRadioDoors] = useState<ContentItem[]>([]);
  useEffect(() => {
    if (!cur.isLive || !radio || radioDoors.length > 0 || !content.available) {
      return;
    }
    void content
      .browse(radio.rootId)
      .then((listing) => setRadioDoors(listing.items.filter((item) => item.browsable)))
      .catch(() => undefined);
  }, [cur.isLive, radio, radioDoors.length, content]);
  const goHome = (): void => setView({ kind: 'home' });
  /*
   * The record on a desk: opened from the bar, and closed back to the place it stands over.
   *
   * It was a word in the frame beside Home and Music, and a sleeve in the bar that went to the same
   * page. A phone never had the word: its player comes up out of its bar. So does this one now.
   */
  const closePlayer = useCallback((): void => setView(place), [setView, place]);
  const togglePlayer = (): void => (view.kind === 'home' ? closePlayer() : goHome());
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
  const closePop = useCallback((): void => setPop(null), []);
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
      if (!target?.closest('.cx-roompop, [data-rooms-door], [data-you-door]')) {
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
  const openBrowse = (node: BrowseNode = {}): void => setView({ kind: 'browse', node });

  /*
   * Search: the question at the head of Music, asked from anywhere by the glass in the top line or
   * by `/`. It asks the whole catalogue. Put away with nothing found to go on with, it goes back to
   * where it was asked; gone on into a record, it stays there (`Browse`'s `search.onEnd`).
   */
  const [finding, setFinding] = useState(false);
  const searchedFrom = useRef<View | null>(null);
  const find = (): void => {
    if (view.kind !== 'browse') searchedFrom.current = view;
    setFinding(true);
    openBrowse({ ...(view.kind === 'browse' ? view.node : {}), find: Date.now() });
  };
  const endFind = useCallback((back: boolean): void => {
    setFinding(false);
    const from = searchedFrom.current;
    searchedFrom.current = null;
    if (back && from) setView(from);
  }, []);
  /* Gone from Music some other way, the question goes with it. */
  useEffect(() => {
    if (view.kind !== 'browse') {
      setFinding(false);
      searchedFrom.current = null;
    }
  }, [view.kind]);

  /*
   * Into the reading and back out, with the sleeve flying between the two.
   *
   * `captureCover` measures what is on screen *before* React is told anything — the state update
   * unmounts the stage in the same commit that mounts the deck, so a capture taken any later has
   * nothing left to measure. The arriving cover consumes it (`useCoverAnchor` in both places), which
   * is why this works in both directions with one call each way.
   */
  const openSignal = (): void => {
    /* Only where the reading shows the sleeve again, in the hand; on a desk there is nowhere to land
       and the page changes like any other. */
    if (phone) {
      captureCover();
    }
    setView({ kind: 'signal' });
  };
  const leaveSignal = useCallback((): void => {
    captureCover();
    setView({ kind: 'home' });
  }, []);

  /* The one shortcut a view that covers the player owes you. The door in the band is the discoverable
     half; this is for the hand already on the keyboard. */
  useEscape(view.kind === 'signal' && pop === null, leaveSignal);
  const leaveHeard = useCallback((): void => setView({ kind: phone ? 'home' : 'house' }), [setView, phone]);
  useEscape(view.kind === 'heard' && pop === null && sheet === null, leaveHeard);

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
          if (room && cur.hasTrack) {
            void api.next(room.id);
          }
          break;
        case 'p':
          if (room && cur.hasTrack) {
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
          <main className="cx-main">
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
                  ) : place.kind === 'server' ? (
                    <ServerPlace />
                  ) : place.kind === 'heard' ? (
                    <Heard opened={place.period} onBack={() => setView({ kind: 'house' })} />
                  ) : place.kind === 'house' && configure && admin ? (
                    <Configure
                      zones={serverZones}
                      config={configure}
                      currentId={zone?.id ?? null}
                      onConfig={setConfigure}
                      onDone={endConfigure}
                    />
                  ) : place.kind === 'house' ? (
                    <House
                      onHeard={(period) => setView({ kind: 'heard', period })}
                      onConfigure={admin ? startConfigure : undefined}
                      trouble={admin && houseTrouble(serverZones)}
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
                      added={added.map((item) => ({
                        key: item.id,
                        title: item.name,
                        ...(item.artist ? { sub: item.artist } : {}),
                        cover: itemCoverCss(item.coverUrl),
                        when: addedWhen(item.addedAt!),
                        open: () => openRecord(item),
                      }))}
                      onAllAdded={openAdded}
                      forYou={forYou.map((item) => ({
                        key: item.id,
                        title: item.name,
                        ...(item.artist ? { sub: item.artist } : {}),
                        cover: itemCoverCss(item.coverUrl),
                        /* What it is, only where the list holds more than one kind: eight times `playlist` says nothing. */
                        what: forYou.some((other) => other.kind !== item.kind) ? item.kind : '',
                        open: () => openRecord(item),
                      }))}
                      onAllForYou={() => openBrowse()}
                      heldRoom={zone?.name}
                      onSelect={select}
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
                        services={services}
                        onExit={goHome}
                        onOpenRooms={openRooms}
                        search={phone ? undefined : { asked: finding, onEnd: endFind }}
                        // Remount on a different root so the internal path stack starts fresh rather than
                        // keeping the last service's trail.
                        key={browseKey(place.node)}
                      />
                    </Wall>
                  )}
                </div>
                {over && (
                  <div className="cx-over">
                    {view.kind === 'signal' && zone ? (
                      <Signal cur={cur} zone={zone} zones={zones} onLeave={leaveSignal} bare />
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
                            drag={drag}
                            /* Inside the frame the record is a composition; at rest the frame steps back and the
                               record has the window, which is the spread's own argument. */
                            spread={idle}
                            upNextRows={7}
                            lately={recents
                              /* A record, with a sleeve: an alert sound or a bare stream address is not something
                                 a room "played lately". */
                              .filter((item) => item.coverUrl && item.source !== music?.source?.id)
                              .slice(0, 7)
                              .map((item) => ({
                                key: item.source,
                                title: item.title || item.album || item.source,
                                artist: item.artist,
                                cover: itemCoverCss(item.coverUrl),
                                play: () => zone && void api.play(zone.id, item.source),
                              }))}
                            live={
                              cur.isLive
                                ? {
                                    doors: radioDoors,
                                    onOpen: (item) => setView({ kind: 'browse', node: { id: item.id, label: item.name } }),
                                  }
                                : undefined
                            }
                            kept={kept.shown.slice(0, 12).map((item) => ({
                              key: String(item.id),
                              title: item.name,
                              artist: [item.artist, item.album].find((part) => part && part !== item.name) ?? '',
                              cover: itemCoverCss(item.coverUrl),
                              play: () => zone && void api.play(zone.id, item.source),
                            }))}
                            onEditKept={() => openRoom('kept')}
                            earlier={earlier}
                            onSignal={openSignal}
                            onLeaveCanvas={() => setAsked(null)}
                            resting={idle}
                            onOpenRooms={openRooms}
                            onOpenQueue={() => openRoom()}
                            onBrowse={() => openBrowse()}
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
              <ServerPlace />
            ) : view.kind === 'heard' ? (
              <Heard opened={view.period} onBack={goHome} />
            ) : view.kind === 'browse' ? (
              <Browse
                zone={zone}
                zones={zones}
                root={view.node}
                services={services}
                onExit={goHome}
                onOpenRooms={() => setSheet('rooms')}
                key={browseKey(view.node)}
              />
            ) : view.kind === 'signal' && zone ? (
              /* One column of instruments, read one at a time down the page — which is what a phone
                 can honestly do with a deck, and what it never could with a whole second shell. */
              <Signal cur={cur} zone={zone} zones={zones} onLeave={leaveSignal} />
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
                <Welcome
                  onHeard={(period) => setView({ kind: 'heard', period })}
                  greetingText={greeting()}
                  tally={houseTally(rooms)}
                  services={services}
                  onBrowse={openBrowse}
                  onInputs={() => openBrowse({ tab: 'inputs' })}
                  added={added.map((item) => ({ key: item.id, title: item.name, cover: item.coverUrl ?? '', play: () => openRecord(item) }))}
                  onAllAdded={openAdded}
                  // A quiet house is exactly when a saved moment earns its place: scenes carry
                  // their own rooms and volumes, so they work from this screen with nothing
                  // selected — unlike the recents beside them, which need a room to land in.
                  scenes={scenes.slice(0, 4).map((scene) => ({
                    key: scene.id,
                    title: scene.name,
                    cover: scene.coverUrl,
                    play: () => void recall(scene),
                  }))}
                  /*
                   * Every room, led by the one you are in. Pressing a room *selects* it — and
                   * opens the player when it has something on, because "take me to the kitchen"
                   * and "show me what the kitchen is playing" are the same intent from here.
                   */
                  house={rooms.map((channel) => ({
                    key: String(channel.room.id),
                    name: channel.room.name,
                    title: channel.music.track?.title ?? '',
                    cover: zoneSleeveCss(api, channel.music, 480),
                    playing: channel.playing && channel.hasTrack,
                    current: channel.room.id === zone?.id,
                    pct:
                      channel.hasTrack && channel.music.duration > 0
                        ? Math.min(100, (channel.music.position / channel.music.duration) * 100)
                        : null,
                    from: channel.hasTrack ? <From zone={channel.music} /> : null,
                    off: channel.room.powerState?.power === 'off',
                    /* A room with a record opens on the record. A quiet one has no record to show:
                       it opens its sheet on what it keeps, which is how music starts there. */
                    open: () => {
                      select(channel.room.id);
                      if (channel.hasTrack) {
                        setPlayerOpen(true);
                      } else {
                        openRoom('kept');
                      }
                    },
                  }))}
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
      data-dragging={drag.active?.kind}
      data-rest={rest ?? undefined}
      data-still={still || undefined}
      data-turn={turn?.dir}
    >
      {/* One menu for every row and sleeve under it: see `ItemMenu`. */}
      <ItemMenuProvider zone={zone}>
      {/* The settings panel's column at the desk's right: see `SettingsPanel`. */}
      <SideHost.Provider value={side}>

      {/*
       * What is in the hand.
       *
       * Fixed to the pointer rather than parented to what it came from, because it has to cross panels
       * that clip their own overflow — a ghost inside the sliver it was picked up from would be cut off
       * at the first edge it met.
       */}
      {drag.active && (
        <span
          className="cx-hand"
          style={{
            left: `${drag.active.x}px`,
            top: `${drag.active.y}px`,
            backgroundImage: drag.active.cover,
          }}
          aria-hidden="true"
        >
          {!drag.active.cover && <i className="cx-hand-name mono">{drag.active.name}</i>}
        </span>
      )}

      {dropSaid && <span className="cx-said mono">{dropSaid}</span>}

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
          <i className="cx-idle-next-txt">{nextUp.title}</i>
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
          <span className="cx-brand">
            <Mark className="cx-brand-mark" />
          </span>
          {!firstRun && !roomless && (
            <button type="button" className="cx-room-btn mono" onClick={() => setSheet('rooms')}>
              {cur.name || t('artApp.rooms')}
              {cur.grouped && <i className="cx-top-room-plus"> +{cur.groupExtra}</i>}
              <ChevronGlyph size={13} />
            </button>
          )}
        </header>
      )}

      {phone ? (
        body
      ) : (
        <div className="cx-shell">
          <TopLine
            view={view.kind === 'heard' ? 'house' : view.kind}
            sheet={sheet}
            cur={cur}
            onRooms={openRooms}
            roomsOpen={roomsPop}
            onYou={() => togglePop('you')}
            youOpen={pop === 'you'}
            onHouse={() => setView({ kind: 'house' })}
            onBrowse={(node) => openBrowse(node ?? {})}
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
          onHouse={channels.length > 1 ? () => setAsked('house') : undefined}
        />
      )}

      {/*
       * The phone's player, over everything, and the bar that opens it.
       *
       * The bar is the same `MiniBar` the desk shows while browsing — one object for "what is
       * playing, wherever you are" rather than two that drift apart. It sits directly on the nav,
       * and it is the only way up to the player, which is what makes the player a *place*.
       */}
      {phone && playerOut.shown && (
        <div className="cx-player-sheet" data-leaving={playerOut.leaving || undefined}>
          <MobileStage
            cur={cur}
            artKey={artKey}
            currentMusicId={musicOf(zone, zones)?.id ?? null}
            onOpenRooms={() => setSheet('rooms')}
            onOpenQueue={() => openRoom()}
            onBrowse={() => {
              setPlayerOpen(false);
              openBrowse();
            }}
            /* The reading is a view under the player layer, so the layer goes first. */
            onSignal={() => {
              setPlayerOpen(false);
              openSignal();
            }}
            upNextTotal={upNextTotal}
            origin={origin}
            onOpenOrigin={openOrigin}
            onDismiss={() => setPlayerOpen(false)}
          />
        </div>
      )}

      {phone && !firstRun && !playerOpen && music && cur.hasTrack && view.kind !== 'signal' && (
        <MiniBar cur={cur} onOpen={() => setPlayerOpen(true)} />
      )}

      {/*
        --- phone nav ---

        Every tab puts the player away first. The bar sits *under* the player layer and stays
        pressable there on purpose — that is what makes the player a place rather than a trap — but
        a tab that navigated without dismissing left the new destination hidden behind the sleeve,
        with only the lit tab to say anything had happened.
      */}
      {phone && !firstRun && (
        <nav className="cx-bnav">
          <NavTab
            label={t('artApp.nav.home')}
            on={(view.kind === 'home' || view.kind === 'heard') && !playerOpen}
            onClick={() => {
              setPlayerOpen(false);
              goHome();
            }}
          >
            <HomeGlyph size={19} />
          </NavTab>
          <NavTab
            label={t('artApp.nav.music')}
            on={view.kind === 'browse' && !playerOpen}
            onClick={() => {
              setPlayerOpen(false);
              openBrowse();
            }}
          >
            <GridGlyph size={19} />
          </NavTab>
          {/*
           * No queue tab: the queue belongs to the record, one swipe up from the player. No rooms tab
           * either: the room's name at the top of every screen opens the same sheet, and two doors to
           * one place made the rooms look like two things. Three: where you start, what there is, the rest.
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
          <YouPanel session={session} />
        </div>
      )}

      {/* The rooms under the top line: the desk's panel — see `roomsPop`. */}
      {!phone && roomsPopOut.shown && (
        <div
          className="cx-roompop"
          role="dialog"
          aria-label={t('artApp.roomsTitle')}
          data-leaving={roomsPopOut.leaving || undefined}
          style={{ right: popRight }}
        >
          <RoomsSheet
            zones={zones}
            channels={channels}
            selectedId={zoneId}
            localId={local.zone?.id ?? null}
            phone={false}
            onSelect={select}
          />
        </div>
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
            zone={zone}
            cur={cur}
            queue={queue}
            recents={recents}
            earlierHeld={earlier.held}
            tab={roomTabNow}
            onTab={setRoomTab}
            kept={<KeptList kept={kept} onPlay={(item) => void api.play(zone.id, item.source)} />}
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
           * Shuffle and repeat, on the one screen where they had nowhere else to be.
           *
           * The desktop transport carries them either side of the play button; the phone's does not, on
           * the argument that five equal targets under a full-bleed sleeve is a remote control rather than
           * a player (see `Transport`). That argument is right about the transport and left the two modes
           * unreachable on a phone entirely — this sheet is where a mode set once a month belongs.
           */}
          {music && hasQueue && (
            <>
              <button
                type="button"
                className="cx-more-row"
                onClick={() => void api.setShuffle(music.id, !cur.shuffle)}
              >
                <span className="cx-more-name">{t('artApp.more.shuffle')}</span>
                <span className="cx-more-sub mono">{t('artApp.more.shuffleSub')}</span>
                <span className="cx-more-state mono" data-on={cur.shuffle || undefined}>
                  {cur.shuffle ? t('artApp.more.on') : t('artApp.more.off')}
                </span>
              </button>
              <button
                type="button"
                className="cx-more-row"
                onClick={() => void api.setRepeat(music.id, cur.repeat ? 'off' : 'all')}
              >
                <span className="cx-more-name">{t('artApp.more.repeat')}</span>
                <span className="cx-more-sub mono">{t('artApp.more.repeatSub')}</span>
                <span className="cx-more-state mono" data-on={cur.repeat || undefined}>
                  {cur.repeat ? t('artApp.more.on') : t('artApp.more.off')}
                </span>
              </button>
            </>
          )}

          <button type="button" className="cx-more-row" onClick={() => { setSheet(null); openBrowse({ tab: 'inputs' }); }}>
            <span className="cx-more-name">{t('artApp.more.inputs')}</span>
            <span className="cx-more-sub mono">{t('artApp.more.inputsSub')}</span>
            <span className="cx-more-go">
              <ForwardGlyph size={15} />
            </span>
          </button>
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
              <span className="cx-more-sub mono">{t('artApp.more.signalSub')}</span>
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
              <span className="cx-more-sub mono">{t('artApp.more.serverSub')}</span>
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
          {/* Leaving, under the name it leaves as: the desk's `YouPanel`, as one row. */}
          {session && (
            <button type="button" className="cx-more-row" onClick={session.signOut}>
              <span className="cx-more-name">{t('artApp.more.signOut')}</span>
              <span className="cx-more-sub mono">{t('artApp.more.signedInAs', { name: session.username })}</span>
            </button>
          )}
          <p className="cx-more-foot mono">
            {status === 'open' ? t('artApp.more.footConnected', { count: zones.length }) : t('artApp.more.footReconnecting', { count: zones.length })}
          </p>
        </div>
      </Sheet>
      {phone && <div ref={setSideHost} />}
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
      <span className="mono">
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
 * because a modal you cannot dismiss from the keyboard is a trap on a desktop.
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

  return (
    <>
      <div className="cx-scrim" data-open={open || undefined} role="presentation" onClick={onClose} />
      <div
        className="cx-sheet"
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

/**
 * Home.
 *
 * On a desk this is the quiet-house screen and nothing else — the stage has the room when there is
 * music. On a phone it is the screen you open the app onto, every time, playing or not: the first
 * question a phone gets asked is almost always *what shall I put on*, and the record you already
 * chose lives in the bar along the bottom.
 *
 * Which is why the greeting states what is true rather than what would be pretty. `The house is
 * quiet` under a bar showing a playing record is the kind of small lie a home screen cannot afford
 * — it is the one screen someone reads without looking for anything.
 *
 * Everything below the greeting is a shelf, and the shelves are the same object browsing uses:
 * they bleed past the page's margin so the row is *visibly* cut by the window rather than ending
 * at a tidy edge, which is the oldest way to say "keep going" and costs no chrome to say it.
 */
function Welcome({
  greetingText,
  tally,
  services,
  onBrowse,
  onInputs,
  scenes,
  added,
  onAllAdded,
  onHeard,
  house = [],
}: {
  greetingText: string;
  /** What the house is doing, as Home says it: see `houseTally`. */
  tally: string;
  services: ContentService[];
  onBrowse: (node?: BrowseNode) => void;
  onInputs: () => void;
  /** Saved moments: a scene brings its own rooms and volumes, so it belongs to the house. */
  scenes: Array<{ key: string; title: string; cover: string; play: () => void }>;
  /** What came into the house lately, newest first; a press opens the record. */
  added: Array<{ key: string; title: string; cover: string; play: () => void }>;
  /** The albums, newest first. */
  onAllAdded: () => void;
  /** To what the house listened to. */
  onHeard: (period: ApiListeningPeriod) => void;
  /** Every room, for the shelf that is this product rather than this genre of app. */
  house?: Array<{
    key: string;
    name: string;
    title: string;
    cover: string | undefined;
    playing: boolean;
    current: boolean;
    /** How far into its record the room is, 0–100, or null when there is nothing to measure. */
    pct: number | null;
    /** Where its music comes from. */
    from: React.ReactNode;
    off: boolean;
    open: () => void;
  }>;
}) {
  const t = useT();
  const heard = useHeardLine();
  return (
    <div className="cx-welcome">
      {/* The day, above the greeting, in the eyebrow's voice: a home screen is also the thing on the
          wall you glance at in the morning. */}
      <span className="cx-welcome-date mono">{todayLabel()}</span>
      <h1 className="disp cx-welcome-greet">{t('artApp.welcome.greeting', { greeting: greetingText })}</h1>
      {heard && (
        <button type="button" className="cx-heard-line" onClick={() => onHeard(heard.period)}>
          {heard.text}
        </button>
      )}

      {/*
       * The house, first: every room on a line of its own. A room with a record shows its sleeve, the
       * record's name and how far along it is as the rule under the row; a quiet one is a dot and its
       * name. Pressing a room stands you in it, and opens the player when it has something on.
       */}
      {house.length > 1 && (
        <section className="cx-hsec">
          <HomeSec label={t('artApp.welcome.house')} right={tally} />
          <div className="cx-hrooms">
            {house.map((room) => (
              <button
                type="button"
                className="cx-hroom"
                key={room.key}
                data-current={room.current || undefined}
                data-quiet={!room.title || undefined}
                data-held={(room.title && !room.playing) || undefined}
                onClick={room.open}
              >
                <span className="cx-hroom-cov" style={{ backgroundImage: room.cover }} aria-hidden="true">
                  {!room.title && <i className="cx-sdot-state" />}
                </span>
                <span className="cx-hroom-txt">
                  <span className="cx-hroom-name mono">
                    <span>{room.name}</span>
                    {room.from}
                  </span>
                  <span className="cx-hroom-track">{room.title || (room.off ? t('artApp.welcome.off') : t('artApp.welcome.quiet'))}</span>
                </span>
                {room.playing && <Bars />}
                {room.pct !== null && (
                  <span className="cx-hroom-prog" aria-hidden="true">
                    <i style={{ width: `${room.pct}%` }} />
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* What came into the house lately, under the house: the house's too, and nobody's room. */}
      <Shelf label={t('artApp.welcome.addedLately')} items={added} all={onAllAdded} />

      {/* The ways in, as words. */}
      <div className="cx-welcome-shortcuts mono">
        {services.map((service) => (
          <button type="button" key={service.id} onClick={() => onBrowse({ id: service.rootId, label: service.name })}>
            {service.name}
          </button>
        ))}
        <button type="button" onClick={onInputs}>
          {t('artApp.welcome.inputs')}
        </button>
      </div>

      {/* Nothing of one room here: what a room keeps and what it played are in that room's sheet
          (`RoomSheet`). A scene is the house's — it brings its own rooms and volumes with it. */}
      <Shelf label={t('artApp.welcome.setScene')} items={scenes} />

      {/* Once, quietly, at the foot of the screen the app opens onto — under the music, never over
          it. See `InstallHint`. */}
      <InstallHint />
    </div>
  );
}

/** A shelf of things to put on. One with no picture is a white label with its name typed on it. */
function Shelf({
  label,
  items,
  all,
}: {
  label: string;
  items: Array<{ key: string; title: string; cover: string; play: () => void }>;
  /** The rest of it, where there is more than the shelf holds. */
  all?: () => void;
}) {
  const t = useT();
  if (items.length === 0) {
    return null;
  }
  return (
    <section className="cx-hsec">
      <HomeSec label={label} {...(all ? { right: t('artApp.welcome.all'), onRight: all } : {})} />
      <div className="cx-pick">
        {items.map((item) => (
          <button type="button" className="cx-pick-item" key={item.key} onClick={item.play}>
            <span className="cx-pick-cov" style={{ backgroundImage: itemCoverCss(item.cover) }}>
              {!item.cover && <span className="cx-crate-label mono">{item.title}</span>}
            </span>
            {item.cover && <span className="cx-pick-title">{item.title}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A section's head: the label, a hairline running out to the right, and one optional fact. */
function HomeSec({ label, right, onRight }: { label: string; right?: string; onRight?: () => void }) {
  return (
    <div className="cx-hsec-head">
      <span className="cx-hsec-lbl mono">{label}</span>
      <span className="cx-hsec-rule" aria-hidden="true" />
      {right &&
        (onRight ? (
          <button type="button" className="cx-hsec-right mono" onClick={onRight}>
            {right}
          </button>
        ) : (
          <span className="cx-hsec-right mono">{right}</span>
        ))}
    </div>
  );
}

/** `Thursday 10 September` — the day, the way it is said, not the way it is stored. */
function todayLabel(now = new Date()): string {
  return now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
}
