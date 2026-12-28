/**
 * Discover: what the services put forward, as the page Music opens on.
 *
 * The front of Music is the house's own collection, and a collection is a filing cabinet: eight
 * hundred albums from A, which is where to go with a name in mind and nowhere to go without
 * one. Each service has the other kind of page — new releases, lists made for this account, the
 * records it sets beside the ones already played — and each kept it behind its own door, to be
 * found by narrowing the collection to that service first.
 *
 * So it stands here once, across services, in front of the kinds, and on one screen as Home is. Two
 * things and no more: one record put forward, two sleeves tall, and one shelf beside it, eight
 * sleeves at a time. The shelf's name opens the names of all of them where its sleeves are, and the
 * next one is a press away at the end of the line. The server reads the fronts and makes one page
 * of them — which shelves there are, in what order, what two services share — so nothing is
 * composed here but which record stands large (`todaysPick`).
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ContentItem, DiscoverShelf } from '@/api/content';
import { DAY, Tile, Waiting } from '@/art/Browse';
import { itemCoverCss } from '@/art/cover';
import { BackGlyph, ChevronGlyph, ForwardGlyph, PlayGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { Motion } from '@/art/Motion';
import { useLight } from '@/art/PaneLight';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { splitTitle } from '@/lib/title';
import { captureCoverFrom } from '@/shell/coverMorph';
import { t, useT } from '@/i18n';

type Pick = { item: ContentItem; shelf: DiscoverShelf };

/** The most sleeves a shelf shows here: two rows of eight; the rest is behind its `all`. */
const ROW = 16;

/** What fits beside the record without turning: four over four. */
const WHOLE = 8;

/** The record put forward today: the same all day, another tomorrow. */
export function todaysPick(shelves: DiscoverShelf[], day: number): Pick | null {
  const pool = shelves.flatMap((shelf) =>
    shelf.items.filter((item) => item.coverUrl).map((item) => ({ item, shelf })),
  );
  return pool.length > 0 ? pool[day % pool.length]! : null;
}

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
 * How a pick opens: a record that has a page flies to it from where its sleeve is; one that has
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

/** The one put forward: the shelf it is from over it, its sleeve, and under that its name with play at the end. */
function Lead({ pick, marks, onOpen, onPlay }: { pick: Pick; marks: boolean; onOpen: (item: ContentItem) => void; onPlay: (item: ContentItem) => void }) {
  const t = useT();
  const menu = useItemMenu();
  const { item, shelf } = pick;
  const open = opener(item, onOpen, onPlay);
  const { name, form } = nameOf(item);
  /* The name is the poster; which edition of it this is goes on the line under it. */
  const { main, tags } = splitTitle(name);
  const who = [whoOf(item, form), ...tags].filter(Boolean).join(' · ');
  const art = itemCoverCss(item.coverUrl);
  useLight(art ? { key: `discover|${item.id}`, cover: art } : null);
  const cover = (): HTMLElement | null => document.querySelector<HTMLElement>('.cx-disc-lead-cov');
  return (
    <div
      className="cx-disc-lead"
      onContextMenu={(event) => {
        if (menu && item.playable) {
          event.preventDefault();
          menu.open(item, { x: event.clientX, y: event.clientY });
        }
      }}
    >
      <span className="cx-home-lbl mono cx-disc-why">
        <span>{shelf.name}</span>
        {marks && <Marks services={[item.service]} />}
      </span>
      <button
        type="button"
        className="cx-disc-lead-cov"
        style={{ backgroundImage: art }}
        data-person={item.kind === 'artist' || undefined}
        aria-label={item.name}
        onClick={(event) => open(event.currentTarget)}
      >
        <Motion src={item.animatedCoverUrl} />
      </button>
      <span className="cx-disc-lead-foot">
        <span className="cx-disc-lead-txt">
          <button type="button" className="disp cx-disc-lead-name" title={item.name} onClick={() => open(cover())}>
            {main}
          </button>
          {who && <span className="cx-disc-lead-who">{who}</span>}
        </span>
        {/* The record page's play, the bar's ring: one figure for play wherever a record is put forward. */}
        {item.playable && (
          <button type="button" className="cx-play-btn" aria-label={t('discover.play')} title={t('discover.play')} onClick={() => onPlay(item)}>
            <PlayGlyph size={16} />
          </button>
        )}
      </span>
    </div>
  );
}

/** The shelf open beside the record, remembered as a reader leaves it. */
const SHELF_KEY = 'sonn.player.discoverShelf';

function heldShelf(): string | null {
  try {
    return localStorage.getItem(SHELF_KEY);
  } catch {
    return null;
  }
}

/**
 * One shelf at a time, under its own name. The name opens all of them, in the place of the sleeves,
 * and choosing one puts its sleeves back there; the word at the end of the line is the shelf after it.
 */
