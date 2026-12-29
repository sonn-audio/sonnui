/**
 * A room whose speaker plays something of its own.
 *
 * A television on one of its inputs, music started in the speaker's own app: the server only hears
 * about it from the speaker's system and says so with `source.kind: 'external'`. No stream of the
 * server's runs to the room, so there is nothing of ours to show for it: the room is drawn as
 * playing, under the speaker's name for the source, with a sleeve that is not the house's and a
 * line that says where the sound comes from.
 */
import type { ApiZoneState } from '@/api/types';
import { t } from '@/i18n';

/** The systems the server names, as their makers write them. An open set: an unknown one gets no name. */
const SYSTEMS: Record<string, string> = {
  beolink: 'BeoLink',
  sonos: 'Sonos',
  bluos: 'BluOS',
  musicassistant: 'Music Assistant',
};

export function isOutside(zone: ApiZoneState | null | undefined): boolean {
  return zone?.source?.kind === 'external';
}

/** The speaker's system by its maker's name; null for a source of ours and for a system without a name here. */
export function systemOf(zone: ApiZoneState | null | undefined): string | null {
  return (isOutside(zone) && SYSTEMS[zone?.source?.system ?? '']) || null;
}

/** Where the sound comes from, for the line an artist would stand on; null for a source of ours. */
export function outsideLine(zone: ApiZoneState | null | undefined): string | null {
  if (!isOutside(zone)) {
    return null;
  }
  const system = systemOf(zone);
  return system ? t('outside.lineWith', { system }) : t('outside.line');
}

/**
 * The same for a line-in too. What is on a turntable is recognized, and then stands there as any song
 * would; this says that it is the turntable. Not while the line-in's own name is the title.
 */
export function viaLine(zone: ApiZoneState | null | undefined): string | null {
  const name = zone?.source?.kind === 'linein' ? zone.source.name : '';
  return name && zone?.track?.title && zone.track.title !== name ? t('outside.lineWith', { system: name }) : outsideLine(zone);
}
