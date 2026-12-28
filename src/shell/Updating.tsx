/**
 * An update that starts the player again: the arrival, backwards, and then the arrival.
 *
 * The page goes and the frame after it, the mark leaves the corner it came home to and stands in the
 * middle again, its bars moving while the server is away, and under it what it is updating to. Once
 * the server is back the page is loaded anew, and `Intro` takes over where this stood (`cameBack`):
 * the mark is not drawn a second time, the words say that it is done, and it goes home.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { versionWords } from '@/art/Updates';
import { useT } from '@/i18n';
import { CLEAR_EASE, EASE, FLIGHT_MS, Lockup, visible } from '@/shell/Intro';
import { useApi } from '@/state/ServerContext';

/** What is being updated: the server, to a version, or a part of it by its name. */
export type Update = {
  version?: string | undefined;
  part?: string | undefined;
  /** The server restarts for it and is waited for; else only the page starts again. */
  restarts: boolean;
};

/** Starts the player again for an update that has been installed. */
export const UpdatingContext = createContext<(update: Update) => void>(() => undefined);

export function useStartAgain(): (update: Update) => void {
  return useContext(UpdatingContext);
}

/** How it went, for the page that comes after: `kept` when the server came back on the old version. */
type CameBack = { how: 'updated' | 'kept'; version?: string | undefined; part?: string | undefined };

const NOTE = 'sonn.player.updated';

/** Read once, as the page loads, and gone: a later reload is an ordinary arrival. */
export const cameBack: CameBack | null = (() => {
  try {
    const note = sessionStorage.getItem(NOTE);
    sessionStorage.removeItem(NOTE);
    return note ? (JSON.parse(note) as CameBack) : null;
  } catch {
    return null;
  }
})();

/** The page goes first, then the frame, and the mark sets off while the frame is going. */
const PAGE = { at: 0, ms: 420 };
const FRAME = { at: 200, ms: 420 };
const FLIGHT_AT = 260;
/** How long it stands at least, so what it says can be read. */
const LEAST_MS = 2800;
const POLL_MS = 1500;
/** When a wait is no longer the usual one, and says so. It goes on: the player is nothing without its server. */
const LONG_MS = 3 * 60_000;

/** The words under the mark, before and after. */
export function UpdateWords({ update, how }: { update: { version?: string | undefined; part?: string | undefined }; how: 'updating' | CameBack['how'] }) {
  const t = useT();
  const { version, part } = update;
  const name = part ?? (version ? versionWords(version) : null);
  const say = part || !version ? (how === 'updating' ? 'intro.updating' : 'intro.updated') : how === 'updating' ? 'intro.updatingTo' : how === 'updated' ? 'intro.updatedTo' : 'intro.stillOn';
  return (
    <div className="intro-you-row" data-part="welcome" role="status">
      <span className="intro-you-hello">{t(say)}</span>
      {name && <span className="intro-you">{name}</span>}
    </div>
  );
}

/** Whether an element is what is seen where it stands, looking past `layer`. */
function inSight(element: HTMLElement, layer: HTMLElement): boolean {
  const { left, top, width, height } = element.getBoundingClientRect();
  const seen = document.elementsFromPoint(left + width / 2, top + height / 2).find((under) => !layer.contains(under));
  return seen !== undefined && (seen.contains(element) || element.contains(seen));
}

