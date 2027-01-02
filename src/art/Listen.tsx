/**
 * What to put on: the pages of Home beside what plays, for a house with rooms.
 *
 * One record put forward, a sleeve as large as the page allows with its name beside it, in that sleeve's own light,
 * and under it the row to choose another from. Pointing at a sleeve brings it forward, name and light with it, so
 * a choice is made by looking; a press plays it.
 *
 * What plays already is not here: that is the first of Home's pages, the player. It is only left out of what is offered.
 *
 * Three rows, by the words at the head (`HomeHead`): what fits this moment, each with why; what this room keeps; what
 * the house played last. From one row to another nothing moves: every place stays where it is, and what stands in it
 * is taken over (`Over`).
 */
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n';
import { InputGlyph } from '@/art/Inputs';
import { Over } from '@/art/Over';
import { useLight } from '@/art/PaneLight';
import { Mark } from '@/components/Mark';
import type { Shelf } from '@/art/House';
import type { ApiZoneState } from '@/api/types';

/** What the room you hold plays, by name: that is not offered. */
export type Playing = { title: string; artist: string; album: string };

export type Pick = {
  key: string;
  title: string;
  artist: string;
  /** Why it is there, or where it was heard. */
  why: string;
  cover: string | undefined;
  /** The same sleeve where it is drawn large. */
  large: string | undefined;
  /** It is an input of the room's speaker. */
  input?: boolean;
  play: () => void;
};

export type HomeRow = 'now' | 'kept' | 'lately';
export type HomeRows = Record<HomeRow, Pick[]>;

/** The rows there is something in. */
export const rowsThere = (rows: HomeRows): HomeRow[] => (['now', 'kept', 'lately'] as const).filter((row) => rows[row].length > 0);

/** How long a sleeve is pointed at before it comes forward: passing over the row changes nothing. */
export const REST_MS = 110;
/** How long after the pointer left a row what stood there comes back, where it does (Discover): crossing a gap is not leaving. */
export const BACK_MS = 500;
const ROW = 8;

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

/** What stands where there is no sleeve. */
function Blank({ input = false }: { input?: boolean | undefined }) {
  return input ? (
    <span className="cx-listen-input" aria-hidden="true">
      <InputGlyph icon="screen" size={96} />
    </span>
  ) : (
    <Mark className="cx-listen-mark" />
  );
}

export function Listen({
  zone,
  playing,
  rows,
  which,
  scenes,
  onFavourites,
  onMusic,
}: {
  zone: ApiZoneState | null;
  playing: Playing | null;
  /** What fits now (`useForNow`), what this room keeps, and what the house played lately, newest first. */
  rows: HomeRows;
  /** The one that is open. */
  which: HomeRow;
  scenes: Shelf;
  /** To what every room keeps. */
  onFavourites: () => void;
  /** To the catalogue, from a house that played nothing yet. */
  onMusic: () => void;
}) {
  const t = useT();
  const { now, lately } = rows;
  const there = rowsThere(rows);
  /* What sounds already is not offered, nor the record it is on. */
  const heard = (item: Pick): boolean => playing !== null && item.artist === playing.artist && (item.title === playing.title || item.title === playing.album);
  /* A moment with few ideas is filled up with what was played lately, which says so itself. */
  const offered = which === 'now' ? varied([...now, ...lately.filter((item) => !now.some((one) => one.title === item.title && one.artist === item.artist))]) : rows[which];
  const row = offered.filter((item) => !heard(item)).slice(0, ROW);
  const [at, setAt] = useState<string | null>(null);
  /* Another row begins at its own first. */
  const [of, setOf] = useState(which);
  if (of !== which) {
    setOf(which);
    setAt(null);
  }
  const lead = row.find((item) => item.key === at) ?? row[0];
  useLight(lead?.cover ? { key: lead.key, cover: lead.cover } : null);

  /* As many places as the longest row fills, so none comes or goes with the words. */
  const places = Math.min(ROW, Math.max(row.length, ...there.map((each) => rows[each].length)));

  /* The sleeves of the other rows are fetched ahead: a row that is asked for is there. */
  const ahead = there.flatMap((each) => rows[each].slice(0, ROW).map((item) => item.cover)).join('\n');
  useEffect(() => {
    for (const cover of ahead.split('\n')) {
      const address = /^url\((["']?)(.+?)\1\)$/.exec(cover)?.[2];
      if (address) new Image().src = address;
    }
  }, [ahead]);

  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), [which]);
  const point = (key: string): void => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAt(key), REST_MS);
  };

  return (
    <div className="cx-home cx-listen">
      {lead && (
        <section className="cx-listen-lead">
          <button type="button" className="cx-listen-sleeve" onClick={lead.play} aria-label={t('house.play', { title: lead.title })}>
            <Over id={lead.key}>
              {lead.cover ? (
                /* The small one lies under it, which is there already while the large one comes in. */
                <span className="cx-listen-art" style={{ backgroundImage: lead.large && lead.large !== lead.cover ? `${lead.large}, ${lead.cover}` : lead.cover }} />
              ) : (
                <Blank input={lead.input} />
              )}
            </Over>
          </button>
          <div className="cx-listen-say">
            <Over id={lead.key} words>
              {lead.why && <span className="cx-home-lbl mono">{lead.why}</span>}
              <h1 className="cx-listen-title" data-size={sizeOf(lead.title)}>
                {lead.title}
              </h1>
              {lead.artist && <p className="cx-listen-by">{lead.artist}</p>}
            </Over>
            <button type="button" className="cx-listen-play" onClick={lead.play}>
              <svg width="30" height="34" viewBox="0 0 30 34" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
                <path d="M1.5 2.5L28 17L1.5 31.5Z" />
              </svg>
              <span className="mono">{zone && t('house.playsIn', { room: zone.name })}</span>
            </button>
          </div>
          {/* Over the end of the row, where it takes no height: coming and going it moves nothing. */}
          {there.includes('kept') && (
            <button type="button" className="cx-home-lbl mono cx-listen-all" data-act data-off={which !== 'kept' || undefined} onClick={onFavourites}>
              {t('house.keptAll')}
            </button>
          )}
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
          {Array.from({ length: places }, (_, place) => {
            const item = row[place];
            return (
              <li key={place}>
                <button
                  type="button"
                  className="cx-listen-item"
                  data-lead={(item && item === lead) || undefined}
                  data-none={!item || undefined}
                  disabled={!item}
                  onPointerEnter={(event) => item && event.pointerType === 'mouse' && point(item.key)}
                  onPointerLeave={() => clearTimeout(timer.current)}
                  onFocus={(event) => item && event.currentTarget.matches(':focus-visible') && setAt(item.key)}
                  onClick={item?.play}
                  aria-label={item && t('house.play', { title: item.title })}
                >
                  <span className="cx-listen-cov">
                    <Over id={item?.key ?? ''}>
                      {item?.cover ? <span className="cx-listen-art" style={{ backgroundImage: item.cover }} /> : item && <Blank input={item.input} />}
                    </Over>
                  </span>
                  <span className="cx-listen-name">
                    <Over id={item?.key ?? ''} words>
                      {item?.title}
                    </Over>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {scenes.length > 0 && (
        <div className="cx-listen-foot">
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
