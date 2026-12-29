/**
 * A CD changer, full screen: its discs in a row, and the carriage that stands over the one it plays.
 *
 * A machine that shows its discs, a BeoSound 9000, is looked at for one thing: the carriage letting
 * go of a disc, sliding along the others and taking the next. So on a line-in that is such a changer
 * the row takes the sleeve's place at rest, and the record's sleeve is printed on the disc that plays.
 *
 * It follows the machine and never plays ahead of it. The machine names the disc it goes to before
 * there is a track: then the carriage opens and goes there, and it closes, and the disc shows its
 * print, once the machine names a track. Between two changes nothing here moves; that is the meter's,
 * which reads the music.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ApiChanger } from '@/api/types';
import { useT } from '@/i18n';

/** Letting go of a disc, before the carriage leaves it. */
const LIFT_MS = 420;
/** The way to another disc: setting off and stopping, and each disc along it. */
const START_MS = 620;
const EACH_MS = 300;

/** Where the carriage is, and whether it is still under way there. */
function useCarriage(disc: number | null): { at: number | null; ms: number; moving: boolean } {
  const [carriage, setCarriage] = useState({ at: disc, ms: 0, moving: false });
  const at = useRef(disc);
  const moving = useRef(false);
  useEffect(() => {
    /* Called back while it was letting go, it is there already and only has to take hold again. */
    if (disc === null || (disc === at.current && !moving.current)) return undefined;
    /* Nothing was known: it is there, it did not go there. */
    if (at.current === null) {
      at.current = disc;
      setCarriage({ at: disc, ms: 0, moving: false });
      return undefined;
    }
    const far = Math.abs(disc - at.current);
    const ms = far === 0 ? 0 : START_MS + EACH_MS * far;
    /* Sent on while under way: it holds nothing it has to let go of. */
    const lift = moving.current ? 0 : LIFT_MS;
    moving.current = true;
    setCarriage((was) => ({ ...was, moving: true }));
    const leaves = window.setTimeout(() => {
      at.current = disc;
      setCarriage({ at: disc, ms, moving: true });
    }, lift);
    const arrives = window.setTimeout(() => {
      moving.current = false;
      setCarriage({ at: disc, ms, moving: false });
    }, lift + ms);
    return () => {
      window.clearTimeout(leaves);
      window.clearTimeout(arrives);
    };
  }, [disc]);
  return carriage;
}

/** How long a press waits for the machine to name the disc before it is taken as not heard. */
const ASKED_MS = 8000;

/**
 * The disc that was pressed, lit until the carriage leaves for it. The carriage does not go there on the
 * press: it follows the machine, which may be asked from its own buttons at the same time.
 */
function useAsked(at: number | null, onDisc: (disc: number) => Promise<void>): [number | null, (disc: number) => void] {
  const [asked, setAsked] = useState<number | null>(null);
  useEffect(() => setAsked(null), [at]);
  useEffect(() => {
    if (asked === null) return undefined;
    const lapses = window.setTimeout(() => setAsked(null), ASKED_MS);
    return () => window.clearTimeout(lapses);
  }, [asked]);
  const ask = (number: number): void => {
    setAsked(number);
    onDisc(number).catch(() => setAsked(null));
  };
  return [asked, ask];
}

/** The drawing's own measure: a place is 100 wide, half a place is left at either end. */
const PLACE = 100;
const HIGH = 180;
/** The ribs of the panel along the machine, from its strip down. */
const RIBS = [149, 156, 163, 170, 177];

/**
 * The machine as it is drawn on paper, lying down: the frame with the discs in it, the ribbed panel
 * along its foot, and the carriage, which reaches from the panel's strip round a disc.
 */
