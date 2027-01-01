/**
 * A CD changer beside the record: a BeoSound 9000 on its stand, drawn as on paper.
 *
 * A machine that shows its discs is looked at for one thing: the carriage letting go of a disc,
 * sliding along the others and taking the next. So on a line-in that is such a changer it stands
 * past the words, on the playing page and at rest, and pressing a disc sends it there. On a phone
 * it lies on its side under the sleeve.
 *
 * It follows the machine and never plays ahead of it. The machine names the disc it goes to before
 * there is a track: then the carriage dims and goes there, and it lights again once the machine
 * names a track. Between two changes nothing here moves.
 */
import type { PlaylistForm } from '@/art/Playlist';
import { SongName } from '@/art/SongName';
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ApiClient } from '@/api/client';
import type { ApiChanger, ApiDisc, ApiRecord } from '@/api/types';
import { formatTime } from '@/lib/format';
import { lengthOf, sideOf } from '@/art/Records';
import { bareAlbum, mainTitle, songsOfOne } from '@/lib/title';
import { itemCoverCss } from '@/art/cover';
import { Bars } from '@/art/glyphs';
import { isStill, type Cur } from '@/art/useCur';
import { useT } from '@/i18n';

/**
 * A disc by its main artist. The server names one only when all songs share it, and one song with a guest
 * left the whole disc without; a compilation, where nobody has more than half, still has none.
 */
function signed(disc: ApiDisc): ApiDisc {
  if (disc.artist) {
    return disc;
  }
  const songs = new Map<string, number>();
  disc.tracks.forEach(({ artist }) => songs.set(artist, (songs.get(artist) ?? 0) + 1));
  const [most] = [...songs].sort((a, b) => b[1] - a[1]);
  return most && most[1] > disc.tracks.length / 2 ? { ...disc, artist: most[0] } : disc;
}

/**
 * What the server knows to be on the discs. It learns while they play, so it is asked again whenever
 * the machine moves on or a song gets its name.
 */
export function useDiscs(api: ApiClient, zoneId: number | undefined, changer: ApiChanger | undefined, title: string): ApiDisc[] {
  const [discs, setDiscs] = useState<ApiDisc[]>([]);
  const there = changer !== undefined;
  useEffect(() => {
    if (zoneId === undefined || !there) {
      setDiscs([]);
      return undefined;
    }
    let live = true;
    /* Without an answer the page stands without the list. */
    api.getDiscs(zoneId).then((found) => live && setDiscs(found.map(signed)), () => undefined);
    return () => {
      live = false;
    };
  }, [api, zoneId, there, changer?.disc, changer?.track, title]);
  return discs;
}

/**
 * Where the machine is when it does not say so itself, as after a restart of the server: on the one disc
 * that has the song that was recognized.
 */
function placed(changer: ApiChanger, discs: ApiDisc[], title: string, album: string): ApiChanger {
  if (changer.disc !== null || !title) {
    return changer;
  }
  const found = discs.flatMap((disc) =>
    bareAlbum(disc.album) === bareAlbum(album) ? disc.tracks.filter((song) => mainTitle(song.title) === mainTitle(title)).map((song) => ({ disc: disc.disc, track: song.track })) : [],
  );
  return found.length === 1 ? { ...changer, ...found[0]! } : changer;
}

/**
 * The room as its disc is known to be, where the machine has no more to say than a number: the disc it
 * is on its way to is named by its album, and a song that has no name yet stands under its artist.
 */
export function useDiscAhead(plain: Cur, discs: ApiDisc[]): Cur {
  const t = useT();
  return useMemo(() => {
    const said = plain.hasTrack ? plain.music?.source?.changer : undefined;
    if (said && isStill(plain)) {
      return { ...plain, title: t('stage.changer.choose'), can: { ...plain.can, skip: false } };
    }
    const changer = said && placed(said, discs, plain.title, plain.album);
    const cur = changer && changer !== said && plain.music?.source ? { ...plain, music: { ...plain.music, source: { ...plain.music.source, changer } } } : plain;
    const lying = changer && discs.find((one) => one.disc === changer.disc);
    if (!lying) {
      return cur;
    }
    const ahead = cur.music?.track?.coverUrl ? undefined : lying.coverUrl || undefined;
    if (cur.artist) {
      return { ...cur, ahead };
    }
    return changer.track === null
      ? { ...cur, ahead, title: bareAlbum(lying.album), artist: lying.artist, album: '' }
      : { ...cur, ahead, artist: lying.artist, album: lying.album };
  }, [plain, discs, t]);
}

