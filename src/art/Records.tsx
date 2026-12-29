/**
 * The records of a turntable, under the song that plays: the running order of the one that lies on it, in
 * the rows a CD has (`DiscSongs`), and the ones that were played on it before.
 *
 * A turntable takes no orders, so nothing here is pressed. The server finds out which record it is from
 * the songs it recognizes.
 */
import { useEffect, useState } from 'react';
import type { ApiClient } from '@/api/client';
import type { ApiRecord, ApiZoneState } from '@/api/types';
import { itemCoverCss } from '@/art/cover';
import { bareAlbum } from '@/lib/title';

/** The records that are known, or of a CD changer the CDs, the last one played first. Asked again with every song and every record. */
export function useRecords(api: ApiClient, music: ApiZoneState | null): ApiRecord[] {
  const [records, setRecords] = useState<ApiRecord[]>([]);
  const zoneId = music?.id;
  const on = music?.source?.record;
  const changer = music?.source?.changer;
  const there = on !== undefined || changer !== undefined;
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
  }, [api, zoneId, there, on?.id, changer?.disc, music?.track?.title]);
  return records;
}

export function RecordRows({ records }: { records: ApiRecord[] }) {
  return (
    <ol className="cx-disc-songs cx-list-turn" data-sleeves>
      {records.map((record) => (
        <li className="cx-upnext-item" key={record.id}>
          <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(record.coverUrl ?? undefined) }} aria-hidden="true" />
          <span className="cx-upnext-txt">
            <span className="cx-upnext-title">{bareAlbum(record.album)}</span>
            {record.artist && <i className="cx-upnext-artist">{record.artist}</i>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The grooves that are seen past the sleeve, with room where two songs part. */
const GROOVES = [72, 74, 76, 78, 82, 84, 86, 88, 92, 94];

/** The record itself, a little way out of its sleeve: hairlines, and nothing that moves. */
export function RecordEdge() {
  return (
    <svg className="cx-record-edge" viewBox="-100 -100 200 200" aria-hidden="true">
      {GROOVES.map((radius) => (
        <circle key={radius} r={radius} />
      ))}
      <circle data-edge r={98} />
    </svg>
  );
}
