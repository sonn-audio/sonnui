/**
 * A CD changer beside the record: a BeoSound 9000 on its stand, drawn as on paper.
 *
 * A machine that shows its discs is looked at for one thing: the carriage letting go of a disc,
 * sliding along the others and taking the next. So on a line-in that is such a changer it stands
 * past the words, on the playing page and at rest, and pressing a disc sends it there.
 *
 * It follows the machine and never plays ahead of it. The machine names the disc it goes to before
 * there is a track: then the carriage dims and goes there, and it lights again once the machine
 * names a track. Between two changes nothing here moves.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ApiClient } from '@/api/client';
import type { ApiChanger, ApiDisc } from '@/api/types';
import { formatTime } from '@/lib/format';
import { bareAlbum, mainTitle } from '@/lib/title';
import { itemCoverCss } from '@/art/cover';
import { Bars } from '@/art/glyphs';
import type { Cur } from '@/art/useCur';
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
  return useMemo(() => {
    const said = plain.hasTrack ? plain.music?.source?.changer : undefined;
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
  }, [plain, discs]);
}

/** Wide enough for the discs to have their names beside the machine; otherwise they are a list under the title. */
const NAMED = '(min-width: 1200px)';

export function useNamed(): boolean {
  const [named, setNamed] = useState(() => window.matchMedia(NAMED).matches);
  useEffect(() => {
    const media = window.matchMedia(NAMED);
    const changed = (): void => setNamed(media.matches);
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  return named;
}

/**
 * The songs of the disc or the record that plays, all of them, in the rows of what comes next on any other record: a
 * number stands where the sleeve would, as they share the one beside them. It turns along with the music.
 */
export function DiscSongs({ id, tracks, track, playing }: { /** Which disc or record it is. */ id: number | string; tracks: ApiDisc['tracks']; track: number | null; playing: boolean }) {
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
      {tracks.map((song) => {
        const here = song.track === track;
        return (
          <li className="cx-upnext-item" key={song.track} data-playing={here || undefined} aria-current={here || undefined}>
            <span className="cx-disc-no mono">{here ? <Bars still={!playing} /> : song.track}</span>
            <span className="cx-upnext-txt">
              <span className="cx-upnext-title">{mainTitle(song.title)}</span>
            </span>
            {song.duration > 0 && <span className="cx-upnext-dur mono">{formatTime(song.duration)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** What lies in the machine, as far as it was heard: a line for every place, and pressing one plays it. */
export function DiscsInside({ changer, discs, onDisc, onPoint }: { changer: ApiChanger; discs: ApiDisc[]; onDisc: (disc: number) => Promise<void>; /** The line under the hand, for the machine to light its disc. */ onPoint: (disc: number | null) => void }) {
  const t = useT();
  useEffect(() => () => onPoint(null), [onPoint]);
  return (
    <ol className="cx-inside">
      {Array.from({ length: changer.discs }, (_, index) => {
        const number = index + 1;
        const disc = discs.find((one) => one.disc === number);
        const here = number === changer.disc;
        return (
          <li key={number} data-on={here || undefined} data-none={!disc || undefined} aria-current={here || undefined}>
            <button
              type="button"
              disabled={here}
              title={t(here ? 'stage.changer.disc' : 'stage.changer.play', { disc: number })}
              onClick={() => void onDisc(number).catch(() => undefined)}
              onPointerEnter={() => onPoint(number)}
              onPointerLeave={() => onPoint(null)}
            >
              <span className="cx-tidx mono">{number}</span>
              <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(disc?.coverUrl ?? undefined) }} aria-hidden="true" />
              <span className="cx-upnext-title">{disc ? bareAlbum(disc.album) : t('stage.changer.unheard')}</span>
              <span className="cx-upnext-artist">{disc?.artist}</span>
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
function useAsked(at: number | null, onDisc: (disc: number) => Promise<void>): [number | null, (disc: number) => void] {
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

export function Changer({ changer, discs, named, pointed, onPoint, playing, onDisc }: { changer: ApiChanger; discs: ApiDisc[]; /** Each disc has its name beside it. */ named: boolean; pointed: number | null; onPoint: (disc: number | null) => void; playing: boolean; /** Asks the machine for another disc. */ onDisc: (disc: number) => Promise<void> }) {
  const t = useT();
  const { at, ms, moving } = useCarriage(changer.disc);
  const [asked, ask] = useAsked(at, onDisc);
  const holds = !moving && at !== null && at === changer.disc && changer.track !== null;

  const frame = FIRST * 2 + 100 * (changer.discs - 1);
  const panel = frame - 46;
  const middle = frame / 2;
  const foot = frame + 317;
  const rib = (x: number): string => `M${x} 50V${middle - 1.5}M${x} ${middle + 1.5}V${panel}`;
  const box = `-6 0 253 ${foot}`;
  return (
    <div
      className="cx-chg"
      data-holds={holds || undefined}
      data-playing={playing || undefined}
      data-named={named || undefined}
      style={{ '--high': foot, '--at': (at ?? 1) - 1, '--slide': `${ms}ms` } as CSSProperties}
    >
      <svg viewBox={box} aria-hidden="true">
        <path className="cx-chg-ribs" d={RIBS.map(rib).join('')} />
        <path className="cx-chg-ribs" data-wide d={rib(34)} />
        <path className="cx-chg-frame" d={`M68 0H245V${frame}H68ZM100 ${frame}V${foot - 12}M140 ${frame}V${foot - 12}`} />
        <rect className="cx-chg-strip" x={70} y={50} width={20} height={panel - 50} />
        <rect className="cx-chg-foot" x={-6} y={foot - 12} width={253} height={12} rx={4} />
      </svg>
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
            style={{ top: `${((FIRST - 49 + 100 * index) / foot) * 100}%` }}
            aria-current={here || undefined}
            aria-label={label}
            title={label}
            /* Pausing stays the sleeve's. */
            disabled={here}
            onClick={() => ask(number)}
            onPointerEnter={() => onPoint(number)}
            onPointerLeave={() => onPoint(null)}
          />
        );
      })}
      {/* The name of each disc, level with it, in the rows of the lists under a record. The disc itself is the
          button that is read out and tabbed to. */}
      {named &&
        Array.from({ length: changer.discs }, (_, index) => {
          const number = index + 1;
          const here = number === at;
          const album = discs.find((disc) => disc.disc === number);
          return (
            <button
              type="button"
              className="cx-chg-name"
              key={number}
              tabIndex={-1}
              aria-hidden="true"
              data-on={here || undefined}
              data-none={!album || undefined}
              data-lit={number === asked || number === pointed || undefined}
              style={{ top: `${((FIRST - 50 + 100 * index) / foot) * 100}%` }}
              disabled={here}
              onClick={() => ask(number)}
              onPointerEnter={() => onPoint(number)}
              onPointerLeave={() => onPoint(null)}
            >
              <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(album?.coverUrl ?? undefined) }} />
              <span className="cx-upnext-txt">
                <span className="cx-upnext-title">{album ? bareAlbum(album.album) : t('stage.changer.unheard')}</span>
                {album?.artist && <i className="cx-upnext-artist">{album.artist}</i>}
              </span>
            </button>
          );
        })}
      {at !== null && (
        <svg viewBox={box} aria-hidden="true">
          <g className="cx-chg-carriage">
            <path fillRule="evenodd" d={`M92 ${FIRST - 53}H168A53 53 0 0 1 168 ${FIRST + 53}H92ZM128 ${FIRST}A40 40 0 0 0 208 ${FIRST}A40 40 0 0 0 128 ${FIRST}Z`} />
            <path className="cx-chg-tick" d={`M92 ${FIRST}H128`} />
          </g>
        </svg>
      )}
    </div>
  );
}
