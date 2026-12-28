/**
 * Discover: what the services put forward, as the page Music opens on.
 *
 * The front of Music is the house's own collection, and a collection is a filing cabinet: where to
 * go with a name in mind and nowhere to go without one. Each service has the other kind of page —
 * new releases, lists made for this account — and each kept it behind its own door.
 *
 * So it stands here once, across services, and as what it is: a crate to go through. Every shelf is
 * in it, one behind the other, each sleeve standing behind the one before. The front one faces out,
 * lights the page and says who it is; a turn takes it away and shows the next. The shelf it is from
 * stands over the crate, opens the names of all of them, and leads to where one begins.
 *
 * The server reads the fronts and makes one page of them, so nothing is composed here but which
 * sleeve stands in front when the day begins.
 */
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ContentItem, DiscoverShelf } from '@/api/content';
import { DAY, Waiting } from '@/art/Browse';
import { itemCoverCss } from '@/art/cover';
import { BackGlyph, ChevronGlyph, EmptyArtGlyph, ForwardGlyph, PlayGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { Motion } from '@/art/Motion';
import { useLight } from '@/art/PaneLight';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { useTurning } from '@/art/turning';
import { splitTitle } from '@/lib/title';
import { captureCoverFrom, useCoverAnchor } from '@/shell/coverMorph';
import { t, useT } from '@/i18n';

type Filed = { key: string; item: ContentItem; shelf: DiscoverShelf };

/** How many are drawn behind the front one: past these the row is dark. */
const BEHIND = 16;

/** The sleeve that stood in front, for as long as the app is open. */
let left: string | null = null;

/** A single's or an EP's name without the word a service adds to it, which the line under says. */
function nameOf(item: ContentItem): { name: string; form: 'ep' | 'single' | null } {
  const found = /^(.*\S)\s+-\s+(Single|EP)$/.exec(item.name);
  return found ? { name: found[1]!, form: found[2] === 'EP' ? 'ep' : 'single' } : { name: item.name, form: null };
}

/** Who made it. That a list is a list needs no saying: its sleeve and its name do. */
function whoOf(item: ContentItem, form: 'ep' | 'single' | null = null): string {
  return [item.artist, form && t(`discover.${form}`)].filter(Boolean).join(' · ');
}

/** The services a thing is from, as their marks, where the page holds more than one. */
function Marks({ services }: { services: (string | undefined)[] }) {
  const marks = services.map((service) => (service ? sourceMark(service) : null)).filter(Boolean);
  return marks.length > 0 ? <span className="cx-disc-mark">{marks.map((mark, at) => <i key={at}>{mark as ReactNode}</i>)}</span> : null;
}

/**
 * How a record opens: a record that has a page flies to it from where its sleeve is; one that has
 * none plays.
 */
function opener(item: ContentItem, onOpen: (item: ContentItem) => void, onPlay: (item: ContentItem) => void) {
  return (from: HTMLElement | null): void => {
    if (!item.browsable) {
      onPlay(item);
      return;
    }
    if (from) {
      captureCoverFrom(from);
    }
    onOpen(item);
  };
}


/** Where a sleeve stands, `d` places behind the front one; before it, it has been taken away. */
function stand(d: number): CSSProperties {
  return {
    '--d': Math.max(d, 0),
    transform:
      d === 0
        ? 'none'
        : d < 0
          ? 'translate3d(-34%, 0, 0) rotateY(28deg)'
          : `translate3d(${62 + d * 19}%, 0, calc(var(--sleeve) * ${-0.38 - d * 0.055})) rotateY(-54deg)`,
    opacity: d < 0 ? 0 : 1,
    zIndex: 100 - Math.abs(d),
  } as CSSProperties;
}

function Crate({
  shelves,
  marks,
  returning,
  onOpen,
  onPlay,
  onOpenFolder,
}: {
  shelves: DiscoverShelf[];
  marks: boolean;
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenFolder: (shelf: DiscoverShelf) => void;
}) {
  const t = useT();
  const menu = useItemMenu();
  const landing = useCoverAnchor();
  const box = useRef<HTMLDivElement>(null);
  const filed: Filed[] = shelves.flatMap((shelf) => shelf.items.map((item) => ({ key: `${shelf.id}|${item.id}`, item, shelf })));
  const [held, setHeld] = useState<string | null>(left);
  const [all, setAll] = useState(false);
  const place = (test: (one: Filed) => boolean): number | null => {
    const found = filed.findIndex(test);
    return found < 0 ? null : found;
  };
  const at =
    place((one) => one.key === held) ??
    (returning ? place((one) => one.item.id === returning) : null) ??
    (filed.length > 0 ? DAY % filed.length : 0);
  const front = filed[at];
  const go = (to: number): void => {
    const next = filed[Math.max(0, Math.min(filed.length - 1, to))];
    if (next) {
      left = next.key;
      setHeld(next.key);
    }
  };
  const turning = useTurning(box, (by) => go(at + by));
  const art = front ? itemCoverCss(front.item.coverUrl) : undefined;
  useLight(front && art ? { key: `discover|${front.key}`, cover: art } : null);
  if (!front) {
    return null;
  }
  const { item, shelf } = front;
  const { name, form } = nameOf(item);
  /* The name is the poster; which edition of it this is goes on the line under it. */
  const { main, tags } = splitTitle(name);
  const who = [whoOf(item, form), ...tags].filter(Boolean).join(' · ');
  const next = shelves.length > 1 ? shelves[(shelves.indexOf(shelf) + 1) % shelves.length]! : null;
  const begin = (one: DiscoverShelf): void => {
    setAll(false);
    go(place((entry) => entry.shelf === one) ?? 0);
  };
  const open = opener(item, onOpen, onPlay);
  return (
    <section className="cx-disc" aria-label={t('catalogue.tabs.discover')}>
      <div className="cx-disc-head">
        <button type="button" className="disp cx-disc-shelf" aria-expanded={all} title={t('discover.shelves')} disabled={!next} onClick={() => setAll(!all)}>
          <span>{shelf.name}</span>
          {next && <ChevronGlyph size={16} />}
        </button>
        {marks && <Marks services={shelf.services} />}
        {shelf.folder && (
          <button type="button" className="cx-home-lbl mono" data-act onClick={() => onOpenFolder(shelf)}>
            {t('discover.all')}
          </button>
        )}
        {next && (
          <button type="button" className="cx-disc-next" aria-label={t('discover.next', { name: next.name })} onClick={() => begin(next)}>
            <span>{next.name}</span>
            <ForwardGlyph size={14} />
          </button>
        )}
      </div>
      {all ? (
        <div className="cx-disc-index" role="group" aria-label={t('discover.shelves')}>
          {shelves.map((one) => (
            <button type="button" key={one.id} className="disp" title={one.name} aria-current={one === shelf || undefined} onClick={() => begin(one)}>
              {one.name}
            </button>
          ))}
        </div>
      ) : (
        <div className="cx-crate" ref={box} {...turning}>
          <div className="cx-crate-row">
            <div className="cx-crate-stand">
            {filed.slice(Math.max(0, at - 1), at + BEHIND + 1).map((one, index) => {
              const d = Math.max(0, at - 1) + index - at;
              return (
                <button
                  type="button"
                  key={one.key}
                  className="cx-sleeve"
                  data-front={d === 0 || undefined}
                  data-person={one.item.kind === 'artist' || undefined}
                  tabIndex={d === 0 ? 0 : -1}
                  aria-hidden={d < 0 || undefined}
                  aria-label={one.item.name}
                  title={d > 0 ? one.item.name : undefined}
                  style={{ ...stand(d), backgroundImage: itemCoverCss(one.item.coverUrl) }}
                  onClick={(event) => (d === 0 ? open(event.currentTarget) : go(at + d))}
                  onContextMenu={(event) => {
                    if (menu && one.item.playable) {
                      event.preventDefault();
                      menu.open(one.item, { x: event.clientX, y: event.clientY });
                    }
                  }}
                  {...(d === 0 && one.item.id === returning ? landing : {})}
                >
                  {!one.item.coverUrl && <EmptyArtGlyph size={44} />}
                  {d === 0 && <Motion src={one.item.animatedCoverUrl} />}
                </button>
              );
            })}
            </div>
          </div>
          <div className="cx-crate-foot">
            {item.playable && (
              <button type="button" className="cx-play-btn" aria-label={t('discover.play')} title={t('discover.play')} onClick={() => onPlay(item)}>
                <PlayGlyph size={16} />
              </button>
            )}
            <span className="cx-crate-txt">
              <button
                type="button"
                className="disp cx-crate-name"
                title={item.name}
                onClick={() => open(document.querySelector<HTMLElement>('.cx-sleeve[data-front]'))}
              >
                {main}
              </button>
              <span className="cx-crate-who">{who || '\u00a0'}</span>
            </span>
            <span className="cx-crate-turns">
              <button type="button" className="cx-turn" disabled={at === 0} aria-label={t('discover.back')} onClick={() => go(at - 1)}>
                <BackGlyph size={20} />
              </button>
              <button type="button" className="cx-turn" disabled={at === filed.length - 1} aria-label={t('discover.on')} onClick={() => go(at + 1)}>
                <ForwardGlyph size={20} />
              </button>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

export function DiscoverSheet({
  shelves,
  loading,
  names,
  returning,
  onOpen,
  onPlay,
  onOpenFolder,
}: {
  shelves: DiscoverShelf[];
  loading: boolean;
  /**
   * The services by name, when a shelf should say whose it is — which is when the page holds
   * more than one. Under one service every shelf would say the same.
   */
  names: Map<string, string> | null;
  /** The record just come back from: its sleeve lands on its tile. */
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenFolder: (shelf: DiscoverShelf) => void;
}) {
  if (loading) {
    return <Waiting />;
  }
  return (
    <Crate shelves={shelves} marks={names !== null} returning={returning} onOpen={onOpen} onPlay={onPlay} onOpenFolder={onOpenFolder} />
  );
}
