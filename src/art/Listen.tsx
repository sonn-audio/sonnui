/**
 * Home, for a house with rooms: what to put on.
 *
 * One record put forward, a sleeve as large as the page allows with its name beside it, in that sleeve's own light,
 * and under it the row to choose another from. Pointing at a sleeve brings it forward, name and light with it, so
 * a choice is made by looking; a press plays it.
 *
 * What plays already is not here: it is the bar, and its page is the player, one press up from there. Home showed it
 * large as well, and then the two were one page twice. What sounds is only left out of what is offered.
 *
 * Three rows, by the words at the head: what fits this moment, each with why; what this room keeps; what the
 * house played last. At the other end of the head stands what sounds elsewhere in the house. The rooms
 * themselves are one press away, under the room's name in the top line.
 */
import { useEffect, useRef, useState } from 'react';
import { locale, useT } from '@/i18n';
import { Crossfade } from '@/art/Crossfade';
import { useLight } from '@/art/PaneLight';
import { partOfDay } from '@/art/Stage';
import { UnheardLines } from '@/art/Unheard';
import { Mark } from '@/components/Mark';
import type { Shelf } from '@/art/House';
import type { ApiZoneState } from '@/api/types';

/** What the room you hold plays, by name: that is not offered. */
export type Playing = { title: string; artist: string; album: string };

/** A music in another room. */
export type Elsewhere = { key: string; room: string; title: string; go: () => void };

export type Pick = {
  key: string;
  title: string;
  artist: string;
  /** Why it is there, or where it was heard. */
  why: string;
  cover: string | undefined;
  /** The same sleeve where it is drawn large. */
  large: string | undefined;
  play: () => void;
};

type Which = 'now' | 'kept' | 'lately';

/** How long a sleeve is pointed at before it comes forward: passing over the row changes nothing. */
export const REST_MS = 110;
/** How long after the pointer left a row what stood there comes back, where it does (Discover): crossing a gap is not leaving. */
export const BACK_MS = 500;
const ROW = 8;
/** How many of the other musics are named at the head; on a narrow page one (`app.css`). */
const ELSE = 2;

/** A name is set as large as its length allows. */
export const sizeOf = (title: string): number => (title.length <= 14 ? 1 : title.length <= 26 ? 2 : title.length <= 44 ? 3 : 4);

/** No artist more often than this among what fits now: eight by one is no choice. */
const EACH = 2;

function varied(picks: Pick[]): Pick[] {
  const times = new Map<string, number>();
  return picks.filter(({ artist }) => {
    const who = artist.trim().toLowerCase();
    const time = (times.get(who) ?? 0) + 1;
    times.set(who, time);
    return !who || time <= EACH;
  });
}

