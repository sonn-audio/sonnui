/**
 * The records and the CDs of the house, as part of its music.
 *
 * They were a shelf beside the machine they were heard on, under Inputs. That says what a machine can do; it
 * does not say what one owns. So they stand together here, the LPs and the CDs, by when they were last on or, to
 * find one again, the longest ago first. Over them one is taken off the shelf, another every day, with its story. A
 * machine keeps the few that were on it last.
 *
 * A record has a page of its own, as it is on the shelf and not as a service sells it: its sides, which edition it
 * is, how often it was on, and what is told of it. Its songs stand as on the back of a sleeve, side beside side. It cannot be put on from here, that takes a hand. What can be played is the album, from
 * the library or a service, and the page says from which.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ApiClient } from '@/api/client';
import type { ContentItem, ContentService } from '@/api/content';
import type { ApiInput, ApiRecord, ApiRecordAbout, ApiZoneState } from '@/api/types';
import { Actions, DAY } from '@/art/Browse';
import { itemCoverCss } from '@/art/cover';
import { ForwardGlyph } from '@/art/glyphs';
import { swap } from '@/art/movement';
import { factsOf, lengthOf, RecordEdge, RecordEditionEdit, RecordTile, useTold } from '@/art/Records';
import { Origin, titleStep } from '@/art/Stage';
import { useRecordAlbum, useResolved } from '@/art/useOrigin';
import { useT } from '@/i18n';
import { formatTime } from '@/lib/format';
import { bareAlbum, mainTitle } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

/** A record with the machine it was heard on. */
export interface HeldRecord {
  record: ApiRecord;
  inputId: string;
  medium: Medium;
}
export type Medium = 'lp' | 'cd';

/** The last one played first, the longest ago first, by title or by artist. */
const ORDERS = ['played', 'longest', 'name', 'artist'] as const;
type Order = (typeof ORDERS)[number];

export interface CollectionState {
  held: HeldRecord[];
  /** Whether every machine has answered. */
  read: boolean;
  only: Medium | null;
  setOnly: (only: Medium | null) => void;
  order: Order;
  setOrder: (order: Order) => void;
}

/** What was read last, so Music does not open without the word and get it a moment later. */
const READ = new WeakMap<ApiClient, HeldRecord[]>();

export function mediumOf(input: Pick<ApiInput, 'type' | 'icon'>): Medium {
  return (input.type ?? input.icon) === 'cd-player' ? 'cd' : 'lp';
}

