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

export function Changer({
  changer,
  cover,
  playing,
  onToggle,
  anchor,
}: {
  changer: ApiChanger;
  /** The sleeve of what plays, as css; none while nothing is recognized. */
  cover: string | undefined;
  playing: boolean;
  onToggle: () => void;
  /** The disc that plays: what the sleeve becomes on the way in, and is again on the way out. */
  anchor: (element: HTMLElement | null) => void;
}) {
  const t = useT();
  const { at, ms, moving } = useCarriage(changer.disc);
  /* The discs come in from the one it stood over when the screen opened, once. */
  const start = useRef(at ?? 1).current;
  const holds = !moving && at !== null && at === changer.disc && changer.track !== null;
  /* The print goes with the light, so the last one is kept until it has faded. */
  const print = useRef<string | undefined>(undefined);
  if (holds && cover) print.current = cover;

  return (
    <div
      className="cx-chg"
      data-holds={holds || undefined}
      data-playing={playing || undefined}
      style={{ '--discs': changer.discs, '--at': (at ?? 1) - 1, '--slide': `${ms}ms` } as CSSProperties}
    >
      {Array.from({ length: changer.discs }, (_, index) => {
        const number = index + 1;
        const here = number === at;
        return (
          <div className="cx-chg-place" key={number} data-here={here || undefined} data-start={number === start || undefined} style={{ '--off': Math.abs(number - start) } as CSSProperties}>
            <button
              type="button"
              className="cx-chg-disc"
              ref={number === (at ?? 1) ? anchor : undefined}
              disabled={!here}
              aria-label={here ? t(playing ? 'stage.transport.pause' : 'stage.transport.play') : t('stage.changer.disc', { disc: number })}
              onClick={onToggle}
            >
              <span className="cx-chg-print" data-on={(here && holds && Boolean(cover)) || undefined} style={{ backgroundImage: here ? print.current : undefined }} />
              <span className="cx-chg-hub" />
            </button>
            <span className="cx-chg-no">
              {number}
              {here && holds && <i>{t('stage.changer.track', { track: changer.track ?? 0 })}</i>}
            </span>
          </div>
        );
      })}
      {at !== null && (
        <span className="cx-chg-way" aria-hidden="true">
          <span className="cx-chg-carriage">
            <i />
          </span>
        </span>
      )}
    </div>
  );
}

/**
 * The same machine under the sleeve on the playing page: its discs small, along the sleeve's width,
 * with the carriage over the one that plays. The sleeve above it is the print, so these carry none,
 * and there is nothing here to press.
 */
export function ChangerLine({ changer, playing }: { changer: ApiChanger; playing: boolean }) {
  const t = useT();
  const { at, ms, moving } = useCarriage(changer.disc);
  const holds = !moving && at !== null && at === changer.disc && changer.track !== null;
  return (
    <div
      className="cx-chg cx-chg-line"
      role={at === null ? undefined : 'img'}
      aria-label={at === null ? undefined : t('stage.changer.disc', { disc: at })}
      aria-hidden={at === null || undefined}
      data-holds={holds || undefined}
      data-playing={playing || undefined}
      style={{ '--discs': changer.discs, '--at': (at ?? 1) - 1, '--slide': `${ms}ms` } as CSSProperties}
    >
      {Array.from({ length: changer.discs }, (_, index) => (
        <span className="cx-chg-place" key={index} data-start data-here={index + 1 === at || undefined}>
          <span className="cx-chg-disc">
            <span className="cx-chg-hub" />
          </span>
          <span className="cx-chg-no">{index + 1}</span>
        </span>
      ))}
      {at !== null && (
        <span className="cx-chg-way">
          <span className="cx-chg-carriage">
            <i />
          </span>
        </span>
      )}
    </div>
  );
}
