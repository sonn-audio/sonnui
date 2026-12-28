/**
 * Discover: what the services put forward, as the page Music opens on.
 *
 * The front of Music is the house's own collection, and a collection is a filing cabinet: eight
 * hundred albums from A, which is where to go with a name in mind and nowhere to go without
 * one. Each service has the other kind of page — new releases, lists made for this account, the
 * records it sets beside the ones already played — and each kept it behind its own door, to be
 * found by narrowing the collection to that service first.
 *
 * So it stands here once, across services, in front of the kinds, and on one screen as Home is, on
 * one set of columns: one record large with four more beside it, and under it the shelves as the
 * services name them, a list in the first column with the sleeves of the one chosen beside it. The server reads the
 * fronts and makes one page of them — which shelves there are, in what order, what two services
 * share — so nothing is composed here but which records stand at the top (`todaysPicks`).
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ContentItem, DiscoverShelf } from '@/api/content';
import { DAY, Tile, Waiting } from '@/art/Browse';
import { itemCoverCss } from '@/art/cover';
import { BackGlyph, ForwardGlyph, PlayGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { Motion } from '@/art/Motion';
import { useLight } from '@/art/PaneLight';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { splitTitle } from '@/lib/title';
import { captureCoverFrom } from '@/shell/coverMorph';
import { t, useT } from '@/i18n';

type Pick = { item: ContentItem; shelf: DiscoverShelf };

/** How many stand at the top: one large and four beside it. */
const PICKS = 5;

/** The most sleeves the chosen shelf shows; what does not fit the row is swiped to, the rest is behind its `all`. */
const ROW = 12;

/**
 * What stands at the top today: five things from five shelves.
 *
 * Each from another shelf, so the shelf it comes from says why it is there. The second comes from
 * another service where the page holds one, so the top is not all one front; no artist stands in it
 * twice. The walk is by the day, in steps of seven so the five are not neighbours on one shelf: the
 * same all day, others tomorrow.
 */
export function todaysPicks(shelves: DiscoverShelf[], day: number): Pick[] {
  const pool = shelves.flatMap((shelf) =>
    shelf.items.filter((item) => item.coverUrl).map((item) => ({ item, shelf })),
  );
  if (pool.length === 0) {
    return [];
  }
  const walk = pool.map((_, step) => pool[(day + step * 7) % pool.length]!);
  const picks: Pick[] = [];
  for (let at = 0; at < PICKS; at += 1) {
    const shelvesUsed = new Set(picks.map((pick) => pick.shelf.id));
    const services = new Set(picks.map((pick) => pick.item.service));
    const artists = new Set(picks.map((pick) => pick.item.artist?.trim().toLowerCase()).filter(Boolean));
    const fits = (pick: Pick): boolean =>
      !shelvesUsed.has(pick.shelf.id) &&
      !picks.some((taken) => taken.item.id === pick.item.id) &&
      !(pick.item.artist && artists.has(pick.item.artist.trim().toLowerCase()));
    const elsewhere = (pick: Pick): boolean => !services.has(pick.item.service);
    const found = (at === 1 ? walk.find((pick) => fits(pick) && elsewhere(pick)) : undefined) ?? walk.find(fits);
    if (found) {
      picks.push(found);
    }
  }
  return picks;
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

/** The one put forward: its sleeve large, the shelf it is from over its name, and the two things to do. */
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
      <button
        type="button"
        className="cx-disc-lead-cov"
        style={{ backgroundImage: itemCoverCss(item.coverUrl) }}
        data-person={item.kind === 'artist' || undefined}
        aria-label={item.name}
        onClick={(event) => open(event.currentTarget)}
      >
        <Motion src={item.animatedCoverUrl} />
      </button>
      <span className="cx-disc-lead-txt">
        <span className="cx-home-lbl mono cx-disc-why">
          {shelf.name}
          {marks && <Marks services={[item.service]} />}
        </span>
        <button type="button" className="disp cx-disc-lead-name" data-long={main.length > 18 || undefined} onClick={() => open(cover())}>
          {main}
        </button>
        {who && <span className="cx-disc-lead-who">{who}</span>}
        <span className="cx-disc-lead-acts">
          {/* The record page's play, the bar's ring: one figure for play wherever a record is put forward. */}
          {item.playable && (
            <button type="button" className="cx-play-btn" aria-label={t('discover.play')} title={t('discover.play')} onClick={() => onPlay(item)}>
              <PlayGlyph size={16} />
            </button>
          )}
          {item.browsable && (
            <button type="button" className="cx-first-act" onClick={() => open(cover())}>
              {t('discover.open')}
            </button>
          )}
        </span>
      </span>
    </div>
  );
}

