/**
 * What the house owns: its LPs, its CDs and the albums in its own files.
 *
 * Music is everything that can be played, and most of that is saved with a service. What stands on a shelf or
 * on a disk of the house is another thing, so it has a place of its own beside Music (on a phone, a tab in it).
 * An album that is there as more than one of them stands here once and says so. The server makes that list
 * (`/owned`); it is read a stretch at a time by `useCatalogue`, as the kinds of Music are.
 *
 * Over the list one record is taken off the shelf, another every day, with its story.
 *
 * A record has a page of its own, as it is on the shelf and not as a service sells it: its sides, which edition it
 * is, how often it was on, and what is told of it. Its songs stand as on the back of a sleeve, side beside side. It
 * cannot be put on from here, that takes a hand. What can be played is the album, from the house's own files or
 * else from a service, and the page says from which. An album that is files alone opens as any album.
 */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ApiClient } from '@/api/client';
import type { CatalogueItem, ContentItem, ContentService, OwnedItem, OwnedMedium, OwnedSort } from '@/api/content';
import type { ApiInput, ApiRecord, ApiRecordAbout, ApiZoneState } from '@/api/types';
import { Actions, DAY } from '@/art/Browse';
import { itemCoverCss, largeItemCoverCss } from '@/art/cover';
import { sizeOf } from '@/art/Listen';
import { useLight } from '@/art/PaneLight';
import { ForwardGlyph } from '@/art/glyphs';
import { Places, serviceName } from '@/art/Places';
import { useItemMenu } from '@/art/ItemMenu';
import { swap } from '@/art/movement';
import { factsOf, lengthOf, RecordEditionEdit, RecordTile, useTold } from '@/art/Records';
import { Origin, titleStep } from '@/art/Stage';
import { serviceAlone, useRecordAlbums, useResolved } from '@/art/useOrigin';
import { useT } from '@/i18n';
import { formatTime } from '@/lib/format';
import { bareAlbum, mainTitle } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

/** A record with the machine it was heard on. */
export interface HeldRecord {
  record: ApiRecord;
  inputId: string;
  medium: Medium;
  /** The same album in the house's own files: what plays, before any service's. */
  file?: ContentItem | undefined;
  /** The same album as the house has it besides: the CD of an LP. */
  others?: HeldRecord[];
}
export type Medium = 'lp' | 'cd';

const MEDIA = ['lp', 'cd', 'file'] as const;
const ORDERS: readonly OwnedSort[] = ['name', 'artist', 'played', 'longest', 'clicks'];
/** Nobody keeps when files were played. */
const FILE_ORDERS: readonly OwnedSort[] = ['name', 'artist'];

export interface CollectionState {
  /** How many albums the house owns. Undefined until the server said so. */
  total: number | undefined;
  media: Record<OwnedMedium, number>;
  only: OwnedMedium | null;
  setOnly: (only: OwnedMedium | null) => void;
  /** The media there are words for; files always for an admin, who can put some in. */
  there: OwnedMedium[];
  /** It is the files that show, and nothing else. */
  files: boolean;
  /** The part of the library the files are narrowed to (`Files`): `local` or a share's id. */
  place: string | null;
  setPlace: (place: string | null) => void;
  order: OwnedSort;
  setOrder: (order: OwnedSort) => void;
  /** What it can be put in order by: clicks only where a record is known by them. */
  orders: readonly OwnedSort[];
}

const NONE = { lp: 0, cd: 0, file: 0 };
/** What was said last, so the place does not open without its words and get them a moment later. */
const SAID = new WeakMap<ApiClient, Pick<CollectionState, 'total' | 'media'>>();

export function mediumOf(input: Pick<ApiInput, 'type' | 'icon'>): Medium {
  return (input.type ?? input.icon) === 'cd-player' ? 'cd' : 'lp';
}

