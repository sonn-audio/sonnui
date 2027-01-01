/**
 * What lies around a song that was put on by itself: the album it is from, and what else its artist made.
 *
 * A room with one song had nothing to show beside it. The catalogue knows the album (`useOrigin`), so
 * its songs stand where a playlist would, the one that is on among them. Pressing one plays it, as on
 * the album's own page; `play on` leaves the song that is on alone and has the rest of the album follow.
 */
import { useEffect, useState } from 'react';
import type { ContentItem } from '@/api/content';
import { Row } from '@/art/Rail';
import type { PlaylistForm } from '@/art/Playlist';
import { formatTime } from '@/lib/format';
import { mainTitle, songsOfOne, splitTitle } from '@/lib/title';
import { useServer } from '@/state/ServerContext';

const cache = new Map<string, Promise<ContentItem[]>>();

/** The songs in an album or of an artist, in the order the source gives; none until they are known. */
export function useSongsOf(item: ContentItem | null | undefined): ContentItem[] {
  const { content } = useServer();
  const [found, setFound] = useState<{ id: string; songs: ContentItem[] } | null>(null);
  const id = item?.id;
  useEffect(() => {
    if (!id) {
      return undefined;
    }
    let live = true;
    const asked = cache.get(id) ?? content.browse(id, 0, 100).then(({ items }) => items.filter(({ kind, playable }) => kind === 'track' && playable));
    cache.set(id, asked);
    asked.then(
      (songs) => live && setFound({ id, songs }),
      /* Asked again the next time: a source that did not answer once may do so later. */
      () => cache.delete(id),
    );
    return () => {
      live = false;
    };
  }, [content, id]);
  return found && found.id === id ? found.songs : NONE;
}

const NONE: ContentItem[] = [];

const letters = (value: string): string => value.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Where the song that is on stands among them: under its whole name, else under its name without the edition. -1 when it is not there. */
export function placeOf(songs: ContentItem[], title: string): number {
  const whole = songs.findIndex(({ name }) => letters(name) === letters(title));
  /* An album can have a song twice, live and not: only the name that stands there once will do. */
  const same = songs.filter(({ name }) => letters(mainTitle(name)) === letters(splitTitle(title).main));
  return whole >= 0 ? whole : same.length === 1 ? songs.indexOf(same[0]!) : -1;
}

export function AlbumSongs({ songs, at, form, playing, onPlay, onToggle }: { songs: ContentItem[]; at: number; form: PlaylistForm; playing: boolean; onPlay: (song: ContentItem) => void; onToggle: () => void }) {
  const names = songsOfOne(songs.map(({ name }) => name));
  return (
    <ol
      className="cx-playlist cx-list-turn"
      data-more={form.scrolls || undefined}
      data-two={form.columns === 2 || undefined}
      style={{ '--rows': Math.ceil(songs.length / form.columns) } as React.CSSProperties}
    >
      {songs.map((song, index) => (
        <li key={song.id} aria-current={index === at || undefined}>
          <Row
            cover={song.coverUrl}
            index={index + 1}
            numbered
            song
            title={names[index]!}
            sub=""
            {...(song.duration ? { meta: formatTime(song.duration) } : {})}
            current={index === at}
            still={!playing}
            onPlay={() => (index === at ? onToggle() : onPlay(song))}
          />
        </li>
      ))}
    </ol>
  );
}
