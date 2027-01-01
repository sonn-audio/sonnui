/**
 * All the room's music, in order, beside the record that plays: what was, what is on and what comes.
 *
 * The page listed the next few and sent you to a sheet for the rest. While music plays the page is about
 * that music, so the whole list stands here and turns along with it: the song that is on is the second
 * row in sight, under the one before it. What was played is dimmed and can be played again; what still
 * comes can be taken out or carried to another place, as in the room's sheet, whose rows these are.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiQueue } from '@/api/types';
import { oneRecord, Row, useRowDrag } from '@/art/Rail';
import { albumWorthShowing } from '@/art/Stage';
import { entryTitleOf, formatTime } from '@/lib/format';
import { bareAlbum, songsOfOne } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

/** How high a row likes to be, with a number and with a sleeve; the stylesheet has the same figures. */
const ROW = { number: 49, sleeve: 61 };
/** How low a row in one column may be before the list is better off in two. */
const CLOSE = { number: 38, sleeve: 50 };
/** And how low at all: under this a list that does not fit scrolls. */
const LEAST = { number: 34, sleeve: 50 };
/** What the page has round the list: the frame, its own air, and the words over it with a name of two lines. */
const AROUND = 458;
/** Two columns of names need this much window. */
const TWO_FROM = 1180;

/**
 * How the list stands: in one column, in two when that is what it takes to have all of it in sight, or
 * scrolling in one when it is too long for that too. By the window and the number of songs, not by what
 * is measured on the page, so that a song with a longer name does not turn the page over.
 */
export type PlaylistForm = { columns: 1 | 2; scrolls: boolean; /** The height it asks for. */ height: number; /** Whether the window has the width for two columns. */ wide: boolean };

function formOf(count: number, numbered: boolean, width: number, height: number): PlaylistForm {
  const kind = numbered ? 'number' : 'sleeve';
  const place = height - AROUND;
  const wide = width >= TWO_FROM;
  if (count * CLOSE[kind] <= place) {
    return { columns: 1, scrolls: false, height: count * ROW[kind], wide };
  }
  const half = Math.ceil(count / 2);
  return wide && half * LEAST[kind] <= place
    ? { columns: 2, scrolls: false, height: half * ROW[kind], wide }
    : { columns: 1, scrolls: true, height: count * ROW[kind], wide };
}

/** For a list of `count` songs, with numbers or with sleeves. */
export function usePlaylistForm(count: number, numbered: boolean): PlaylistForm {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const read = (): void => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  return useMemo(() => formOf(count, numbered, size.width, size.height), [count, numbered, size]);
}

export const Playlist = memo(function Playlist({ zoneId, queue, form, playing }: { /** The room the music is read from. */ zoneId: number; queue: ApiQueue; form: PlaylistForm; playing: boolean }) {
  const api = useApi();
  const { items } = queue;
  const at = queue.currentIndex ?? -1;
  const on = items[at]?.id;
  const numbered = oneRecord(items);
  const names = numbered ? songsOfOne(items.map(entryTitleOf)) : items.map(entryTitleOf);

  const list = useRef<HTMLOListElement>(null);
  const shown = useRef<number | null>(null);
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[data-on]');
    /* Only another song moves the list, so it can be read in peace; another room's list just stands there. */
    const calm = shown.current !== zoneId || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.current?.scrollTo({ top: row ? row.offsetTop - row.offsetHeight : 0, behavior: calm ? 'auto' : 'smooth' });
    shown.current = zoneId;
  }, [zoneId, on]);

  const { dragId, landing, grip } = useRowDrag((id, target) => {
    const from = items.findIndex((item) => item.id === id);
    /* Let go over what was played already: first of what comes. */
    const to = Math.max(at + 1, items.findIndex((item) => item.id === target));
    if (from < 0 || from === to) {
      return;
    }
    void api.queueMove(zoneId, id, items[to > from ? to + 1 : to]?.id);
  });

  return (
    <ol className="cx-playlist cx-list-turn" data-more={form.scrolls || undefined} data-two={form.columns === 2 || undefined} style={{ '--rows': Math.ceil(items.length / form.columns) } as React.CSSProperties} ref={list}>
      {items.map((item, index) => {
        const ahead = index > at;
        return (
          <li key={item.id} data-on={index === at || undefined} aria-current={index === at || undefined}>
            <Row
              cover={item.coverUrl}
              index={queue.start + index + 1}
              numbered={numbered}
              song
              title={names[index]!}
              sub={numbered ? '' : [item.artist, albumWorthShowing(item.title, item.album) && bareAlbum(item.album)].filter(Boolean).join(' — ')}
              {...(item.duration > 0 ? { meta: formatTime(item.duration) } : {})}
              current={index === at}
              still={!playing}
              past={index < at}
              onPlay={() => void (index === at ? (playing ? api.pause(zoneId) : api.play(zoneId)) : api.queuePlay(zoneId, item.id))}
              onRemove={ahead ? () => void api.queueRemove(zoneId, item.id) : undefined}
              qid={item.id}
              onGrip={ahead && items.length - at > 2 ? grip(item.id) : undefined}
              dragging={dragId === item.id}
              over={landing(item.id)}
            />
          </li>
        );
      })}
    </ol>
  );
});
