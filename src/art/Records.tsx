/**
 * The records of a turntable, under the song that plays: the running order of the one that lies on it, in
 * the rows a CD has (`DiscSongs`), and the ones that were played on it before.
 *
 * A turntable takes no orders: a record that is pressed opens as the album it is in the catalogue. The server
 * finds out which record it is from the songs it recognizes.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import type { ApiClient } from '@/api/client';
import type { ContentItem } from '@/api/content';
import type { ApiDisc, ApiPlatterSpeed, ApiRecord, ApiRecordSide, ApiZoneState } from '@/api/types';
import { itemCoverCss } from '@/art/cover';
import { addedWhen } from '@/art/useHouseAdded';
import { useRecordDoor } from '@/art/useOrigin';
import { useT, type Translate } from '@/i18n';
import { formatTime } from '@/lib/format';
import { bareAlbum } from '@/lib/title';

/** Counts what was said of a record here, so every list of them on the page is asked again. */
const told = { times: 0, lists: new Set<() => void>() };
const onTold = (list: () => void): (() => void) => {
  told.lists.add(list);
  return () => told.lists.delete(list);
};

/** The records that are known, or of a CD changer the CDs, the last one played first. Asked again with every song and every record. */
export function useRecords(api: ApiClient, music: ApiZoneState | null): ApiRecord[] {
  const [records, setRecords] = useState<ApiRecord[]>([]);
  const zoneId = music?.id;
  const on = music?.source?.record;
  const changer = music?.source?.changer;
  const there = on !== undefined || changer !== undefined;
  const times = useSyncExternalStore(onTold, () => told.times);
  useEffect(() => {
    if (zoneId === undefined || !there) {
      setRecords([]);
      return undefined;
    }
    let live = true;
    /* Without an answer the page stands without the list. */
    api.getRecords(zoneId).then((found) => live && setRecords(found), () => undefined);
    return () => {
      live = false;
    };
  }, [api, zoneId, there, on?.id, changer?.disc, music?.track?.title, times]);
  return records;
}

/**
 * Which edition a record is. A mix that never came out on CD is recognized as the album it is a mix of, so only
 * its owner can say it: a word that turns into a line to write on, in the place where it stands.
 */
export function RecordEditionEdit({ api, inputId, record }: { api: ApiClient; inputId: string; record: ApiRecord }) {
  const t = useT();
  const [writing, setWriting] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    setWriting(false);
    setFailed(false);
  }, [record.id]);
  if (!writing) {
    return (
      <button type="button" className="cx-qsec-act mono" onClick={() => setWriting(true)}>
        {t('rail.edition')}
      </button>
    );
  }
  const send = (text: string): void => {
    const edition = text.trim();
    if (sending.current) return;
    if (edition === (record.edition ?? '')) {
      setWriting(false);
      return;
    }
    sending.current = true;
    setFailed(false);
    api
      .setRecordEdition(inputId, record.id, edition || null)
      .then(
        () => {
          told.times += 1;
          told.lists.forEach((list) => list());
          setWriting(false);
        },
        () => setFailed(true),
      )
      .finally(() => {
        sending.current = false;
      });
  };
  return (
    <form
      className="cx-edition"
      onSubmit={(event) => {
        event.preventDefault();
        send(String(new FormData(event.currentTarget).get('edition') ?? ''));
      }}
    >
      <input
        name="edition"
        type="text"
        maxLength={80}
        defaultValue={record.edition ?? ''}
        placeholder={t('rail.editionHint')}
        aria-label={t('rail.edition')}
        autoComplete="off"
        autoFocus
        enterKeyHint="done"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setWriting(false);
          }
        }}
      />
      {failed && <span role="status">{t('rail.editionFailed')}</span>}
      <button type="submit" className="cx-qsec-act mono">
        {t('rail.editionKeep')}
      </button>
    </form>
  );
}

/** Under the sleeve, across from how fast it turns. */
export function RecordEdition({ record }: { record: ApiRecord | undefined | null | false }) {
  return record && record.edition ? (
    <span className="cx-record-edition">
      <span className="mono">{record.edition}</span>
    </span>
  ) : null;
}

