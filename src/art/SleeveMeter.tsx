/**
 * The mark's meter, under the sleeve.
 *
 * At rest the record has the window, and what moves on it is the music: the row of bars the mark
 * carries under its roof, as wide as the sleeve, reading the room's own spectrum. One bar a band, as
 * the stream sends them (`useAnalysis`, the same reading the signal page draws), low on the left.
 *
 * A room that is paused, or one whose sound is not ours to read, has the row at rest: a line of
 * points. Nothing here moves that the music did not move.
 */
import { SPECTRUM_BARS, spectrumGeometry, toHeight, useAnalysis } from '@/state/useAnalysis';

/**
 * The level at which a band stands at the row's full height.
 *
 * The stream's window ends at 0 dB, which one band of music never reaches: read off a room playing,
 * the loudest bands stand around −28 dB. Drawn against 0 the row would be half empty for every
 * record, so its top is where a band of music actually gets to.
 */
const FULL_DB = -24;

export function SleeveMeter({
  zoneId,
  active,
  rate,
  leaving,
  anchor,
}: {
  zoneId: number;
  /** Whether there is a stream of ours to read: the room plays, and plays what we send it. */
  active: boolean;
  rate: number;
  /** On its way out with the rest (see `useRestTurn`). */
  leaving: boolean;
  anchor: React.Ref<HTMLSpanElement>;
}) {
  const analysis = useAnalysis(zoneId, active, rate);
  const live = active && analysis.bins.length > 0;
  /* Where `FULL_DB` lies in the stream's own window, which runs from its floor up to 0 dB. */
  const full = 1 - FULL_DB / spectrumGeometry().floorDb;
  const level = (sample: number): string => Math.min(1, toHeight(sample) / full).toFixed(3);

  return (
    <span
      className="cx-smeter"
      ref={anchor}
      data-quiet={!live || undefined}
      data-leaving={leaving || undefined}
      aria-hidden="true"
    >
      {Array.from({ length: SPECTRUM_BARS }, (_, index) => (
        <i
          key={index}
          style={{ '--v': live ? level(analysis.bins[index] ?? 0) : '0' } as React.CSSProperties}
        />
      ))}
    </span>
  );
}
