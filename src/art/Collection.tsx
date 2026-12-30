/**
 * The records and the CDs of the house, as part of its music.
 *
 * They were a shelf beside the machine they were heard on, under Inputs. That says what a machine can do; it
 * does not say what one owns. So they stand together here, the LPs and the CDs, by when they were last on or, to
 * find one again, the longest ago first. A machine keeps the few that were on it last.
 *
 * A record has a page of its own, as it is on the shelf and not as a service sells it: its sides, which edition it
 * is, how often it was on. It cannot be put on from here, that takes a hand. What can be played is the album, from
 * the library or a service, and the page says from which.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ApiClient } from '@/api/client';
import type { ContentItem, ContentService } from '@/api/content';
import type { ApiInput, ApiRecord, ApiZoneState } from '@/api/types';
import { Actions } from '@/art/Browse';
import { DiscSongs } from '@/art/Changer';
import { itemCoverCss } from '@/art/cover';
import { ForwardGlyph } from '@/art/glyphs';
import { swap } from '@/art/movement';
import { factsOf, RecordEditionEdit, RecordTile, useTold } from '@/art/Records';
import { Origin, titleStep } from '@/art/Stage';
import { useRecordAlbum, useResolved } from '@/art/useOrigin';
import { useT } from '@/i18n';
import { bareAlbum } from '@/lib/title';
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

export function Collection({ state, side, onOpen }: { state: CollectionState; /** The other end of the kinds' line. */ side: HTMLElement | null; onOpen: (held: HeldRecord) => void }) {
  const t = useT();
  const { held, order, setOrder, setOnly } = state;
  const media = (['lp', 'cd'] as const).filter((medium) => held.some((one) => one.medium === medium));
  const only = media.length > 1 ? state.only : null;
  const shown = useMemo(() => sorted(only ? held.filter((one) => one.medium === only) : held, order), [held, only, order]);
  const row = [null, ...media];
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
    record.edition,
    tracks.length > 0 && t('browse.run.tracks', { count: tracks.length }),
    known && (minutes >= 60 ? t('browse.run.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t('browse.run.minutes', { minutes })),
  ].filter(Boolean);
  const from = album && (services.find(({ id }) => id === album.service || album.service.startsWith(`${id}@`))?.name ?? album.service);
  return (
    <>
      <header className="cx-detail" data-listed="">
        <span className="cx-detail-art">
          <span className="cx-detail-bloom" style={{ backgroundImage: cover }} />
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
        <div className="cx-edition-row">
          <span className="cx-edition-is">{factsOf(t, record).join(' · ')}</span>
          <RecordEditionEdit api={api} inputId={inputId} record={record} />
        </div>
        <DiscSongs id={record.id} tracks={tracks} track={null} playing={false} />
      </div>
    </>
  );
}