export function RecordRows({ records, onOpen }: { records: ApiRecord[]; onOpen?: ((item: ContentItem) => void) | undefined }) {
  const t = useT();
  const door = useRecordDoor(onOpen);
  return (
    <ol className="cx-disc-songs cx-list-turn" data-sleeves>
      {records.map((record) => {
        const by = [byOf(t, record, door), record.edition].filter(Boolean).join(' · ');
        return (
          <li key={record.id}>
            <button type="button" className="cx-upnext-item" title={t(record.edition ? 'rail.openEdition' : 'rail.openRecord', { album: record.album })} onClick={() => door.open(record)}>
              <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(record.coverUrl ?? undefined) }} aria-hidden="true" />
              <span className="cx-upnext-txt">
                <span className="cx-upnext-title">{bareAlbum(record.album)}</span>
                {by && <i className="cx-upnext-artist">{by}</i>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Whose it is, or how the search for it went. */
export function byOf(t: Translate, record: ApiRecord, { looking, missing }: Pick<ReturnType<typeof useRecordDoor>, 'looking' | 'missing'>): string {
  return record.id === looking ? t('rail.looking') : record.id === missing ? t('rail.notInMusic') : record.artist;
}

/** How often it was put on and when last. */
function playedOf(t: Translate, { played }: ApiRecord): string {
  if (!played) return '';
  return `${t('rail.timesPlayed', { count: played.times })} · ${addedWhen(new Date(played.last).toISOString())}`;
}

/** Only what stands out is said, in words: most records are in between, and a number asks for a scale to read it on. */
function dynamicsOf(range: number | undefined): 'evenLoudness' | 'wideDynamics' | null {
  if (range === undefined) return null;
  return range <= 5 ? 'evenLoudness' : range >= 12 ? 'wideDynamics' : null;
}

/** What is known of a record from playing it, small under its name. */
function RecordFacts({ record }: { record: ApiRecord | undefined }) {
  const t = useT();
  const played = record && playedOf(t, record);
  const dynamics = dynamicsOf(record?.loudnessRange);
  return (
    <>
      {record?.edition && <span className="cx-record-fact">{record.edition}</span>}
      {played && <span className="cx-record-fact">{played}</span>}
      {dynamics && <span className="cx-record-fact">{t(`rail.${dynamics}`)}</span>}
    </>
  );
}

/**
 * The records or the CDs as a shelf, each its sleeve: what there is to see while none of them plays. What lies in
 * the changer stands first, in its order, and is put on from here; the others open as the album they are.
 */
export function RecordShelf({
  records,
  discs,
  onDisc,
  onPoint,
  onOpen,
}: {
  records: ApiRecord[];
  /** What lies in the changer; none for a turntable. */
  discs?: ApiDisc[] | undefined;
  onDisc?: (disc: number) => void;
  /** Which disc is under the hand, for the machine beside it. */
  onPoint?: (disc: number | null) => void;
  onOpen?: ((item: ContentItem) => void) | undefined;
}) {
  const t = useT();
  const door = useRecordDoor(onOpen);
  const inside = discs?.filter((disc) => disc.album) ?? [];
  const lying = new Set(inside.map((disc) => bareAlbum(disc.album)));
  const others = records.filter((record) => !lying.has(bareAlbum(record.album)));
  const count = inside.length + others.length;
  const words = ({ album, artist, coverUrl }: Pick<ApiRecord, 'album' | 'artist' | 'coverUrl'>, place?: string) => (
    <>
      <span className="cx-pick-cov" style={{ backgroundImage: itemCoverCss(coverUrl ?? undefined) }} aria-hidden="true" />
      {place && <span className="cx-record-place mono">{place}</span>}
      <span className="cx-record-album">{bareAlbum(album)}</span>
      {artist && <span className="cx-record-by">{artist}</span>}
    </>
  );
  const label = discs ? 'cdCollection' : 'collection';
  return (
    <>
      <span className="cx-upnext-lbl mono">{count > 0 ? t(`stage.foot.${label}Count`, { count }) : t(`rail.${label}`)}</span>
      {count > 0 ? (
        <ol className="cx-record-shelf">
          {inside.map((disc) => (
            <li key={`in ${disc.disc}`}>
              <button
                type="button"
                className="cx-pick-item"
                title={t('stage.changer.play', { disc: disc.disc })}
                onClick={() => onDisc?.(disc.disc)}
                onPointerEnter={() => onPoint?.(disc.disc)}
                onPointerLeave={() => onPoint?.(null)}
              >
                {words(disc, t('stage.changer.disc', { disc: disc.disc }))}
                <RecordFacts record={records.find((record) => bareAlbum(record.album) === bareAlbum(disc.album))} />
              </button>
            </li>
          ))}
          {others.map((record) => (
            <li key={record.id}>
              <button type="button" className="cx-pick-item" title={t(record.edition ? 'rail.openEdition' : 'rail.openRecord', { album: record.album })} onClick={() => door.open(record)}>
                {words({ ...record, artist: byOf(t, record, door) })}
                <RecordFacts record={record} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="cx-qnone">{t(discs ? 'rail.noCds' : 'rail.noRecords')}</p>
      )}
    </>
  );
}

/** What a side is called; of a set of records with the one it is on. */
export function sideOf(t: Translate, tracks: ApiRecord['tracks'], side: string): string {
  const sides = [...new Set(tracks.map((song) => song.side))];
  return sides.length > 2 ? t('stage.sideOfSet', { record: Math.floor(sides.indexOf(side) / 2) + 1, side }) : t('stage.side', { side });
}

/** After this long past its end nobody knows what the side is at. */
const OVER_MS = 90_000;

/**
 * What is left of the side that is up, before it has to be turned: whole minutes, as the pauses between the songs
 * are not known, or that its last song plays. Null while nothing can be said.
 */
export function useSideLeft(side: ApiRecordSide | null | undefined): number | 'last' | null {
  const [now, setNow] = useState(Date.now);
  const ends = side?.ends ?? null;
  useEffect(() => {
    if (ends === null) return undefined;
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(clock);
  }, [ends]);
  if (!side || (ends !== null && now > ends + OVER_MS)) return null;
  if (side.last) return 'last';
  return ends === null ? null : Math.max(1, Math.round((ends - now) / 60_000));
}

/** The same in words. */
export function useSideLeftSaid(side: ApiRecordSide | null | undefined): string {
  const t = useT();
  const left = useSideLeft(side);
  return left === null ? '' : left === 'last' ? t('stage.lastSong') : t('stage.minutesLeft', { count: left });
}

/** How long a side plays; nothing while the length of one of its songs is not known. */
export function lengthOf(tracks: ApiRecord['tracks'], side: string): string {
  const lengths = tracks.filter((song) => song.side === side).map(({ duration }) => duration);
  return lengths.every(Boolean) ? formatTime(lengths.reduce((sum, one) => sum + one, 0)) : '';
}

/**
 * The record from its edge inwards, laid out as a line: a stretch for every song, as long as the song
 * lasts, and the one that plays lit. Where its sides are known it is the one that is up, by its letter. Until it is
 * known which record it is, one line without partings.
 */
export function RecordBands({ record, track, up }: { record: ApiRecord | undefined; track: number | null; up?: ApiRecordSide | null | undefined }) {
  const left = useSideLeftSaid(up);
  const all = record?.tracks ?? [];
  const side = all.find((song) => song.track === track)?.side;
  const songs = side ? all.filter((song) => song.side === side) : all;
  return (
    <span className="cx-bands-line">
      <span className="cx-bands" aria-hidden="true">
        {songs.length === 0 && <i />}
        {songs.map((song) => (
          <i key={song.track} data-on={song.track === track || undefined} style={{ '--long': song.duration || 200 } as CSSProperties} />
        ))}
      </span>
      {left && <span className="cx-bands-left mono">{left}</span>}
    </span>
  );
}

/** The grooves that are seen past the sleeve, evenly as the changer's ribs, and the broad ones where two songs part. */
const GROOVES = Array.from({ length: 23 }, (_, index) => 59.2 + index * 1.6);
const PARTINGS = [4, 10, 16];

/** The record itself, as large as its sleeve and a little way out of it, in the lines the CD changer is drawn in: ribs and a filled strip. */
export function RecordEdge() {
  return (
    <svg className="cx-record-edge" viewBox="-100 -100 200 200" aria-hidden="true">
      {GROOVES.map((radius, index) => (
        <circle className="cx-chg-ribs" data-wide={PARTINGS.includes(index) || undefined} key={index} r={radius.toFixed(1)} />
      ))}
      <circle className="cx-record-rim" r={98} />
    </svg>
  );
}

/** Under the edge of the record how fast it turns, and how far off it is. Nothing until it was heard. */
export function RecordSpeed({ speed }: { speed: ApiPlatterSpeed | null | undefined }) {
  const t = useT();
  if (!speed) {
    return null;
  }
  const { rpm, deviation } = speed;
  return (
    <span className="cx-record-speed">
      <span className="mono">
        {t('stage.rpm', { rpm: rpm.toFixed(2) })}
        <i>{`${deviation > 0 ? '+' : deviation < 0 ? '−' : ''}${Math.abs(deviation).toFixed(2)}%`}</i>
      </span>
    </span>
  );
}
