/**
 * What only a record has: a side that is played from its edge inwards and then has to be turned, a speed
 * that is its own, and a sleeve with something to read.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { ApiPlatterSpeed, ApiRecord, ApiRecordAbout, ApiRecordSide } from '@/api/types';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

const STORIES = new Map<string, Promise<ApiRecordAbout | null>>();

/** What was written about a record or a CD, asked once; null when there is nothing, or not yet. */
export function useLinerNotes(inputId: string | undefined, recordId: string | undefined): ApiRecordAbout | null {
  const api = useApi();
  const key = inputId && recordId ? `${inputId} ${recordId}` : null;
  const [found, setFound] = useState<{ key: string; story: ApiRecordAbout | null } | null>(null);
  useEffect(() => {
    if (!key || !inputId || !recordId) {
      return undefined;
    }
    let live = true;
    const asked = STORIES.get(key) ?? api.recordAbout(inputId, recordId);
    STORIES.set(key, asked);
    void asked.then((story) => live && setFound({ key, story }));
    return () => {
      live = false;
    };
  }, [api, key, inputId, recordId]);
  return found && found.key === key ? found.story : null;
}

/** The letters of the sides of a record, in order; none when no pressing of it is known. */
function sidesOf(tracks: ApiRecord['tracks']): string[] {
  return [...new Set(tracks.flatMap(({ side }) => side ?? []))];
}

/** How many songs the longest side has, so that the page stays as it is when the record is turned. 0 when its sides are not known. */
export function longestSide(tracks: ApiRecord['tracks']): number {
  return Math.max(0, ...sidesOf(tracks).map((side) => tracks.filter((song) => song.side === side).length));
}

/**
 * The sides of the record on the platter, and the one the page shows: the side that is up, until another is
 * asked for, and the page turns along once the record is turned. No sides when no pressing of it is known.
 */
export function useSides(record: ApiRecord | undefined, track: number | null | undefined, up: ApiRecordSide | null | undefined): { sides: string[]; lies: string | undefined; shown: string | undefined; look: (side: string) => void } {
  const sides = useMemo(() => sidesOf(record?.tracks ?? []), [record]);
  const lies = [up?.name, record?.tracks.find((song) => song.track === track)?.side].find((side) => side !== undefined && sides.includes(side)) ?? sides[0];
  const [looked, setLooked] = useState<string | null>(null);
  useEffect(() => setLooked(null), [lies, record?.id]);
  return { sides, lies, shown: looked && sides.includes(looked) ? looked : lies, look: setLooked };
}

/** The sleeve note, all of it, with who wrote it. */
export function LinerNotes({ story }: { story: ApiRecordAbout }) {
  return (
    <div className="cx-liner cx-list-turn" key="story">
      <div className="cx-liner-text">
        {story.description
          .split(/\n+/)
          .filter((part) => part.trim())
          .map((part) => (
            <p key={part}>{part}</p>
          ))}
        {story.source && (
          <span className="cx-liner-by mono">
            {story.source.url ? (
              <a href={story.source.url} target="_blank" rel="noreferrer">
                {story.source.name}
              </a>
            ) : (
              story.source.name
            )}
          </span>
        )}
      </div>
    </div>
  );
}

/** The time, every second while it matters. */
function useSeconds(on: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) {
      return undefined;
    }
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, [on]);
  return now;
}

/**
 * What has to be done when the last song of a side is over, and that it is time; null while there is more to
 * come. A side is turned over, and after the back of one record comes the front of the next.
 */
export function useTurnSaid(sides: string[], up: ApiRecordSide | null | undefined, playing: boolean): string | null {
  const t = useT();
  const at = sides.indexOf(up?.name ?? '');
  const last = up?.last === true && at >= 0 && at + 1 < sides.length;
  const now = useSeconds(playing && last);
  if (!last) {
    return null;
  }
  const over = up.ends != null && up.ends - now <= 5000;
  return over ? t(at % 2 === 0 ? 'stage.turn.now' : 'stage.turn.changeNow') : t(at % 2 === 0 ? 'stage.turn.soon' : 'stage.turn.changeSoon');
}

/**
 * The side itself, for a rule over its songs: a stretch for every song, as long as the song. On the side that
 * is up the needle stands where it is, and what it has had is lit. A dot over it is a click, where it was the last time.
 */
export function SideLine({ songs, track, up, playing }: { /** Of this side. */ songs: ApiRecord['tracks']; track: number | null; /** Null for a side that is not up. */ up: ApiRecordSide | null | undefined; playing: boolean }) {
  const now = useSeconds(playing && Boolean(up));
  const ends = up?.ends ?? null;
  const left = ends === null ? null : (ends - now) / 1000;
  const known = songs.every(({ duration }) => duration > 0);
  const on = up ? songs.findIndex((song) => song.track === track) : -1;
  /* Counted back from its end. The pauses are not known, so the needle stays within the song that is heard. */
  const total = songs.reduce((sum, { duration }) => sum + duration, 0);
  const before = songs.slice(0, Math.max(0, on)).reduce((sum, { duration }) => sum + duration, 0);
  const done = on >= 0 && known && left !== null ? Math.min(0.99, Math.max(0.01, (total - left - before) / songs[on]!.duration)) : null;
  return (
    <span className="cx-lpline" aria-hidden="true">
      {songs.map((song, index) => (
        <i
          key={song.track}
          data-had={index < on || undefined}
          style={{ '--long': song.duration || 200, '--done': index === on && done !== null ? done : undefined } as CSSProperties}
        >
          {song.duration > 0 && song.clicks?.map((at, nth) => <u key={nth} style={{ left: `${Math.min(100, (at / song.duration) * 100)}%` }} />)}
          {index === on && done !== null && <b />}
        </i>
      ))}
    </span>
  );
}

/** How far the dots drift for a hundredth of a percent off, in pixels a second. */
const DRIFT = 1.2;
/** From dot to dot; the stylesheet has the same figure. */
const DOT_PX = 9;

/**
 * The dots on the edge of a platter, under its lamp: at the right speed they stand still, and otherwise they
 * drift, forwards when it is too fast and back when it is too slow, the quicker the further it is off.
 */
export function Strobe({ speed }: { speed: ApiPlatterSpeed }) {
  const off = Math.round(speed.deviation * 100);
  return (
    <span
      className="cx-strobe"
      aria-hidden="true"
      style={off === 0 ? undefined : { animationDuration: `${(DOT_PX / (Math.abs(off) * DRIFT)).toFixed(2)}s`, animationDirection: off > 0 ? 'normal' : 'reverse', animationName: 'cx-strobe' }}
    />
  );
}