/**
 * The songs of the disc or the record that plays, all of them, in the rows of what comes next on any other record: a
 * number stands where the sleeve would, as they share the one beside them. It turns along with the music. A record is
 * divided in its sides, each counted from one as on its label.
 */
export function DiscSongs({ id, tracks, track, playing }: { /** Which disc or record it is. */ id: number | string; tracks: ApiRecord['tracks']; track: number | null; playing: boolean }) {
  const t = useT();
  const list = useRef<HTMLOListElement>(null);
  const shown = useRef<number | string | null>(null);
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[data-playing]');
    /* The one before it stays in sight. Only another song moves the list, so it can be read in peace. */
    const top = row ? row.offsetTop - row.offsetHeight : 0;
    const calm = shown.current !== id || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.current?.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' });
    shown.current = id;
  }, [id, tracks.length, track]);
  return (
    <ol className="cx-disc-songs cx-list-turn" ref={list} key={id}>
      {tracks.map((song, index) => {
        const here = song.track === track;
        const turned = song.side !== undefined && song.side !== tracks[index - 1]?.side;
        return (
          <Fragment key={song.track}>
            {turned && (
              <li className="cx-record-side mono">
                <span>{sideOf(t, tracks, song.side!)}</span>
                <span>{lengthOf(tracks, song.side!)}</span>
              </li>
            )}
            <li className="cx-upnext-item" data-playing={here || undefined} aria-current={here || undefined}>
              <span className="cx-disc-no mono">{here ? <Bars still={!playing} /> : (song.place ?? song.track)}</span>
              <span className="cx-upnext-txt">
                <span className="cx-upnext-title">{mainTitle(song.title)}</span>
              </span>
              {song.duration > 0 && <span className="cx-upnext-dur mono">{formatTime(song.duration)}</span>}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

/** How many of its songs are on each side, for a record that has just the two. */
function twoSides(tracks: ApiRecord['tracks']): [number, number] | null {
  const sides = [...new Set(tracks.map(({ side }) => side))];
  if (sides.length !== 2 || sides.includes(undefined)) return null;
  return sides.map((side) => tracks.filter((song) => song.side === side).length) as [number, number];
}

/**
 * How many rows the songs take beside the sleeve, with the words over each side. A record of two sides
 * counts both as long as its longest, so that in two columns each side has one.
 */
export function songRows(tracks: ApiRecord['tracks']): number {
  const two = twoSides(tracks);
  if (two) return 2 * (Math.max(...two) + 1);
  return tracks.length + new Set(tracks.map(({ side }) => side).filter((side) => side !== undefined)).size;
}

/**
 * The songs of the disc or the record that plays, as the page has the songs of an album: all in sight,
 * in one column or two (`Playlist`), the one that is on among them. The machine takes no song by its
 * number, so here they are read and not pressed.
 */
export function SheetSongs({ id, tracks, track, playing, form }: { id: number | string; tracks: ApiRecord['tracks']; track: number | null; playing: boolean; form: PlaylistForm }) {
  const t = useT();
  const list = useRef<HTMLOListElement>(null);
  const shown = useRef<number | string | null>(null);
  const at = tracks.findIndex((song) => song.track === track);
  const two = form.columns === 2 ? twoSides(tracks) : null;
  const names = songsOfOne(tracks.map(({ title }) => title));
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[data-on]');
    const calm = shown.current !== id || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.current?.scrollTo({ top: row ? row.offsetTop - row.offsetHeight : 0, behavior: calm ? 'auto' : 'smooth' });
    shown.current = id;
  }, [id, tracks.length, track]);
  return (
    <ol
      className="cx-playlist cx-list-turn"
      key={id}
      ref={list}
      data-more={form.scrolls || undefined}
      data-two={form.columns === 2 || undefined}
      style={{ '--rows': Math.ceil(songRows(tracks) / form.columns) } as CSSProperties}
    >
      {tracks.map((song, index) => {
        const here = index === at;
        const turned = song.side !== undefined && song.side !== tracks[index - 1]?.side;
        const column = two ? { gridColumn: song.side === tracks[0]!.side ? 1 : 2 } : undefined;
        return (
          <Fragment key={song.track}>
            {turned && (
              <li className="cx-playlist-side mono" style={column}>
                <span data-numbered>{sideOf(t, tracks, song.side!)}</span>
                <span>{lengthOf(tracks, song.side!)}</span>
              </li>
            )}
            <li data-on={here || undefined} aria-current={here || undefined} style={column}>
              <div className="cx-qrow" data-numbered data-read data-current={here || undefined} data-past={index < at || undefined}>
                <span className="cx-qmain">
                  <span className="cx-qmark">{here ? <Bars still={!playing} /> : <span className="cx-qnum mono">{song.place ?? song.track}</span>}</span>
                  <span className="cx-qmeta">
                    <span className="cx-qtitle">
                      <SongName title={names[index]!} />
                    </span>
                  </span>
                </span>
                {song.duration > 0 && <span className="cx-qdur mono">{formatTime(song.duration)}</span>}
              </div>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

/** The disc the changer is on or on its way to, once its songs are known. */
export function discOn(cur: Cur, discs: ApiDisc[]): ApiDisc | undefined {
  const at = cur.hasTrack ? cur.music?.source?.changer?.disc : undefined;
  return discs.find((one) => one.disc === at && one.tracks.length > 0);
}

/** What lies in the machine, as far as it was heard: a row for every place, and pressing one plays it. */
export function DiscsInside({ changer, discs, playing, onDisc, onPoint }: { changer: ApiChanger; discs: ApiDisc[]; playing: boolean; onDisc: (disc: number) => Promise<void>; /** The row under the hand, for the machine to light its disc. */ onPoint?: (disc: number | null) => void }) {
  const t = useT();
  useEffect(() => () => onPoint?.(null), [onPoint]);
  return (
    <ol className="cx-disc-songs cx-list-turn">
      {Array.from({ length: changer.discs }, (_, index) => {
        const number = index + 1;
        const disc = discs.find((one) => one.disc === number);
        const here = number === changer.disc;
        return (
          <li key={number}>
            <button
              type="button"
              className="cx-upnext-item"
              data-playing={here || undefined}
              data-none={!disc || undefined}
              aria-current={here || undefined}
              disabled={here}
              title={t(here ? 'stage.changer.disc' : 'stage.changer.play', { disc: number })}
              onClick={() => void onDisc(number).catch(() => undefined)}
              onPointerEnter={() => onPoint?.(number)}
              onPointerLeave={() => onPoint?.(null)}
            >
              <span className="cx-disc-no mono">{here ? <Bars still={!playing} /> : number}</span>
              <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(disc?.coverUrl ?? undefined) }} aria-hidden="true" />
              <span className="cx-upnext-txt">
                <span className="cx-upnext-title">{disc ? bareAlbum(disc.album) : t('stage.changer.unheard')}</span>
                {disc?.artist && <i className="cx-upnext-artist">{disc.artist}</i>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Letting go of a disc, before the carriage leaves it. */
const LIFT_MS = 420;
/** The way to another disc: setting off and stopping, and each disc along it. */
const START_MS = 620;
const EACH_MS = 300;

/** Where the carriage is, and whether it is still under way there. */
function useCarriage(disc: number | null): { at: number | null; ms: number; moving: boolean } {
  const [carriage, setCarriage] = useState({ at: disc, ms: 0, moving: false });
  const at = useRef(disc);
  const moving = useRef(false);
  useEffect(() => {
    /* Called back while it was letting go, it is there already and only has to take hold again. */
    if (disc === null || (disc === at.current && !moving.current)) return undefined;
    /* Nothing was known: it is there, it did not go there. */
    if (at.current === null) {
      at.current = disc;
      setCarriage({ at: disc, ms: 0, moving: false });
      return undefined;
    }
    const far = Math.abs(disc - at.current);
    const ms = far === 0 ? 0 : START_MS + EACH_MS * far;
    /* Sent on while under way: it holds nothing it has to let go of. */
    const lift = moving.current ? 0 : LIFT_MS;
    moving.current = true;
    setCarriage((was) => ({ ...was, moving: true }));
    const leaves = window.setTimeout(() => {
      at.current = disc;
      setCarriage({ at: disc, ms, moving: true });
    }, lift);
    const arrives = window.setTimeout(() => {
      moving.current = false;
      setCarriage({ at: disc, ms, moving: false });
    }, lift + ms);
    return () => {
      window.clearTimeout(leaves);
      window.clearTimeout(arrives);
    };
  }, [disc]);
  return carriage;
}

/** How long a press waits for the machine to name the disc before it is taken as not heard. */
const ASKED_MS = 8000;

/**
 * The disc that was pressed, lit until the carriage leaves for it. The carriage does not go there on the
 * press: it follows the machine, which may be asked from its own buttons at the same time.
 */
export function useAsked(at: number | null, onDisc: (disc: number) => Promise<void>): [number | null, (disc: number) => void] {
  const [asked, setAsked] = useState<number | null>(null);
  useEffect(() => setAsked(null), [at]);
  useEffect(() => {
    if (asked === null) return undefined;
    const lapses = window.setTimeout(() => setAsked(null), ASKED_MS);
    return () => window.clearTimeout(lapses);
  }, [asked]);
  const ask = (number: number): void => {
    setAsked(number);
    onDisc(number).catch(() => setAsked(null));
  };
  return [asked, ask];
}

/*
 * The drawing's own measure: the discs lie 100 apart. Everything else is taken from the machine: the
 * ribbed panel, its strip over the edge of the frame, the discs right of the middle, the stand.
 */
const FIRST = 113;
const RIBS = [2, 10, 18, 26, 42, 50, 58, 66];

/*
 * Lying down it is the machine as on its mark (`ChangerGlyph`): the case, the ribbed panel along its foot, and
 * the carriage standing on that panel over the discs, with a margin at either end. That way up its first disc is at the left.
 */
const LYING = { pitch: 120, side: 22, margin: 50, middle: 67, panel: 134, ribs: [148, 162, 176], high: 190 };

export function Changer({ changer, discs, pointed = null, onPoint, playing, onDisc, lying = false, choosing = false, children }: { changer: ApiChanger; discs: ApiDisc[]; pointed?: number | null; onPoint?: (disc: number | null) => void; playing: boolean; /** On its side, with the first at the left. */ lying?: boolean; /** It stands still: every disc says its number, and any can be pressed. */ choosing?: boolean; /** Lying down: whose disc the carriage is on, hung from it. */ children?: ReactNode; /** Asks the machine for another disc. */ onDisc: (disc: number) => Promise<void> }) {
  const t = useT();
  const { at, ms, moving } = useCarriage(choosing ? null : changer.disc);
  const [asked, ask] = useAsked(at, onDisc);
  const holds = !moving && at !== null && at === changer.disc && changer.track !== null;

  /* Those words belong to a disc, so they stay as they were until the carriage is on another. */
  const settled = !moving && at !== null && at === changer.disc;
  const said = useRef(children);
  if (settled) {
    said.current = children;
  }

  const frame = FIRST * 2 + 100 * (changer.discs - 1);
  const panel = frame - 46;
  const middle = frame / 2;
  const foot = frame + 317;
  const rib = (x: number): string => `M${x} 50V${middle - 1.5}M${x} ${middle + 1.5}V${panel}`;
  const pitch = lying ? LYING.pitch : 100;
  const row = LYING.pitch * (changer.discs - 1) + 98 + 2 * LYING.side;
  const long = row + 2 * LYING.margin;
  const box = lying ? `${-LYING.margin} 0 ${long} ${LYING.high}` : `-6 0 253 ${foot}`;
  const first = LYING.side + 49;
  return (
    <div
      className="cx-chg"
      data-lying={lying || undefined}
      data-choosing={choosing || undefined}
      data-holds={holds || undefined}
      data-playing={playing || undefined}
      style={{ '--high': lying ? LYING.high : foot, '--long': long, '--pitch': `${pitch}px`, '--at': (at ?? 1) - 1, '--slide': `${ms}ms` } as CSSProperties}
    >
      {lying ? (
        <svg viewBox={box} aria-hidden="true">
          <path className="cx-chg-frame" d={`M14 162H0V0H${row}V162H${row - 14}M14 ${LYING.panel}H${row - 14}V${LYING.high}H14Z`} />
          <path className="cx-chg-ribs" d={LYING.ribs.map((y) => `M14 ${y}H${row - 14}`).join('')} />
        </svg>
      ) : (
        <svg viewBox={box} aria-hidden="true">
          <path className="cx-chg-ribs" d={RIBS.map(rib).join('')} />
          <path className="cx-chg-ribs" data-wide d={rib(34)} />
          <path className="cx-chg-frame" d={`M68 0H245V${frame}H68ZM100 ${frame}V${foot - 12}M140 ${frame}V${foot - 12}`} />
          <rect className="cx-chg-strip" x={70} y={50} width={20} height={panel - 50} />
          <rect className="cx-chg-foot" x={-6} y={foot - 12} width={253} height={12} rx={4} />
        </svg>
      )}
      {Array.from({ length: changer.discs }, (_, index) => {
        const number = index + 1;
        const here = number === at;
        const album = discs.find((disc) => disc.disc === number);
        const label = [t(here ? 'stage.changer.disc' : 'stage.changer.play', { disc: number }), album?.album, album?.artist].filter(Boolean).join(' · ');
        return (
          <button
            type="button"
            className="cx-chg-disc"
            key={number}
            data-asked={number === asked || (number === pointed && !here) || undefined}
            style={lying ? { left: `${((LYING.margin + LYING.side + pitch * index) / long) * 100}%`, top: `${((LYING.middle - 49) / LYING.high) * 100}%` } : { top: `${((FIRST - 49 + 100 * index) / foot) * 100}%` }}
            aria-current={here || undefined}
            aria-label={label}
            /* Pausing stays the sleeve's. */
            disabled={here}
            onClick={() => ask(number)}
            onPointerEnter={() => onPoint?.(number)}
            onPointerLeave={() => onPoint?.(null)}
          >
            {choosing && <i className="cx-chg-nr mono">{number}</i>}
            {/* What is thought to be in it, beside the machine while the hand is on it. */}
            <span className="cx-chg-say" data-none={!album || undefined} aria-hidden="true">
              {album ? bareAlbum(album.album) : t('stage.changer.unheard')}
            </span>
          </button>
        );
      })}
      {at !== null && (
        <svg viewBox={box} aria-hidden="true">
          {lying ? (
            <g className="cx-chg-carriage">
              <path fillRule="evenodd" d={`M${first - 53} ${LYING.panel}V${LYING.middle}a53 53 0 0 1 106 0V${LYING.panel}ZM${first - 40} ${LYING.middle}a40 40 0 0 0 80 0a40 40 0 0 0 -80 0Z`} />
              <path className="cx-chg-tick" d={`M${first} ${LYING.panel}V${LYING.middle + 40}`} />
              <text className="cx-chg-no mono" data-settled={holds || undefined} x={first} y={LYING.middle}>
                {at}
              </text>
            </g>
          ) : (
            <g className="cx-chg-carriage">
              <path fillRule="evenodd" d={`M92 ${FIRST - 53}H168A53 53 0 0 1 168 ${FIRST + 53}H92ZM128 ${FIRST}A40 40 0 0 0 208 ${FIRST}A40 40 0 0 0 128 ${FIRST}Z`} />
              <path className="cx-chg-tick" d={`M92 ${FIRST}H128`} />
            </g>
          )}
        </svg>
      )}
      {lying && at !== null && (
        <div className="cx-chg-on" data-settled={settled || undefined}>
          {said.current}
          <span className="cx-chg-on-no mono">{t('stage.changer.disc', { disc: at })}</span>
        </div>
      )}
    </div>
  );
}

/**
 * What there is to choose from while the machine stands still, on a phone: over the machine, a line for every
 * disc that lies in it with the number it has there. The CDs that do not lie in it follow, without one.
 */
export function ChangerShelf({ changer, discs, records, asked, onAsk, onOpen }: { changer: ApiChanger; discs: ApiDisc[]; /** The CDs that were ever heard. */ records: ApiRecord[]; /** The disc that was pressed, here or on the machine. */ asked: number | null; onAsk: (disc: number) => void; onOpen?: ((record: ApiRecord) => void) | undefined }) {
  const t = useT();
  const inside = new Set(discs.map((disc) => bareAlbum(disc.album)));
  const others = records.filter((record) => !inside.has(bareAlbum(record.album)));
  const count = discs.filter((disc) => disc.album).length + others.length;
  const words = (cd: Pick<ApiRecord, 'album' | 'artist' | 'coverUrl'> | undefined) => (
    <>
      <span className="cx-inside-cov" style={{ backgroundImage: itemCoverCss(cd?.coverUrl ?? undefined) }} aria-hidden="true" />
      <span className="cx-inside-words">
        <span className="cx-inside-album" data-none={!cd?.album || undefined}>
          {cd?.album ? bareAlbum(cd.album) : t('stage.changer.unheard')}
        </span>
        {cd?.artist && <span className="cx-inside-by">{cd.artist}</span>}
      </span>
    </>
  );
  return (
    <>
      <span className="cx-upnext-lbl mono">{count > 0 ? t('stage.foot.cdCollectionCount', { count }) : t('rail.cdCollection')}</span>
      <ol className="cx-inside">
        {Array.from({ length: changer.discs }, (_, index) => index + 1).map((number) => {
          const disc = discs.find((one) => one.disc === number);
          return (
            <li key={number}>
              <button
                type="button"
                className="cx-inside-row"
                data-asked={number === asked || undefined}
                aria-label={[t('stage.changer.play', { disc: number }), disc?.album, disc?.artist].filter(Boolean).join(' · ')}
                onClick={() => onAsk(number)}
              >
                {words(disc)}
                <span className="cx-inside-no mono">{number}</span>
              </button>
            </li>
          );
        })}
        {others.map((record) => (
          <li key={record.id}>
            <button type="button" className="cx-inside-row" title={t('rail.openRecord', { album: record.album })} onClick={() => onOpen?.(record)}>
              {words(record)}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