/** Kept above the page that draws it: a record that was opened closes on the list as it was left. */
export function useOwned(asked: OwnedMedium | undefined, revision: number, admin = false): CollectionState {
  const api = useApi();
  const told = useTold();
  const [said, setSaid] = useState<Pick<CollectionState, 'total' | 'media'>>(() => SAID.get(api) ?? { total: undefined, media: NONE });
  const [only, setOnly] = useState<OwnedMedium | null>(asked ?? null);
  const [place, setAt] = useState<string | null>(null);
  const setPlace = useCallback((next: string | null) => swap(() => setAt(next), 'inner'), []);
  const [order, setOrder] = useState<OwnedSort>('name');
  useEffect(() => setOnly(asked ?? null), [asked]);
  useEffect(() => {
    let live = true;
    void api.getOwned({ limit: 1 }).then(
      (page) => {
        const next = { total: page?.total ?? 0, media: page?.media ?? NONE };
        SAID.set(api, next);
        if (live) setSaid(next);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, revision, told]);
  const [clicking, setClicking] = useState(false);
  useEffect(() => {
    let live = true;
    void api.getOwned({ medium: 'lp', sort: 'clicks', limit: 1 }).then(
      (page) => live && setClicking(page?.items[0]?.records.some(({ record }) => record.clicks) ?? false),
      /* A server that does not know the order yet. */
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, revision]);
  /* One that is not there any more narrows nothing. */
  const there = MEDIA.filter((medium) => said.media[medium] > 0 || (medium === 'file' && admin));
  const narrowed = only && (said.total === undefined || there.includes(only)) ? only : null;
  const files = narrowed === 'file' || (said.total !== undefined && there.length === 1 && there[0] === 'file');
  const orders = files ? FILE_ORDERS : clicking && narrowed !== 'cd' ? ORDERS : ORDERS.filter((one) => one !== 'clicks');
  return { ...said, only: narrowed, setOnly, there, files, place: files ? place : null, setPlace, order: orders.includes(order) ? order : 'name', setOrder, orders };
}

/** The page of a row that is an LP or a CD; null for one that is files alone, which is an album's page. */
export function heldOf({ records, file }: OwnedItem): HeldRecord | null {
  const copies = records.map((one): HeldRecord => ({ ...one, file }));
  const first = copies[0];
  return first ? { ...first, others: copies.slice(1) } : null;
}

/** What was told, per record and for as long as the page is open; that there is nothing as well. */
const STORIES = new WeakMap<ApiClient, Map<string, Promise<ApiRecordAbout | null>>>();

/** Undefined while it is asked for. */
function useStory({ inputId, record }: HeldRecord): ApiRecordAbout | null | undefined {
  const api = useApi();
  const [story, setStory] = useState<ApiRecordAbout | null | undefined>(undefined);
  const { id } = record;
  useEffect(() => {
    let live = true;
    const known = STORIES.get(api) ?? new Map<string, Promise<ApiRecordAbout | null>>();
    STORIES.set(api, known);
    const key = `${inputId} ${id}`;
    const asked = known.get(key) ?? api.recordAbout(inputId, id);
    known.set(key, asked);
    setStory(undefined);
    void asked.then((next) => live && setStory(next));
    return () => {
      live = false;
    };
  }, [api, inputId, id]);
  return story;
}

const paragraphsOf = (story: ApiRecordAbout): string[] => story.description.split(/\n+/).filter((part) => part.trim());

/** From so many on, one of them is worth taking off the shelf. */
const SHELF = 4;

/** The record of today, an LP and a CD by turns where there are both. */
function useToday({ media, only, total }: CollectionState): HeldRecord | null {
  const api = useApi();
  const [today, setToday] = useState<HeldRecord | null>(null);
  const turns = (['lp', 'cd'] as const).filter((medium) => media[medium] > 0 && (!only || only === medium));
  const medium = turns.reduce((sum, one) => sum + media[one], 0) >= SHELF ? turns[DAY % turns.length] : undefined;
  const at = medium ? DAY % media[medium] : 0;
  useEffect(() => {
    if (!medium) {
      setToday(null);
      return undefined;
    }
    let live = true;
    void api.getOwned({ medium, start: at, limit: 1 }).then(
      (page) => {
        const row = page?.items[0];
        /* Of an album that is there as both, the one it is the turn of. */
        const records = row && [...row.records].sort((a, b) => Number(b.medium === medium) - Number(a.medium === medium));
        if (live) setToday(row && records ? heldOf({ ...row, records }) : null);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, medium, at, total]);
  return today;
}

/** The one of today: its sleeve large, and how its story begins. The whole of it leads to its page. */
function OfToday({ held, onOpen }: { held: HeldRecord; onOpen: () => void }) {
  const t = useT();
  const story = useStory(held);
  const { record, medium } = held;
  const cover = itemCoverCss(record.coverUrl ?? undefined);
  const album = bareAlbum(record.album);
  /* On a desk the pane is lit by it, as by every sleeve that leads a place; the band of its own is the phone's. */
  useLight(cover ? { key: `owned|${record.id}`, cover } : null);
  return (
    <button type="button" className="cx-shelf-day" onClick={onOpen} title={t('rail.openRecord', { album: record.album })}>
      <span className="cx-shelf-day-light" style={{ backgroundImage: cover }} aria-hidden="true" />
      <span className="cx-shelf-sleeve" style={{ backgroundImage: largeItemCoverCss(record.coverUrl ?? undefined) }} aria-hidden="true" />
      <span className="cx-shelf-day-txt">
        <span className="cx-home-lbl mono">{t(`collection.today.${medium}`)}</span>
        <span className="disp cx-shelf-day-name" data-size={sizeOf(album)}>
          {album}
        </span>
        <span className="cx-shelf-day-who">{[record.artist, story?.of === 'album' && story.year].filter(Boolean).join(' · ')}</span>
        {story && (
          <span className="cx-shelf-day-story" key={record.id}>
            {paragraphsOf(story)[0]}
          </span>
        )}
      </span>
    </button>
  );
}

/** What stands over the list: which of them and in what order, and the one of today. */
export function CollectionHead({ state, side, onOpen, onSetUp }: { state: CollectionState; /** The other end of the head's line. */ side: HTMLElement | null; onOpen: (held: HeldRecord) => void; /** An admin's way to the house's folders. */ onSetUp?: (() => void) | undefined }) {
  const t = useT();
  const { there, only, setOnly, order, setOrder, orders } = state;
  const row = [null, ...there];
  const today = useToday(state);
  return (
    <>
      {side &&
        createPortal(
          <div className="cx-narrow mono">
            <div className="cx-narrow-sources">
              {there.length > 1 &&
                row.map((medium) => (
                  <button
                    type="button"
                    key={medium ?? 'all'}
                    data-on={medium === only || undefined}
                    aria-pressed={medium === only}
                    onClick={() => medium !== only && swap(() => setOnly(medium), 'inner', row.indexOf(medium) > row.indexOf(only) ? 1 : -1)}
                  >
                    {t(`collection.${medium ?? 'all'}`)}
                  </button>
                ))}
              {onSetUp && (
                <button type="button" className="cx-narrow-cfg" title={t('collection.configure')} onClick={onSetUp}>
                  {t('catalogue.configure')}
                </button>
              )}
            </div>
            {there.length > 0 && (
              <button
                type="button"
                className="cx-narrow-sort"
                title={t(`collection.sort.${order}.title`)}
                onClick={() => swap(() => setOrder(orders[(orders.indexOf(order) + 1) % orders.length]!), 'inner')}
              >
                {t(`collection.sort.${order}.word`)}
              </button>
            )}
          </div>,
          side,
        )}
      {today && <OfToday held={today} onOpen={() => onOpen(today)} />}
    </>
  );
}

/** A stretch of the list: each as the thing it is. When it was played is said where that is the order. */
export function CollectionRows({ state, items, onOpen, onOpenItem }: { state: CollectionState; items: CatalogueItem[]; onOpen: (held: HeldRecord) => void; onOpenItem: (item: ContentItem) => void }) {
  const menu = useItemMenu();
  const few = (state.only ? state.media[state.only] : (state.total ?? SHELF)) < SHELF;
  /* Of what sort each is, where they stand together or the house has it as more than one. */
  const mixed = !state.only && MEDIA.filter((medium) => state.media[medium] > 0).length > 1;
  const byPlayed = state.order === 'played' || state.order === 'longest';
  return (
    <ol className="cx-record-shelf" data-page data-few={few || undefined}>
      {items.map(({ owned }) => {
        if (!owned) return null;
        const held = heldOf(owned);
        const record = { album: owned.name, artist: owned.artist, coverUrl: owned.coverUrl };
        return (
          <li
            key={owned.id}
            onContextMenu={(event) => {
              if (menu && owned.file) {
                event.preventDefault();
                menu.open(owned.file, { x: event.clientX, y: event.clientY });
              }
            }}
          >
            <RecordTile
              record={record}
              facts={held ? { ...(held.record.edition && { edition: held.record.edition }), ...(byPlayed && held.record.played && { played: held.record.played }), ...(state.order === 'clicks' && held.record.clicks && { clicks: held.record.clicks }) } : {}}
              media={mixed || owned.media.length > 1 ? owned.media : undefined}
              onOpen={() => (held ? onOpen(held) : owned.file && onOpenItem(owned.file))}
            />
          </li>
        );
      })}
    </ol>
  );
}

/** What is told of it: how it begins, and all of it for who asks. */
function Story({ story, artist }: { story: ApiRecordAbout; artist: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [first = '', ...rest] = paragraphsOf(story);
  const long = rest.length > 0 || first.length > 420;
  return (
    <div className="cx-story" data-open={open || !long || undefined} data-all={open || undefined}>
      {story.of === 'artist' && <span className="cx-home-lbl mono">{t('collection.about', { artist })}</span>}
      <p className="cx-story-lead">{first}</p>
      {open && rest.map((part) => <p key={part}>{part}</p>)}
      <span className="cx-story-foot mono">
        {long && (
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
            {t(open ? 'browse.about.less' : 'collection.readOn')}
          </button>
        )}
        {story.source?.url ? (
          <a href={story.source.url} target="_blank" rel="noreferrer">
            {story.source.name}
          </a>
        ) : (
          story.source && <span>{story.source.name}</span>
        )}
      </span>
    </div>
  );
}

/** The back of the sleeve: the sides of a record beside each other, a CD in two halves. */
function BackOfSleeve({ tracks }: Pick<ApiRecord, 'tracks'>) {
  const t = useT();
  const sides = [...new Set(tracks.flatMap(({ side }) => side ?? []))];
  const half = Math.ceil(tracks.length / 2);
  const parts = sides.length > 0 ? sides.map((side) => tracks.filter((song) => song.side === side)) : tracks.length > 8 ? [tracks.slice(0, half), tracks.slice(half)] : [tracks];
  /* How many rows stand under each other, and how many headings: what the height of a row is worked out from. */
  const pairs = parts.flatMap((songs, index) => (index % 2 === 0 ? [Math.max(songs.length, parts[index + 1]?.length ?? 0)] : []));
  return (
    <div className="cx-fit" style={{ '--rows': pairs.reduce((sum, rows) => sum + rows, 0), '--heads': sides.length > 0 ? pairs.length : 0, '--gaps': pairs.length - 1 } as React.CSSProperties}>
      <div className="cx-backside">
        {parts.map((songs, index) => {
          const side = sides[index];
          return (
            <section key={side ?? index}>
              {side && (
                <h2 className="cx-backside-head">
                  <span className="disp" aria-label={t('stage.side', { side })}>
                    {side}
                  </span>
                  {sides.length > 2 && <span className="mono">{t('collection.lpOf', { lp: Math.floor(index / 2) + 1 })}</span>}
                  <span className="mono cx-backside-long">{lengthOf(tracks, side)}</span>
                </h2>
              )}
              <ol>
                {songs.map((song) => (
                  <li key={song.track}>
                    <span className="mono">{song.place ?? song.track}</span>
                    <span className="cx-backside-song" title={song.title}>{mainTitle(song.title)}</span>
                    {song.duration > 0 && <span className="mono">{formatTime(song.duration)}</span>}
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** The service last chosen for a record, where the next one starts too. The house's own files still come before it. */
const PLACE_KEY = 'cx-record-place';

function usualPlace(): string | null {
  try {
    return localStorage.getItem(PLACE_KEY);
  } catch {
    return null;
  }
}

function setUsualPlace(service: string): void {
  try {
    localStorage.setItem(PLACE_KEY, service);
  } catch {
    /* A browser that keeps nothing starts at the first every time. */
  }
}

/** How long the page waits for the story, which would push the songs down when it came after them. */
const STORY_WAIT_MS = 900;

/** The page of one record: laid out as an album's (`.cx-detail`), which it is but for the pressing. */
export function RecordPage({
  held,
  onOpenRecord,
  services,
  zone,
  onOpen,
  onPlay,
  onOpenRooms,
}: {
  held: HeldRecord;
  onOpenRecord: (held: HeldRecord) => void;
  services: ContentService[];
  zone: ApiZoneState | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenRooms?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  const { inputId, medium } = held;
  /* For what was said of it since it was opened. */
  const told = useTold();
  const [now, setNow] = useState<ApiRecord | undefined>(undefined);
  const { id } = held.record;
  useEffect(() => {
    let live = true;
    void api.getInput(inputId).then(
      ({ records = [] }) => live && setNow(records.find((one) => one.id === id)),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, inputId, id, told]);
  const record = now?.id === id ? now : held.record;
  const found = useRecordAlbums(record);
  const places = held.file ? [held.file, ...(found ?? []).filter(({ service }) => service !== held.file?.service)] : found;
  const [from, setFrom] = useState<string | null>(null);
  const at = (place: string | null): ContentItem | undefined => places?.find(({ service }) => serviceAlone(service) === place);
  const album = places && (at(from) ?? at('library') ?? at(usualPlace()) ?? places[0] ?? null);
  const story = useStory(held);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), STORY_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const artist = useResolved('artist', record.artist || undefined, album?.service);
  const name = bareAlbum(record.album);
  const cover = itemCoverCss(record.coverUrl ?? undefined);
  const { tracks } = record;
  /* Two sides to a record of the set. */
  const discs = Math.ceil(new Set(tracks.flatMap(({ side }) => side ?? [])).size / 2);
  const known = tracks.length > 0 && tracks.every(({ duration }) => duration > 0);
  const minutes = Math.round(tracks.reduce((sum, { duration }) => sum + duration, 0) / 60);
  const line = [
    medium === 'cd' ? t('collection.oneCd') : t('collection.lps', { count: Math.max(1, discs) }),
    story?.of === 'album' && story.year,
    record.edition,
    tracks.length > 0 && t('browse.run.tracks', { count: tracks.length }),
    known && (minutes >= 60 ? t('browse.run.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t('browse.run.minutes', { minutes })),
  ].filter(Boolean);
  return (
    <>
      <header className="cx-detail" data-listed="">
        <div className="cx-detail-side" data-pressed="">
          <span className="cx-detail-art">
            <span className="cx-detail-bloom" style={{ backgroundImage: cover }} />
            <span className="cx-detail-cover" style={{ backgroundImage: cover }} />
          </span>
          {story && <Story story={story} artist={record.artist} />}
        </div>
        <span className="mono cx-detail-kind">
          {line.join(' · ')}
          {held.others?.map((other) => (
            <button type="button" className="cx-wire mono cx-also" key={`${other.inputId} ${other.record.id}`} onClick={() => onOpenRecord({ ...other, others: [{ ...held, others: [] }] })}>
              {t(`collection.also.${other.medium}`)}
              <ForwardGlyph size={11} />
            </button>
          ))}
        </span>
        <h1 className="disp cx-detail-title" data-len={titleStep(name)}>
          {name}
        </h1>
        {record.artist && <Origin className="cx-detail-sub" text={record.artist} item={artist} onOpen={onOpen} title={t('browse.everythingBy', { artist: record.artist })} />}
        {album ? (
          <Actions container={album} zone={zone} onPlay={onPlay} onOpenRooms={onOpenRooms}>
            {/* It is the album that plays, not what is on the shelf: from where, and the way to it there. */}
            {places && places.length > 1 ? (
              <Places
                places={places}
                from={album}
                services={services}
                onChoose={(place) => {
                  setFrom(serviceAlone(place.service));
                  setUsualPlace(serviceAlone(place.service));
                }}
                onOpen={onOpen}
              />
            ) : (
              <span className="cx-browse-room mono">
                <button type="button" className="cx-wire mono" onClick={() => onOpen(album)}>
                  {t(record.edition ? 'collection.albumFrom' : 'collection.from', { service: serviceName(services, album.service) })}
                  <ForwardGlyph size={11} />
                </button>
              </span>
            )}
          </Actions>
        ) : (
          <div className="cx-browse-actions cx-record-nowhere">{t(album === null ? 'collection.nowhere' : 'collection.looking')}</div>
        )}
      </header>
      <div className="cx-browse-body cx-record-page">
        {(story !== undefined || waited) && (
          <>
            <BackOfSleeve tracks={tracks} />
            <div className="cx-edition-row">
              <span className="cx-edition-is">{factsOf(t, record).join(' · ')}</span>
              <RecordEditionEdit api={api} inputId={inputId} record={record} />
            </div>
          </>
        )}
      </div>
    </>
  );
}
