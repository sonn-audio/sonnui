/**
 * Where the rooms come from, as a mark before the name of the row they stand in: ours when they are
 * managed in Sonn, else that of the system that brings them. In the label's own tone.
 */
import { HomeAssistantGlyph, LoxoneGlyph } from '@/art/glyphs';
import { Mark } from '@/components/Mark';
import { useT } from '@/i18n';
import { useRoomsFrom } from '@/state/useRoomsFrom';

export function RoomsFrom() {
  const t = useT();
  const from = useRoomsFrom();
  if (!from) return null;
  const says = t(`house.roomsFrom.${from}`);
  return (
    <span className="cx-rooms-from" data-from={from} role="img" aria-label={says} title={says}>
      {from === 'loxone' ? <LoxoneGlyph /> : from === 'homeassistant' ? <HomeAssistantGlyph /> : <Mark />}
    </span>
  );
}