function Machine({
  changer,
  playing,
  onDisc,
  cover,
  onToggle,
  anchor,
  line,
}: {
  changer: ApiChanger;
  playing: boolean;
  /** Asks the machine for another disc. */
  onDisc: (disc: number) => Promise<void>;
  /** The sleeve of what plays, as css, printed on the disc that plays; none while nothing is recognized. */
  cover?: string | undefined;
  /** What pressing the disc that plays does; without it that disc is no button. */
  onToggle?: () => void;
  anchor?: (element: HTMLElement | null) => void;
  line?: boolean;
}) {
  const t = useT();
  const { at, ms, moving } = useCarriage(changer.disc);
  const [asked, ask] = useAsked(at, onDisc);
  /* The discs come in from the one it stood over when the screen opened, once. */
  const start = useRef(at ?? 1).current;
  const holds = !moving && at !== null && at === changer.disc && changer.track !== null;
  /* The print goes with the light, so the last one is kept until it has faded. */
  const print = useRef<string | undefined>(undefined);
  if (holds && cover) print.current = cover;

  const wide = PLACE * (changer.discs + 1);
  const numbers = Array.from({ length: changer.discs }, (_, index) => index + 1);
  return (
    <div
      className={line ? 'cx-chg cx-chg-line' : 'cx-chg'}
      data-holds={holds || undefined}
      data-playing={playing || undefined}
      style={{ '--wide': wide, '--high': HIGH, '--at': at ?? 1, '--slide': `${ms}ms` } as CSSProperties}
    >
      <div className="cx-chg-machine">
        <svg viewBox={`0 0 ${wide} ${HIGH}`} aria-hidden="true">
          <rect className="cx-chg-frame" width={wide} height={142} />
          <rect className="cx-chg-strip" x={48} y={126} width={wide - 96} height={16} />
          <path className="cx-chg-ribs" d={RIBS.map((y) => `M48 ${y}H${wide / 2 - 1}M${wide / 2 + 1} ${y}H${wide - 48}`).join('')} />
        </svg>
        {numbers.map((number) => {
          const here = number === at;
          return (
            <button
              type="button"
              className="cx-chg-disc"
              key={number}
              ref={number === (at ?? 1) ? anchor : undefined}
              data-start={number === start || undefined}
              data-asked={number === asked || undefined}
              style={{ '--n': number, '--off': Math.abs(number - start) } as CSSProperties}
              aria-current={here || undefined}
              aria-label={here ? (onToggle ? t(playing ? 'stage.transport.pause' : 'stage.transport.play') : t('stage.changer.disc', { disc: number })) : t('stage.changer.play', { disc: number })}
              disabled={here && !onToggle}
              onClick={here ? onToggle : () => ask(number)}
            >
              {!line && <span className="cx-chg-print" data-on={(here && holds && Boolean(cover)) || undefined} style={{ backgroundImage: here ? print.current : undefined }} />}
            </button>
          );
        })}
        {at !== null && (
          <svg className="cx-chg-over" viewBox={`0 0 ${wide} ${HIGH}`} aria-hidden="true">
            <g className="cx-chg-carriage">
              <path fillRule="evenodd" d="M-54 127V62A54 54 0 0 1 54 62V127ZM-43 62A43 43 0 0 0 43 62A43 43 0 0 0 -43 62Z" />
              <path className="cx-chg-tick" d="M0 105V127" />
            </g>
          </svg>
        )}
      </div>
      <div className="cx-chg-nos" aria-hidden="true">
        {numbers.map((number) => (
          <span key={number} data-lit={number === at || number === asked || undefined}>
            {number}
            {!line && number === at && holds && <i>{t('stage.changer.track', { track: changer.track ?? 0 })}</i>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** At rest, in the sleeve's place. The disc that plays is what the sleeve becomes on the way in, and is again on the way out. */
export function Changer(props: {
  changer: ApiChanger;
  cover: string | undefined;
  playing: boolean;
  onToggle: () => void;
  onDisc: (disc: number) => Promise<void>;
  anchor: (element: HTMLElement | null) => void;
}) {
  return <Machine {...props} />;
}

/**
 * The same machine small, under the sleeve on the playing page. The sleeve above it is the print, so
 * its discs carry none, and pausing stays the sleeve's.
 */
export function ChangerLine(props: { changer: ApiChanger; playing: boolean; onDisc: (disc: number) => Promise<void> }) {
  return <Machine {...props} line />;
}
