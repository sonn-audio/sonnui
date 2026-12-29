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
import { systemOf } from '@/art/outside';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { t, useT } from '@/i18n';

const NAMED = [...SERVICES, ...OWN];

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
      return { mark: <LineInGlyph size={14} />, name: own || t('house.from.linein') };
    case 'radio':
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

/** `kept`: who keeps the room's group together, at the far end of the same line. */
export function From({ zone, kept }: { zone: ApiZoneState; kept?: string | null }) {
  useT();
  const from = fromOf(zone);
  if (!from && !kept) {
    return null;
  }
  return (
    <span className="cx-from mono">
      {from?.mark && <i aria-hidden="true">{from.mark}</i>}
      <span>{from?.name}</span>
      {kept && <b>{kept}</b>}
    </span>
  );
}
