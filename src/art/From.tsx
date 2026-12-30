/**
 * Where a room's music comes from: the source's mark and its name, wherever the house's rooms
 * stand. The library, a service or a station; a line-in by the name it was given; and what the
 * speaker plays of its own under a loudspeaker, by what the speaker calls it or else by its system.
 * One place for it, so it is never said again in the line of the artist.
 */
import type { ReactNode } from 'react';
import type { ApiZoneState } from '@/api/types';
import { OWN, SERVICES } from '@/art/FirstMusic';
import { LineInGlyph, LoudspeakerGlyph } from '@/art/glyphs';
import { itemCoverCss } from '@/art/cover';
import { systemOf } from '@/art/outside';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { t, useT } from '@/i18n';

const NAMED = [...SERVICES, ...OWN];

/** A changer's discs, each a ring, and the one it is on filled: the machine as small as a mark. */
function DiscsMark({ discs, disc }: { discs: number; disc: number }) {
  return (
    <svg className="cx-from-discs" viewBox={`0 0 ${discs * 8 - 1} 14`} style={{ aspectRatio: `${discs * 8 - 1} / 14` }}>
      {Array.from({ length: discs }, (_, index) => (
        <circle key={index} cx={index * 8 + 3.5} cy={7} r={2.8} data-on={index + 1 === disc || undefined} />
      ))}
    </svg>
  );
}

/** Null where the server does not say. A kind it never named before goes by its name, without a mark. */
function fromOf(zone: ApiZoneState): { mark: ReactNode; name: string } | null {
  const { source, track } = zone;
  if (!source) {
    return null;
  }
  /* Not what the title already says: a line-in or a station with nothing recognized is its own title. */
  const own = source.name && source.name !== track?.title ? source.name : '';
  switch (source.kind) {
    case 'external':
      return { mark: <LoudspeakerGlyph size={14} />, name: own || systemOf(zone) || t('house.from.speaker') };
    case 'linein':
      if (source.changer?.disc) {
        return { mark: <DiscsMark discs={source.changer.discs} disc={source.changer.disc} />, name: own || t('house.from.linein') };
      }
      return { mark: <LineInGlyph size={14} />, name: own || t('house.from.linein') };
    case 'radio':
      /* While a song has the sleeve, the station by its own logo. */
      if (source.station?.logoUrl && own) {
        return { mark: <span className="cx-from-logo" style={{ backgroundImage: itemCoverCss(source.station.logoUrl) }} />, name: source.station.name };
      }
      return { mark: sourceMark('radio'), name: own || t('house.from.radio') };
    case 'airplay':
      return { mark: null, name: 'AirPlay' };
    case 'bluetooth':
      return { mark: null, name: 'Bluetooth' };
    default: {
      if (source.name === 'Library') {
        return { mark: sourceMark('library'), name: t('house.library') };
      }
      const service = NAMED.find(({ name }) => name.toLowerCase() === source.name.toLowerCase());
      return source.name ? { mark: service ? sourceMark(service.id) : null, name: source.name } : null;
    }
  }
}

/** At the far end of a room's name. The mark always; the name after it where the line has the width. */
export function From({ zone }: { zone: ApiZoneState }) {
  useT();
  const from = fromOf(zone);
  return from ? (
    <span className="cx-from" title={from.name}>
      {from.mark && <i aria-hidden="true">{from.mark}</i>}
      <span>{from.name}</span>
    </span>
  ) : null;
}
