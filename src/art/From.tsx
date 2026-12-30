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

/** The changer lying down, as small as a mark: its case under the lid, the discs, and the carriage over the one it is on. */
function ChangerMark({ discs, disc }: { discs: number; disc: number }) {
  const wide = discs * 7.5 + 7;
  const at = (number: number): number => number * 7.5 - 0.25;
  return (
    <svg className="cx-from-changer" viewBox={`0 0 ${wide} 18`} style={{ width: wide }}>
      <path d={`M2.5 3.5H.5V17.5H${wide - 0.5}V3.5H${wide - 2.5}M2.5 .5H${wide - 2.5}V5.5H2.5Z`} />
      {Array.from({ length: discs }, (_, index) => index + 1 !== disc && <circle key={index} cx={at(index + 1)} cy={11.5} r={2.9} />)}
      <path data-on fillRule="evenodd" d={`M${at(disc) - 3.4} 5.5V11.5a3.4 3.4 0 0 0 6.8 0V5.5ZM${at(disc) - 1.9} 11.5a1.9 1.9 0 0 0 3.8 0a1.9 1.9 0 0 0-3.8 0Z`} />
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
        return { mark: <ChangerMark discs={source.changer.discs} disc={source.changer.disc} />, name: own || t('house.from.linein') };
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
