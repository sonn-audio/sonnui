/**
 * A turntable beside the record: a Miniot Wheel 3 in black from the front, drawn as the CD changer is.
 *
 * It holds the record upright and plays it from behind, so what is seen is the record itself in its black
 * rim, the ribbed slider on top and the low foot. The light falls over the grooves and the rim, and never
 * moves: the machine says nothing of where it is. Only its label is lighter while it plays.
 */
const RIM = 100;
/** The slider on the rim, to each side of the top. */
const SLIDER = 15;
const RIBS = Array.from({ length: 27 }, (_, index) => ((index / 26) * 2 - 1) * SLIDER);
/** Where the songs of a side part, and the grooves between. */
const PARTINGS = [83, 72, 62, 52, 43];
const GROOVES = Array.from({ length: 41 }, (_, index) => 35.5 + index * 1.45).filter((radius) => !PARTINGS.some((parting) => Math.abs(parting - radius) < 1.1));

const on = (radius: number, degrees: number): string => {
  const angle = (degrees * Math.PI) / 180;
  return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
};

const FRAME = { viewBox: '-103 -104 206 208', preserveAspectRatio: 'xMidYMax meet' };

export function Turntable({ playing }: { playing: boolean }) {
  return (
    <div className="cx-wheel" data-playing={playing || undefined} aria-hidden="true">
      <svg className="cx-wheel-lit" {...FRAME}>
        {GROOVES.map((radius) => (
          <circle key={radius} r={radius.toFixed(2)} />
        ))}
        <circle className="cx-wheel-rim" r={97.8} />
      </svg>
      <svg {...FRAME}>
        <path className="cx-chg-foot" d={`M-48 96.5H-26.2A${RIM} ${RIM} 0 0 0 26.2 96.5H48V98.8L32.5 104H-32.5L-48 98.8Z`} />
        <path className="cx-chg-frame" d={RIBS.map((degrees) => `M${on(RIM + 0.4, degrees)}L${on(RIM + 2.8, degrees)}`).join('')} />
        <circle className="cx-chg-frame" r={RIM} />
        <circle className="cx-chg-ribs" r={95.5} />
        <path className="cx-wheel-label" fillRule="evenodd" d="M-32 0A32 32 0 0 1 32 0A32 32 0 0 1 -32 0ZM-2.8 0A2.8 2.8 0 0 0 2.8 0A2.8 2.8 0 0 0 -2.8 0Z" />
        <circle className="cx-wheel-edge" r={29.5} />
      </svg>
    </div>
  );
}
