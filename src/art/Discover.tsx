/**
 * Discover: what the services put forward, as the page Music opens on.
 *
 * The front of Music is the house's own collection, and a collection is a filing cabinet: where to
 * go with a name in mind and nowhere to go without one. Each service has the other kind of page —
 * new releases, lists made for this account — and each kept it behind its own door.
 *
 * So it stands here once, across services, as a programme does: every shelf a line, its name in the
 * margin and what is on it one after another behind it, all of them on one screen. Sleeves shown by
 * the hundred are what every player opens on, and none of them is seen. Here there is one, large, of
 * the name pointed at, and it lights the page.
 *
 * The server reads the fronts and makes one page of them, so nothing is composed here but whose
 * sleeve stands there when the day begins.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { ContentItem, DiscoverShelf } from '@/api/content';
import { DAY, Waiting } from '@/art/Browse';
import { itemCoverCss } from '@/art/cover';
import { EmptyArtGlyph, ForwardGlyph, PlayGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { Motion } from '@/art/Motion';
import { useLight } from '@/art/PaneLight';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { splitTitle } from '@/lib/title';
import { captureCoverFrom, useCoverAnchor } from '@/shell/coverMorph';
import { t, useT } from '@/i18n';

type Filed = { key: string; item: ContentItem; shelf: DiscoverShelf };

/** How long the pointer lies still on a name before its sleeve comes up: crossing the lines to reach the sleeve is not pointing. */
const REST = 90;

/** Whose sleeve stood there, for as long as the app is open. */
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


function Programme({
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
  const cover = useRef<HTMLButtonElement>(null);
  const rest = useRef(0);
  const filed: Filed[] = shelves.flatMap((shelf) => shelf.items.map((item) => ({ key: `${shelf.id}|${item.id}`, item, shelf })));
  const [held, setHeld] = useState<string | null>(left);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const shown =
    filed.find((one) => one.key === held) ??
    (returning ? filed.find((one) => one.item.id === returning) : undefined) ??
    filed[DAY % Math.max(1, filed.length)];
  const art = shown ? itemCoverCss(shown.item.coverUrl) : undefined;
  useLight(shown && art ? { key: `discover|${shown.key}`, cover: art } : null);
  if (!shown) {
    return null;
  }
  const show = (key: string): void => {
    window.clearTimeout(rest.current);
    left = key;
    setHeld(key);
  };
  const { item } = shown;
  const { name, form } = nameOf(item);
  /* The name is the poster; which edition of it this is goes on the line under it. */
  const { main, tags } = splitTitle(name);
  const who = [whoOf(item, form), ...tags].filter(Boolean).join(' · ');
  const open = (one: ContentItem): void => opener(one, onOpen, onPlay)(cover.current);
  return (
    <section className="cx-disc" aria-label={t('catalogue.tabs.discover')} style={{ '--lines': shelves.length } as CSSProperties}>
      <div className="cx-disc-shown">
        <button
          type="button"
          className="cx-disc-cov"
          ref={cover}
          key={shown.key}
          data-person={item.kind === 'artist' || undefined}
          style={{ backgroundImage: art }}
          aria-label={item.name}
          onClick={() => open(item)}
        >
          {item.id === returning && <span className="cx-disc-land" {...landing} style={{ backgroundImage: art }} />}
          {!item.coverUrl && <EmptyArtGlyph size={44} />}
          <Motion src={item.animatedCoverUrl} />
        </button>
        <div className="cx-disc-foot">
          <span className="cx-disc-txt">
            <button type="button" className="disp cx-disc-name" title={item.name} onClick={() => open(item)}>
              {main}
            </button>
            <span className="cx-disc-who">{who || '\u00a0'}</span>
          </span>
          {item.playable && (
            <button type="button" className="cx-play-btn" aria-label={t('discover.play')} title={t('discover.play')} onClick={() => onPlay(item)}>
              <PlayGlyph size={16} />
            </button>
          )}
        </div>
      </div>
      <ol className="cx-disc-lines">
        {shelves.map((shelf) => (
          <Line key={shelf.id} shelf={shelf} marks={marks} onOpenFolder={onOpenFolder}>
            {shelf.items.map((one) => {
              const key = `${shelf.id}|${one.id}`;
              const said = nameOf(one);
              return (
                <button
                  type="button"
                  className="disp cx-disc-item"
                  key={key}
                  data-on={key === shown.key || undefined}
                  title={one.name}
                  onPointerMove={(event) => {
                    window.clearTimeout(rest.current);
                    if (event.pointerType === 'mouse') {
                      rest.current = window.setTimeout(() => show(key), REST);
                    }
                  }}
                  onPointerLeave={() => window.clearTimeout(rest.current)}
                  onFocus={(event) => event.currentTarget.matches(':focus-visible') && show(key)}
                  onClick={() => {
                    /* Its own sleeve is what flies to its page, also when it was pressed before it was shown. */
                    flushSync(() => show(key));
                    open(one);
                  }}
                  onContextMenu={(event) => {
                    if (menu && one.playable) {
                      event.preventDefault();
                      menu.open(one, { x: event.clientX, y: event.clientY });
                    }
                  }}
                >
                  {splitTitle(said.name).main}
                  {one.artist && <i>{one.artist}</i>}
                </button>
              );
            })}
          </Line>
        ))}
      </ol>
    </section>
  );
}

/** One shelf: its name in the margin, what is on it behind it, and at the end a step further along. */
function Line({ shelf, marks, onOpenFolder, children }: { shelf: DiscoverShelf; marks: boolean; onOpenFolder: (shelf: DiscoverShelf) => void; children: ReactNode }) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const label = (
    <>
      <span>{shelf.name}</span>
      {marks && <Marks services={shelf.services} />}
    </>
  );
  /* On from the first name that is cut off, and from the end back to the beginning. */
  const further = (): void => {
    const box = row.current;
    if (!box) {
      return;
    }
    const end = box.scrollLeft + box.clientWidth;
    const cut = ([...box.children] as HTMLElement[]).find((one) => one.offsetLeft + one.offsetWidth > end - 48);
    const done = end >= box.scrollWidth - 4;
    box.scrollTo({ left: done || !cut ? 0 : Math.max(cut.offsetLeft, box.scrollLeft + 80), behavior: 'smooth' });
  };
  return (
    <li className="cx-disc-line">
      {shelf.folder ? (
        <button type="button" className="cx-disc-shelf" title={`${shelf.name} · ${t('discover.all')}`} onClick={() => onOpenFolder(shelf)}>
          {label}
        </button>
      ) : (
        <span className="cx-disc-shelf" title={shelf.name}>
          {label}
        </span>
      )}
      <div className="cx-disc-items" ref={row}>
        {children}
      </div>
      <button type="button" className="cx-disc-on" tabIndex={-1} aria-label={t('discover.on')} onClick={further}>
        <ForwardGlyph size={16} />
      </button>
    </li>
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
    <Programme shelves={shelves} marks={names !== null} returning={returning} onOpen={onOpen} onPlay={onPlay} onOpenFolder={onOpenFolder} />
  );
}