function Shelves({
  shelves,
  marks,
  lead,
  returning,
  onOpen,
  onPlay,
  onOpenFolder,
}: {
  shelves: DiscoverShelf[];
  marks: boolean;
  /** The record already standing large, which its own shelf does not show twice. */
  lead: string | null;
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenFolder: (shelf: DiscoverShelf) => void;
}) {
  const t = useT();
  const [held, setHeld] = useState<string | null>(heldShelf);
  const [all, setAll] = useState(false);
  /* The record just come back from opens its own shelf, so its sleeve has a place to land. */
  const back = returning ? shelves.find((shelf) => shelf.items.slice(0, ROW).some((item) => item.id === returning)) : undefined;
  /* Unasked, the first that fills its two rows. */
  const shelf = back ?? shelves.find((one) => one.id === held) ?? shelves.find((one) => one.items.length > WHOLE) ?? shelves[0];
  if (!shelf) {
    return null;
  }
  const pick = (id: string): void => {
    setHeld(id);
    setAll(false);
    try {
      localStorage.setItem(SHELF_KEY, id);
    } catch {
      /* Not remembered, then; it still turns. */
    }
  };
  const next = shelves.length > 1 ? shelves[(shelves.indexOf(shelf) + 1) % shelves.length]! : null;
  const items = shelf.items.filter((item) => item.id !== lead || item.id === returning).slice(0, ROW);
  return (
    <section className="cx-disc-shelf" aria-label={shelf.name}>
      <div className="cx-disc-shelf-head">
        <button type="button" className="disp cx-disc-shelf-name" aria-expanded={all} title={t('discover.shelves')} disabled={!next} onClick={() => setAll(!all)}>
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
          <button type="button" className="cx-disc-next" aria-label={t('discover.next', { name: next.name })} onClick={() => pick(next.id)}>
            <span>{next.name}</span>
            <ForwardGlyph size={14} />
          </button>
        )}
      </div>
      {all ? (
        <div className="cx-disc-index" role="group" aria-label={t('discover.shelves')}>
          {shelves.map((one) => (
            <button type="button" key={one.id} className="disp" title={one.name} aria-current={one.id === shelf.id || undefined} onClick={() => pick(one.id)}>
              {one.name}
            </button>
          ))}
        </div>
      ) : (
        <Row key={shelf.id} whole={items.length <= WHOLE}>
          {items.map((item, index) => (
            <Tile
              key={item.id}
              item={shown(item)}
              index={index}
              anchor={item.id === returning}
              // Only the record two services both put here: see `marksOf` in `Catalogue`.
              badge={item.versions ? [...new Set(item.versions.map((version) => version.service))] : undefined}
              onOpen={() => onOpen(item)}
              onPlay={() => onPlay(item)}
            />
          ))}
        </Row>
      )}
    </section>
  );
}

/** A thing as its tile says it: a single's or an EP's form with who made it, not in its name. */
function shown(item: ContentItem): ContentItem {
  const { name, form } = nameOf(item);
  return form ? { ...item, name, artist: whoOf(item, form) } : item;
}

/**
 * The sleeves in two rows, and for a mouse, which cannot swipe, a turn of it at either end: there while
 * the pointer is on the row and there is something that way.
 */
function Row({ whole, children }: { whole: boolean; children: ReactNode }) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ back: false, on: false });
  const look = (): void => {
    const box = row.current;
    if (box) {
      const back = box.scrollLeft > 4;
      const on = box.scrollLeft < box.scrollWidth - box.clientWidth - 4;
      setEnds((was) => (was.back === back && was.on === on ? was : { back, on }));
    }
  };
  useLayoutEffect(() => {
    look();
    const watch = new ResizeObserver(look);
    if (row.current) {
      watch.observe(row.current);
    }
    return () => watch.disconnect();
  }, []);
  /* A row of whole sleeves further, less the edge of the next one that stood in the margin. */
  const turn = (way: 1 | -1): void => {
    const box = row.current;
    const first = box?.firstElementChild as HTMLElement | null;
    const second = first && ([...box!.children] as HTMLElement[]).find((one) => one.offsetLeft > first.offsetLeft);
    if (box && first && second) {
      const step = second.offsetLeft - first.offsetLeft;
      box.scrollBy({ left: way * Math.max(1, Math.floor(box.clientWidth / step)) * step, behavior: 'smooth' });
    }
  };
  return (
    <div className="cx-disc-rowbox">
      <div className="cx-disc-row" ref={row} data-whole={whole || undefined} onScroll={look}>
        {children}
      </div>
      <button type="button" className="cx-disc-turn" data-way="back" disabled={!ends.back} aria-label={t('discover.back')} onClick={() => turn(-1)}>
        <BackGlyph size={20} />
      </button>
      <button type="button" className="cx-disc-turn" data-way="on" disabled={!ends.on} aria-label={t('discover.on')} onClick={() => turn(1)}>
        <ForwardGlyph size={20} />
      </button>
    </div>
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
  const lead = todaysPick(shelves, DAY);
  const marks = names !== null;
  return (
    <div className="cx-disc">
      {lead && <Lead pick={lead} marks={marks} onOpen={onOpen} onPlay={onPlay} />}
      <Shelves
        shelves={shelves}
        marks={marks}
        lead={lead?.item.id ?? null}
        returning={returning}
        onOpen={onOpen}
        onPlay={onPlay}
        onOpenFolder={onOpenFolder}
      />
    </div>
  );
}
