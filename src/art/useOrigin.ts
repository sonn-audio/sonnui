/**
 * From the record that is playing to the page it came from.
 *
 * The contract carries a track's album and artist as *names*, not as ids: `ApiTrack` has
 * `title`/`artist`/`album`, and the zone's source id is the provider's handle for the audio, which the
 * catalogue's `/items/{id}` does not answer for. So the way from a playing record to its album page is
 * a search — by name, in the service the record is playing from, which the server answers in about a
 * third of a second and which lands exactly on anything the provider has a page for.
 *
 * Resolved in the background as the record changes and cached for the session by service, kind and
 * name, so an album's twelve tracks resolve it once. The words on the page only become doors when
 * there is somewhere to go: a door that leads nowhere is worse than plain type. A live source has no
 * album to go to, and a service that cannot search simply answers nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { useServer } from '@/state/ServerContext';
import type { ContentItem, ContentKind, ContentService } from '@/api/content';
import type { ApiRecord, ApiZoneState } from '@/api/types';
import { bareAlbum, splitTitle } from '@/lib/title';

/** How long the record has to stay put before we go looking, so skipping does not storm the server. */
const SETTLE_MS = 400;

const cache = new Map<string, Promise<ContentItem | null>>();

const norm = (value: string): string => value.trim().toLowerCase();

/**
 * The best of what the search answered, or nothing.
 *
 * Strict on purpose. Four records are called `Carry On` and only one of them is Chris Cornell's; a
 * door that opens the wrong record is worse than a word that is not a door, because it is wrong
 * silently. So an album has to carry the right artist's name and an artist has to be called exactly
 * what the record says they are called. Providers rank their own catalogue well, but ranking is not
 * identity.
 */
function pick(items: ContentItem[], name: string, artist?: string): ContentItem | null {
  const named = items.filter((item) => norm(item.name) === norm(name));
  if (!artist) {
    return named[0] ?? null;
  }
  const byArtist = (pool: ContentItem[]): ContentItem | undefined =>
    pool.find((item) => item.artist && norm(item.artist) === norm(artist));
  /* The record's own name and the right artist; failing that, the right artist under a name the
     provider spells differently (`… (Deluxe)`), which is still that artist's record. */
  return byArtist(named) ?? byArtist(items) ?? null;
}

/**
 * The container a name stands for, in one service, or null while it is being looked up (and when
 * there is none).
 */