/** Kept above the page that draws it: a record that was opened closes on the list as it was left. */
export function useCollection(inputs: ApiInput[], asked: Medium | undefined): CollectionState {
  const api = useApi();
  const told = useTold();
  const [held, setHeld] = useState<HeldRecord[] | undefined>(() => READ.get(api));
  const [only, setOnly] = useState<Medium | null>(asked ?? null);
  const [order, setOrder] = useState<Order>('played');
  useEffect(() => setOnly(asked ?? null), [asked]);
  useEffect(() => {
    if (inputs.length === 0) {
      return undefined;
    }
    let live = true;
    void Promise.all(
      inputs.map((input) =>
        /* One that does not answer leaves the others. */
        api.getInput(input.id).then(
          ({ records = [] }) => records.map((record) => ({ record, inputId: input.id, medium: mediumOf(input) })),
          () => [],
        ),
      ),
    ).then((all) => {
      if (live) {
        READ.set(api, all.flat());
        setHeld(all.flat());
      }
    });
    return () => {
      live = false;
    };
  }, [api, inputs, told]);
  return { held: held ?? [], read: held !== undefined, only, setOnly, order, setOrder };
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

function sorted(held: HeldRecord[], order: Order): HeldRecord[] {
  const last = ({ record }: HeldRecord): number => record.played?.last ?? 0;
  const by = (a: string, b: string): number => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
  const name = (a: HeldRecord, b: HeldRecord): number => by(bareAlbum(a.record.album), bareAlbum(b.record.album));
  const ways: Record<Order, (a: HeldRecord, b: HeldRecord) => number> = {
    played: (a, b) => last(b) - last(a),
    longest: (a, b) => last(a) - last(b),
    name,
    /* What has no one artist comes after everybody. */
    artist: (a, b) => Number(!a.record.artist) - Number(!b.record.artist) || by(a.record.artist, b.record.artist) || name(a, b),
  };
  return [...held].sort(ways[order]);
}

/** From so many on, one of them is worth taking off the shelf. */
const SHELF = 4;

/** The one of today: its sleeve large, and how its story begins. The whole of it leads to its page. */
function OfToday({ held, onOpen }: { held: HeldRecord; onOpen: () => void }) {
  const t = useT();
  const story = useStory(held);
  const { record, medium } = held;
  return (
    <button type="button" className="cx-shelf-day" onClick={onOpen} title={t('rail.openRecord', { album: record.album })}>
      <Sleeve record={record} medium={medium} />
      <span className="cx-shelf-day-txt">
        <span className="cx-home-lbl mono">{t(`collection.today.${medium}`)}</span>
        <span className="disp cx-shelf-day-name">{bareAlbum(record.album)}</span>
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

/** An LP comes a little way out of its sleeve, as on the turntable's own page. */
function Sleeve({ record, medium }: Pick<HeldRecord, 'record' | 'medium'>) {
  return (
    <span className="cx-shelf-sleeve" data-lp={medium === 'lp' || undefined}>
      {medium === 'lp' && <RecordEdge />}
      <span className="cx-shelf-sleeve-cov" style={{ backgroundImage: itemCoverCss(record.coverUrl ?? undefined) }} />
    </span>
  );
}

export function Collection({ state, side, onOpen }: { state: CollectionState; /** The other end of the kinds' line. */ side: HTMLElement | null; onOpen: (held: HeldRecord) => void }) {
  const t = useT();
  const { held, order, setOrder, setOnly } = state;
  const media = (['lp', 'cd'] as const).filter((medium) => held.some((one) => one.medium === medium));
  const only = media.length > 1 ? state.only : null;
  const shown = useMemo(() => sorted(only ? held.filter((one) => one.medium === only) : held, order), [held, only, order]);
  const row = [null, ...media];
  /* In an order of its own, so another one to sort them by does not change it. */
  const today = useMemo(() => {
    const all = sorted(only ? held.filter((one) => one.medium === only) : held, 'name');
    return all.length >= SHELF ? all[DAY % all.length] : undefined;
  }, [held, only]);
  return (
    <>
      {side &&
        createPortal(
          <div className="cx-narrow mono">
            <div className="cx-narrow-sources">
              {media.length > 1 &&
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
            </div>
            <button
              type="button"
              className="cx-narrow-sort"
              title={t(`collection.sort.${order}.title`)}
              onClick={() => swap(() => setOrder(ORDERS[(ORDERS.indexOf(order) + 1) % ORDERS.length]!), 'inner')}
            >
              {t(`collection.sort.${order}.word`)}
            </button>
          </div>,
          side,
        )}
      {today && <OfToday held={today} onOpen={() => onOpen(today)} />}
      <ol className="cx-record-shelf" data-page>
        {shown.map((one) => (
          <li key={`${one.inputId} ${one.record.id}`}>
            <RecordTile record={one.record} medium={only || media.length < 2 ? undefined : one.medium} onOpen={() => onOpen(one)} />
          </li>
        ))}
      </ol>
    </>
  );
}

/** What is told of it: how it begins, and all of it for who asks. */
function Story({ story, artist }: { story: ApiRecordAbout; artist: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [first = '', ...rest] = paragraphsOf(story);
  const long = rest.length > 0 || first.length > 420;
  return (
    <div className="cx-story" data-open={open || !long || undefined}>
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
  return (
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
                  <span className="cx-backside-song">{mainTitle(song.title)}</span>
                  {song.duration > 0 && <span className="mono">{formatTime(song.duration)}</span>}
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/** How long the page waits for the story, which would push the songs down when it came after them. */
const STORY_WAIT_MS = 900;

/** The page of one record: laid out as an album's (`.cx-detail`), which it is but for the pressing. */
export function RecordPage({
  held,
  collection,
  services,
  zone,
  onOpen,
  onPlay,
  onOpenRooms,
}: {
  held: HeldRecord;
  /** For what was said of it since it was opened. */
  collection: CollectionState;
  services: ContentService[];
  zone: ApiZoneState | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenRooms?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  const { inputId, medium } = held;
  const record = collection.held.find((one) => one.inputId === inputId && one.record.id === held.record.id)?.record ?? held.record;
  const album = useRecordAlbum(record);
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
  const from = album && (services.find(({ id }) => id === album.service || album.service.startsWith(`${id}@`))?.name ?? album.service);
  return (
    <>
      <header className="cx-detail" data-listed="">
        <span className="cx-detail-art" data-lp={medium === 'lp' || undefined}>
          <span className="cx-detail-bloom" style={{ backgroundImage: cover }} />
          {medium === 'lp' && <RecordEdge />}
          <span className="cx-detail-cover" style={{ backgroundImage: cover }} />
        </span>
        <span className="mono cx-detail-kind">{line.join(' · ')}</span>
        <h1 className="disp cx-detail-title" data-len={titleStep(name)}>
          {name}
        </h1>
        {record.artist && <Origin className="cx-detail-sub" text={record.artist} item={artist} onOpen={onOpen} title={t('browse.everythingBy', { artist: record.artist })} />}
        {album ? (
          <Actions container={album} zone={zone} onPlay={onPlay} onOpenRooms={onOpenRooms}>
            {/* It is the album that plays, not what is on the shelf: from where, and the way to it there. */}
            <span className="cx-browse-room mono">
              <button type="button" className="cx-wire mono" onClick={() => onOpen(album)}>
                {t(record.edition ? 'collection.albumFrom' : 'collection.from', { service: from ?? '' })}
                <ForwardGlyph size={11} />
              </button>
            </span>
          </Actions>
        ) : (
          <div className="cx-browse-actions cx-record-nowhere">{t(album === null ? 'collection.nowhere' : 'collection.looking')}</div>
        )}
      </header>
      <div className="cx-browse-body cx-record-page">
        {(story !== undefined || waited) && (
          <>
            {story && <Story story={story} artist={record.artist} />}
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