/** The others put forward, as tall together as the large sleeve: name, and under it who made it and why it is here. */
function Others({ picks, marks, onOpen, onPlay }: { picks: Pick[]; marks: boolean; onOpen: (item: ContentItem) => void; onPlay: (item: ContentItem) => void }) {
  const t = useT();
  const menu = useItemMenu();
  return (
    <section className="cx-disc-others" aria-label={t('discover.alsoTodayLabel')}>
      <ol className="cx-disc-list">
        {picks.map(({ item, shelf }) => {
          const open = opener(item, onOpen, onPlay);
          const { name, form } = nameOf(item);
          return (
            <li key={item.id}>
              <button
                type="button"
                className="cx-upnext-item"
                title={item.browsable ? t('discover.openItem', { name: item.name }) : t('discover.playItem', { name: item.name })}
                onClick={(event) => open(event.currentTarget.querySelector<HTMLElement>('.cx-upnext-art'))}
                onContextMenu={(event) => {
                  if (menu && item.playable) {
                    event.preventDefault();
                    menu.open(item, { x: event.clientX, y: event.clientY });
                  }
                }}
              >
                <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(item.coverUrl) }} aria-hidden="true" />
                <span className="cx-upnext-txt">
                  <span className="cx-upnext-title">{name}</span>
                  <i className="cx-upnext-artist">{[whoOf(item, form), shelf.name].filter(Boolean).join(' · ')}</i>
                </span>
                {marks && <Marks services={[item.service]} />}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The shelf open under the top, remembered as a reader leaves it. */
const SHELF_KEY = 'sonn.player.discoverShelf';

function heldShelf(): string | null {
  try {
    return localStorage.getItem(SHELF_KEY);
  } catch {
    return null;
  }
}

/**
 * The shelves: their names under each other as the services write them, all of them in sight, and
 * the one chosen as a row of sleeves beside them. On one line, sixteen names ran out of the window
 * and the chosen one with them. A phone has no column to spare and keeps the line, with the chosen
 * name brought into view. Choosing another turns the row where it is.
 */
function Shelves({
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
  const [held, setHeld] = useState<string | null>(heldShelf);
  /* On a phone, the lit stretch under the open word, as Home's lists have it: one, moving to the word chosen. */
  const words = useRef<HTMLSpanElement>(null);
  const [lit, setLit] = useState<{ x: number; w: number } | null>(null);
  /* Whether the names go on below what is in sight. */
  const [more, setMore] = useState(false);
  const [above, setAbove] = useState(false);
  useLayoutEffect(() => {
    const box = words.current;
    if (!box) {
      return undefined;
    }
    const look = (): void => {
      const last = box.querySelector<HTMLElement>('.cx-disc-word:last-of-type');
      setMore(Boolean(last && last.offsetTop + last.offsetHeight > box.clientHeight + 1));
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(box);
    return () => watch.disconnect();
  }, [shelves.length]);
  /* The record just come back from opens its own shelf, so its sleeve has a place to land. */
  const back = returning ? shelves.find((shelf) => shelf.items.slice(0, ROW).some((item) => item.id === returning)) : undefined;
  const shelf = back ?? shelves.find((one) => one.id === held) ?? shelves[0];
  useLayoutEffect(() => {
    const on = words.current?.querySelector<HTMLElement>('.cx-disc-word[data-on]');
    setLit(on ? { x: on.offsetLeft, w: on.offsetWidth } : null);
    /* Where the names do not all fit, the chosen one is always among those that do. */
    const box = words.current;
    if (on && box) {
      box.scrollTo({
        left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2,
        top: on.offsetTop - (box.clientHeight - on.offsetHeight) / 2,
      });
    }
  }, [shelf?.id, shelves.length]);
  if (!shelf) {
    return null;
  }
  const pick = (id: string): void => {
    setHeld(id);
    try {
      localStorage.setItem(SHELF_KEY, id);
    } catch {
      /* Not remembered, then; it still turns. */
    }
  };
  return (
    <section className="cx-disc-shelves">
      <div className="cx-disc-shelves-head">
        <span
          className="cx-disc-words"
          role="tablist"
          aria-label={t('discover.shelves')}
          ref={words}
          data-more={more || undefined}
          data-above={above || undefined}
          onScroll={(event) => setAbove(event.currentTarget.scrollTop > 2)}
          style={{ '--names': shelves.length } as CSSProperties}
        >
          {shelves.map((one) => (
            <button
              type="button"
              role="tab"
              key={one.id}
              className="cx-disc-word"
              title={one.name}
              data-on={one.id === shelf.id || undefined}
              aria-selected={one.id === shelf.id}
              onClick={() => pick(one.id)}
            >
              <span>{one.name}</span>
              {/* Whose the open one is, said once, not at every name. */}
              {marks && one.id === shelf.id && <Marks services={one.services} />}
            </button>
          ))}
          {lit && <i className="cx-home-lately-lit" aria-hidden="true" style={{ '--x': `${lit.x}px`, '--w': `${lit.w}px` } as CSSProperties} />}
        </span>
        {shelf.folder && (
          <button type="button" className="cx-home-lbl mono" data-act onClick={() => onOpenFolder(shelf)}>
            {t('discover.all')}
          </button>
        )}
      </div>
      <Row key={shelf.id}>
        {shelf.items.slice(0, ROW).map((item, index) => (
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
    </section>
  );
}

/** A thing as its tile says it: a single's or an EP's form with who made it, not in its name. */
function shown(item: ContentItem): ContentItem {
  const { name, form } = nameOf(item);
  return form ? { ...item, name, artist: whoOf(item, form) } : item;
}

/**
 * The row of sleeves, and for a mouse, which cannot swipe, a turn of it at either end: there while
 * the pointer is on the row and there is something that way.
 */
function Row({ children }: { children: ReactNode }) {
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
    const second = first?.nextElementSibling as HTMLElement | null;
    if (box && first && second) {
      const step = second.offsetLeft - first.offsetLeft;
      box.scrollBy({ left: way * Math.max(1, Math.floor(box.clientWidth / step)) * step, behavior: 'smooth' });
    }
  };
  return (
    <div className="cx-disc-rowbox">
      <div className="cx-disc-row" ref={row} role="tabpanel" onScroll={look}>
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
  const picks = todaysPicks(shelves, DAY);
  const marks = names !== null;
  const [lead, ...others] = picks;
  return (
    <div className="cx-disc">
      {lead && (
        <div className="cx-disc-top">
          <Lead pick={lead} marks={marks} onOpen={onOpen} onPlay={onPlay} />
          {others.length > 0 && <Others picks={others} marks={marks} onOpen={onOpen} onPlay={onPlay} />}
        </div>
      )}
      <Shelves shelves={shelves} marks={marks} returning={returning} onOpen={onOpen} onPlay={onPlay} onOpenFolder={onOpenFolder} />
    </div>
  );
}