export function Listen({
  zone,
  playing,
  elsewhere,
  now,
  kept,
  lately,
  scenes,
  onFavourites,
  onRooms,
  onMusic,
}: {
  zone: ApiZoneState | null;
  playing: Playing | null;
  elsewhere: Elsewhere[];
  /** What fits now. See `useForNow`. */
  now: Pick[];
  /** What this room keeps. */
  kept: Pick[];
  /** What the house played lately, newest first. */
  lately: Pick[];
  scenes: Shelf;
  /** To what every room keeps. */
  onFavourites: () => void;
  /** To the whole house, under the room's name. */
  onRooms: () => void;
  /** To the catalogue, from a house that played nothing yet. */
  onMusic: () => void;
}) {
  const t = useT();
  const rows: Record<Which, Pick[]> = { now, kept, lately };
  const there = (['now', 'kept', 'lately'] as const).filter((which) => rows[which].length > 0);
  const [asked, setAsked] = useState<Which>('now');
  const which = there.includes(asked) ? asked : (there[0] ?? 'now');
  /* What stands large already is not offered under it, nor the record it is on. */
  const heard = (item: Pick): boolean => playing !== null && item.artist === playing.artist && (item.title === playing.title || item.title === playing.album);
  /* A moment with few ideas is filled up with what was played lately, which says so itself. */
  const offered = which === 'now' ? varied([...now, ...lately.filter((item) => !now.some((one) => one.title === item.title && one.artist === item.artist))]) : rows[which];
  const row = offered.filter((item) => !heard(item)).slice(0, ROW);
  const [at, setAt] = useState<string | null>(null);
  const lead = row.find((item) => item.key === at) ?? row[0];
  useLight(lead?.cover ? { key: lead.key, cover: lead.cover } : null);

  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const point = (key: string): void => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAt(key), REST_MS);
  };
  const word = (each: Which): string => (each === 'now' ? t(`forNow.for.${partOfDay()}`) : each === 'kept' ? t('house.keptHere') : t('house.lately'));

  return (
    <div className="cx-home cx-listen">
      <header className="cx-listen-head">
        <nav className="cx-listen-words">
          {there.map((each) => (
            <button
              type="button"
              className="cx-listen-word disp"
              key={each}
              data-on={each === which || undefined}
              onClick={() => {
                setAsked(each);
                setAt(null);
              }}
            >
              {word(each)}
            </button>
          ))}
        </nav>
        <div className="cx-home-head-far">
          <UnheardLines zone={zone} />
          {elsewhere.slice(0, ELSE).map((other) => (
            <button type="button" className="cx-listen-else" key={other.key} onClick={other.go} title={t('channels.goTo', { room: other.room })}>
              <span>{other.room}</span>
              <span>{other.title}</span>
            </button>
          ))}
          {/* Every music is counted: one that is not named is in the figure, which opens on them all. */}
          {elsewhere.length > 1 && (
            <button type="button" className="cx-listen-rest" data-rooms-door data-few={elsewhere.length === ELSE || undefined} onClick={onRooms} aria-label={t('channels.allRooms')}>
              <span>+{elsewhere.length - ELSE}</span>
              <span>+{elsewhere.length - 1}</span>
            </button>
          )}
          {elsewhere.length === 0 && (
            <span className="cx-home-lbl mono" data-dim>
              {new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}
            </span>
          )}
        </div>
      </header>

      {lead && (
        <section className="cx-listen-lead">
          <button type="button" className="cx-listen-sleeve" onClick={lead.play} aria-label={t('house.play', { title: lead.title })}>
            {!lead.cover && <Mark className="cx-listen-mark" />}
            <Crossfade artKey={lead.key} cover={lead.large} ms={520} render={(slot) => <span className="cx-listen-art" style={{ backgroundImage: slot.cover }} />} />
          </button>
          <div className="cx-listen-say" key={lead.key}>
            {lead.why && <span className="cx-home-lbl mono">{lead.why}</span>}
            <h1 className="cx-listen-title" data-size={sizeOf(lead.title)}>
              {lead.title}
            </h1>
            {lead.artist && <p className="cx-listen-by">{lead.artist}</p>}
            <button type="button" className="cx-listen-play" onClick={lead.play}>
              <svg width="30" height="34" viewBox="0 0 30 34" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
                <path d="M1.5 2.5L28 17L1.5 31.5Z" />
              </svg>
              <span className="mono">{zone && t('house.playsIn', { room: zone.name })}</span>
            </button>
          </div>
        </section>
      )}

      {!lead && (
        <p className="cx-home-empty">
          {t.rich('house.empty', {
            music: (
              <button type="button" onClick={onMusic}>
                {t('house.music')}
              </button>
            ),
          })}
        </p>
      )}

      {row.length > 0 && (
        <ol className="cx-listen-row">
          {row.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className="cx-listen-item"
                data-lead={item === lead || undefined}
                onPointerEnter={(event) => event.pointerType === 'mouse' && point(item.key)}
                onPointerLeave={() => clearTimeout(timer.current)}
                onFocus={(event) => event.currentTarget.matches(':focus-visible') && setAt(item.key)}
                onClick={item.play}
                aria-label={t('house.play', { title: item.title })}
              >
                <span className="cx-listen-cov" style={item.cover ? { backgroundImage: item.cover } : undefined}>
                  {!item.cover && <Mark className="cx-listen-mark" />}
                </span>
                <span className="cx-listen-name">{item.title}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {(scenes.length > 0 || which === 'kept') && (
        <div className="cx-listen-foot">
          {which === 'kept' && (
            <button type="button" className="cx-home-lbl mono" data-act onClick={onFavourites}>
              {t('house.keptAll')}
            </button>
          )}
          {scenes.map((item) => (
            <button type="button" className="cx-home-scene" key={item.key} onClick={item.play}>
              {item.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
