/**
 * A turntable beside the record: a Miniot Wheel 3, drawn on paper as the CD changer is and as high.
 *
 * It holds the record upright and plays it from behind. Seen from aside, so there is a machine to see and
 * not only a record: the edge of the wheel, the ribbed slider on top, and the foot it leans back on. It
 * stands still, as the machine says nothing of where it is. Only its label is lighter while it plays.
 */

/** How wide a circle is from aside, for its height, and how deep the wheel. */
const TURNED = 0.42;
const DEEP = 9;
/** The record lies before the wheel. */
const BEFORE = -1.5;
/** Where the songs of a side part. */
const PARTINGS = [83, 72, 62, 52, 43];
/** The slider's ribs, in degrees to each side of the top. */
const RIBS = Array.from({ length: 21 }, (_, index) => (index / 10 - 1) * 20);

const WIDE = 100 * TURNED;
/** The wheel leans back a little. */
const LEANS = 'skewX(-3.5)';
const rib = (degrees: number): string => {
  const angle = (degrees * Math.PI) / 180;
  return `M${(WIDE * Math.sin(angle)).toFixed(2)} ${(-100 * Math.cos(angle) - 0.8).toFixed(2)}v-2.6`;
};

export function Turntable({ playing }: { playing: boolean }) {
  return (
    <svg className="cx-wheel" viewBox="-52 -104 116 212.4" data-playing={playing || undefined} aria-hidden="true">
      {/* What of the foot is behind the wheel is not seen. */}
      <mask id="cx-wheel-hides" maskUnits="userSpaceOnUse" x="-60" y="80" width="130" height="40">
        <rect x="-60" y="80" width="130" height="40" fill="#fff" />
        <path transform={LEANS} d={`M0 -100H${DEEP}A${WIDE} 100 0 0 1 ${DEEP} 100H0A${WIDE} 100 0 0 1 0 -100Z`} fill="#000" />
      </mask>
      <g mask="url(#cx-wheel-hides)">
        <path className="cx-chg-frame" d="M-26 99.5L45 95L62 103.6L-7 102.4Z" />
        <path className="cx-chg-foot" d="M-26 99.5L-7 102.4L62 103.6L61 107.4L-7 108.4L-26 103Z" />
      </g>
      <g transform={LEANS}>
        <path className="cx-chg-strip" d={`M0 -100H${DEEP}A${WIDE} 100 0 0 1 ${DEEP} 100H0A${WIDE} 100 0 0 0 0 -100Z`} />
        <path className="cx-chg-frame" d={RIBS.map(rib).join('')} />
        <ellipse className="cx-chg-frame" rx={WIDE} ry={100} />
        <ellipse className="cx-chg-frame" cx={BEFORE} rx={95.5 * TURNED} ry={95.5} />
        {PARTINGS.map((radius) => (
          <ellipse className="cx-chg-ribs" key={radius} cx={BEFORE} rx={radius * TURNED} ry={radius} />
        ))}
        <ellipse className="cx-wheel-label" cx={BEFORE} rx={32 * TURNED} ry={32} />
        <path className="cx-chg-tick" d={`M${BEFORE} 0H${BEFORE - 32 * TURNED}`} />
      </g>
    </svg>
  );
}
