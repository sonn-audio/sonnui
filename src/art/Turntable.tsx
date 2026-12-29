/**
 * A turntable beside the record: a Miniot Wheel 3 from the front, drawn as the CD changer is.
 *
 * It holds the record upright and plays it from behind, so what is seen is the record itself in its rim,
 * the arm's slot under it, the ribbed slider on top and the low foot. It stands still: the machine says
 * nothing of where it is. Only its label is bright while it plays and dim while it does not.
 */
const RIM = 100;
/** The slider on the rim, to each side of the top. */
const SLIDER = 15;
const RIBS = Array.from({ length: 27 }, (_, index) => ((index / 26) * 2 - 1) * SLIDER);
/** Where the songs of a side part. */
const GROOVES = [83, 72, 62, 52, 43];

const on = (radius: number, degrees: number): string => {
  const angle = (degrees * Math.PI) / 180;
  return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
};

export function Turntable({ playing }: { playing: boolean }) {
  return (
    <svg className="cx-wheel" viewBox="-103 -104 206 208" preserveAspectRatio="xMidYMax meet" data-playing={playing || undefined} aria-hidden="true">
      <path className="cx-chg-foot" d={`M-48 96.5H-26.2A${RIM} ${RIM} 0 0 0 26.2 96.5H48V98.8L32.5 104H-32.5L-48 98.8Z`} />
      <path className="cx-chg-strip" d="M-8.5 30H8.5L7.9 95.2H-7.9Z" />
      <path className="cx-chg-ribs" d={RIBS.map((degrees) => `M${on(RIM, degrees)}L${on(RIM + 2.8, degrees)}`).join('')} />
      {GROOVES.map((radius) => (
        <circle className="cx-chg-ribs" key={radius} r={radius} />
      ))}
      <circle className="cx-chg-frame" r={RIM} />
      <circle className="cx-chg-frame" r={95.5} />
      <path className="cx-wheel-label" fillRule="evenodd" d="M-32 0A32 32 0 0 1 32 0A32 32 0 0 1 -32 0ZM-2.8 0A2.8 2.8 0 0 0 2.8 0A2.8 2.8 0 0 0 -2.8 0Z" />
    </svg>
  );
}
