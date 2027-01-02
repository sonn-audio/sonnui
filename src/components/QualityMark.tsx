/**
 * How good a source is, as a mark before the words for it: one wave for lossless, two for high-res.
 * A drawing of our own, in the colour of the text it stands in; a lossy source has none.
 */
import type { ApiZoneState } from '@/api/types';
import { t } from '@/i18n';
import { isLosslessCodec } from '@/lib/streamFormat';

export type Quality = NonNullable<NonNullable<ApiZoneState['format']>['sourceQuality']>;

/** The server's word, or off its format on a server that does not say. */
export function qualityOf(zone: Pick<ApiZoneState, 'format'>): Quality | null {
  const { source, sourceQuality } = zone.format ?? {};
  if (sourceQuality !== undefined || !source || source.codec === 'pcm') {
    return sourceQuality ?? null;
  }
  return source.highRes ? 'high-res' : isLosslessCodec(source.codec) ? 'lossless' : 'lossy';
}

const wave = (y: number, high: number): string => `M1 ${y}c2-${high} 4-${high} 6 0s4 ${high} 6 0 4-${high} 6 0 4 ${high} 6 0`;

/** `said` where the words stand beside it already, so it is not read out twice. */
export function QualityMark({ quality, said }: { quality: Quality | null; said?: boolean }) {
  if (quality !== 'high-res' && quality !== 'lossless') return null;
  const name = t(`signalPath.quality.${quality}`);
  return (
    <svg className="cx-quality" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" role={said ? undefined : 'img'} aria-label={said ? undefined : name} aria-hidden={said || undefined}>
      {!said && <title>{name}</title>}
      {(quality === 'high-res' ? [4.6, 11.4] : [8]).map((y, _, { length }) => (
        <path key={y} d={wave(y, length > 1 ? 3.6 : 5)} />
      ))}
    </svg>
  );
}