export function Updating({ update }: { update: Update }) {
  const api = useApi();
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);

  /* The way out, measured from where the mark lives now to where it stands here. */
  useLayoutEffect(() => {
    const layer = root.current;
    const face = document.querySelector('.face');
    if (!layer) return undefined;
    const desk = visible(document.querySelector('.cx-top-mark'));
    const brand = desk ?? visible(document.querySelector('.cx-brand-mark'));
    /* On a phone the panel lies over the header: a mark that is not seen there does not leave from there. */
    const home = brand && inSight(brand, layer) ? brand : null;
    const part = (name: string): HTMLElement | null => layer.querySelector<HTMLElement>(`[data-part="${name}"]`);
    const lockup = part('lockup');
    const mark = part('mark');
    const black = part('black');
    const running: Animation[] = [];
    const run = (element: Element | null, frames: Keyframe[], options: KeyframeAnimationOptions): void => {
      if (element) running.push(element.animate(frames, { fill: 'both', ...options }));
    };
    const comes = [{ opacity: 0 }, { opacity: 1 }];
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm || !home || !lockup || !mark || !black) {
      run(layer, comes, { duration: 480, easing: 'ease' });
    } else {
      const all = layer.getBoundingClientRect();
      const top = desk ? document.querySelector('.cx-top')?.getBoundingClientRect() : null;
      const foot = (visible(document.querySelector('.cx-pbar')) ?? visible(document.querySelector('.cx-bnav')))?.getBoundingClientRect();
      black.style.clipPath = `inset(${top?.bottom ?? 0}px 0 ${foot ? Math.max(0, all.height - foot.top) : 0}px 0)`;
      run(black, comes, { duration: PAGE.ms, delay: PAGE.at, easing: CLEAR_EASE });
      const over = part('black-top');
      if (top && over) {
        Object.assign(over.style, { top: '0', height: `${top.bottom}px`, display: 'block' });
        run(over, comes, { duration: FRAME.ms, delay: FRAME.at, easing: CLEAR_EASE });
      }
      const under = part('black-foot');
      if (foot && under) {
        Object.assign(under.style, { top: `${foot.top}px`, bottom: '0', display: 'block' });
        run(under, comes, { duration: FRAME.ms, delay: FRAME.at, easing: CLEAR_EASE });
      }
      const here = lockup.getBoundingClientRect();
      const own = mark.getBoundingClientRect();
      const from = home.getBoundingClientRect();
      const scale = from.width / own.width;
      const dx = from.left - here.left - (own.left - here.left) * scale;
      const dy = from.top - here.top - (own.top - here.top) * scale;
      lockup.style.transformOrigin = '0 0';
      run(lockup, [{ transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transform: 'none' }], { duration: FLIGHT_MS, delay: FLIGHT_AT, easing: EASE });
      /* A phone's header, and a narrow top line, have the mark alone: the word comes up on the way. */
      if (!visible(document.querySelector('.cx-top-word'))) {
        run(part('word'), comes, { duration: 420, delay: FLIGHT_AT + 240, easing: 'ease' });
      }
    }
    /* This is the brand now, and nothing under it is to be reached. */
    document.documentElement.dataset.updating = '';
    face?.setAttribute('inert', '');
    return () => {
      delete document.documentElement.dataset.updating;
      face?.removeAttribute('inert');
      running.forEach((animation) => animation.cancel());
    };
  }, []);

  useEffect(() => {
    const started = Date.now();
    let live = true;
    let timer: number | undefined;
    const again = (note: CameBack): void => {
      timer = window.setTimeout(
        () => {
          try {
            sessionStorage.setItem(NOTE, JSON.stringify(note));
          } catch {
            /* Then it is an ordinary arrival. */
          }
          window.location.reload();
        },
        Math.max(0, LEAST_MS - (Date.now() - started)),
      );
    };
    if (!update.restarts) {
      again({ how: 'updated', version: update.version, part: update.part });
      return () => window.clearTimeout(timer);
    }
    const wanted = update.version?.replace(/^v/i, '');
    let away = false;
    const look = async (): Promise<void> => {
      let back: CameBack | null = null;
      try {
        const now = await api.serverInfo();
        /* Started since this began, or seen away and back: the one answering is the new one. */
        const fresh = away || (now.uptime !== undefined && now.uptime * 1000 < Date.now() - started);
        if (fresh) back = { how: !wanted || now.version === wanted ? 'updated' : 'kept', version: wanted && now.version, part: update.part };
      } catch (err) {
        /* It answers and no longer knows who this is: back, and the door asks. */
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) back = { how: 'updated', version: update.version, part: update.part };
        else away = true;
      }
      if (!live) return;
      if (back) {
        again(back);
        return;
      }
      if (Date.now() - started > LONG_MS) setLong(true);
      timer = window.setTimeout(() => void look(), POLL_MS);
    };
    timer = window.setTimeout(() => void look(), POLL_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [api, update]);

  return (
    <div className="intro" ref={root} data-standing>
      <div className="intro-black" data-part="black" />
      <div className="intro-black-cut" data-part="black-top" />
      <div className="intro-black-cut" data-part="black-foot" />
      <Lockup />
      <UpdateWords update={update} how="updating" />
      {long && (
        <div className="intro-wait" role="status">
          {t('intro.takingLong')}
        </div>
      )}
    </div>
  );
}