export function useResolved(
  kind: 'album' | 'artist',
  name: string | undefined,
  service: string | undefined,
  artist?: string | undefined,
): ContentItem | null {
  const { content } = useServer();
  const [found, setFound] = useState<ContentItem | null>(null);
  /* The artist is part of the question, not a tie-break applied after the fact — see `pick`. */
  const key = name && service ? `${service}|${kind}|${norm(name)}|${artist ? norm(artist) : ''}` : null;

  useEffect(() => {
    setFound(null);
    if (!key || !name || !service || !content.available) {
      return undefined;
    }
    let live = true;
    /* Cached answers land at once; an unknown one waits out the settle so a run of skips asks once. */
    const hit = cache.get(key);
    const start = (): void => {
      const lookup =
        cache.get(key) ??
        content
          .search(name, { kinds: [kind as ContentKind], services: [service], limit: 12 })
          .then((result) => pick(result.items[kind] ?? [], name, artist))
          .catch(() => null);
      cache.set(key, lookup);
      void lookup.then((item) => {
        if (live) {
          setFound(item);
        }
      });
    };
    if (hit) {
      start();
      return () => {
        live = false;
      };
    }
    const timer = window.setTimeout(start, SETTLE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // `artist` only sharpens the pick for a name we are already looking up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, content]);

  return found;
}

/** A name by its letters alone: every catalogue has its own dots, dashes and accents. */
function letters(value: string): string {
  return value.normalize('NFKD').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '') || norm(value);
}

/** What makes an album of the same name another recording of it, where a catalogue says so behind the name. */
const OTHERWISE = /\b(live|unplugged|acoustic|instrumental|demos?|remix(?:es|ed)?|karaoke)\b/i;

function sameRecording(one: string, other: string): boolean {
  const [a, b] = [splitTitle(one), splitTitle(other)];
  return OTHERWISE.test(a.main) || OTHERWISE.test(a.tags.join(' ')) === OTHERWISE.test(b.tags.join(' '));
}

/** The service of an item without the account it came through. */
export const serviceAlone = (service: string): string => service.split('@')[0] ?? service;

type Sought = Pick<ApiRecord, 'album' | 'artist'>;

/**
 * The same album wherever it is, once for each place. The house's own files come before a stream, and the edition
 * asked for before another. As strict as `pick`: without an artist only the whole name counts.
 */
function pickAlbums(items: ContentItem[], { album, artist }: Sought): ContentItem[] {
  const whole = (item: ContentItem): boolean => letters(item.name) === letters(album);
  const by = (item: ContentItem): boolean => {
    const [theirs, ours] = [letters(item.artist ?? ''), letters(artist)];
    return theirs !== '' && (theirs.includes(ours) || ours.includes(theirs));
  };
  const named = items.filter((item) =>
    artist ? letters(bareAlbum(item.name)) === letters(bareAlbum(album)) && by(item) && sameRecording(album, item.name) : whole(item),
  );
  const worth = (item: ContentItem): number => (item.service === 'library' ? 0 : 2) + (whole(item) ? 0 : 1);
  const places = new Map<string, ContentItem>();
  for (const item of [...named].sort((a, b) => worth(a) - worth(b))) {
    const place = serviceAlone(item.service);
    if (!places.has(place)) {
      places.set(place, item);
    }
  }
  return [...places.values()];
}

const albums = new Map<string, Promise<ContentItem[]>>();

/** One question for an album, kept for the session; one that failed is asked again. */
function albumsOf(content: ReturnType<typeof useServer>['content'], sought: Sought): Promise<ContentItem[]> {
  const key = `${letters(sought.album)}|${letters(sought.artist)}`;
  const asked = albums.get(key);
  if (asked) {
    return asked;
  }
  const answer = content
    .search([sought.artist, bareAlbum(sought.album)].filter(Boolean).join(' '), { kinds: ['album'], limit: 12 })
    .then((result) => {
      if (result.services.some(({ failed }) => failed)) {
        albums.delete(key);
      }
      return pickAlbums(result.items.album ?? [], sought);
    })
    .catch(() => {
      albums.delete(key);
      return [];
    });
  albums.set(key, answer);
  return answer;
}

/** By its number at Apple Music, for what no search finds, a compilation say. Not every country has every album. */
async function atApple(content: ReturnType<typeof useServer>['content'], { itemId, album, artist, coverUrl }: ApiRecord): Promise<ContentItem | null> {
  if (!itemId) {
    return null;
  }
  const { items } = await content.browse(itemId, 0, 1);
  return items.length > 0 ? { id: itemId, name: album, kind: 'album', browsable: true, playable: true, service: 'applemusic', artist, ...(coverUrl ? { coverUrl } : {}) } : null;
}

/**
 * What stood on the turntable or lay in the changer as the album it is in the catalogue, from where it plays like
 * any other: once for each place that has it. Undefined while it is looked up, empty when no source has it.
 */
export function useRecordAlbums(record: ApiRecord): ContentItem[] | undefined {
  const { content } = useServer();
  const [found, setFound] = useState<ContentItem[] | undefined>(undefined);
  const asked = useRef(record);
  asked.current = record;
  const { id } = record;
  useEffect(() => {
    let live = true;
    const { current } = asked;
    setFound(undefined);
    void albumsOf(content, current).then(async (places) => {
      if (live && places.length > 0) {
        setFound(places);
      }
      if (places.some(({ service }) => serviceAlone(service) === 'applemusic')) {
        return;
      }
      const apple = await atApple(content, current).catch(() => null);
      if (live) {
        setFound(apple ? [...places, apple] : places);
      }
    });
    return () => {
      live = false;
    };
  }, [content, id]);
  return found;
}

/**
 * The page of a record that is known by its name alone, at the service it came from before another. Null while it is
 * looked up, and when there is none: without who made it a name is no answer.
 */
export function useAlbumNamed(album: string, artist: string, service: string): ContentItem | null {
  const { content } = useServer();
  const key = album && artist ? `${album}\n${artist}\n${service}` : '';
  const [found, setFound] = useState<{ key: string; item: ContentItem | null } | null>(null);
  useEffect(() => {
    if (!key || !content.available) {
      return undefined;
    }
    let live = true;
    /* Passing over a row of sleeves asks for none of them. */
    const timer = window.setTimeout(() => {
      void albumsOf(content, { album, artist }).then(
        (places) => live && setFound({ key, item: places.find((place) => serviceAlone(place.service) === serviceAlone(service)) ?? places[0] ?? null }),
      );
    }, SETTLE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [content, key, album, artist, service]);
  return found !== null && found.key === key ? found.item : null;
}

/** An album that is open, and the same one at every other service that has it. Itself first, and alone until they answered. */
export function useAlbumElsewhere(album: ContentItem | null): ContentItem[] {
  const { content } = useServer();
  const [found, setFound] = useState<{ id: string; places: ContentItem[] } | null>(null);
  const { id, name, artist } = album ?? {};
  useEffect(() => {
    if (!id || !name || !artist || !content.available) {
      return undefined;
    }
    let live = true;
    void albumsOf(content, { album: name, artist }).then((places) => live && setFound({ id, places }));
    return () => {
      live = false;
    };
  }, [content, id, name, artist]);
  if (!album) {
    return [];
  }
  const here = serviceAlone(album.service);
  const places = found !== null && found.id === id ? found.places : [];
  /* In the order they were found in, which is the same on the page of each: a word does not move when it is pressed. */
  return places.some(({ service }) => serviceAlone(service) === here)
    ? places.map((place) => (serviceAlone(place.service) === here ? album : place))
    : [album, ...places];
}

/**
 * Which service a room is playing from.
 *
 * The zone's source names the service in words (`Apple Music`) and prefixes its id with the service's
 * own handle (`applemusic:track:…`) — except where it does not (a Spotify source is `track:…`), so
 * both are tried against the catalogue's own list.
 */
export function serviceOf(zone: ApiZoneState | null | undefined, services: ContentService[]): string | undefined {
  const source = zone?.source;
  if (!source) {
    return undefined;
  }
  const byName = services.find((service) => service.name === source.name);
  if (byName) {
    return byName.id;
  }
  const prefix = source.id?.includes(':') ? source.id.split(':')[0] : undefined;
  return services.find((service) => service.id === prefix)?.id;
}
